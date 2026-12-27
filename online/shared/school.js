// 낚시터의 물고기 떼. 서버가 어떤 물고기가 언제 어디서 헤엄칠지 정해서 보내고, 화면은 그대로 그린다.
import { ISLAND, terrain } from './sim.js';
import { FISH_BY_ID, pickSpecies } from '../../web/src/fish.js';

export const LURE_R = 2.6, BITE_T = 1.3, SWIM = 3.4, NIBBLE = 0.75;
const LANES = [0, 3, 6, 9], SIDE = 15, CROWD = 9;
const rand = (a, b) => a + Math.random() * (b - a);
const r2 = (v) => Math.round(v * 100) / 100;

export const spotOf = (id) => ISLAND.spots.find((s) => s.id === id);
/** 바다 쪽(fw)과 오른쪽(right) 방향 */
export const axes = (sp) => ({ fx: sp.face[0], fz: sp.face[1], rx: -sp.face[1], rz: sp.face[0] });
export function toLocal(sp, lane, side) { const a = axes(sp); return { x: sp.x + a.fx * lane + a.rx * side, z: sp.z + a.fz * lane + a.rz * side }; }
export function laneBase(sp) {
  for (let d = 3; d < 25; d += 0.5) { const p = toLocal(sp, d, 0); if (terrain(p.x, p.z) < -1.4) return Math.max(5, d + 0.5); }
  return 5;
}
/** 시각 T(초)에 물고기가 있는 곳: 두 끝 사이를 왔다 갔다 한다 */
export function fishAt(f, T) {
  const sp = FISH_BY_ID[f.id], L = f.b - f.a;
  let t = T - f.t0;
  if (sp.move === 'hop') t += 0.17 * Math.sin(t * 5.236);
  let u = (f.s - f.a) * f.d + f.v * t; // 접었다 펴는 삼각파
  if (f.d < 0) u += 2 * L;
  u = ((u % (2 * L)) + 2 * L) % (2 * L);
  return { lane: f.l, side: u < L ? f.a + u : f.b - (u - L), dir: u < L ? 1 : -1 };
}
export const fishPos = (spot, f, T) => { const q = fishAt(f, T); return toLocal(spot, q.lane, q.side); };

function spawnFish(spot, base, k, t0, rare, first) {
  for (let tries = 0; tries < 12; tries++) {
    const sp = pickSpecies(spot.id, rare), want = rand(sp.depth[0], sp.depth[1]);
    const l = base + LANES[Math.max(0, Math.min(3, Math.floor(want * 4)))] + rand(-0.8, 0.8), y = -0.35 - want * 0.5;
    const wet = (s) => { const p = toLocal(spot, l, s); return terrain(p.x, p.z) < y - 0.5; };
    if (!wet(0)) continue;
    let a = 0, b = 0;
    while (a > -SIDE && wet(a - 0.5)) a -= 0.5;
    while (b < SIDE && wet(b + 0.5)) b += 0.5;
    if (b - a < 4) continue;
    if (sp.move === 'zigzag') { const c = rand(a, b); a = Math.max(a, c - 4); b = Math.min(b, c + 4); if (b - a < 3) continue; }
    const v = (0.9 + sp.speed / 70 + sp.rarity * 0.25) * rand(0.85, 1.15);
    return { k, id: sp.id, cm: Math.round(rand(sp.len[0], sp.len[1]) * 10) / 10, l: r2(l), y: r2(y), a, b, s: r2(rand(a, b)), d: Math.random() < 0.5 ? 1 : -1, v: r2(v), t0: r2(t0), t1: r2(t0 + (first ? rand(6, 20) : rand(10, 22))) };
  }
  return null;
}
/** 낚시 한 판의 물고기 떼 */
export function makeSchool(spotId, rare) {
  const spot = spotOf(spotId);
  return { spot, rare, base: laneBase(spot), next: 1, until: 0, fish: [], ends: Array(CROWD).fill(0) };
}
/** T+45초까지의 물고기를 미리 정해 새로 생긴 것만 돌려준다 */
export function extend(sc, T) {
  const out = [], to = T + 45;
  sc.fish = sc.fish.filter((f) => f.t1 > T - 5);
  sc.ends.forEach((e, i) => {
    while (e < to) {
      const f = spawnFish(sc.spot, sc.base, sc.next++, e, sc.rare, e === 0);
      if (!f) { e += 2; continue; }
      out.push(f); e = f.t1 + rand(0.2, 1.4);
    }
    sc.ends[i] = e;
  });
  sc.fish.push(...out); sc.until = to;
  return out;
}
export const alive = (f, T) => T >= f.t0 && T <= f.t1;
/** 찌 자리에서 가장 가까운 물고기 */
export function nearestFish(sc, x, z, T, r) {
  let best = null, bd = r;
  for (const f of sc.fish) {
    if (!alive(f, T)) continue;
    const p = fishPos(sc.spot, f, T), d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = f; }
  }
  return best && { f: best, d: bd };
}
/** 던진 결과를 정한다. at: 물고기가 다가오기 시작할 때, bite: 물 때 (던진 뒤 초). 아무도 안 오면 null */
export function planCast(sc, x, z, T, k) {
  const fly = 0.3 + 0.45 + Math.hypot(x - sc.spot.x, z - sc.spot.z) * 0.028;
  const go = (f, d, at) => ({ f, at: r2(at), bite: r2(at + 0.45 + Math.max(0, d - 0.35) / SWIM + NIBBLE + rand(0.1, 0.9)) });
  const c = sc.fish.find((f) => f.k === k && alive(f, T));
  if (c) { const p = fishPos(sc.spot, c, T), d = Math.hypot(p.x - x, p.z - z); if (d < LURE_R + 0.7) return go(c, d, fly); }
  for (let t = fly; t < fly + 5; t += 0.1) { const n = nearestFish(sc, x, z, T + t, LURE_R * 0.8); if (n) return go(n.f, n.d, t); }
  return null;
}
export const castOk = (sc, x, z) => Number.isFinite(x) && Number.isFinite(z) && Math.hypot(x - sc.spot.x, z - sc.spot.z) < 31 && terrain(x, z) < -0.65;
