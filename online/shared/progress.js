// 골드, 가방, 어항, 도감, 낚싯대 규칙. 서버가 이 규칙으로 정하고, 화면은 같은 규칙으로 미리 보여 주기만 한다.
import { FISH_BY_ID } from '../../web/src/fish.js';
import { fishRate, TANKS, RODS, BAG_MAX, OFFLINE } from '../../web/src/economy.js';

export const rateOf = (f) => fishRate(FISH_BY_ID[f.id], f.cm, f.mut);
export const byRate = (a, b) => rateOf(b) - rateOf(a);
export const tankRate = (d) => d.tank.reduce((a, f) => a + rateOf(f), 0);
export const capOf = (d) => TANKS[d.tankLv].cap;
export const newProgress = (now) => ({ fish: {}, total: 0, coins: 0, bag: [], tank: [], tankLv: 0, rod: 0, time: now, next: 1 });

/** 지난번 계산 뒤로 흐른 시간만큼 어항 수입을 더한다. away: 접속하지 않은 동안 (최대 4시간, 절반만) */
export function settle(d, now, away = false) {
  const sec = Math.max(0, (now - d.time) / 1000), gain = tankRate(d) * (away ? Math.min(sec, OFFLINE.maxSec) * OFFLINE.k : sec);
  d.coins += gain; d.time = Math.max(d.time, now);
  return gain;
}
export function record(d, id, cm, mut, coins) {
  const f = (d.fish[id] ||= { count: 0, best: 0, mut: -1 }), isNew = f.count === 0, isBest = !isNew && cm > f.best;
  f.count++; f.best = Math.max(f.best, cm); f.mut = Math.max(f.mut, mut);
  d.coins += coins; d.total++;
  d.bag.push({ n: d.next++, id, cm, mut });
  if (d.bag.length > BAG_MAX) { d.bag.sort(byRate); d.bag.length = BAG_MAX; } // 넘치면 벌이가 가장 적은 물고기부터 놓아준다
  return { isNew, isBest };
}
const move = (from, to, max, n) => { const i = from.findIndex((f) => f.n === n); if (i < 0 || to.length >= max) return false; to.push(...from.splice(i, 1)); return true; };
const pay = (d, cost) => { if (d.coins < cost) return false; d.coins -= cost; return true; };
/** 화면에서 할 수 있는 일들. 안 되면 false */
export const OPS = {
  toTank: (d, n) => move(d.bag, d.tank, capOf(d), n),
  toBag: (d, n) => move(d.tank, d.bag, BAG_MAX, n),
  best: (d) => { const all = [...d.tank, ...d.bag].sort(byRate), c = capOf(d); d.tank = all.slice(0, c); d.bag = all.slice(c); return true; },
  tank: (d) => { const n = TANKS[d.tankLv + 1]; if (!n || !pay(d, n.cost)) return false; d.tankLv++; return true; },
  rod: (d, i) => { if (!Number.isInteger(i) || i <= d.rod || !RODS[i] || !pay(d, RODS[i].cost)) return false; d.rod = i; return true; },
};
