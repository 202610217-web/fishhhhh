// 방 하나 = Durable Object 하나. 최대 5명이 웹소켓으로 들어온다.
// 움직임, 물고기, 낚시 성공, 보상은 모두 여기서 정한다. 화면이 보내는 것은 입력뿐이다.
import { DurableObject } from 'cloudflare:workers';
import * as Sim from '../shared/sim.js';
import { MAX_REEL, replay } from '../shared/reel.js';
import { castOk, extend, makeSchool, planCast, spotOf } from '../shared/school.js';
import { newProgress, OPS, record, settle } from '../shared/progress.js';
import { cleanChat } from '../shared/chat.js';
import { coinsFor, FISH, FISH_BY_ID, MUTATIONS, RARITY, rollDice, rollMutation } from '../../web/src/fish.js';
import { RODS } from '../../web/src/economy.js';

const EMPTY_ROOM = 24 * 3600e3;     // 아무도 없는 방은 하루 뒤 지운다
const DEAD = 80e3;                  // 이만큼 소식이 없으면 끊긴 것으로 본다 (화면은 20초마다 신호를 보낸다)
const SAVE_EVERY = 120e3;
const cm = (v) => Math.round(v * 100) / 100;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ps = new Map(); // 웹소켓 → 플레이어
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.info = (await ctx.storage.get('room')) || null;
      // 잠들었다 깨어난 경우: 연결에 적어 둔 정보로 되살린다 (data 는 필요할 때 D1 에서 다시 읽는다)
      for (const ws of ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a) this.ps.set(ws, this.revive(ws, a)); }
    });
  }
  revive(ws, a) { return { ws, ...a, data: null, saved: Date.now(), fishing: null, q: Promise.resolve(), budget: 300, at: Date.now(), msgs: 60, msgAt: Date.now(), chats: [], bad: 0 }; }
  keep(p) { p.ws.serializeAttachment({ uid: p.uid, name: p.name, slot: p.slot, conn: p.conn, s: p.s, b: p.b, e: p.e, rod: p.rod, act: p.act }); }
  store() { return this.ctx.storage.put('room', this.info); }

  // ---------- Worker 가 부르는 것 ----------
  async create(code) {
    if (this.info) return false;
    this.info = { code, slots: Array(Sim.SLOTS).fill(null) };
    await this.store(); await this.ctx.storage.setAlarm(Date.now() + EMPTY_ROOM);
    return true;
  }
  /** 같은 계정이 다른 방에 들어갔을 때: 저장하고 내보낸다 */
  async kick(uid) { for (const p of [...this.ps.values()]) if (p.uid === uid) await this.drop(p, 4009, '다른 곳에서 접속했어요.'); }

  async fetch(req) {
    const uid = +req.headers.get('x-uid'), name = decodeURIComponent(req.headers.get('x-name')), code = req.headers.get('x-room');
    const [client, ws] = Object.values(new WebSocketPair());
    const no = (c, why) => { ws.accept(); ws.send(JSON.stringify({ t: 'bye', c, why })); ws.close(c, why); return new Response(null, { status: 101, webSocket: client }); };
    if (!this.info) return no(4004, '그런 방이 없어요. 코드를 다시 확인해 주세요.');
    for (const p of [...this.ps.values()]) if (p.uid === uid || this.silent(p)) await this.drop(p, 4009, '다른 곳에서 접속했어요.');
    if (this.pick(uid) < 0) return no(4003, '방이 꽉 찼어요. 최대 5명까지 들어올 수 있어요.');
    // 이 연결이 저장할 권리를 가져온다. 전에 있던 방에서는 먼저 저장하고 나온다
    const now = Date.now(), conn = crypto.randomUUID(), db = this.env.DB;
    const prev = await db.prepare('SELECT room FROM islands WHERE user_id = ?').bind(uid).first();
    if (prev && prev.room && prev.room !== code) await this.env.ROOM.get(this.env.ROOM.idFromName(prev.room)).kick(uid).catch((e) => console.error('kick', e.message));
    const row = await db.prepare('INSERT INTO islands (user_id, data, conn, room, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (user_id) DO UPDATE SET conn = ?3, room = ?4 RETURNING data')
      .bind(uid, JSON.stringify(newProgress(now)), conn, code, now).first();
    const data = JSON.parse(row.data), sec = (now - data.time) / 1000, gain = settle(data, now, sec > 60);
    // 여기부터는 기다림 없이 한 번에: 자리를 정하고 들어온다
    for (const p of [...this.ps.values()]) if (p.uid === uid) this.remove(p, 4009, '다른 곳에서 접속했어요.');
    const slot = this.pick(uid);
    if (slot < 0) return no(4003, '방이 꽉 찼어요. 최대 5명까지 들어올 수 있어요.');
    this.ctx.acceptWebSocket(ws);
    this.info.slots[slot] = { uid, name };
    const p = this.revive(ws, { uid, name, slot, conn, s: Sim.spawn(slot), b: Sim.moored(slot), e: 1, rod: data.rod, act: null });
    p.data = data; this.ps.set(ws, p); this.keep(p);
    await this.store();
    this.send(p, { t: 'hi', id: slot, code, now, me: data, away: sec > 60 && gain >= 1 ? Math.floor(gain) : 0, room: this.view(), s: p.s, e: p.e });
    this.cast({ t: 'room', room: this.view() }, p);
    this.cast({ t: 'sys', m: `${name} 님이 들어왔어요.` }, p);
    return new Response(null, { status: 101, webSocket: client });
  }
  /** 앉을 자리: 원래 내 섬 → 빈 섬 → 주인이 나간 섬. 꽉 찼으면 -1 */
  pick(uid) {
    const s = this.info.slots, on = new Set([...this.ps.values()].map((p) => p.slot));
    const mine = s.findIndex((o, i) => o && o.uid === uid && !on.has(i));
    if (mine >= 0) return mine;
    const free = s.findIndex((o, i) => !o && !on.has(i));
    return free >= 0 ? free : s.findIndex((_, i) => !on.has(i));
  }
  silent(p) { const t = this.ctx.getWebSocketAutoResponseTimestamp(p.ws); return Date.now() - Math.max(p.at, t ? t.getTime() : 0) > DEAD; }

  // ---------- 보내기 ----------
  send(p, m) { try { p.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { /* 이미 끊긴 연결 */ } }
  cast(m, except) { const s = JSON.stringify(m); for (const p of this.ps.values()) if (p !== except) this.send(p, s); }
  pub(p) { const { s } = p; return { id: p.slot, i: s.i, x: cm(s.x), z: cm(s.z), a: s.a, b: s.boat ? 1 : 0, n: s.inn ? 1 : 0, v: 0, rod: p.rod, act: p.act, boat: { i: p.b.i, x: cm(p.b.x), z: cm(p.b.z), h: Math.round(p.b.h) } }; }
  view() { const on = [...this.ps.values()]; return { slots: this.info.slots.map((o, i) => o && { name: o.name, on: on.some((p) => p.slot === i) }), ps: on.map((p) => this.pub(p)) }; }
  /** 서버가 정한 내 자리를 알려 준다 */
  place(p, why, extra = {}) { p.e++; this.keep(p); this.send(p, { t: 'pos', why, e: p.e, s: p.s, b: p.b, ...extra }); this.cast({ t: 'at', p: this.pub(p) }, p); }
  act(p, act) { p.act = act; this.keep(p); this.cast({ t: 'act', id: p.slot, act }, p); }

  // ---------- 저장 ----------
  async load(p) {
    if (p.data) return true;
    const r = await this.env.DB.prepare('SELECT data FROM islands WHERE user_id = ? AND conn = ?').bind(p.uid, p.conn).first();
    if (!r) { this.remove(p, 4009, '다른 곳에서 접속했어요.'); return false; }
    p.data = JSON.parse(r.data); return true;
  }
  async write(p, data) {
    const r = await this.env.DB.prepare('UPDATE islands SET data = ?, updated_at = ? WHERE user_id = ? AND conn = ?').bind(JSON.stringify(data), Date.now(), p.uid, p.conn).run();
    if (!r.meta.changes) { this.remove(p, 4009, '다른 곳에서 접속했어요.'); return false; }
    p.data = data; p.saved = Date.now(); return true;
  }
  /** 복사본을 고친 뒤 저장까지 되면 바꾼다. 저장이 안 되면 아무 일도 없었던 것이 된다 */
  async change(p, fn) {
    if (!(await this.load(p))) return null;
    const d = structuredClone(p.data); settle(d, Date.now());
    const r = fn(d);
    if (r === false) return false;
    return (await this.write(p, d)) ? r : null;
  }
  async drop(p, code, why) {
    if (!this.ps.has(p.ws)) return;
    const t = this.ctx.getWebSocketAutoResponseTimestamp(p.ws), seen = Math.max(p.at, t ? t.getTime() : 0);
    try { if (await this.load(p)) { const d = structuredClone(p.data); settle(d, Math.min(Date.now(), seen + 30e3)); await this.write(p, d); } } catch (e) { console.error('save', e.message); }
    this.remove(p, code, why);
  }
  remove(p, code, why) {
    if (!this.ps.delete(p.ws)) return;
    p.fishing = null; this.awake();
    this.send(p, { t: 'bye', c: code, why }); // 닫힘 알림은 늦게 갈 수 있어서 먼저 말해 준다
    try { p.ws.close(code, why); } catch { /* 이미 닫힘 */ }
    this.cast({ t: 'room', room: this.view() });
    this.cast({ t: 'sys', m: `${p.name} 님이 나갔어요.` });
    if (!this.ps.size) this.ctx.storage.setAlarm(Date.now() + EMPTY_ROOM);
  }
  async alarm() {
    if (this.ps.size) return; // 마지막 사람이 나갈 때 다시 맞춘다
    this.info = null; await this.ctx.storage.deleteAll();
  }
  /** 낚시하는 사람이 있는 동안은 물고기 떼를 기억하도록 깨어 있는다 (3분 동안 아무것도 안 하면 끝낸다) */
  awake() {
    const any = [...this.ps.values()].some((p) => p.fishing);
    if (any && !this.timer) this.timer = setInterval(() => {
      for (const p of this.ps.values()) if (p.fishing && Date.now() - p.at > 180e3) { p.fishing = null; this.act(p, null); this.send(p, { t: 'fend' }); }
      this.awake();
    }, 5000);
    if (!any && this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  // ---------- 받기 ----------
  webSocketMessage(ws, raw) {
    const p = this.ps.get(ws);
    if (!p) return;
    const now = Date.now();
    p.msgs = Math.min(60, p.msgs + ((now - p.msgAt) / 1000) * 25); p.msgAt = now;
    if (typeof raw !== 'string' || raw.length > 8000 || p.msgs < 1) { if (++p.bad > 200) { p.q = p.q.then(() => this.drop(p, 4008, '메시지를 너무 많이 보냈어요.')); } return; }
    p.msgs--;
    let m; try { m = JSON.parse(raw); } catch { return; }
    const f = m && typeof m.t === 'string' && Object.hasOwn(ON, m.t) ? ON[m.t] : null;
    if (!f) return;
    // 한 사람의 메시지는 온 순서대로 하나씩 처리한다
    p.q = p.q.then(async () => {
      if (!this.ps.has(ws)) return;
      p.budget = Math.min(300, p.budget + ((now - p.at) / 1000) * 63); p.at = now; // 흐른 시간만큼만 움직일 수 있다
      await f.call(this, p, m, now);
      if (now - p.saved > SAVE_EVERY) { p.saved = now; await this.change(p, () => true); }
    }).catch((e) => { console.error(e.stack || String(e)); this.send(p, { t: 'err', m: '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.', me: p.data }); });
    return p.q;
  }
  async webSocketClose(ws) { const p = this.ps.get(ws); if (p) { await p.q; await this.drop(p, 1000, ''); } }
  async webSocketError(ws) { return this.webSocketClose(ws); }

  // ---------- 낚시 ----------
  endFishing(p) { if (!p.fishing) return; p.fishing = null; this.act(p, null); this.awake(); }
  lose(p, why) {
    const f = p.fishing;
    if (f.fish) f.sc.fish = f.sc.fish.filter((q) => q !== f.fish);
    f.phase = 'aim'; f.baits--;
    this.act(p, { p: 'ready' }); this.send(p, { t: 'lost', why, k: f.fish && f.fish.k, baits: f.baits });
  }
  async caught(p) {
    const f = p.fishing, fish = f.fish, sp = FISH_BY_ID[fish.id], rod = RODS[p.rod], dice = rollDice();
    const luck = dice.reduce((a, b) => a * b, 1) * rod.luck, mut = rollMutation(luck), coins = coinsFor(sp, fish.cm, mut);
    const size = mut >= 0 && MUTATIONS[mut].scale ? Math.round(fish.cm * MUTATIONS[mut].scale * 10) / 10 : fish.cm;
    const pool = FISH.filter((q) => q.spots.includes(f.sc.spot.id)).reduce((a, q) => a + RARITY[q.rarity].weight, 0);
    f.sc.fish = f.sc.fish.filter((q) => q !== fish); f.phase = 'aim'; f.baits--;
    const rec = await this.change(p, (d) => record(d, fish.id, size, mut, coins));
    if (!rec) return;
    this.send(p, { t: 'got', k: fish.k, id: fish.id, cm: size, dice, luck, mut, coins, odds: (pool / RARITY[sp.rarity].weight) * (mut >= 0 ? MUTATIONS[mut].odds : 1), ...rec, baits: f.baits, me: p.data });
    this.act(p, { p: 'cheer' });
    if (sp.rarity >= 2 || mut >= 0) this.cast({ t: 'sys', hot: 1, m: `${p.name} 님이 ${mut >= 0 ? MUTATIONS[mut].name + ' ' : ''}${sp.name} ${size.toFixed(1)}cm 를 잡았어요!` }, p);
  }
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const sec = (f, now) => (now - f.t0) / 1000;

/** 화면에서 오는 입력들 */
const ON = {
  // 움직임: [방향 0~255, 속도 0~90, 칸 수] 들. 서버가 같은 식으로 다시 움직인다
  m(p, m) {
    if (m.e !== p.e || !Array.isArray(m.s) || m.s.length > 60) return;
    if (p.fishing) this.endFishing(p);
    let cut = false, v = 0;
    for (const q of m.s) {
      if (!Array.isArray(q)) return;
      const [a, sp, n] = q;
      if (![a, sp, n].every(Number.isInteger) || a < 0 || a > 255 || sp < 0 || sp > 90 || n < 1 || n > 300) return;
      const k = Math.min(n, Math.floor(p.budget)); cut ||= k < n; p.budget -= k;
      for (let i = 0; i < k; i++) Sim.step(p.s, a, sp);
      v = sp;
    }
    if (p.s.boat) Object.assign(p.b, { i: p.s.i, x: p.s.x, z: p.s.z, h: p.s.h });
    this.keep(p);
    if (cut || m.i !== p.s.i || !num(m.x) || !num(m.z) || Math.abs(m.x - p.s.x) + Math.abs(m.z - p.s.z) > 0.1) return this.place(p, 'fix');
    this.cast({ t: 'mv', id: p.slot, i: p.s.i, x: cm(p.s.x), z: cm(p.s.z), a: p.s.a, v: p.s.boat ? Math.round(p.s.v * 6) : v }, p);
  },
  board(p) {
    if (!p.fishing && Sim.nearBoat(p.s, p.b, 4)) Object.assign(p.s, { boat: true, x: p.b.x, z: p.b.z, h: p.b.h, a: Math.round(p.b.h) & 255, v: 0 });
    this.place(p, 'board');
  },
  land(p) {
    const at = p.s.boat && Sim.landing(p.s);
    if (at) { p.b = { i: p.s.i, x: p.s.x, z: p.s.z, h: p.s.h }; Object.assign(p.s, { boat: false, v: 0, ...at }); }
    this.place(p, 'land');
  },
  async in(p) {
    if (p.fishing || !Sim.nearDoor(p.s, 2.3)) return this.place(p, 'in');
    const i = p.s.i, own = this.info.slots[i], host = own && [...this.ps.values()].find((q) => q.slot === i);
    let d = null;
    if (host) { if (await this.load(host)) d = host.data; } // 집은 구경할 수 있지만 만질 수는 없다
    else if (own) { const r = await this.env.DB.prepare('SELECT data FROM islands WHERE user_id = ?').bind(own.uid).first(); d = r && JSON.parse(r.data); }
    Sim.enter(p.s, d ? d.tankLv : 0);
    this.place(p, 'in', { house: { i, lv: d ? d.tankLv : 0, tank: d ? d.tank : [] } });
  },
  out(p) { if (Sim.nearExit(p.s)) Sim.leave(p.s); this.place(p, 'out'); },
  home(p) { this.endFishing(p); p.s = Sim.spawn(p.slot); p.b = Sim.moored(p.slot); this.place(p, 'home'); },

  chat(p, m, now) {
    const text = cleanChat(m.m);
    if (!text) return;
    p.chats = p.chats.filter((t) => now - t < 10e3);
    if (p.chats.length >= 5) return this.send(p, { t: 'sys', m: '너무 빨리 쓰고 있어요. 조금만 쉬었다 해요.' });
    p.chats.push(now);
    this.cast({ t: 'chat', id: p.slot, name: p.name, m: text });
  },

  // 어항·대장간
  async op(p, m) {
    if (typeof m.o !== 'string' || !Object.hasOwn(OPS, m.o)) return;
    if (p.s.i !== p.slot || p.s.boat) return this.send(p, { t: 'me', me: p.data }); // 내 섬에서만
    const ok = await this.change(p, (d) => OPS[m.o](d, m.v));
    if (ok === null) return;
    const d = p.data;
    if (m.o === 'tank' && p.s.inn) p.s.lv = d.tankLv;
    this.send(p, { t: 'me', me: d, no: ok === false ? 1 : 0 });
    if (m.o === 'rod' && ok) { p.rod = d.rod; this.keep(p); this.cast({ t: 'at', p: this.pub(p) }, p); }
    if (ok && m.o !== 'rod') for (const q of this.ps.values()) if (q !== p && q.s.inn && q.s.i === p.slot) { q.s.lv = d.tankLv; this.send(q, { t: 'house', house: { i: p.slot, lv: d.tankLv, tank: d.tank } }); }
  },

  // 낚시: 시작 → 던지기 → 챔질 → 줄감기 → 결과
  fs(p, m, now) {
    const spot = spotOf(m.spot);
    if (!spot || p.s.i !== p.slot || p.s.boat || p.s.inn || !Sim.near(p.s, spot.x, spot.z, 3.6) || now - (p.fsAt || 0) < 1500) return this.send(p, { t: 'fend' });
    p.fsAt = now; p.s.x = spot.x; p.s.z = spot.z; p.s.a = spot.face[0] < 0 ? 192 : 0;
    const rod = RODS[p.rod], sc = makeSchool(spot.id, rod.rare);
    p.fishing = { sc, t0: now, phase: 'aim', baits: rod.baits }; this.awake();
    this.send(p, { t: 'fs', T: 0, baits: rod.baits, fish: extend(sc, 0) });
    this.cast({ t: 'at', p: this.pub(p) }, p); this.act(p, { p: 'ready' });
  },
  fm(p, m, now) { const f = p.fishing; if (f && f.sc.until - sec(f, now) < 25) this.send(p, { t: 'fm', fish: extend(f.sc, sec(f, now)) }); },
  fc(p, m, now) {
    const f = p.fishing;
    if (!f) return this.send(p, { t: 'fend' });
    if (f.phase === 'bite') this.lose(p, 'late');       // 챔질 신호가 오지 않은 채 다시 던졌다
    if (f.phase !== 'aim' || f.baits <= 0 || !castOk(f.sc, m.x, m.z)) return this.send(p, { t: 'fc', no: 1 });
    const T = num(m.T) ? Math.max(sec(f, now) - 1.5, Math.min(sec(f, now) + 0.3, m.T)) : sec(f, now), c = planCast(f.sc, m.x, m.z, T, m.k);
    if (c) { f.phase = 'bite'; f.fish = c.f; f.biteAt = now + c.bite * 1000; }
    this.send(p, c ? { t: 'fc', k: c.f.k, at: c.at, bite: c.bite } : { t: 'fc', k: null });
    this.act(p, { p: 'wait', x: cm(m.x), z: cm(m.z) });
  },
  fh(p, m, now) { // 챔질: 입질한 뒤 1.3초 안 (인터넷 지연만큼 조금 봐준다)
    const f = p.fishing;
    if (!f || f.phase !== 'bite') return;
    if (now < f.biteAt - 250 || now > f.biteAt + 1300 + 1500) return this.lose(p, 'late');
    f.phase = 'reel'; f.seed = crypto.getRandomValues(new Int32Array(1))[0]; f.reelAt = now;
    this.send(p, { t: 'fh', seed: f.seed });
    this.act(p, { p: 'reel', x: p.act.x, z: p.act.z });
  },
  fl(p) { const f = p.fishing; if (f && f.phase === 'bite') this.lose(p, 'late'); },
  async fr(p, m, now) { // 줄감기: 누르고 뗀 때만 받아서 처음부터 다시 돌려 본다
    const f = p.fishing;
    if (!f || f.phase !== 'reel') return;
    const tg = m.p;
    if (!Array.isArray(tg) || tg.length > 1500 || !tg.every((v, i) => Number.isInteger(v) && v >= 0 && v <= MAX_REEL && (!i || v > tg[i - 1]))) return this.lose(p, 'bad');
    const r = replay(f.seed, FISH_BY_ID[f.fish.id].rarity, RODS[p.rod].reel, tg);
    if (r.end < 0) return this.lose(p, 'escape');
    if (r.n / 60 > (now - f.reelAt) / 1000 + 1) return this.lose(p, 'bad'); // 실제 흐른 시간보다 빨리 끝낼 수 없다
    await this.caught(p);
  },
  fe(p) { this.endFishing(p); },
};
