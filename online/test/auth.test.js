// 실제 Worker + D1 + Durable Object 를 내 컴퓨터에서 띄워 놓고 요청을 보내 본다
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const dir = mkdtempSync(join(tmpdir(), 'fish-')), root = new URL('..', import.meta.url).pathname;
const bin = join(root, 'node_modules/wrangler/bin/wrangler.js'), opt = { cwd: root, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } };
let proc, base, out = '';

before(async () => {
  execFileSync(process.execPath, [bin, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir], { ...opt, stdio: 'pipe' });
  const port = await new Promise((r) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  base = `http://localhost:${port}`;
  proc = spawn(process.execPath, [bin, 'dev', '--port', String(port), '--persist-to', dir, '--inspector-port', '0'], opt);
  proc.stdout.on('data', (d) => (out += d)); proc.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 120; i++) { try { if ((await fetch(base + '/api/me')).ok) return; } catch {} await new Promise((r) => setTimeout(r, 250)); }
  throw new Error('서버가 켜지지 않음\n' + out);
});
after(async () => { proc?.kill(); await new Promise((r) => (proc?.exitCode === null ? proc.once('exit', r) : r())); rmSync(dir, { recursive: true, force: true }); });

let ipN = 0;
const newIp = () => `203.0.113.${++ipN}`;
async function post(path, body, { ip = newIp(), cookie = '', origin = base, type = 'application/json' } = {}) {
  const r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': type, ...(origin ? { origin } : {}), cookie, 'cf-connecting-ip': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { status: r.status, body: await r.json(), set: r.headers.get('set-cookie') || '', cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
const me = async (cookie) => (await (await fetch(base + '/api/me', { headers: { cookie } })).json()).user;
const PW = 'blue-fish-77!';

test('가입 → 바로 로그인 → 로그아웃 → 다시 로그인', async () => {
  const s = await post('signup', { name: '바다곰', password: PW });
  assert.equal(s.status, 201); assert.equal((await me(s.cookie)).name, '바다곰');
  for (const w of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(s.set.includes(w), w);
  assert.equal((await post('logout', {}, { cookie: s.cookie })).status, 200);
  assert.equal(await me(s.cookie), null, '로그아웃한 쿠키는 다시 못 쓴다');
  const l = await post('login', { name: '바다곰', password: PW });
  assert.equal(l.status, 200); assert.equal((await me(l.cookie)).name, '바다곰');
});
test('쿠키가 없거나 가짜면 로그인 상태가 아니다', async () => {
  assert.equal(await me(''), null);
  assert.equal(await me('__Host-session=' + 'a'.repeat(64)), null);
  assert.equal(await me("__Host-session=' OR 1=1"), null);
});
test('같은 아이디는 대소문자가 달라도 못 만든다 (동시에 가입해도 한 명만)', async () => {
  const rs = await Promise.all(['Whale', 'whale', 'WHALE'].map((name) => post('signup', { name, password: PW })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409, 409]);
  assert.equal((await post('login', { name: 'wHaLe', password: PW })).status, 200);
});
test('잘못된 아이디와 비밀번호는 가입이 안 된다', async () => {
  const ip = newIp();
  for (const [name, password] of [['a', PW], ['a'.repeat(13), PW], ['<b>hi</b>', PW], ['두 칸', PW], ['shorty', '1234567'], ['longpw', 'x'.repeat(65)], ['weak1', '12345678'], ['samepw', 'samepw99'], [123, PW], ['nopw', undefined]])
    assert.equal((await post('signup', { name, password }, { ip })).status, 400, String(name));
});
test('틀린 비밀번호와 없는 아이디는 같은 답을 준다', async () => {
  await post('signup', { name: 'otter', password: PW });
  const a = await post('login', { name: 'otter', password: 'wrong-pass' }), b = await post('login', { name: 'nobody', password: 'wrong-pass' });
  assert.equal(a.status, 401); assert.deepEqual(a, b);
});
test('한 곳에서 5번 틀리면 막히고, 주인은 다른 곳에서 들어올 수 있다', async () => {
  await post('signup', { name: 'crab', password: PW });
  const ip = newIp();
  for (let i = 0; i < 5; i++) assert.equal((await post('login', { name: 'crab', password: 'wrong' + i }, { ip })).status, 401);
  const r = await post('login', { name: 'crab', password: PW }, { ip });
  assert.equal(r.status, 429); assert.ok(r.body.retryAfter > 0 && r.body.retryAfter <= 900);
  assert.equal((await post('login', { name: 'crab', password: PW })).status, 200);
});
test('아이디를 바꿔 가며 시도해도 30번이면 막힌다', async () => {
  const ip = newIp(); const st = [];
  for (let i = 0; i < 31; i++) st.push((await post('login', { name: '!' + i, password: 'x' }, { ip })).status);
  assert.ok(st.slice(0, 30).every((s) => s === 401)); assert.equal(st[30], 429);
});
test('한 곳에서 한 시간에 5개까지만 가입된다', async () => {
  const ip = newIp(); const st = [];
  for (let i = 0; i < 6; i++) st.push((await post('signup', { name: 'many' + i, password: PW }, { ip })).status);
  assert.deepEqual(st, [201, 201, 201, 201, 201, 429]);
});
test('다른 사이트에서 온 요청, 큰 요청, 이상한 요청을 막는다', async () => {
  const b = { name: 'x', password: 'y' };
  assert.equal((await post('login', b, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('login', b, { origin: '' })).status, 403);
  assert.equal((await post('login', b, { type: 'text/plain' })).status, 415);
  assert.equal((await post('login', { name: 'x'.repeat(2000), password: 'y' })).status, 413);
  assert.equal((await post('login', '{bad')).status, 400);
  assert.equal((await post('login', 'null')).status, 400);
  assert.equal((await fetch(base + '/api/login')).status, 404);
});
test('기기 5대까지만 로그인 상태가 유지된다', async () => {
  const cs = [(await post('signup', { name: 'squid', password: PW })).cookie];
  for (let i = 0; i < 5; i++) cs.push((await post('login', { name: 'squid', password: PW })).cookie);
  const on = []; for (const c of cs) on.push(!!(await me(c)));
  assert.deepEqual(on, [false, true, true, true, true, true]);
});
test('로그인 화면이 열리고 보안 헤더가 붙는다', async () => {
  const r = await fetch(base + '/'); assert.equal(r.status, 200);
  assert.match(await r.text(), /회원가입/); assert.match(r.headers.get('content-security-policy') || '', /default-src 'self'/);
});
test('저장소 어디에도 비밀번호 원문과 쿠키 원문이 없다', async () => {
  const s = await post('signup', { name: 'seal', password: PW }), files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk(dir);
  const all = Buffer.concat(files.map((f) => readFileSync(f)));
  assert.ok(all.includes('seal'), '검사할 데이터가 있어야 한다');
  assert.ok(!all.includes(PW)); assert.ok(!all.includes(s.cookie.split('=')[1]));
  assert.ok(!out.includes(PW), '로그에도 없어야 한다');
});
