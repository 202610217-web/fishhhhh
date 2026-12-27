// 테스트용: 실제 Worker + D1 + Durable Object 를 이 컴퓨터에서 띄운다
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const root = new URL('..', import.meta.url).pathname, bin = join(root, 'node_modules/wrangler/bin/wrangler.js');
const opt = { cwd: root, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startServer() {
  const dir = mkdtempSync(join(tmpdir(), 'fish-')), S = { dir, out: '' };
  execFileSync(process.execPath, [bin, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir], { ...opt, stdio: 'pipe' });
  const port = await new Promise((r) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  S.base = `http://localhost:${port}`;
  const proc = spawn(process.execPath, [bin, 'dev', '--port', String(port), '--persist-to', dir, '--inspector-port', '0'], opt);
  proc.stdout.on('data', (d) => (S.out += d)); proc.stderr.on('data', (d) => (S.out += d));
  S.stop = async () => { proc.kill(); if (proc.exitCode === null) await new Promise((r) => proc.once('exit', r)); rmSync(dir, { recursive: true, force: true }); };
  S.sql = (q) => JSON.parse(execFileSync(process.execPath, [bin, 'd1', 'execute', 'DB', '--local', '--persist-to', dir, '--json', '--command', q], { ...opt, stdio: ['ignore', 'pipe', 'pipe'] }).toString())[0].results;
  let ipN = 0;
  S.newIp = () => `203.0.113.${++ipN}`;
  S.post = async (path, body, { ip = S.newIp(), cookie = '', origin = S.base, type = 'application/json' } = {}) => {
    const r = await fetch(`${S.base}/api/${path}`, { method: 'POST', headers: { 'content-type': type, ...(origin ? { origin } : {}), cookie, 'cf-connecting-ip': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: r.status, body: await r.json(), set: r.headers.get('set-cookie') || '', cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  for (let i = 0; i < 160; i++) { try { if ((await fetch(S.base + '/api/me')).ok) return S; } catch { /* 아직 */ } await sleep(250); }
  await S.stop();
  throw new Error('서버가 켜지지 않음\n' + S.out);
}

/** 웹소켓 접속. wait(종류) 로 메시지를 기다린다 */
export function join_(S, cookie, room, origin = S.base) {
  const ws = new WebSocket(`${S.base.replace('http', 'ws')}/api/ws?room=${room}`, { headers: { cookie, origin } });
  const c = { ws, all: [], send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)), bye: () => ws.close() }, waits = [];
  ws.onmessage = (e) => { if (e.data === 'pong') { c.pong = true; return; } const m = JSON.parse(e.data); c.all.push(m); if (m.t === 'bye') c.gone(m.c); for (const w of [...waits]) if (w.f(m)) { waits.splice(waits.indexOf(w), 1); w.ok(m); } };
  c.closed = new Promise((r) => { c.gone = (code) => { c.code = code; r({ code }); }; ws.onclose = (e) => { c.code = e.code; r(e); }; ws.onerror = () => { c.code ??= 0; r({ code: 0 }); }; });
  c.wait = (t, f = () => true, ms = 6000) => new Promise((ok, no) => {
    const w = { f: (m) => m.t === t && f(m), ok }; waits.push(w);
    setTimeout(() => no(new Error(`${t} 를 기다렸지만 오지 않음. 받은 것: ${c.all.map((m) => m.t).join(' ')} 닫힘:${c.code ?? '-'}`)), ms).unref();
  });
  c.hi = c.wait('hi'); c.hi.catch(() => {});
  return c;
}
