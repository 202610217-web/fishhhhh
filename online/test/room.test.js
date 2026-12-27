// 방: 여러 명이 실제로 웹소켓에 접속해 본다
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, join_, sleep } from '../test-lib/server.js';
import * as Sim from '../shared/sim.js';
import { makeReel, stepReel } from '../shared/reel.js';
import { alive, fishPos, spotOf } from '../shared/school.js';
import { FISH_BY_ID } from '../../web/src/fish.js';

let S; const U = {}, PW = 'blue-fish-77!';
before(async () => { S = await startServer(); await Promise.all(['곰하나', '곰둘', '곰셋', '곰넷', '곰다섯', '곰여섯'].map(async (n) => { U[n] = (await S.post('signup', { name: n, password: PW })).cookie; })); });
after(() => S?.stop());
const newRoom = async (n) => (await S.post('rooms', {}, { cookie: U[n] })).body.code;
const enter = async (n, room) => { const c = join_(S, U[n], room); c.me = await c.hi; return c; };
/** 화면처럼 스스로 움직여 보고 입력만 보낸다 */
function walker(c) {
  const w = { s: structuredClone(c.me.s), e: c.me.e, go(a, sp, n) { for (let i = 0; i < n; i++) Sim.step(w.s, a, sp); c.send({ t: 'm', e: w.e, s: [[a, sp, n]], i: w.s.i, x: w.s.x, z: w.s.z }); } };
  return w;
}

test('로그인하지 않았거나, 없는 방이거나, 다른 사이트면 못 들어간다', { timeout: 45e3 }, async () => {
  assert.equal((await S.post('rooms', {})).status, 401);
  const code = await newRoom('곰하나'); assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal((await join_(S, '', code).closed).code, 4001);
  assert.equal((await join_(S, U['곰하나'], 'ZZZZZZ').closed).code, 4004);
  assert.equal((await join_(S, U['곰하나'], '../../x').closed).code, 4004);
  const bad = join_(S, U['곰하나'], code, 'https://evil.example'); await bad.closed; assert.equal(bad.all.length, 0, '아무것도 받지 못한다');
});
test('다섯 명까지 들어오고, 모두 자기 섬에서 태어난다. 여섯째는 못 들어온다', { timeout: 45e3 }, async () => {
  const code = await newRoom('곰하나'), cs = [];
  for (const n of ['곰하나', '곰둘', '곰셋', '곰넷', '곰다섯']) cs.push(await enter(n, code.toLowerCase()));
  assert.deepEqual(cs.map((c) => c.me.id), [0, 1, 2, 3, 4]);
  for (const c of cs) { assert.equal(c.me.s.i, c.me.id); assert.equal(c.me.s.x, Sim.ISLAND.spawn[0]); }
  assert.equal(cs[4].me.room.ps.length, 5);
  const six = join_(S, U['곰여섯'], code); assert.equal((await six.closed).code, 4003);
  // 한 명이 나가면 들어올 수 있고, 다시 온 사람은 원래 섬을 받는다
  const gone = cs[0].wait('room', (m) => m.room.ps.length === 4); cs[2].bye(); await gone;
  const back = await enter('곰셋', code); assert.equal(back.me.id, 2);
  back.bye(); await sleep(300);
  const c6 = await enter('곰여섯', code); assert.equal(c6.me.id, 2, '주인이 나간 섬을 이어받는다');
  for (const c of [...cs, c6]) c.bye();
});
test('움직이면 친구에게 보이고, 너무 빨리 움직이면 서버가 되돌린다', { timeout: 45e3 }, async () => {
  const code = await newRoom('곰하나'), a = await enter('곰하나', code), b = await enter('곰둘', code), w = walker(a);
  const mv = b.wait('mv'); w.go(192, 55, 30); const m = await mv;
  assert.equal(m.id, 0); assert.ok(Math.abs(m.x - w.s.x) < 0.02 && Math.abs(m.z - w.s.z) < 0.02);
  assert.ok(m.x < Sim.ISLAND.spawn[0] - 1);
  const fix = a.wait('pos', (q) => q.why === 'fix'); for (let i = 0; i < 6; i++) w.go(0, 90, 200); // 순식간에 20초어치
  const f = await fix; assert.ok(f.e > w.e); assert.ok(Math.hypot(f.s.x - m.x, f.s.z - m.z) < 47);
  // 위치를 거짓으로 말해도 소용없다
  w.s = f.s; w.e = f.e; await sleep(200);
  const last = a.all.filter((q) => q.t === 'pos').at(-1); w.e = last.e; const fx2 = a.wait('pos'); a.send({ t: 'm', e: w.e, s: [[0, 0, 1]], i: 0, x: 10, z: 10 }); const f2 = await fx2;
  assert.ok(Math.abs(f2.s.x - last.s.x) < 0.01);
  a.bye(); b.bye();
});
test('배를 타고 친구 섬에 내리고, 집에 들어가 구경할 수 있다. 친구 섬에서는 낚시할 수 없다', { timeout: 45e3 }, async () => {
  const code = await newRoom('곰하나'), a = await enter('곰하나', code), b = await enter('곰둘', code), w = walker(a);
  const cmd = async (t) => { const r = a.wait('pos', (m) => m.why === t); a.send({ t }); const m = await r; w.s = m.s; w.e = m.e; return m; };
  assert.equal((await cmd('board')).s.boat, false, '배에서 멀면 못 탄다');
  for (let n = 0; n < 40 && !Sim.nearBoat(w.s, Sim.moored(0)); n++) { w.go(w.s.z > 0.4 && w.s.x > -21 ? 160 : 192, 90, 6); await sleep(100); }
  assert.equal((await cmd('board')).s.boat, true);
  // 섬 1 로: 바다로 나간 뒤 상대 부두 쪽
  let out = true, dodge = 0;
  for (let n = 0; n < 400 && !(w.s.i === 1 && Sim.landing(w.s)); n++) {
    const gx = w.s.x + Sim.ISLES[w.s.i][0], gz = w.s.z + Sim.ISLES[w.s.i][1], T = out ? [-45, -58] : [Sim.ISLES[1][0] - 40, Sim.ISLES[1][1] + 4];
    if (out && Math.hypot(T[0] - gx, T[1] - gz) < 8) out = false;
    if (dodge > 0) dodge--; else if (n > 20 && w.s.v < 1) dodge = 14;
    w.go((Math.round((Math.atan2(T[0] - gx, T[1] - gz) / Math.PI) * 128) + (dodge ? 60 : 0)) & 255, 90, 12); await sleep(60);
    if (a.all.some((m) => m.why === 'fix')) { const f = a.all.filter((m) => m.why === 'fix').at(-1); if (f.e > w.e) { w.s = f.s; w.e = f.e; } }
  }
  assert.equal(w.s.i, 1, JSON.stringify(w.s));
  const l = await cmd('land'); assert.equal(l.s.boat, false); assert.ok(Sim.canStand(l.s.x, l.s.z));
  const end = a.wait('fend'); a.send({ t: 'fs', spot: 'dock' }); await end;
  const h = await cmd('home'); assert.equal(h.s.i, 0); assert.deepEqual(h.s.x, Sim.ISLAND.spawn[0]);
  for (let n = 0; n < 12 && !Sim.nearDoor(w.s); n++) { w.go(0, 55, 6); await sleep(100); }
  const inn = await cmd('in'); assert.equal(inn.s.inn, true); assert.equal(inn.house.i, 0); assert.deepEqual(inn.house.tank, []);
  assert.equal((await cmd('out')).s.inn, true, '문 앞으로 가야 나갈 수 있다');
  a.bye(); b.bye();
});
test('채팅: 나쁜 말은 가리고, 너무 빨리 쓰면 막는다', { timeout: 45e3 }, async () => {
  const code = await newRoom('곰하나'), a = await enter('곰하나', code), b = await enter('곰둘', code);
  const g = b.wait('chat'); a.send({ t: 'chat', m: ' <b>안녕</b> 씨발 ' }); assert.deepEqual(await g, { t: 'chat', id: 0, name: '곰하나', m: '<b>안녕</b> **' });
  for (let i = 0; i < 8; i++) a.send({ t: 'chat', m: 'x' + i });
  await a.wait('sys', (m) => /너무 빨리/.test(m.m)); await sleep(200);
  assert.equal(b.all.filter((m) => m.t === 'chat').length, 5);
  a.send('{이상한 것'); a.send('{"t":"constructor"}'); a.send('{"t":"m","e":1,"s":[["a",null,-5]]}'); a.send('null'); a.send('ping'); await sleep(200);
  assert.ok(a.pong); assert.equal(a.code, undefined); a.bye(); b.bye();
});
test('같은 계정으로 다른 방에 들어가면 앞의 접속은 끊긴다', { timeout: 45e3 }, async () => {
  const r1 = await newRoom('곰하나'), r2 = await newRoom('곰하나'), a = await enter('곰하나', r1), b = await enter('곰하나', r2);
  assert.equal((await a.closed).code, 4009); const c = await enter('곰하나', r2); assert.equal((await b.closed).code, 4009); assert.equal(c.code, undefined); c.bye();
});

/** 부두에서 한 마리 잡는다 (사람처럼 진짜 시간을 들여 줄을 감는다) */
async function catchOne(c, { cheat = false } = {}) {
  const spot = spotOf('dock'), t0 = performance.now(), T = () => (performance.now() - t0) / 1000, fs = c.wait('fs');
  c.send({ t: 'fs', spot: 'dock' }); const sc = await fs;
  await sleep(700);
  const pick = sc.fish.filter((f) => alive(f, T()) && alive(f, T() + 1) && Math.hypot(...Object.values(fishPos(spot, f, T())).map((v, i) => v - [spot.x, spot.z][i])) < 28).sort((x, y) => FISH_BY_ID[x.id].rarity - FISH_BY_ID[y.id].rarity)[0], p = fishPos(spot, pick, T());
  const fc = c.wait('fc'); c.send({ t: 'fc', x: p.x, z: p.z, T: T(), k: pick.k }); const r = await fc; assert.equal(r.k, pick.k);
  await sleep(r.bite * 1000 + 150);
  const fh = c.wait('fh'); c.send({ t: 'fh' }); const { seed } = await fh, at = performance.now();
  const q = makeReel(seed, FISH_BY_ID[pick.id].rarity, 1), tg = []; let press = false;
  while (!q.end) { const want = q.c > q.x + q.v * 0.25; if (want !== press) { press = want; tg.push(q.n); } stepReel(q, press); }
  assert.equal(q.end, 1);
  if (!cheat) await sleep(Math.max(0, (q.n / 60) * 1000 - (performance.now() - at)));
  const res = Promise.race([c.wait('got'), c.wait('lost')]); c.send({ t: 'fr', p: tg }); return { res: await res, pick };
}
test('낚시: 서버가 결과와 보상을 정하고 저장한다. 다시 접속해도 남아 있다', { timeout: 45e3 }, async () => {
  const code = await newRoom('곰넷'), c = await enter('곰넷', code), w = walker(c);
  for (let n = 0; n < 40 && !Sim.near(w.s, spotOf('dock').x, spotOf('dock').z, 3); n++) { w.go(w.s.z > 0.4 && w.s.x > -21 ? 160 : 192, 90, 6); await sleep(100); }
  assert.equal((await catchOne(c, { cheat: true })).res.t, 'lost', '시간을 건너뛰면 인정하지 않는다'); c.send({ t: 'fe' }); await sleep(1600);
  const { res, pick } = await catchOne(c);
  assert.equal(res.t, 'got'); assert.equal(res.id, pick.id); assert.equal(res.isNew, true); assert.equal(res.dice.length, 4); assert.equal(res.luck, res.dice.reduce((a, b) => a * b, 1));
  assert.equal(res.me.coins, res.coins); assert.equal(res.me.bag.length, 1); assert.equal(res.baits, 5);
  c.send({ t: 'fr', p: [] }); c.send({ t: 'fh' }); c.send({ t: 'fe' });
  const me = c.wait('me'); c.send({ t: 'op', o: 'toTank', v: res.me.bag[0].n }); const s = await me; assert.equal(s.no, 0); assert.equal(s.me.tank.length, 1);
  const no = c.wait('me'); c.send({ t: 'op', o: 'rod', v: 5 }); assert.equal((await no).no, 1);
  c.bye(); await sleep(400);
  const d = await enter('곰넷', await newRoom('곰넷')); assert.equal(d.me.me.tank.length, 1); assert.equal(d.me.me.fish[pick.id].count, 1); assert.ok(d.me.me.coins >= res.coins); d.bye();
});
test('구매: 서버가 골드를 확인하고, 친구에게 새 낚싯대가 보인다. 자리를 비운 동안 번 골드도 준다', { timeout: 45e3 }, async () => {
  const code = await newRoom('곰다섯'), first = await enter('곰다섯', code); first.bye(); await sleep(400);
  const uid = S.sql("SELECT id FROM users WHERE name = '곰다섯'")[0].id;
  const data = { ...first.me.me, coins: 1000, tank: [{ n: 900, id: 'golden', cm: 80, mut: 1 }], time: Date.now() - 3600e3, next: 901 };
  S.sql(`UPDATE islands SET data = '${JSON.stringify(data)}' WHERE user_id = ${uid}`);
  const c = await enter('곰다섯', code), b = await enter('곰둘', code); assert.ok(c.me.away > 10000, String(c.me.away));
  const at = b.wait('at', (m) => m.p.rod === 1), me = c.wait('me'); c.send({ t: 'op', o: 'rod', v: 1 }); const r = await me; assert.equal(r.me.rod, 1); assert.ok(r.me.coins < c.me.me.coins - 400); await at;
  // 저장할 권리를 잃은 연결은 아무것도 바꿀 수 없다
  S.sql(`UPDATE islands SET conn = 'x' WHERE user_id = ${uid}`); c.send({ t: 'op', o: 'tank' }); assert.equal((await c.closed).code, 4009);
  assert.equal(JSON.parse(S.sql(`SELECT data FROM islands WHERE user_id = ${uid}`)[0].data).tankLv, 0); b.bye();
});
