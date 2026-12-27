// 서버가 알려 준 내 기록. 어항·대장간 창(web/src/panels.js)이 쓰는 모양에 맞췄다.
// 누르면 같은 규칙으로 먼저 보여 주고 서버에 보낸다. 서버가 거절하면 서버의 답으로 되돌린다.
import { capOf, newProgress, OPS, settle, tankRate } from '../shared/progress.js';

export class OnlineSave {
  constructor(net) { this.net = net; this.data = newProgress(Date.now()); }
  /** 서버의 답으로 바꾼다. 이미 있던 물고기는 같은 객체를 써서 어항에서 헤엄치던 자리를 지킨다 */
  apply(d) {
    const old = new Map([...this.data.bag, ...this.data.tank].map((f) => [f.n, f]));
    const same = (l) => l.map((f) => { const o = old.get(f.n); return o && o.id === f.id && o.cm === f.cm ? o : f; });
    const was = this.look();
    this.data = { ...d, bag: same(d.bag), tank: same(d.tank), time: Date.now() };
    return was !== this.look();
  }
  look() { const d = this.data, ns = (l) => l.map((f) => f.n).sort((a, b) => a - b).join(); return `${d.tankLv}|${d.rod}|${ns(d.bag)}|${ns(d.tank)}`; }
  tick() { settle(this.data, Date.now()); }
  op(o, v) { if (!this.net.live) return false; this.tick(); if (!OPS[o](this.data, v)) return false; this.net.send({ t: 'op', o, v }); return true; }
  toTank(f) { return this.op('toTank', f.n); }
  toBag(f) { return this.op('toBag', f.n); }
  fillBest() { this.op('best'); }
  buyTank() { return this.op('tank'); }
  buyRod(i) { return this.op('rod', i); }
  get cap() { return capOf(this.data); }
  get rate() { return tankRate(this.data); }
  get(id) { return this.data.fish[id]; }
  get total() { return this.data.total; }
  get coins() { return Math.floor(this.data.coins); }
  get species() { return Object.keys(this.data.fish).length; }
}
