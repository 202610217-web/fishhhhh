// 기록 저장: 도감, 골드, 가방, 어항, 낚싯대 (localStorage, 막혀 있으면 메모리에만)
import { FISH_BY_ID } from './fish.js';
import { fishRate, TANKS, RODS, BAG_MAX, OFFLINE } from './economy.js';
const KEY = 'fishhhhh-save-v1';

const rateOf = (f) => fishRate(FISH_BY_ID[f.id], f.cm, f.mut);
const byRate = (a, b) => rateOf(b) - rateOf(a);

export class Save {
  constructor() {
    try { this.data = JSON.parse(localStorage.getItem(KEY)); } catch { this.data = null; }
    if (!this.data || !this.data.fish) this.data = { fish: {}, total: 0 };
    const d = this.data;
    d.coins ||= 0;
    // 어항이 생기기 전에 하던 사람: 도감의 어종마다 최고 기록 한 마리씩 가방에 넣어 준다
    if (!d.bag) d.bag = Object.entries(d.fish).map(([id, f]) => ({ id, cm: Math.round(f.best * 10) / 10, mut: f.mut ?? -1 }));
    d.tank ||= [];
    d.bag = d.bag.filter((f) => FISH_BY_ID[f.id]);
    d.tank = d.tank.filter((f) => FISH_BY_ID[f.id]);
    d.tankLv = Math.min(d.tankLv || 0, TANKS.length - 1);
    d.rod = Math.min(d.rod || 0, RODS.length - 1);
    d.time ||= Date.now();
    this.dirty = 0;
  }
  store() { this.dirty = 0; try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {} }

  record(id, cm, mut = -1, coins = 0) {
    const f = (this.data.fish[id] ||= { count: 0, best: 0 });
    f.mut = Math.max(f.mut ?? -1, mut);
    this.data.coins += coins;
    const isNew = f.count === 0;
    const isBest = !isNew && cm > f.best;
    f.count++;
    if (cm > f.best) f.best = cm;
    this.data.total++;
    this.data.bag.push({ id, cm, mut });
    this.trimBag();
    this.store();
    return { isNew, isBest };
  }
  /** 가방이 넘치면 벌이가 가장 적은 물고기부터 놓아준다 */
  trimBag() { const b = this.data.bag; if (b.length > BAG_MAX) { b.sort(byRate); b.length = BAG_MAX; } }

  // ---------- 어항 ----------
  get cap() { return TANKS[this.data.tankLv].cap; }
  get rate() { return this.data.tank.reduce((a, f) => a + rateOf(f), 0); }
  /** 흐른 시간만큼 골드를 번다. 오래 비웠으면 { sec, gain } 을 돌려준다 */
  tick(now = Date.now()) {
    const d = this.data, sec = Math.max(0, (now - d.time) / 1000), away = sec > 60;
    d.time = now;
    const gain = this.rate * (away ? Math.min(sec, OFFLINE.maxSec) * OFFLINE.k : sec);
    d.coins += gain;
    if ((this.dirty += sec) > 5) this.store();
    return away && gain >= 1 ? { sec, gain } : null;
  }
  toTank(f) {
    const d = this.data, i = d.bag.indexOf(f);
    if (i < 0 || d.tank.length >= this.cap) return false;
    d.tank.push(...d.bag.splice(i, 1)); this.store(); return true;
  }
  toBag(f) {
    const d = this.data, i = d.tank.indexOf(f);
    if (i < 0 || d.bag.length >= BAG_MAX) return false;
    d.bag.push(...d.tank.splice(i, 1)); this.store(); return true;
  }
  /** 가방과 어항을 통틀어 많이 버는 순서로 어항을 채운다 */
  fillBest() {
    const d = this.data, all = [...d.tank, ...d.bag].sort(byRate);
    d.tank = all.slice(0, this.cap); d.bag = all.slice(this.cap); this.store();
  }
  pay(cost) { if (this.data.coins < cost) return false; this.data.coins -= cost; return true; }
  buyTank() {
    const n = TANKS[this.data.tankLv + 1];
    if (!n || !this.pay(n.cost)) return false;
    this.data.tankLv++; this.store(); return true;
  }
  buyRod(i) {
    if (i <= this.data.rod || !RODS[i] || !this.pay(RODS[i].cost)) return false;
    this.data.rod = i; this.store(); return true;
  }

  get(id) { return this.data.fish[id]; }
  get total() { return this.data.total; }
  get coins() { return Math.floor(this.data.coins); }
  get species() { return Object.keys(this.data.fish).length; }
}
export { rateOf, byRate };
