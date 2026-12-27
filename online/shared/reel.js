// 줄감기 미니게임: 바 위를 돌아다니는 작은 칸을 막대기로 따라간다.
// 누르면 막대기가 오른쪽으로, 떼면 왼쪽으로 간다. 칸 위에 있으면 게이지가 차고, 벗어나면 준다. 다 차면 잡고, 바닥나면 놓친다.
// 서버는 같은 씨앗(seed)과 '언제 누르고 뗐는지'로 처음부터 다시 돌려 보고 결과를 정한다.
import { TICK } from './sim.js';
export const MAX_REEL = 60 * 60; // 1분
const SPEED = [0.25, 0.31, 0.38, 0.45, 0.51], REST = [60, 54, 48, 42, 38], DROP = [0.1, 0.11, 0.12, 0.13, 0.14], FILL = [0.26, 0.24, 0.22, 0.2, 0.185];
export const CELL = 0.06;

function rnd(r) { // mulberry32: 정수 계산만 써서 어디서나 같다
  r.s = (r.s + 0x6d2b79f5) | 0;
  let t = Math.imul(r.s ^ (r.s >>> 15), 1 | r.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const stickWidth = (reel) => 0.2 + 0.055 * reel; // 좋은 낚싯대일수록 막대기가 길다
export const makeReel = (seed, rar, reel) => ({ s: seed | 0, rar, w: stickWidth(reel), k: 0.85 + 0.15 * reel, n: 0, x: 0.5, v: 0, c: 0.5, cv: 0, to: 0.5, rest: 40, g: 0.35, on: true, end: 0 });

/** 한 칸(1/60초). end: 1 잡음, -1 놓침 */
export function stepReel(r, press) {
  if (r.end) return;
  r.n++;
  // 막대기
  r.v = (r.v + (press ? 2.5 : -2.5) * TICK) * 0.982;
  r.x += r.v * TICK;
  const h = r.w / 2;
  if (r.x < h) { r.x = h; r.v = r.v < -0.12 ? -r.v * 0.35 : 0; }
  if (r.x > 1 - h) { r.x = 1 - h; r.v = r.v > 0.12 ? -r.v * 0.35 : 0; }
  // 돌아다니는 칸
  const sp = SPEED[r.rar], d = r.to - r.c, ad = d < 0 ? -d : d;
  if (--r.rest <= 0) {
    r.rest = Math.floor(REST[r.rar] * (0.6 + rnd(r) * 1.4));
    const m = CELL / 2 + 0.02, hop = 0.12 + rnd(r) * 0.42;
    r.to = rnd(r) < 0.5 ? r.c - hop : r.c + hop;
    if (r.to < m) r.to = r.c + hop; if (r.to > 1 - m) r.to = r.c - hop;
    r.to = r.to < m ? m : r.to > 1 - m ? 1 - m : r.to;
  }
  const want = ad < 0.004 ? 0 : (d < 0 ? -1 : 1) * (ad < 0.12 ? sp * (0.25 + (ad / 0.12) * 0.75) : sp);
  r.cv += (want - r.cv) * 0.12;
  r.c += r.cv * TICK;
  // 게이지
  const off = r.c - r.x; r.on = (off < 0 ? -off : off) <= h;
  if (r.on) r.g += FILL[r.rar] * r.k * TICK; else if (r.n > 60) r.g -= DROP[r.rar] * TICK;
  if (r.g >= 1) { r.g = 1; r.end = 1; } else if (r.g <= 0 || r.n >= MAX_REEL) { r.g = r.g < 0 ? 0 : r.g; r.end = -1; }
}
/** 누르고 뗀 때(칸 번호, 처음은 뗀 상태)로 처음부터 다시 돌린다 */
export function replay(seed, rar, reel, toggles) {
  const r = makeReel(seed, rar, reel);
  let k = 0, press = false;
  while (!r.end) {
    while (k < toggles.length && toggles[k] <= r.n) { press = !press; k++; }
    stepReel(r, press);
  }
  return r;
}
