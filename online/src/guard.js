// 횟수 제한과 비밀번호 해시 계산을 맡는 Durable Object.
// 일반 Worker 는 무료 플랜에서 CPU 10ms 라 해시를 계산할 수 없어서 여기서 한다. 접속 주소나 아이디마다 하나씩 생긴다.
import { DurableObject } from 'cloudflare:workers';
import { hashPassword } from './password.js';

export class Guard extends DurableObject {
  /** key 를 1회 세고, 기간(초) 안에 max 회를 넘었으면 남은 초를 돌려준다. 괜찮으면 0 */
  async hit(key, max, sec) {
    const now = Date.now(), s = this.ctx.storage;
    let c = await s.get(key);
    if (!c || c.until <= now) c = { n: 0, until: now + sec * 1000 };
    if (c.n >= max) return Math.ceil((c.until - now) / 1000);
    c.n++;
    await s.put(key, c);
    if ((await s.getAlarm()) === null) await s.setAlarm(c.until + 1000);
    return 0;
  }
  async clear(key) { await this.ctx.storage.delete(key); }
  async hash(password, salt) { return hashPassword(password, salt); }

  /** 기간이 끝난 기록은 지운다 */
  async alarm() {
    const now = Date.now(), all = await this.ctx.storage.list();
    let next = Infinity;
    for (const [k, c] of all) { if (c.until <= now) await this.ctx.storage.delete(k); else next = Math.min(next, c.until); }
    if (next < Infinity) await this.ctx.storage.setAlarm(next + 1000); else await this.ctx.storage.deleteAll();
  }
}
