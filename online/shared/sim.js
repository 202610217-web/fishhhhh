// 걷기와 배 움직임. 서버와 화면이 똑같은 계산을 한다: 화면은 '어느 쪽으로 몇 칸'만 보내고, 서버가 같은 식으로 다시 움직여 본다.
// 기기마다 결과가 달라지지 않도록 sin/cos 대신 미리 반올림한 표와 + - * / 만 쓴다.
import I from './island.json' with { type: 'json' };
export { I as ISLAND };

export const TICK = 1 / 60;
export const SLOTS = 5;
/** 섬 5개의 자리 (바다 가운데가 0,0) */
export const ISLES = [[0, -105], [100, -32], [62, 85], [-62, 85], [-100, -32]];
export const SEA_R = 185;
const N = 110, SIZE = 100, STEP = SIZE / N, R = N + 1, PR = 0.4;
export const DIR = 256;
const SIN = Array.from({ length: DIR }, (_, k) => Math.round(Math.sin((k / DIR) * Math.PI * 2) * 1e4) / 1e4);
export const dirX = (a) => SIN[a & 255];
export const dirZ = (a) => SIN[(a + 64) & 255];
const sq = (x, z) => x * x + z * z;

export function terrain(x, z) {
  const fx = (x + SIZE / 2) / STEP, fz = (z + SIZE / 2) / STEP;
  if (!(fx >= 0 && fz >= 0 && fx < N && fz < N)) return -6;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j, h = I.hf;
  return (h[j * R + i] * (1 - u) * (1 - w) + h[j * R + i + 1] * u * (1 - w) + h[(j + 1) * R + i] * (1 - u) * w + h[(j + 1) * R + i + 1] * u * w) / 100;
}
const D = I.dock, H = I.hut, SM = [-7.5, 7];
export const onDock = (x, z) => x > D[0] && x < D[3] && z > D[2] && z < D[5];

// ---------- 집 안 (방 가운데가 0,0) ----------
const RW = 6, RD = 4.5, TZ = -3.7, TD = 1.3;
const BLOCKS = [[-6, 1.0, -4, 4.5], [2.85, 1.95, 5.5, 3.4], [-5.9, -4.3, -5, -3.4], [5, -4.3, 5.9, -3.4]];
export const tankW = (lv) => 3.6 + (lv / 6) * 5;
function roomOk(x, z, lv) {
  if (x > RW - PR || x < PR - RW || z > RD - PR || z < PR - RD) return false;
  const W = tankW(lv) / 2 + 0.2 + PR;
  if (z < TZ + TD / 2 + 0.2 + PR && x < W && x > -W) return false;
  return !BLOCKS.some(([a, b, c, d]) => x > a - PR && x < c + PR && z > b - PR && z < d + PR);
}
export function canStand(x, z) {
  if (x > SM[0] - 2.9 - PR && x < SM[0] + 2.9 + PR && z > SM[1] - 2.3 - PR && z < SM[1] + 2.3 + PR) return false;
  if (!onDock(x, z) && terrain(x, z) < -0.45) return false;
  if (sq(x, z) > 48 * 48) return false;
  for (const [cx, cz, r] of I.circles) if (sq(x - cx, z - cz) < (r + PR) * (r + PR)) return false;
  return !(x > H[0] - PR && x < H[3] + PR && z > H[2] - PR && z < H[5] + PR);
}
const FAR = I.circles.filter(([x, z]) => sq(x, z) > 45 * 45); // 섬에서 떨어진 바위는 옆 섬 쪽에서 가도 부딪친다
/** 배가 떠 있을 수 있는 곳 (i 번 섬 기준 좌표) */
export function boatOk(i, x, z) {
  if (terrain(x, z) > -0.7) return false;
  if (x > D[0] - 1.1 && x < D[3] + 1.1 && z > D[2] - 1.1 && z < D[5] + 1.1) return false;
  if (sq(x + ISLES[i][0], z + ISLES[i][1]) > SEA_R * SEA_R) return false;
  for (const [cx, cz, r] of I.circles) if (sq(x - cx, z - cz) < (r + 1) * (r + 1)) return false;
  for (let j = 0; j < SLOTS; j++) if (j !== i) for (const [cx, cz, r] of FAR) {
    if (sq(x + ISLES[i][0] - ISLES[j][0] - cx, z + ISLES[i][1] - ISLES[j][1] - cz) < (r + 1) * (r + 1)) return false;
  }
  return true;
}

export const DOOR = I.places[0];
export const MOOR = { x: -29, z: 3.3, h: 192 };   // 내 섬 부두 옆 배 자리 (바다 쪽을 본다)
/** 상태: i 섬 번호, x z 그 섬 기준 좌표, a 보는 쪽(0~255), boat 배를 탔나, inn 집 안인가, lv 그 집 어항 단계 */
export const spawn = (slot) => ({ i: slot, x: I.spawn[0], z: I.spawn[1], a: 192, v: 0, h: 0, boat: false, inn: false, lv: 0 });
export const moored = (slot) => ({ i: slot, x: MOOR.x, z: MOOR.z, h: MOOR.h });

/** 한 칸(1/60초) 움직인다. a: 방향 0~255, sp: 속도 (0.1m/s 단위, 0~90) */
export function step(s, a, sp) {
  if (s.boat) return stepBoat(s, a, sp);
  if (!sp) return;
  s.a = a;
  const d = sp * 0.1 * TICK, dx = dirX(a) * d, dz = dirZ(a) * d;
  const ok = s.inn ? (x, z) => roomOk(x, z, s.lv) : canStand;
  const stuck = !ok(s.x, s.z); // 어항이 커지며 끼었을 때는 빠져나올 수 있게
  if (stuck || ok(s.x + dx, s.z)) s.x += dx;
  if (stuck || ok(s.x, s.z + dz)) s.z += dz;
}
const BOAT_V = 15;
function stepBoat(s, a, sp) {
  if (sp) {
    const diff = ((a - s.h + 640) % 256) - 128, t = diff > 1.3 ? 1.3 : diff < -1.3 ? -1.3 : diff;
    s.h = (s.h + t + 256) % 256;
  }
  s.v += ((sp / 90) * BOAT_V - s.v) * (sp ? 0.02 : 0.03);
  if (s.v < 0.02) { s.v = 0; return; }
  s.a = Math.round(s.h) & 255;
  const d = s.v * TICK, dx = dirX(s.a) * d, dz = dirZ(s.a) * d;
  let hit = 0;
  if (boatOk(s.i, s.x + dx, s.z)) s.x += dx; else hit++;
  if (boatOk(s.i, s.x, s.z + dz)) s.z += dz; else hit++;
  if (hit) s.v *= hit > 1 ? 0.6 : 0.97;
  // 가장 가까운 섬을 기준으로 좌표를 바꾼다
  const gx = s.x + ISLES[s.i][0], gz = s.z + ISLES[s.i][1], here = sq(s.x, s.z);
  for (let j = 0; j < SLOTS; j++) {
    if (j === s.i || sq(gx - ISLES[j][0], gz - ISLES[j][1]) > here - 400) continue;
    s.x += ISLES[s.i][0] - ISLES[j][0]; s.z += ISLES[s.i][1] - ISLES[j][1]; s.i = j;
    break;
  }
}
/** 배에서 내릴 자리. 없으면 null */
export function landing(s) {
  for (let r = 0.5; r <= 5; r += 0.5) for (let k = 0; k < 32; k++) {
    const x = s.x + dirX(k * 8) * r, z = s.z + dirZ(k * 8) * r;
    if (canStand(x, z)) return { x, z };
  }
  return null;
}
export const near = (s, x, z, r) => sq(s.x - x, s.z - z) < r * r;
export const nearBoat = (s, b, r = 3.6) => !s.boat && !s.inn && s.i === b.i && near(s, b.x, b.z, r);
export const nearDoor = (s, r = 1.9) => !s.boat && !s.inn && near(s, DOOR.x, DOOR.z, r);
export const nearExit = (s) => s.inn && s.x < 1.5 && s.x > -1.5 && s.z > 2.7;
export const enter = (s, lv) => { s.inn = true; s.lv = lv; s.x = 0; s.z = 2.6; s.a = 128; };
export const leave = (s) => { s.inn = false; s.x = DOOR.x - 0.2; s.z = DOOR.z; s.a = 192; };
