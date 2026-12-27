// 서버와 화면이 함께 쓰는 규칙 검사
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../shared/sim.js';
import { makeReel, stepReel, replay } from '../shared/reel.js';
import * as C from '../shared/school.js';
import * as P from '../shared/progress.js';
import { cleanChat, hasBad } from '../shared/chat.js';

test('태어나는 곳에 설 수 있고, 배는 물 위에 떠 있고, 배까지 걸어갈 수 있다', () => {
  assert.ok(S.canStand(S.ISLAND.spawn[0], S.ISLAND.spawn[1]));
  for (let i = 0; i < 5; i++) assert.ok(S.boatOk(i, S.MOOR.x, S.MOOR.z));
  const s = S.spawn(0); // 집 앞에서 부두 위로
  for (let n = 0; n < 60 * 20 && !S.nearBoat(s, S.moored(0)); n++) S.step(s, s.z > 0.4 && s.x > -21 ? 160 : 192, 55);
  assert.ok(S.nearBoat(s, S.moored(0)), JSON.stringify(s));
  s.boat = true; s.x = S.MOOR.x; s.z = S.MOOR.z;
  assert.ok(S.landing(s), '부두로 다시 내릴 수 있다');
});
test('걸어서 바다로 나갈 수 없다', () => {
  for (let a = 0; a < 256; a += 8) { const s = S.spawn(0); for (let n = 0; n < 1200; n++) S.step(s, a, 90); assert.ok(S.canStand(s.x, s.z)); }
});
test('배로 모든 섬에 가서 내릴 수 있고, 바다 밖으로는 못 나간다', () => {
  for (let to = 1; to < 5; to++) {
    const s = { ...S.spawn(0), ...S.moored(0), boat: true };
    let got = false, dodge = 0;
    const way = [[-60, 0]]; // 부두에서 바다로 나간 뒤 상대 섬 부두 쪽으로
    for (let n = 0; n < 60 * 90 && !got; n++) {
      const gx = s.x + S.ISLES[s.i][0], gz = s.z + S.ISLES[s.i][1];
      let tx = S.ISLES[to][0] - 40, tz = S.ISLES[to][1] + 4;
      if (way.length) { tx = S.ISLES[0][0] + way[0][0]; tz = S.ISLES[0][1] + way[0][1]; if (Math.hypot(tx - gx, tz - gz) < 6) way.shift(); }
      const a = Math.round((Math.atan2(tx - gx, tz - gz) / Math.PI) * 128) & 255;
      if (dodge > 0) dodge--; else if (n > 120 && s.v < 1) dodge = 150; // 바위에 걸리면 옆으로 돌아간다
      S.step(s, dodge > 60 ? a + 100 : dodge ? a + 50 : a, 90);
      got = s.i === to && !!S.landing(s);
    }
    assert.ok(got, `섬 ${to} ${JSON.stringify(s)}`);
  }
  const s = { ...S.spawn(0), ...S.moored(0), boat: true };
  for (let n = 0; n < 6000; n++) S.step(s, 192, 90);
  assert.ok(Math.hypot(s.x + S.ISLES[s.i][0], s.z + S.ISLES[s.i][1]) <= S.SEA_R + 0.01);
});
test('섬을 넘어가도 바다에서의 자리는 그대로다', () => {
  const s = { ...S.spawn(0), i: 0, x: 45, z: 35, h: 58, boat: true }; let px = 45 + S.ISLES[0][0], jumped = false;
  for (let n = 0; n < 600; n++) { const i = s.i; S.step(s, 58, 90); const gx = s.x + S.ISLES[s.i][0]; assert.ok(Math.abs(gx - px) < 0.4); px = gx; if (i !== s.i) jumped = true; }
  assert.ok(jumped);
});
test('줄감기: 같은 입력이면 다시 돌려도 결과가 같다', () => {
  for (let seed = 1; seed < 40; seed++) {
    const r = makeReel(seed, seed % 5, 1), tg = []; let press = false;
    while (!r.end) { const want = r.c > r.x + r.v * 0.2; if (want !== press) { press = want; tg.push(r.n); } stepReel(r, press); }
    const q = replay(seed, seed % 5, 1, tg);
    assert.deepEqual([q.end, q.n, q.g, q.x], [r.end, r.n, r.g, r.x]);
  }
});
test('줄감기: 아무것도 안 하거나 계속 누르고만 있으면 대부분 놓친다', () => {
  for (const tg of [[], [0]]) { let win = 0; for (let s = 0; s < 200; s++) win += replay(s * 77, 0, 1, tg).end > 0; assert.ok(win < 30, `${win}/200`); }
});
test('물고기 떼: 늘 물 안에 있고, 겨냥한 물고기가 문다', () => {
  for (const id of ['dock', 'beach']) {
    const sc = C.makeSchool(id, 0); C.extend(sc, 0);
    for (let T = 0; T < 40; T += 0.5) {
      const now = sc.fish.filter((f) => C.alive(f, T)); assert.ok(now.length >= 4, `${id} ${T} ${now.length}`);
      for (const f of now) { const p = C.fishPos(sc.spot, f, T); assert.ok(S.terrain(p.x, p.z) < -0.7); }
    }
    const f = sc.fish.find((q) => C.alive(q, 3)), p = C.fishPos(sc.spot, f, 3), c = C.planCast(sc, p.x, p.z, 3, f.k);
    assert.equal(c.f, f); assert.ok(c.bite > c.at && c.bite < 5);
    assert.ok(!C.castOk(sc, sc.spot.x, sc.spot.z) || id === 'dock'); assert.ok(!C.castOk(sc, NaN, 0));
  }
});
test('돈 규칙: 모자라면 못 사고, 어항은 정해진 수만큼만', () => {
  const d = P.newProgress(0);
  assert.equal(P.OPS.rod(d, 1), false); assert.equal(P.OPS.tank(d), false);
  for (let i = 0; i < 70; i++) P.record(d, 'goby', 10 + i / 10, -1, 1);
  assert.equal(d.bag.length, 60); assert.equal(d.coins, 70); assert.equal(d.fish.goby.count, 70);
  P.OPS.best(d); assert.equal(d.tank.length, 5); assert.equal(P.OPS.toTank(d, d.bag[0].n), false); assert.equal(P.OPS.toBag(d, 99999), false);
  assert.equal(new Set([...d.bag, ...d.tank].map((f) => f.n)).size, 60);
  const rate = P.tankRate(d); d.coins = 0; P.settle(d, 10000); assert.ok(Math.abs(d.coins - rate * 10) < 1e-6);
  d.coins = 0; P.settle(d, 10000 + 100 * 3600e3, true); assert.ok(Math.abs(d.coins - rate * 7200) < 1e-3);
  d.coins = 1e6; assert.equal(P.OPS.rod(d, 3), true); assert.equal(P.OPS.rod(d, 2), false); assert.equal(P.OPS.rod(d, 1.5), false); assert.equal(P.OPS.rod(d, '4'), false);
});
test('채팅 다듬기', () => {
  assert.equal(cleanChat('  안녕\n하세요  '), '안녕 하세요'); assert.equal(cleanChat('가'.repeat(300)).length, 100);
  assert.equal(cleanChat('시.발'), '***'); assert.equal(cleanChat('다시 발견했어'), '다시 발견했어'); assert.equal(cleanChat({}), ''); assert.ok(hasBad('FuCk')); assert.ok(!hasBad('바다곰'));
});
