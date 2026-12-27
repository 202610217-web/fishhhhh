// 서버와 주고받기: 로그인 요청(fetch)과 방 연결(웹소켓, 끊기면 다시 잇기)
export async function api(path, body) {
  let r;
  try { r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); }
  catch { throw new Error('인터넷 연결을 확인해 주세요.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.'), { status: r.status });
  return d;
}

/** 다시 이어도 소용없는 끊김: 로그인 풀림, 꽉 찬 방, 없는 방, 너무 잦음, 다른 곳에서 접속 */
const FINAL = [4001, 4003, 4004, 4008, 4009];
export class Net {
  /** on: { msg(m), lost(), stop(code, why) } */
  constructor(on) {
    this.on = on; this.ws = null; this.room = ''; this.tries = 0;
    setInterval(() => {
      if (!this.live) return;
      if (performance.now() - this.heard > 45000) return this.ws.gone(); // 신호에 답이 없으면 끊긴 것
      this.ws.send('ping');
    }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.room && !this.live) this.retry(0); });
    addEventListener('online', () => { if (this.room && !this.live) this.retry(0); });
  }
  get live() { return !!this.ws && this.ws.readyState === 1; }
  open(room) {
    this.close(); this.room = this.last = room;
    const ws = (this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws?room=${encodeURIComponent(room)}`));
    let over = false;
    const end = ws.gone = (code = 0, why = '') => {
      if (over) return; over = true;
      try { ws.close(); } catch { /* 이미 닫힘 */ }
      if (this.ws !== ws) return;
      this.ws = null;
      if (FINAL.includes(code)) { this.room = ''; this.on.stop(code, why); } else { this.on.lost(); this.retry(Math.min(8000, 600 * 2 ** this.tries++)); }
    };
    this.heard = performance.now();
    ws.onmessage = (e) => {
      if (over || this.ws !== ws) return;
      this.heard = performance.now();
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data);
      if (m.t === 'bye') return end(m.c, m.why);
      if (m.t === 'hi') this.tries = 0;
      this.on.msg(m);
    };
    ws.onclose = (e) => end(e.code, e.reason);
  }
  retry(ms) { clearTimeout(this.timer); const room = this.room; this.timer = setTimeout(() => { if (this.room === room && room && !this.live) this.open(room); }, ms); }
  /** 스스로 나갈 때 */
  close() { clearTimeout(this.timer); const ws = this.ws; this.ws = null; this.room = ''; if (ws) { ws.onmessage = ws.onclose = null; try { ws.close(1000); } catch { /* 이미 닫힘 */ } } }
  send(m) { if (this.live) this.ws.send(JSON.stringify(m)); }
}
