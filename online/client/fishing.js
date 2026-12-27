// 온라인 낚시. 던지기·챔질·주사위 연출은 기존 낚시(web/src/fishing.js)를 그대로 쓰고,
// 어떤 물고기가 있는지, 언제 무는지, 잡았는지, 무엇을 받는지는 서버의 답을 따른다.
import * as THREE from 'three';
import { Fishing, framesFor, text, panel, VW, BITE_T } from '../../web/src/fishing.js';
import { FISH_BY_ID, RARITY, spriteAspect } from '../../web/src/fish.js';
import { TICK } from '../shared/sim.js';
import { CELL, makeReel, stepReel } from '../shared/reel.js';
import { alive, fishAt, NIBBLE } from '../shared/school.js';

const now = () => performance.now() / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class OnlineFishing extends Fishing {
  constructor(canvas, world, sfx, dice, send) { super(canvas, world, sfx, dice); this.net = send; }
  get T() { return now() - this.t0; }

  start(opts) {
    super.start(opts);
    this.defs = new Map(); this.ready = false; this.recs = []; this.reply = this.reel = this.result = null; this.waitGot = false; this.t0 = now(); this.until = 0;
    this.net({ t: 'fs', spot: opts.spot });
  }
  stop() { super.stop(); this.defs?.clear(); this.reel = null; }

  // ---------- 서버의 답 ----------
  onMsg(m) {
    if (this.phase === 'idle' || this.phase === 'done') return;
    if (m.t === 'fs') { this.t0 = now() - m.T; this.baits = m.baits; this.ready = true; this.addFish(m.fish); }
    else if (m.t === 'fm') this.addFish(m.fish);
    else if (m.t === 'fc') { if (m.no) { if (this.phase === 'cast' || this.phase === 'wait') { this.say('다시 던져 주세요', '#ffb0b0', 0.8); this.backToAim(); } } else this.reply = m; }
    else if (m.t === 'fh') this.reel = { r: makeReel(m.seed, this.lured ? this.lured.sp.rarity : 0, this.rod.reel), press: false, tg: [], acc: 0 };
    else if (m.t === 'got') { this.result = m; this.baits = m.baits; }
    else if (m.t === 'lost') { this.baits = m.baits; if (m.k !== undefined) this.defs.delete(m.k); if (['bite', 'reel', 'leap'].includes(this.phase)) this.slip(m.why === 'late' ? '앗, 놓쳤다…' : '앗, 도망갔다…'); }
    else if (m.t === 'fend') { if (!['summary', 'out'].includes(this.phase)) { this.say('낚시가 끝났어요', '#fff4dc', 1); this.toSummary(); } }
  }
  addFish(list) { for (const d of list) { this.defs.set(d.k, d); this.until = Math.max(this.until, d.t0); } this.asked = false; }

  // ---------- 물고기 ----------
  spawnFish() { return null; } // 화면이 마음대로 만들지 않는다
  makeFish(d) {
    const sp = FISH_BY_ID[d.id], f = { k: d.k, d, sp, cm: d.cm, lane: d.l, side: 0, dir: 1, ph: d.k * 1.7, scare: 0, y: d.y, size: (0.75 + Math.sqrt(d.cm) * 0.15) * (sp.art && sp.art.kind === 'seahorse' ? 0.6 : 1), asp: spriteAspect(sp) };
    f.frames = framesFor(sp);
    f.mat = new THREE.SpriteMaterial({ map: f.frames[0], alphaTest: 0.5, fog: false, opacity: 0.86 });
    f.sprite = new THREE.Sprite(f.mat); f.sprite.renderOrder = 3; this.group.add(f.sprite); this.placeFish(f);
    return f;
  }
  updateFish(dt) {
    const T = this.T, tint = this.world.lightTint || new THREE.Color(1, 1, 1);
    if (this.ready && !this.asked && this.until - T < 22 && !['summary', 'done'].includes(this.phase)) { this.asked = true; this.net({ t: 'fm' }); }
    for (const [k, d] of this.defs) {
      if (T > d.t1 + 1) { this.defs.delete(k); continue; }
      if (alive(d, T) && !this.fish.some((f) => f.k === k)) this.fish.push(this.makeFish(d));
    }
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i], sp = f.sp;
      if (f === this.lured) { this.moveLured(f, dt, tint); continue; }
      if (f === this.chosen && this.phase === 'cast') { this.placeFish(f); continue; }
      const gone = f.away > 0 || !this.defs.has(f.k);
      if (gone) { // 놓친 물고기는 깊은 곳으로 달아난다
        f.away = (f.away || 0) + dt; f.lane += dt * 7; f.y -= dt * 0.9; this.placeFish(f);
        if (f.away > 0.9) { this.group.remove(f.sprite); this.fish.splice(i, 1); }
        continue;
      }
      const q = fishAt(f.d, T); f.lane = q.lane; f.side = q.side; f.dir = q.dir;
      const k = clamp(Math.min(T - f.d.t0, f.d.t1 - T) / 0.7, 0, 1); // 깊은 곳에서 떠오르고 가라앉으며 나타나고 사라진다
      f.y = f.d.y - (1 - k) * 0.7;
      this.placeFish(f); f.sprite.scale.multiplyScalar(0.2 + 0.8 * k);
      f.sprite.position.y += Math.sin(this.t * 1.4 + f.ph) * (sp.move === 'dive' ? 0.25 : 0.06);
      f.mat.map = f.frames[(Math.floor((this.t + f.ph) * 5.5) & 3) + (f.dir > 0 ? 0 : 4)];
      const deep = clamp(-f.y - 0.4, 0, 1);
      f.mat.color.setRGB(1 - deep * 0.3, 1 - deep * 0.1, 1).multiply(tint).multiplyScalar(1.02);
      if (k <= 0 && T > f.d.t0 + 1) { this.group.remove(f.sprite); this.fish.splice(i, 1); }
    }
  }

  // ---------- 던지기 ----------
  cast() {
    if (!this.ready) return;
    super.cast();
    if (this.phase !== 'cast') return;
    this.reply = this.result = this.reel = null; this.lured = null; this.castAt = now();
    this.net({ t: 'fc', x: this.goal.x, z: this.goal.z, T: this.T, k: this.chosen ? this.chosen.k : -1 });
  }
  lure() {} // 누가 다가올지는 서버가 정한다
  updateWait(dt, cancel) {
    this.timer += dt;
    const b = this.world.bobber.position, r = this.reply, el = now() - this.castAt;
    b.y = 0.05 + Math.sin(this.t * 3) * 0.04;
    if (!r) { if (el > 8) { this.say('연결이 느려요. 다시 던져 주세요', '#ffb0b0', 1.2); this.backToAim(); } return; }
    if (r.k === null) {
      if ((cancel && this.timer > 0.3) || el > 6) { if (!cancel) this.say('허탕… 다시 던져요', '#c8dcec', 0.9); this.backToAim(); }
      return;
    }
    if (!this.lured) {
      if (el < r.at) return;
      let f = this.fish.find((q) => q.k === r.k);
      if (!f) { const d = this.defs.get(r.k); if (!d) return; f = this.makeFish(d); this.fish.push(f); }
      f.excite = 0.45; this.lured = f; this.sfx.nibble();
    }
    if (cancel && this.lured.gap > 0.6) this.say('쉿! 물 때까지 기다려요', '#fff4dc', 0.7);
    const left = r.bite - el;
    if (left < NIBBLE) { // 톡, 톡 건드리다가 덥석
      const n = NIBBLE - left;
      b.y -= Math.max(0, Math.sin(n * 14)) * 0.16;
      if (Math.floor(n * 4.4) > Math.floor((n - dt) * 4.4)) { this.sfx.nibble(); this.world.addRipple(b.x, b.z, 1.1); }
    }
    if (left > 0) return;
    this.phase = 'bite'; this.timer = 0;
    this.sfx.bite(); this.world.splash(b.x, b.z); this.world.shake = Math.max(this.world.shake, 0.45);
    this.spark(b, 16, [0xffffff, 0xffe27a, 0x9fe0ff], 4);
    const p = this.scr(b); this.fx.ring(p.x, p.y, '#ffe27a', 260, 0.45); this.fx.lines = 0.5;
  }
  updateBite(dt, action) {
    this.timer += dt;
    const b = this.world.bobber.position;
    b.y = -0.12 + Math.sin(this.t * 30) * 0.05;
    if (Math.random() < dt * 14) { this.spark(b, 2, [0xffffff, 0x9fe0ff], 2.6); this.world.addRipple(b.x, b.z, 1.4); }
    if (action) { this.hook(); this.net({ t: 'fh' }); return; }
    if (this.timer >= BITE_T) { this.baits--; this.net({ t: 'fl' }); this.slip('앗, 놓쳤다…'); }
  }
  /** 놓쳤다: 물고기는 달아나고 다시 던질 준비 */
  slip(why) {
    const f = this.lured || this.leapFish;
    if (this.leapSprite) { this.group.remove(this.leapSprite); this.leapSprite = null; } else if (this.lured) { this.defs.delete(f.k); f.away = 0.01; }
    this.lured = null; this.reel = null; this.waitGot = false; this.cur = null;
    this.sfx.fail(); this.say(why, '#ffb0b0', 1.2); this.backToAim();
  }

  // ---------- 줄감기: 돌아다니는 칸을 막대기로 따라간다 ----------
  updateReel(dt, action, holding) {
    this.timer += dt;
    this.timeScale = (this.stop01 -= dt) > 0 ? 0.03 : 1;
    const R = this.reel;
    if (this.timer < 0.35) return;
    this.setPose('reel');
    if (!R) { if (this.timer > 8) this.slip('연결이 느려서 놓쳤어요'); return; }
    if (R.done) return;
    const r = R.r;
    R.acc = Math.min(R.acc + dt, 0.25);
    while (R.acc >= TICK && !r.end) {
      R.acc -= TICK;
      if (holding !== R.press) { R.press = holding; R.tg.push(r.n); }
      stepReel(r, R.press);
    }
    this.pull = r.g; this.pump = Math.max(0, (this.pump || 0) - dt * 6);
    if ((this.clk = (this.clk || 0) - dt) <= 0 && r.on) { this.clk = 0.09; this.sfx.reel(); }
    // 물고기는 좌우로 버티며, 게이지가 찰수록 끌려온다
    const { fw, right } = this.world.seaAxes(), sp = this.world.fishingSpot.pos, b = this.world.bobber.position;
    const near = new THREE.Vector3(sp.x, 0, sp.z).addScaledVector(fw, Math.max(4.2, this.laneBase - 0.4));
    const want = this.hookAt.clone().lerp(near, clamp((r.g - 0.2) / 0.8, 0, 1)).addScaledVector(right, (r.c - 0.5) * 5);
    b.x += (want.x - b.x) * Math.min(1, dt * 6); b.z += (want.z - b.z) * Math.min(1, dt * 6); b.y = -0.05 + Math.sin(this.t * 22) * 0.06;
    if (Math.random() < dt * 22) this.spark(b, 2, [0xffffff, 0xcdf2ff, 0x7fd0f0], 3.2);
    if (Math.random() < dt * 5) this.world.addRipple(b.x, b.z, 1.5);
    this.world.shake = Math.max(this.world.shake, 0.1 + r.g * 0.14);
    if (!r.end) return;
    R.done = true; this.net({ t: 'fr', p: R.tg });
    if (r.end > 0) { this.defs.delete(this.lured.k); this.startLeap(); } else this.slip('앗, 도망갔다…');
    if (r.end < 0) this.baits--;
  }
  updateLeap(dt) {
    if (!this.waitGot) return super.updateLeap(dt);
    this.timer += dt;
    if (this.result) { this.waitGot = false; this.startDice(); } else if (this.timer > 12) this.slip('연결이 끊겨서 놓쳤어요');
  }
  // 주사위 눈과 보상은 서버가 정한 그대로
  startDice() {
    const m = this.result, c = this.cur;
    if (!m) { this.waitGot = true; return; }
    this.result = null;
    Object.assign(c, { dice: m.dice, luck: m.luck, mut: m.mut, coins: m.coins, cm: m.cm, odds: m.odds, landed: 0, shown: 1, logOdds: Math.log10(m.odds), tier: -1, tierT: 0 });
    c.rev = Math.min(5.2, Math.max(2.0, 1.2 + 0.56 * c.logOdds));
    this.recs.push({ isNew: m.isNew, isBest: m.isBest });
    this.dice3d.roll(c.dice); this.phase = 'dice'; this.timer = 0;
  }
  toSummary() { super.toSummary(); this.net({ t: 'fe' }); }

  drawFishing() {
    if (this.phase !== 'reel') return super.drawFishing();
    if (this.timer < 0.35 || !this.reel) return;
    const c = this.ctx, r = this.reel.r, W = 1000, H = 78, x0 = VW / 2 - W / 2, y = 770, warn = r.g < 0.2, col = r.on ? '#9fe870' : '#ff8a5a';
    this.fx.edge(c, r.on ? '#9fe870' : '#ff5f4a', r.on ? 0.15 + r.g * 0.5 : 0.35);
    text(c, r.on ? '좋아요! 그대로 따라가요' : '칸을 따라가요!', VW / 2, y - 84, 44, r.on ? '#e8ffd0' : '#ffd0b0', 'center', true);
    panel(c, x0 - 12, y - H / 2 - 12, W + 24, H + 24);
    c.fillStyle = '#1b3a55'; c.fillRect(x0, y - H / 2, W, H);
    c.fillStyle = 'rgba(255,255,255,.06)'; for (let i = 1; i < 20; i++) c.fillRect(x0 + (i * W) / 20, y - H / 2, 3, H);
    // 내 막대기
    const sx = Math.round(x0 + (r.x - r.w / 2) * W), sw = Math.round(r.w * W);
    c.fillStyle = '#2a1608'; c.fillRect(sx - 4, y - H / 2 - 4, sw + 8, H + 8);
    c.fillStyle = col; c.fillRect(sx, y - H / 2, sw, H); c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(sx, y - H / 2, sw, 10); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(sx, y + H / 2 - 10, sw, 10);
    // 돌아다니는 칸
    const cw = Math.round(CELL * W), cx = Math.round(x0 + r.c * W - cw / 2), rc = RARITY[this.lured ? this.lured.sp.rarity : 0].color;
    c.fillStyle = '#2a1608'; c.fillRect(cx - 5, y - H / 2 + 5, cw + 10, H - 10); c.fillStyle = '#ffffff'; c.fillRect(cx, y - H / 2 + 10, cw, H - 20); c.fillStyle = rc; c.fillRect(cx + 5, y - H / 2 + 15, cw - 10, H - 30);
    text(c, '🐟', cx + cw / 2, y, 33, '#fff', 'center');
    // 아래 게이지
    const gy = y + 92, gw = Math.round((W * r.g) / 12) * 12;
    panel(c, x0 - 10, gy - 22, W + 20, 44);
    c.fillStyle = '#2a1608'; c.fillRect(x0, gy - 14, W, 28);
    c.fillStyle = warn ? (Math.floor(this.t * 8) % 2 ? '#ff5040' : '#ff9f80') : r.g > 0.75 ? '#ffd23f' : '#5fd3ff'; c.fillRect(x0, gy - 14, gw, 28); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x0, gy - 14, gw, 6);
    text(c, this.touchMode ? '누르고 있으면 → 오른쪽 · 떼면 ← 왼쪽' : '클릭 / SPACE 를 누르고 있으면 → 오른쪽 · 떼면 ← 왼쪽', VW / 2, gy + 56, 22, '#fff4dc', 'center', true);
  }
}
