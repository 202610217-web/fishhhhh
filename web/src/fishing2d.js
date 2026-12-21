// 2D 작살 사냥 모드: 블렌더에서 렌더한 물속 단면 레이어 3장 위에서 하는 사냥 미니게임.
// 흐름: intro("물고기를 쏘세요!") → aim(조준경으로 조준) → shot(작살 비행) → hit(폭발)
//       → dice(행운 주사위 4개) → reveal(확률 카운트 + 변이 공개) → aim … 작살을 다 쓰면 summary
import { pickSpecies, drawFish, RARITY, FISH, MUTATIONS, rollDice, rollMutation, coinsFor, mutatedLook, spriteAspect, fitLen } from './fish.js';
import bg0 from '../../art/export/fishing2d_layer0_background.png';
import bg1 from '../../art/export/fishing2d_layer1_midground.png';
import bg2 from '../../art/export/fishing2d_layer2_foreground.png';

export const W = 1920, H = 1080;
const SURF = 266;                 // 수면 y
const DECK = 178;                 // 부두 윗면 y
const DEPTH_TOP = SURF + 30, DEPTH_BOT = 950;
const AIM_MIN_X = 520, AIM_MAX_X = W - 20;
const FLOOR = [[0, 560], [540, 900], [700, 975], [1000, 990], [1200, 905], [1400, 935], [1600, 945], [1920, 960]];
const LANES = [0.12, 0.36, 0.6, 0.84];  // 물고기가 다니는 수심 줄
const AMMO = 6;                   // 한 번 잠수에 작살 수
const RELOAD = 0.5;
const HARPOON_SPEED = 2400;       // px/s
const SCOPE_R = 150, SCOPE_ZOOM = 1.8;
const MAX_FISH = 9;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const depthToY = (d) => DEPTH_TOP + d * (DEPTH_BOT - DEPTH_TOP);
const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
export function floorY(x) {
  for (let i = 1; i < FLOOR.length; i++) {
    const [x1, y1] = FLOOR[i];
    if (x <= x1) {
      const [x0, y0] = FLOOR[i - 1];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return FLOOR[FLOOR.length - 1][1];
}
const img = (src) => Object.assign(new Image(), { src });
// 도트 스타일: 물속 장면은 1/PX 해상도로 그린 뒤 색을 줄이고 계단식으로 확대한다
const PX = 4, LW = W / PX, LH = H / PX;
const snap = (v) => Math.round(v / PX) * PX;
function quantize(ctx) {
  const im = ctx.getImageData(0, 0, LW, LH), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.min(255, Math.round(d[i] / 20) * 20);
    d[i + 1] = Math.min(255, Math.round(d[i + 1] / 20) * 20);
    d[i + 2] = Math.min(255, Math.round(d[i + 2] / 20) * 20);
  }
  ctx.putImageData(im, 0, 0);
}
/** 이 장소에서 이 어종이 나올 확률의 역수 (N분의 1) */
function speciesOdds(spot, sp) {
  const pool = FISH.filter((f) => f.spots.includes(spot));
  const total = pool.reduce((a, f) => a + RARITY[f.rarity].weight, 0);
  return total / RARITY[sp.rarity].weight;
}

export class Fishing2D {
  constructor(canvas, sfx) {
    this.cv = canvas;
    canvas.width = W;
    canvas.height = H;
    this.main = this.ctx = canvas.getContext('2d');
    this.lo = Object.assign(document.createElement('canvas'), { width: LW, height: LH });
    this.lctx = this.lo.getContext('2d', { willReadFrequently: true });
    this.sfx = sfx;
    this.layers = [img(bg0), img(bg1), img(bg2)];
    this.t = 0;
    this.phase = 'idle';
    this.bubbles = [];
    this.motes = Array.from({ length: 50 }, () => ({ x: rand(0, W), y: rand(SURF + 10, H), r: rand(2.5, 4), s: rand(4, 14) }));
  }

  /** opts: { spot, spotName, onEnd({ ok, catches:[{sp, cm, mut, coins}], coins }) } */
  start(opts) {
    Object.assign(this, opts);
    this.phase = 'intro';
    this.timer = 0;
    this.ammo = AMMO;
    this.reload = 0;
    this.aimPos = { x: 1250, y: depthToY(0.4) };
    this.mouseActive = false;
    this.fish = Array.from({ length: 7 }, () => this.spawnFish(true));
    this.spawnT = 1;
    this.harpoon = null;
    this.parts = [];
    this.waves = [];
    this.shake = 0;
    this.flash = 0;
    this.recoil = 0;
    this.catches = [];
    this.coins = 0;
    this.cur = null;       // 지금 주사위/공개 중인 포획물
    this.msg = null;
    this.ended = false;
    this.sfx.splash();
  }

  spawnFish(initial) {
    const sp = pickSpecies(this.spot, 0);
    const cm = rand(sp.len[0], sp.len[1]);
    const L = clamp(36 + Math.sqrt(cm) * 15, 60, 300) * (sp.art && sp.art.kind === 'seahorse' ? 0.6 : 1);
    const asp = spriteAspect(sp);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const x = initial ? rand(600, W - 100) : dir > 0 ? -L : W + L;
    // 어종 수심 범위와 가장 가까운 줄에서 헤엄친다
    const want = rand(sp.depth[0], sp.depth[1]);
    const lane = LANES.reduce((b, l) => (Math.abs(l - want) < Math.abs(b - want) ? l : b), LANES[0]);
    const y = depthToY(lane) + rand(-20, 20);
    const speed = (70 + sp.speed * 1.1 + sp.rarity * 25) * rand(0.85, 1.15);
    return { sp, cm, L, asp, x, y, baseY: y, dir, speed, ph: rand(0, 7), timer: rand(1, 3), scare: 0 };
  }

  say(text, color = '#fff', dur = 1.4) { this.msg = { text, color, t: 0, dur }; }

  // ======================= UPDATE =======================
  /** mouse: { x, y, s, tap } (2D 좌표). tap = 터치 탭 위치 */
  update(dt, input, mouse) {
    this.t += dt;
    const t = this.t;
    if (this.msg && (this.msg.t += dt) > this.msg.dur) this.msg = null;
    const keyAct = input.wasPressed('Space', 'Enter');
    const click = input.mouse.clicked;
    const tap = mouse && mouse.tap;
    const action = keyAct || click || !!tap;

    // 배경 입자
    for (const m of this.motes) { m.x -= m.s * dt; if (m.x < -5) m.x = W + 5; }
    if (Math.random() < dt * 3) this.bubbles.push({ x: rand(0, W), y: H + 10, r: rand(4, 8), v: rand(40, 90) });
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.y -= b.v * dt; b.x += Math.sin(t * 3 + b.r) * 0.3;
      if (b.y < SURF + 4) this.bubbles.splice(i, 1);
    }
    for (let i = this.waves.length - 1; i >= 0; i--) if ((this.waves[i].t += dt) > 1.2) this.waves.splice(i, 1);
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.vx *= 1 - dt * 2;
      if ((p.life -= dt) <= 0) this.parts.splice(i, 1);
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.flash = Math.max(0, this.flash - dt * 3);
    this.recoil = Math.max(0, this.recoil - dt * 4);
    this.reload = Math.max(0, this.reload - dt);

    this.updateFish(dt);
    if (['intro', 'aim', 'shot'].includes(this.phase)) this.updateAim(dt, input, mouse);

    switch (this.phase) {
      case 'intro':
        if ((this.timer += dt) > 1.3) { this.phase = 'aim'; }
        break;
      case 'aim':
        if (input.wasPressed('Escape')) { this.toSummary(); break; }
        if (tap) { this.aimPos.x = clamp(tap.x, AIM_MIN_X, AIM_MAX_X); this.aimPos.y = clamp(tap.y, SURF + 20, H - 30); }
        if (action && this.reload <= 0 && this.ammo > 0) this.fire();
        break;
      case 'shot':
        this.updateHarpoon(dt);
        break;
      case 'out':
        if ((this.timer += dt) > 0.9) this.toSummary();
        break;
      case 'hit':
        if ((this.timer += dt) > 0.75) this.startDice();
        break;
      case 'dice':
        this.updateDice(dt, action);
        break;
      case 'reveal':
        this.updateReveal(dt, action);
        break;
      case 'summary':
        if ((this.timer += dt) > 0.6 && (action || input.wasPressed('Escape')) && !this.ended) {
          this.ended = true;
          this.phase = 'done';
          this.onEnd({ ok: this.catches.length > 0, catches: this.catches, coins: this.coins });
        }
        break;
    }
  }

  updateAim(dt, input, mouse) {
    let mx = 0, my = 0;
    if (input.isDown('ArrowLeft', 'KeyA')) mx -= 1;
    if (input.isDown('ArrowRight', 'KeyD')) mx += 1;
    if (input.isDown('ArrowUp', 'KeyW')) my -= 1;
    if (input.isDown('ArrowDown', 'KeyS')) my += 1;
    const a = this.aimPos;
    if (mx || my) {
      this.mouseActive = false;
      a.x += mx * 700 * dt; a.y += my * 600 * dt;
    } else if (input.touch && (input.touch.dx || input.touch.dy) && mouse) {
      // 터치: 드래그한 만큼 조준점이 따라 움직인다
      this.mouseActive = false;
      a.x += (input.touch.dx / mouse.s) * 1.4;
      a.y += (input.touch.dy / mouse.s) * 1.4;
    } else if (mouse && input.mouse.moved) this.mouseActive = true;
    if (this.mouseActive && mouse) { a.x = mouse.x; a.y = mouse.y; }
    a.x = clamp(a.x, AIM_MIN_X, AIM_MAX_X);
    a.y = clamp(a.y, SURF + 20, H - 30);
  }

  updateFish(dt) {
    const t = this.t;
    const frozen = this.phase === 'dice' || this.phase === 'reveal';
    const k = frozen ? 0.25 : 1; // 주사위/공개 중엔 물고기가 느려진다
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i], sp = f.sp;
      let v = f.speed * k * (f.scare > 0 ? 2.6 : 1);
      f.scare -= dt;
      if (sp.move === 'zigzag' && (f.timer -= dt) < 0) { f.dir *= -1; f.timer = rand(1.4, 3); }
      if (sp.move === 'hop') v *= (t + f.ph) % 1.2 < 0.4 ? 2.0 : 0.3;
      f.x += f.dir * v * dt;
      const amp = sp.move === 'dive' ? 45 : sp.move === 'zigzag' ? 26 : sp.move === 'glide' || sp.move === 'hop' ? 4 : 12;
      f.y = f.baseY + Math.sin(t * (sp.move === 'dive' ? 0.9 : 1.5) + f.ph) * amp;
      f.y = clamp(f.y, SURF + 20 + f.L * f.asp * 0.4, floorY(f.x) - f.L * f.asp * 0.3);
      if (f.x < -280 || f.x > W + 280) this.fish.splice(i, 1);
    }
    if ((this.spawnT -= dt) <= 0 && this.fish.length < MAX_FISH) {
      this.fish.push(this.spawnFish(false));
      this.spawnT = rand(0.4, 1.1);
    }
  }

  muzzle() {
    const px = 330, py = DECK - 88, a = Math.atan2(this.aimPos.y - py, this.aimPos.x - px);
    const len = 118 - this.recoil * 20;
    return { px, py, a, x: px + Math.cos(a) * len, y: py + Math.sin(a) * len };
  }

  fire() {
    const m = this.muzzle();
    const tx = this.aimPos.x, ty = this.aimPos.y;
    const d = Math.hypot(tx - m.x, ty - m.y);
    this.harpoon = { sx: m.x, sy: m.y, x: m.x, y: m.y, tx, ty, a: m.a, dur: d / HARPOON_SPEED, t: 0, splashed: false };
    this.ammo--;
    this.recoil = 1;
    this.shake = Math.max(this.shake, 0.25);
    this.phase = 'shot';
    this.sfx.shoot();
  }

  updateHarpoon(dt) {
    const h = this.harpoon;
    h.t += dt;
    const u = Math.min(1, h.t / Math.max(0.05, h.dur));
    h.x = h.sx + (h.tx - h.sx) * u;
    h.y = h.sy + (h.ty - h.sy) * u;
    if (!h.splashed && h.y > SURF) { h.splashed = true; this.waves.push({ x: h.x, t: 0 }); this.sfx.plop(); }
    if (u < 1) return;

    // 도착: 작살 끝 주변 타원 안에 있는 물고기 중 가장 가까운 것을 맞힌다
    let best = null, bestD = 1e9;
    for (const f of this.fish) {
      const rx = f.L * 0.5 + 16, ry = f.L * f.asp * 0.45 + 16;
      const q = ((h.x - f.x) / rx) ** 2 + ((h.y - f.y) / ry) ** 2;
      if (q < 1 && q < bestD) { best = f; bestD = q; }
    }
    if (best) this.hit(best);
    else {
      this.sfx.miss();
      this.say('빗나감!', '#ffb0b0', 0.9);
      for (const f of this.fish) if (Math.hypot(f.x - h.x, f.y - h.y) < 260) { f.scare = 1.4; f.dir = f.x < h.x ? -1 : 1; }
      this.harpoon = { ...h, miss: 0.5 };
      this.afterShot();
    }
  }

  hit(f) {
    this.fish.splice(this.fish.indexOf(f), 1);
    this.harpoon = null;
    this.sfx.boom();
    this.shake = 1;
    this.flash = 1;
    const cols = ['#fff6c8', '#ffd23f', '#ff9f3f', '#ff5f3f', '#ffffff'];
    for (let i = 0; i < 46; i++) {
      const a = rand(0, Math.PI * 2), v = rand(120, 620);
      this.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: rand(0.35, 0.8), s: rand(8, 20), c: cols[i % cols.length] });
    }
    for (const g of this.fish) if (Math.hypot(g.x - f.x, g.y - f.y) < 320) { g.scare = 1.2; g.dir = g.x < f.x ? -1 : 1; }
    this.cur = { f, sp: f.sp, cm: Math.round(f.cm * 10) / 10, x: f.x, y: f.y };
    this.phase = 'hit';
    this.timer = 0;
    this.say('명중!', '#ffdf3f', 0.9);
  }

  afterShot() {
    this.reload = RELOAD;
    if (this.ammo <= 0) { this.phase = 'out'; this.timer = 0; }
    else this.phase = 'aim';
  }

  toSummary() {
    this.phase = 'summary';
    this.timer = 0;
    this.harpoon = null;
  }

  // ---------- 행운 주사위 ----------
  startDice() {
    const c = this.cur;
    c.dice = rollDice();
    c.luck = c.dice.reduce((a, b) => a * b, 1);
    c.mut = rollMutation(c.luck);
    c.coins = coinsFor(c.sp, c.cm, c.mut);
    if (c.mut >= 0 && MUTATIONS[c.mut].scale) c.cm = Math.round(c.cm * MUTATIONS[c.mut].scale * 10) / 10;
    c.odds = speciesOdds(this.spot, c.sp) * (c.mut >= 0 ? MUTATIONS[c.mut].odds : 1);
    c.faces = [1, 1, 1, 1];
    c.landed = 0;
    c.shown = 1;
    c.roll = 0;
    this.phase = 'dice';
    this.timer = 0;
  }

  updateDice(dt, action) {
    const c = this.cur;
    this.timer += dt;
    if (action && this.timer > 0.3) this.timer = Math.max(this.timer, 2.0); // 넘기기
    const landAt = (i) => 0.55 + i * 0.4;
    if ((c.roll -= dt) <= 0) {
      c.roll = 0.06;
      for (let i = c.landed; i < 4; i++) c.faces[i] = 1 + Math.floor(Math.random() * 6);
    }
    while (c.landed < 4 && this.timer >= landAt(c.landed)) {
      c.faces[c.landed] = c.dice[c.landed];
      this.sfx.dice(c.landed);
      c.landed++;
      this.shake = Math.max(this.shake, 0.18);
    }
    const target = c.dice.slice(0, c.landed).reduce((a, b) => a * b, 1);
    c.shown += (target - c.shown) * Math.min(1, dt * 10);
    if (this.timer > 2.6) { c.shown = c.luck; this.phase = 'reveal'; this.timer = 0; c.tick = 0; }
  }

  // ---------- 공개 ----------
  updateReveal(dt, action) {
    const c = this.cur;
    const prev = this.timer;
    this.timer += dt;
    const REV = 1.7;
    if (this.timer < REV) {
      if (action && prev > 0.2) this.timer = REV;
      if ((c.tick -= dt) <= 0) { c.tick = 0.07; this.sfx.tick(); }
    }
    if (prev < REV && this.timer >= REV) {
      this.sfx.reveal();
      if (c.mut >= 0 || c.sp.rarity >= 3) this.sfx.success();
      this.flash = 0.8;
      this.shake = c.mut >= 1 ? 0.6 : 0.2;
    }
    if (this.timer > REV + 0.6 && (action || this.timer > REV + 4.5)) {
      this.catches.push({ sp: c.sp, cm: c.cm, mut: c.mut, coins: c.coins });
      this.coins += c.coins;
      this.cur = null;
      this.afterShot();
    }
  }

  // ======================= DRAW =======================
  draw() {
    const t = this.t;
    // 1) 저해상도 캔버스에 물속 장면
    const c = (this.ctx = this.lctx);
    c.setTransform(1 / PX, 0, 0, 1 / PX, 0, 0);
    c.imageSmoothingEnabled = true;
    c.clearRect(0, 0, W, H);
    this.drawLayer(this.layers[0], Math.sin(t * 0.15) * 8, 1.012);
    c.fillStyle = 'rgba(220,245,255,0.35)';
    for (const m of this.motes) { c.beginPath(); c.arc(m.x, m.y + Math.sin(t + m.x) * 4, m.r, 0, 7); c.fill(); }
    for (const f of this.fish) this.drawFishEntity(f);
    this.drawLayer(this.layers[1], 0, 1);
    this.drawFisher();
    this.drawHarpoon();
    this.drawSurfaceFx();
    this.drawLayer(this.layers[2], Math.sin(t * 0.35) * 14, 1.03);
    c.fillStyle = 'rgba(230,248,255,0.5)';
    for (const b of this.bubbles) { c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill(); }
    for (const p of this.parts) { c.fillStyle = p.c; c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
    quantize(c);

    // 2) 화면 캔버스에 계단식 확대 (+ 흔들림)
    const m = (this.ctx = this.main);
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.imageSmoothingEnabled = false;
    m.fillStyle = '#06121f'; m.fillRect(0, 0, W, H);
    const sk = this.shake * this.shake * 26;
    m.save();
    m.translate(snap(rand(-sk, sk)), snap(rand(-sk, sk)));
    m.drawImage(this.lo, 0, 0, W, H);
    this.drawLabels();
    if (['intro', 'aim', 'shot', 'out'].includes(this.phase)) this.drawScope();
    m.restore();
    if (this.flash > 0) { m.fillStyle = `rgba(255,250,220,${this.flash * 0.55})`; m.fillRect(0, 0, W, H); }
    this.drawUI();
  }

  drawLayer(im, ox, s) {
    if (!im.complete) return;
    const w = W * s, h = H * s;
    this.ctx.drawImage(im, snap((W - w) / 2 + ox), snap((H - h) / 2), w, h);
  }

  drawFishEntity(f) {
    const c = this.ctx;
    const depthK = clamp((f.y - SURF) / (H - SURF), 0, 1);
    c.globalAlpha = 1 - depthK * 0.2;
    drawFish(c, f.sp, f.x, f.y, f.L, f.dir, this.t + f.ph, { wag: f.scare > 0 ? 2 : 1.2 });
    c.globalAlpha = 1;
  }

  drawFisher() {
    const c = this.ctx, x = 300, y = DECK;
    c.fillStyle = '#34495e';
    c.fillRect(x - 13, y - 48, 11, 48); c.fillRect(x + 3, y - 48, 11, 48);
    c.fillStyle = '#222'; c.fillRect(x - 16, y - 6, 15, 6); c.fillRect(x + 2, y - 6, 15, 6);
    c.fillStyle = '#f4c430';
    roundRect(c, x - 22, y - 104, 46, 60, 12); c.fill();
    c.fillStyle = '#f2c9a0';
    c.beginPath(); c.arc(x + 2, y - 120, 17, 0, 7); c.fill();
    c.fillStyle = '#111'; c.fillRect(x + 9, y - 124, 4, 4);
    c.fillStyle = '#2e6fb0';
    c.beginPath(); c.ellipse(x + 2, y - 134, 28, 6, 0, 0, 7); c.fill();
    roundRect(c, x - 12, y - 152, 28, 18, 6); c.fill();
    // 작살총: 어깨에서 조준점을 향한다
    const mz = this.muzzle();
    c.save();
    c.translate(mz.px, mz.py);
    c.rotate(mz.a);
    c.translate(-this.recoil * 20, 0);
    c.fillStyle = '#3b3b44'; c.fillRect(-30, -9, 120, 18);       // 총신
    c.fillStyle = '#6b4a2a'; c.fillRect(-46, -6, 30, 14);         // 개머리
    c.fillStyle = '#222'; c.fillRect(10, 8, 10, 16);               // 손잡이
    c.fillStyle = '#c9d3dc'; c.fillRect(84, -4, 22, 8);            // 총구
    if (this.reload <= 0 && this.phase !== 'shot' && this.ammo > 0) { // 장전된 작살
      c.fillStyle = '#e9eef2'; c.fillRect(40, -3, 78, 6);
      c.beginPath(); c.moveTo(118, -9); c.lineTo(136, 0); c.lineTo(118, 9); c.fill();
    }
    c.restore();
    c.strokeStyle = '#f4c430'; c.lineWidth = 11; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x + 12, y - 94); c.lineTo(mz.px + Math.cos(mz.a) * 22, mz.py + Math.sin(mz.a) * 22 + 6); c.stroke();
  }

  drawHarpoon() {
    const h = this.harpoon;
    if (!h) return;
    const c = this.ctx;
    if (h.miss !== undefined) {
      h.miss -= 1 / 60;
      if (h.miss <= 0) { this.harpoon = null; return; }
      c.globalAlpha = clamp(h.miss * 2, 0, 1);
    }
    const mz = this.muzzle();
    c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(mz.x, mz.y); c.lineTo(h.x, h.y); c.stroke();
    c.save(); c.translate(h.x, h.y); c.rotate(h.a);
    c.fillStyle = '#e9eef2'; c.fillRect(-70, -3, 70, 6);
    c.beginPath(); c.moveTo(0, -10); c.lineTo(22, 0); c.lineTo(0, 10); c.fill();
    c.restore();
    c.globalAlpha = 1;
  }

  drawSurfaceFx() {
    const c = this.ctx;
    c.lineWidth = 5;
    for (const w of this.waves) {
      const k = w.t / 1.2;
      c.strokeStyle = `rgba(255,255,255,${0.7 * (1 - k)})`;
      c.beginPath(); c.ellipse(w.x, SURF, 15 + k * 90, 4 + k * 8, 0, 0, 7); c.stroke();
    }
  }

  // 물고기 머리 위 등급 표시 (영상처럼 둥둥 떠다니는 이름표)
  drawLabels() {
    if (this.phase === 'summary') return;
    const c = this.ctx;
    for (const f of this.fish) {
      if (f.x < -60 || f.x > W + 60) continue;
      const r = RARITY[f.sp.rarity];
      const y = f.y - f.L * f.asp * 0.5 - 22 + Math.sin(this.t * 3 + f.ph) * 4;
      text(c, r.name, f.x, y, f.sp.rarity >= 3 ? 33 : 22, r.color, 'center', true);
    }
  }

  // 조준경: 확대한 원 + 십자선, 바깥은 어둡게
  drawScope() {
    const c = this.ctx, a = this.aimPos, R = SCOPE_R;
    c.save();
    c.beginPath(); c.rect(0, 0, W, H); c.arc(a.x, a.y, R + 8, 0, Math.PI * 2, true);
    c.fillStyle = 'rgba(4,12,24,0.38)'; c.fill('evenodd');
    c.restore();
    c.save();
    c.beginPath(); c.arc(a.x, a.y, R, 0, Math.PI * 2); c.clip();
    const sw = (2 * R) / SCOPE_ZOOM;
    c.drawImage(this.lo, (a.x - sw / 2) / PX, (a.y - sw / 2) / PX, sw / PX, sw / PX, a.x - R, a.y - R, 2 * R, 2 * R);
    c.restore();
    const ready = this.reload <= 0 && this.phase === 'aim' && this.ammo > 0;
    const col = ready ? '#ff4a4a' : '#ffffff';
    c.fillStyle = '#0a1a2c';
    c.lineWidth = 12; c.strokeStyle = '#0a1a2c';
    c.beginPath(); c.arc(a.x, a.y, R + 4, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 4; c.strokeStyle = '#dff1ff';
    c.beginPath(); c.arc(a.x, a.y, R - 2, 0, Math.PI * 2); c.stroke();
    c.fillStyle = col;
    const g = 14;
    c.fillRect(snap(a.x - R + 10), snap(a.y) - 2, R - 10 - g, 4);
    c.fillRect(snap(a.x + g), snap(a.y) - 2, R - 10 - g, 4);
    c.fillRect(snap(a.x) - 2, snap(a.y - R + 10), 4, R - 10 - g);
    c.fillRect(snap(a.x) - 2, snap(a.y + g), 4, R - 10 - g);
    c.fillRect(snap(a.x) - 4, snap(a.y) - 4, 8, 8);
    // 장전 게이지
    if (this.reload > 0) {
      c.fillStyle = '#0a1a2c'; c.fillRect(a.x - 50, a.y + R + 16, 100, 12);
      c.fillStyle = '#ffd23f'; c.fillRect(a.x - 48, a.y + R + 18, 96 * (1 - this.reload / RELOAD), 8);
    }
  }

  drawUI() {
    const c = this.ctx, t = this.t;
    c.textBaseline = 'middle';
    // 왼쪽 아래: 장소 / 작살 / 코인
    const py = H - 210;
    panel(c, 24, py, 330, 140);
    text(c, `📍 ${this.spotName}`, 48, py + 32, 33, '#fff', 'left');
    text(c, '작살', 48, py + 76, 22, '#9fd8ff', 'left');
    for (let i = 0; i < AMMO; i++) {
      c.fillStyle = i < this.ammo ? '#e9eef2' : '#2a4a66';
      c.fillRect(snap(118 + i * 36), snap(py + 70), 28, 12);
    }
    text(c, `🪙 ${fmt(this.coins)}   🐟 ${this.catches.length}`, 48, py + 112, 22, '#ffd23f', 'left');

    if (this.phase === 'intro') {
      const k = Math.min(1, this.timer * 4);
      c.globalAlpha = Math.min(1, (1.3 - this.timer) * 4);
      panel(c, W / 2 - 360, 150, 720, 120);
      text(c, '물고기를 쏘세요!', W / 2, 210, 66 * (0.7 + 0.3 * k), '#ffdf3f', 'center', true);
      c.globalAlpha = 1;
    }

    // 아래 도움말
    const hints = this.touchMode ? {
      aim: '쏘고 싶은 곳을 탭하거나 · 드래그로 조준 후 [발사] · 움직이는 물고기는 앞쪽을 노려요',
      reveal: '화면을 탭하면 계속',
      summary: '화면을 탭하면 섬으로 돌아가요',
    } : {
      aim: '마우스 / ←→↑↓ 조준 · 클릭 / SPACE 발사 · 물고기 앞쪽을 노리세요 · Esc 그만하기',
      reveal: 'SPACE / 클릭으로 계속',
      summary: 'SPACE / 클릭으로 섬으로 돌아가기',
    };
    if (hints[this.phase] && !(this.phase === 'reveal' && this.timer < 2.3)) {
      panel(c, W / 2 - 600, H - 74, 1200, 52);
      text(c, hints[this.phase], W / 2, H - 48, 22, '#e8f4ff', 'center');
    }

    if (this.phase === 'dice') this.drawDice();
    if (this.phase === 'reveal') this.drawReveal();
    if (this.phase === 'summary') this.drawSummary();

    if (this.msg) {
      const a = Math.min(1, (this.msg.dur - this.msg.t) * 3, this.msg.t * 6);
      c.globalAlpha = Math.max(0, a);
      const s = 1 + Math.max(0, 0.25 - this.msg.t) * 2;
      text(c, this.msg.text, W / 2, 330, 55 * s, this.msg.color, 'center', true);
      c.globalAlpha = 1;
    }
  }

  drawDice() {
    const c = this.ctx, cur = this.cur;
    c.fillStyle = 'rgba(4,12,24,0.45)'; c.fillRect(0, 0, W, H);
    text(c, '행운 주사위!', W / 2, 250, 44, '#fff', 'center', true);
    const size = 150, gap = 40, x0 = W / 2 - (4 * size + 3 * gap) / 2, y0 = 330;
    for (let i = 0; i < 4; i++) {
      const landed = i < cur.landed;
      const jig = landed ? 0 : Math.sin(this.t * 40 + i) * 10;
      const x = x0 + i * (size + gap), y = y0 + jig;
      panelColor(c, x, y, size, size, landed ? '#fff6c8' : '#8fb0c8', landed ? '#fff' : '#d9e6ef');
      text(c, `×${cur.faces[i]}`, x + size / 2, y + size / 2 + 4, 66, landed && cur.faces[i] >= 5 ? '#e0441f' : '#1a2a3a', 'center');
    }
    const luck = Math.round(cur.shown);
    const big = luck >= 100;
    text(c, `LUCK ×${fmt(luck)}`, W / 2, 600, big ? 99 : 77, big ? '#ff5fe0' : '#ffdf3f', 'center', true);
  }

  drawReveal() {
    const c = this.ctx, cur = this.cur, T = this.timer, REV = 1.7;
    c.fillStyle = 'rgba(4,12,24,0.6)'; c.fillRect(0, 0, W, H);
    const cx = W / 2, cy = 420, L = fitLen(cur.sp, 460, 300);
    const r = RARITY[cur.sp.rarity];
    if (T < REV) {
      // 실루엣이 흔들리며 확률이 올라간다
      const k = Math.min(1, T / (REV - 0.15));
      const n = Math.max(2, Math.pow(cur.odds, k * k));
      const sh = (k * 10) * Math.sin(T * 60);
      drawFish(c, cur.sp, cx + sh, cy, L, 1, this.t, { silhouette: true, silColor: '#0b1e2e', wag: 2 });
      text(c, '?', cx, cy, 99, '#dff1ff', 'center', true);
      text(c, `${fmt(n)}분의 1`, cx, cy + 190, 77, n > 1000 ? '#ff5fe0' : '#fff', 'center', true);
      text(c, `LUCK ×${fmt(cur.luck)}`, cx, 180, 44, '#ffdf3f', 'center', true);
      return;
    }
    const mut = cur.mut >= 0 ? MUTATIONS[cur.mut] : null;
    const u = Math.min(1, (T - REV) / 0.25);
    // 뒤에서 퍼지는 빛줄기
    c.save(); c.translate(cx, cy); c.rotate(this.t * 0.4);
    c.fillStyle = mut ? mut.color : r.color; c.globalAlpha = 0.18;
    for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.fillRect(0, -26, 700, 52); }
    c.restore(); c.globalAlpha = 1;
    drawFish(c, mutatedLook(cur.sp, cur.mut, this.t), cx, cy, L * (0.6 + 0.4 * u), 1, this.t, { wag: 1.5 });
    if (mut) text(c, `✦ ${mut.name} ✦`, cx, 170, 66, mut.color, 'center', true);
    text(c, `${'★'.repeat(r.stars)} ${r.name}`, cx, mut ? 236 : 190, 33, r.color, 'center', true);
    text(c, cur.sp.name, cx, cy + 170, 66, '#fff', 'center', true);
    text(c, `${cur.cm.toFixed(1)} cm · ${fmt(cur.odds)}분의 1`, cx, cy + 236, 33, '#9fd8ff', 'center', true);
    const coinK = Math.min(1, (T - REV) / 0.8);
    text(c, `+${fmt(cur.coins * coinK)} 🪙`, cx, cy + 306, 55, '#ffd23f', 'center', true);
  }

  drawSummary() {
    const c = this.ctx;
    c.fillStyle = 'rgba(4,12,24,0.6)'; c.fillRect(0, 0, W, H);
    const rows = this.catches;
    const ph = 220 + Math.max(1, rows.length) * 64;
    const px = W / 2 - 520, py = Math.max(60, H / 2 - ph / 2 - 30);
    panel(c, px, py, 1040, ph);
    text(c, '사냥 끝!', W / 2, py + 56, 55, '#ffdf3f', 'center', true);
    if (!rows.length) text(c, '이번엔 한 마리도 못 잡았어요…', W / 2, py + 150, 33, '#cfe3f5', 'center');
    rows.forEach((k, i) => {
      const y = py + 130 + i * 64, r = RARITY[k.sp.rarity], mut = k.mut >= 0 ? MUTATIONS[k.mut] : null;
      drawFish(c, mutatedLook(k.sp, k.mut, this.t), px + 90, y, fitLen(k.sp, 100, 56), 1, this.t);
      text(c, k.sp.name, px + 160, y, 33, '#fff', 'left');
      text(c, r.name, px + 400, y, 22, r.color, 'left');
      if (mut) text(c, mut.name, px + 500, y, 22, mut.color, 'left');
      text(c, `${k.cm.toFixed(1)}cm`, px + 640, y, 22, '#9fd8ff', 'left');
      text(c, `+${fmt(k.coins)} 🪙`, px + 1000, y, 33, '#ffd23f', 'right');
    });
    text(c, `합계 ${fmt(this.coins)} 🪙`, W / 2, py + ph - 44, 44, '#ffd23f', 'center', true);
  }
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
// 도트 패널: 모서리가 계단처럼 깎인 사각형 + 밝은 테두리
function panel(c, x, y, w, h) { panelColor(c, x, y, w, h, 'rgba(10,32,58,0.92)', '#dff1ff'); }
function panelColor(c, x, y, w, h, fill, border) {
  x = snap(x); y = snap(y); w = snap(w); h = snap(h);
  const b = 4;
  c.fillStyle = border;
  c.fillRect(x + b, y, w - 2 * b, h); c.fillRect(x, y + b, w, h - 2 * b);
  c.fillStyle = fill;
  c.fillRect(x + 2 * b, y + b, w - 4 * b, h - 2 * b); c.fillRect(x + b, y + 2 * b, w - 2 * b, h - 4 * b);
}
const FONT = 'Galmuri,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","WenQuanYi Zen Hei",sans-serif';
function text(c, s, x, y, size, color, align = 'left', stroke = false) {
  size = Math.max(22, Math.round(size / 11) * 11); // 도트 폰트는 11px 배수에서 선명하다
  c.font = `bold ${size}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  if (stroke) { c.lineWidth = Math.round(size / 11) * 2; c.lineJoin = 'miter'; c.strokeStyle = '#08182a'; c.strokeText(s, x, y); }
  c.fillStyle = color;
  c.fillText(s, x, y);
}
