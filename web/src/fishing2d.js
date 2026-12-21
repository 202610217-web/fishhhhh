// 2D 낚시 모드: 블렌더에서 렌더한 물속 단면 레이어 3장 위에서 하는 낚시 미니게임.
// 흐름: land(찌 착수) → wait(찌·바늘 조절, 물고기가 다가와 입질) → bite(챔질 타이밍) → fight(장력 유지) → landing / fail
import { pickSpecies, drawFish, RARITY } from './fish.js';
import bg0 from '../../art/export/fishing2d_layer0_background.png';
import bg1 from '../../art/export/fishing2d_layer1_midground.png';
import bg2 from '../../art/export/fishing2d_layer2_foreground.png';

export const W = 1920, H = 1080;
const SURF = 266;                 // 수면 y (블렌더: z=0 → (2.75-0)*96)
const DECK = 178;                 // 부두 윗면 y
const PX_PER_M = 96;              // 블렌더 1m = 96px
const DEPTH_TOP = SURF + 30, DEPTH_BOT = 950;
const HOOK_MIN_X = 640, HOOK_MAX_X = 1840;
// 해저 윤곽 (렌더 이미지에서 잰 값)
const FLOOR = [[0, 560], [540, 900], [700, 975], [1000, 990], [1200, 905], [1400, 935], [1600, 945], [1920, 960]];
const safeZone = (p) => [0.25 + 0.08 * p, 0.8 - 0.1 * p]; // 장력 안전 구간 (힘센 물고기일수록 좁다)

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const depthToY = (d) => DEPTH_TOP + d * (DEPTH_BOT - DEPTH_TOP);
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

  /** opts: { spot, spotName, power, bonus, onEnd(result) } */
  start(opts) {
    Object.assign(this, opts);
    this.phase = 'land';
    this.timer = 0;
    const x = clamp(760 + opts.power * 900, HOOK_MIN_X + 60, HOOK_MAX_X - 80);
    this.hook = { x, y: SURF, speed: 0 };
    this.target = { x, y: depthToY(0.3) };
    this.bobber = { x, y: -40, dip: 0 };
    this.fish = Array.from({ length: 8 }, () => this.spawnFish(true));
    this.engaged = null;
    this.fight = null;
    this.msg = null;
    this.waves = [];
    this.result = null;
    this.mouseActive = false;
    this.snapped = false;
    this.ended = false;
  }

  spawnFish(initial) {
    const sp = pickSpecies(this.spot, this.bonus);
    const cm = rand(sp.len[0], sp.len[1]);
    const L = clamp(40 + cm * 1.5, 50, 190);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const x = initial ? rand(200, W - 100) : dir > 0 ? -L : W + L;
    let y = depthToY(rand(sp.depth[0], sp.depth[1]));
    y = Math.min(y, floorY(x) - L * 0.3);
    return { sp, cm, L, x, y, baseY: y, dir, speed: sp.speed * rand(0.7, 1.1), ph: rand(0, 7), state: 'swim', timer: rand(1, 3), cd: rand(0.5, 2.5) };
  }

  say(text, color = '#fff', dur = 1.6) { this.msg = { text, color, t: 0, dur }; }
  mouthOf(f) { return { x: f.x + f.dir * f.L * 0.48, y: f.y + 2 }; }

  // ======================= UPDATE =======================
  update(dt, input, mouse) {
    this.t += dt;
    const t = this.t;
    if (this.msg && (this.msg.t += dt) > this.msg.dur) this.msg = null;
    const action = input.wasPressed('Space', 'Enter') || input.mouse.clicked;

    // 배경 입자
    for (const m of this.motes) { m.x -= m.s * dt; if (m.x < -5) m.x = W + 5; }
    if (Math.random() < dt * 3) this.bubbles.push({ x: rand(0, W), y: H + 10, r: rand(4, 8), v: rand(40, 90) });
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.y -= b.v * dt; b.x += Math.sin(t * 3 + b.r) * 0.3;
      if (b.y < SURF + 4) this.bubbles.splice(i, 1);
    }
    for (let i = this.waves.length - 1; i >= 0; i--) if ((this.waves[i].t += dt) > 1.2) this.waves.splice(i, 1);
    this.bobber.dip *= Math.exp(-5 * dt);

    this.updateFish(dt);

    switch (this.phase) {
      case 'land': {
        this.timer += dt;
        const u = Math.min(1, this.timer / 0.45);
        this.bobber.y = -40 + (SURF + 40) * u * u;
        this.hook.y = this.bobber.y;
        if (u >= 1) {
          this.phase = 'wait';
          this.sfx.plop();
          this.waves.push({ x: this.bobber.x, t: 0 });
          this.say('천천히 움직여 물고기를 유인하세요', '#fff', 2.4);
        }
        break;
      }
      case 'wait':
      case 'bite':
        this.updateWait(dt, input, mouse, action);
        break;
      case 'fight':
        this.updateFight(dt, input);
        break;
      case 'landing': {
        this.timer += dt;
        if (this.timer > 1.0 && !this.ended) { this.ended = true; this.onEnd(this.result); }
        break;
      }
      case 'fail': {
        this.timer += dt;
        if (this.timer > 1.7 && !this.ended) { this.ended = true; this.onEnd(this.result); }
        break;
      }
    }
    if (this.phase === 'wait' || this.phase === 'bite') this.bobber.y = SURF;
  }

  updateWait(dt, input, mouse, action) {
    const hk = this.hook;
    if (input.wasPressed('Escape')) { this.end({ ok: false, reason: 'cancel' }); return; }

    // 조작: 방향키/WASD 또는 마우스 위치
    let mx = 0, my = 0;
    if (input.isDown('ArrowLeft', 'KeyA')) mx -= 1;
    if (input.isDown('ArrowRight', 'KeyD')) mx += 1;
    if (input.isDown('ArrowUp', 'KeyW')) my -= 1;
    if (input.isDown('ArrowDown', 'KeyS')) my += 1;
    if (mx || my) {
      this.mouseActive = false;
      this.target.x += mx * 200 * dt;
      this.target.y += my * 170 * dt;
    } else if (input.touch && (input.touch.dx || input.touch.dy) && mouse) {
      // 터치: 화면을 드래그한 만큼 찌/바늘 목표가 움직인다 (절대 위치로 튀지 않게)
      this.mouseActive = false;
      this.target.x += (input.touch.dx / mouse.s) * 1.3;
      this.target.y += (input.touch.dy / mouse.s) * 1.3;
    } else if (mouse && input.mouse.moved) {
      this.mouseActive = true;
    }
    if (this.mouseActive && mouse) { this.target.x = mouse.x; this.target.y = mouse.y; }
    this.target.x = clamp(this.target.x, HOOK_MIN_X, HOOK_MAX_X);
    this.target.y = clamp(this.target.y, DEPTH_TOP, floorY(this.target.x) - 35);

    if (this.phase === 'wait') {
      const dx = this.target.x - hk.x, dy = this.target.y - hk.y, d = Math.hypot(dx, dy);
      const step = Math.min(d, 300 * dt);
      if (d > 0.01) { hk.x += (dx / d) * step; hk.y += (dy / d) * step; }
      hk.speed = step / dt;
      hk.y = Math.min(hk.y, floorY(hk.x) - 30);
    } else hk.speed = 0;
    this.bobber.x += (hk.x - this.bobber.x) * Math.min(1, dt * 6);

    const f = this.engaged;
    if (this.phase === 'wait' && action) {
      if (f && f.state === 'nibble') { this.say('너무 빨랐어요! 찌가 쑥 들어갈 때까지 기다리세요', '#ffd36b'); this.flee(f); }
      else this.say('아직 입질이 없어요', '#cfe8ff', 1);
    }
    if (this.phase === 'bite') {
      this.biteT -= dt;
      this.bobber.dip = 34;
      if (action) this.startFight(f);
      else if (this.biteT <= 0) {
        this.say('미끼만 먹고 도망갔어요…', '#ffb0b0');
        this.sfx.fail();
        this.flee(f);
        this.phase = 'wait';
      }
    }
  }

  updateFish(dt) {
    const t = this.t, hk = this.hook;
    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      f.cd -= dt;
      if (f.state === 'swim' || f.state === 'flee') {
        const sp = f.sp;
        let v = f.speed * (f.state === 'flee' ? 2.4 : 1);
        if (sp.move === 'zigzag' && f.state === 'swim' && (f.timer -= dt) < 0) { f.dir *= -1; f.timer = rand(1.2, 3); }
        if (sp.move === 'hop') v *= (t + f.ph) % 1.4 < 0.35 ? 2.2 : 0.15;
        if (sp.move === 'glide') v *= 0.6;
        f.x += f.dir * v * dt;
        const amp = sp.move === 'dive' ? 40 : sp.move === 'zigzag' ? 22 : sp.move === 'glide' || sp.move === 'hop' ? 2 : 10;
        f.y = f.baseY + Math.sin(t * (sp.move === 'dive' ? 0.8 : 1.4) + f.ph) * amp;
        f.y = clamp(f.y, SURF + 25, floorY(f.x) - f.L * 0.25);
        if (f.x < -260 || f.x > W + 260) { this.fish[i] = this.spawnFish(false); continue; }

        // 바늘을 발견하면 다가온다
        if (f.state === 'swim' && this.phase === 'wait' && !this.engaged && f.cd <= 0) {
          const m = this.mouthOf(f);
          const d = Math.hypot(m.x - hk.x, m.y - hk.y);
          if (d < 210 && Math.abs(f.y - hk.y) < 110 && hk.speed < 120 && Math.random() < dt * 1.2) {
            f.state = 'curious';
            this.engaged = f;
          }
        }
      } else if (f.state === 'curious') {
        if (Math.abs(hk.x - f.x) > f.L * 0.3) f.dir = hk.x > f.x ? 1 : -1;
        const tx = hk.x - f.dir * f.L * 0.48, ty = hk.y - 2;
        const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy);
        const step = Math.min(d, Math.max(45, f.speed * 0.45) * dt);
        if (d > 0.01) { f.x += (dx / d) * step; f.y += (dy / d) * step; }
        if (hk.speed > 230) { this.say('물고기가 놀라 달아났어요. 천천히!', '#ffd36b'); this.flee(f); }
        else if (d > 300) { f.state = 'swim'; f.baseY = f.y; f.cd = 3; this.engaged = null; }
        else if (d < 6) { f.state = 'nibble'; f.nibbles = 1 + Math.floor(Math.random() * 3); f.timer = rand(0.5, 1.1); }
      } else if (f.state === 'nibble' || f.state === 'bite') {
        f.x = hk.x - f.dir * f.L * 0.48 + Math.sin(t * 25) * (f.state === 'bite' ? 4 : 1.5);
        f.y = hk.y - 2;
        if (f.state === 'nibble' && hk.speed > 60) { this.say('물고기가 경계해요', '#ffd36b', 1); this.flee(f); continue; }
        if (f.state === 'nibble' && (f.timer -= dt) <= 0) {
          f.nibbles--;
          this.bobber.dip = 9;
          this.sfx.nibble();
          this.waves.push({ x: this.bobber.x, t: 0.5 });
          if (f.nibbles <= 0) {
            f.state = 'bite';
            this.phase = 'bite';
            this.biteT = 1.15 - f.sp.rarity * 0.12;
            this.sfx.bite();
            this.waves.push({ x: this.bobber.x, t: 0 });
          } else f.timer = rand(0.6, 1.3);
        }
      }
    }
  }

  flee(f) {
    if (!f) return;
    f.state = 'flee';
    f.dir = f.x < this.hook.x ? -1 : 1;
    f.baseY = f.y;
    if (this.engaged === f) this.engaged = null;
  }

  startFight(f) {
    this.phase = 'fight';
    this.sfx.splash();
    this.say('걸렸다!', '#7dff9a', 1.0);
    f.state = 'hooked';
    this.fight = {
      f, dist: 1, tension: 0.45, surge: false, nextSurge: rand(0.8, 1.8), surgeLeft: 0,
      overT: 0, slackT: 0, time: 0, sx: f.x, sy: f.y, reelTick: 0, puff: 0, safe: safeZone(f.sp.power),
    };
  }

  updateFight(dt, input) {
    const F = this.fight, f = F.f, p = f.sp.power, t = this.t;
    F.time += dt;
    if (!F.surge) {
      if ((F.nextSurge -= dt) <= 0) { F.surge = true; F.surgeLeft = rand(0.6, 1.1) * (0.8 + p * 0.6); }
    } else if ((F.surgeLeft -= dt) <= 0) {
      F.surge = false;
      F.nextSurge = rand(1.2, 2.8) * (1.3 - p * 0.5);
    }
    const reel = input.isDown('Space', 'Enter') || input.mouse.down;
    const pull = p * (F.surge ? 1.2 : 0.3);
    F.tension += ((reel ? 0.95 : -0.75) + pull * 0.6 - 0.15 + (Math.random() - 0.5) * 0.4 * p) * dt;
    F.tension = clamp(F.tension, 0, 1);
    const safe = F.tension > F.safe[0] && F.tension < F.safe[1];

    // 줄이 팽팽한(초록) 동안 물고기가 끌려온다. 저항 중엔 덜 끌려오고 조금 도망간다
    if (safe) F.dist -= 0.11 * (1.25 - 0.6 * p) * (0.6 + F.tension) * (F.surge ? 0.35 : 1) * dt;
    else F.dist += 0.02 * dt;
    if (F.surge) F.dist += 0.04 * p * dt;
    F.dist = clamp(F.dist, 0, 1);
    if (reel && (F.reelTick -= dt) <= 0) { F.reelTick = 0.07; this.sfx.reel(); }

    F.overT = F.tension >= 0.995 ? F.overT + dt : Math.max(0, F.overT - dt * 0.5);
    F.slackT = F.tension <= 0.005 ? F.slackT + dt : Math.max(0, F.slackT - dt);
    F.puff += ((F.surge ? 1 : 0) - F.puff) * Math.min(1, dt * 4);

    // 물고기 위치: 처음 물었던 곳 → 수면 가까이로 끌려온다
    const k = 1 - F.dist;
    const ax = F.sx + (720 - F.sx) * k, ay = F.sy + (SURF + 55 - F.sy) * k;
    const amp = F.surge ? 2.2 : 1;
    f.x = ax + Math.sin(t * 6.3) * 18 * amp;
    f.y = clamp(ay + Math.cos(t * 4.1) * 10 * amp, SURF + 30, floorY(f.x) - 20);
    f.dir = F.surge ? 1 : Math.sin(t * 1.7) > 0.6 ? 1 : -1;
    const m = this.mouthOf(f);
    this.hook.x = m.x; this.hook.y = m.y;
    this.bobber.x += (m.x - this.bobber.x) * Math.min(1, dt * 5);
    this.bobber.dip = 26 + Math.sin(t * 9) * 6;

    if (F.overT > 0.6) {
      this.sfx.snap();
      this.say('줄이 끊어졌어요!', '#ff7b7b', 1.7);
      this.snapped = true;
      this.flee(f);
      this.end({ ok: false, reason: 'snap' }, true);
    } else if (F.slackT > 1.6) {
      this.sfx.fail();
      this.say('줄이 너무 느슨해서 바늘이 빠졌어요', '#ffb0b0', 1.7);
      this.flee(f);
      this.end({ ok: false, reason: 'loose' }, true);
    } else if (F.time > 75) {
      this.sfx.fail();
      this.say('물고기가 지쳐서… 아니, 내가 지쳤다', '#ffb0b0', 1.7);
      this.flee(f);
      this.end({ ok: false, reason: 'timeout' }, true);
    } else if (F.dist <= 0) {
      this.sfx.splash();
      this.sfx.success();
      this.phase = 'landing';
      this.timer = 0;
      this.ended = false;
      this.result = { ok: true, sp: f.sp, cm: Math.round(f.cm * 10) / 10 };
      this.landFrom = { x: f.x, y: f.y };
      this.waves.push({ x: f.x, t: 0 });
    }
  }

  end(result, delayed = false) {
    this.result = result;
    this.ended = false;
    if (delayed) { this.phase = 'fail'; this.timer = 0; }
    else { this.phase = 'done'; this.ended = true; this.onEnd(result); }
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

    // 떠다니는 부유물
    c.fillStyle = 'rgba(220,245,255,0.35)';
    for (const m of this.motes) { c.beginPath(); c.arc(m.x, m.y + Math.sin(t + m.x) * 4, m.r, 0, 7); c.fill(); }

    // 물고기 (바닥 레이어 뒤)
    const front = this.fight ? this.fight.f : this.engaged;
    for (const f of this.fish) if (f !== front) this.drawFishEntity(f);

    this.drawLayer(this.layers[1], 0, 1);
    this.drawFisher();
    if (front) this.drawFishEntity(front);
    this.drawLine();
    this.drawSurfaceFx();

    this.drawLayer(this.layers[2], Math.sin(t * 0.35) * 14, 1.03);
    c.fillStyle = 'rgba(230,248,255,0.5)';
    for (const b of this.bubbles) {
      c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill();
    }
    this.drawLanding();
    quantize(c);
    // 2) 화면 캔버스에 계단식 확대 + UI(도트 폰트)
    const m = (this.ctx = this.main);
    m.imageSmoothingEnabled = false;
    m.drawImage(this.lo, 0, 0, W, H);
    this.drawUI();
  }

  drawLayer(im, ox, s) {
    if (!im.complete) return;
    const w = W * s, h = H * s;
    this.ctx.drawImage(im, snap((W - w) / 2 + ox), snap((H - h) / 2), w, h);
  }

  drawFishEntity(f) {
    if (this.phase === 'landing' && this.fight && f === this.fight.f) return;
    const c = this.ctx;
    const depthK = clamp((f.y - SURF) / (H - SURF), 0, 1);
    c.globalAlpha = 1 - depthK * 0.25;
    const puff = this.fight && this.fight.f === f ? this.fight.puff : 0;
    const wag = f.state === 'hooked' ? 2.2 : f.state === 'flee' ? 1.8 : 1;
    drawFish(c, f.sp, f.x, f.y, f.L, f.dir, this.t + f.ph, { puff, wag });
    c.globalAlpha = 1;
  }

  rodTip() {
    const F = this.fight;
    const bend = F ? F.tension * 70 : this.phase === 'bite' ? 25 : 0;
    return { x: 575 - bend * 0.5, y: 52 + bend, bend };
  }

  drawFisher() {
    const c = this.ctx, x = 300, y = DECK;
    // 다리, 몸, 머리, 모자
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
    // 팔 + 낚싯대
    const tip = this.rodTip();
    const hx = x + 40, hy = y - 82;
    c.strokeStyle = '#f4c430'; c.lineWidth = 11; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x + 12, y - 94); c.lineTo(hx, hy); c.stroke();
    c.strokeStyle = '#5a3a22'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(x + 18, y - 70);
    c.quadraticCurveTo((hx + tip.x) / 2 + tip.bend * 0.3, (hy + tip.y) / 2 - 30 + tip.bend * 0.5, tip.x, tip.y);
    c.stroke();
    c.fillStyle = '#888'; c.beginPath(); c.arc(hx - 6, hy + 8, 8, 0, 7); c.fill();
  }

  drawLine() {
    const c = this.ctx, tip = this.rodTip(), b = this.bobber, hk = this.hook;
    if (this.snapped) return;
    const by = b.y + b.dip * 0.4;
    c.strokeStyle = 'rgba(255,255,255,0.95)';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(tip.x, tip.y);
    const sag = this.fight ? 5 : 40;
    c.quadraticCurveTo((tip.x + b.x) / 2, (tip.y + by) / 2 + sag, b.x, by);
    c.stroke();
    if (this.phase !== 'land') {
      c.strokeStyle = 'rgba(255,255,255,0.55)';
      c.beginPath(); c.moveTo(b.x, by); c.lineTo(hk.x, hk.y); c.stroke();
      if (!this.fight) {
        // 바늘 + 미끼
        c.strokeStyle = '#ccd'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(hk.x, hk.y); c.lineTo(hk.x, hk.y + 12); c.arc(hk.x - 5, hk.y + 12, 5, 0, Math.PI); c.stroke();
        c.fillStyle = '#e57a9a';
        c.beginPath(); c.ellipse(hk.x - 5, hk.y + 16, 6, 3.5, Math.sin(this.t * 4) * 0.4, 0, 7); c.fill();
      }
    }
    // 찌
    if (b.y > -30) {
      c.save(); c.translate(b.x, by);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 11, 0, Math.PI); c.fill();
      c.fillStyle = '#e8322c'; c.beginPath(); c.arc(0, 0, 11, Math.PI, 0); c.fill();
      c.fillRect(-1.5, -26, 3, 16);
      c.restore();
    }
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

  drawLanding() {
    if (this.phase !== 'landing' || !this.result) return;
    const c = this.ctx, u = Math.min(1, this.timer / 0.8), f = this.fight.f;
    const x = this.landFrom.x + (380 - this.landFrom.x) * u;
    const y = this.landFrom.y + (90 - this.landFrom.y) * u - Math.sin(Math.PI * u) * 220;
    drawFish(c, f.sp, x, y, f.L, -1, this.t, { angle: Math.sin(this.t * 20) * 0.3, wag: 2 });
    if (u < 0.3) {
      c.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 10; i++) { const a = i * 0.6; c.beginPath(); c.arc(this.landFrom.x + Math.cos(a) * 40 * u * 4, SURF - Math.abs(Math.sin(a)) * 60 * u * 4, 4, 0, 7); c.fill(); }
    }
  }

  drawUI() {
    const c = this.ctx, t = this.t;
    c.textBaseline = 'middle';
    // 왼쪽 위: 장소 / 수심
    // 왼쪽 아래 (위쪽의 낚시꾼을 가리지 않게)
    const py = H - 200;
    panel(c, 24, py, 300, 96);
    text(c, `📍 ${this.spotName}`, 48, py + 32, 33, '#fff', 'left');
    const depthM = Math.max(0, (this.hook.y - SURF) / PX_PER_M);
    text(c, `수심 ${depthM.toFixed(1)} m`, 48, py + 70, 22, '#9fd8ff', 'left');

    if (this.phase === 'bite') {
      const s = 1 + Math.sin(t * 30) * 0.08;
      c.save(); c.translate(this.bobber.x, SURF - 90); c.scale(s, s);
      text(c, '!', 0, 0, 110, '#ffdf3f', 'center', true);
      c.restore();
      text(c, this.touchMode ? '지금! 챔질 버튼!' : '지금! SPACE / 클릭', this.bobber.x, SURF - 170, 36, '#fff', 'center', true);
    }

    if (this.phase === 'fight' && this.fight) this.drawFightUI();

    // 아래 도움말
    const hints = this.touchMode ? {
      wait: '화면을 드래그해 찌·수심 조절 · 찌가 쑥 들어가면 [챔질] 버튼',
      bite: '[챔질] 버튼을 눌러요!',
      fight: '[감기] 버튼을 꾹 누르면 릴 감기 · 장력을 초록 구간에 유지하세요',
    } : {
      wait: '←→ 찌 위치 · ↑↓ 수심 (마우스도 가능) · 입질이 오면 SPACE · Esc 돌아가기',
      bite: 'SPACE 또는 클릭으로 챔질!',
      fight: 'SPACE / 마우스를 누르고 있으면 릴 감기 · 장력을 초록 구간에 유지하세요',
    };
    if (hints[this.phase]) {
      panel(c, W / 2 - 560, H - 74, 1120, 52);
      text(c, hints[this.phase], W / 2, H - 48, 24, '#e8f4ff', 'center');
    }

    if (this.msg) {
      const a = Math.min(1, (this.msg.dur - this.msg.t) * 3, this.msg.t * 6);
      c.globalAlpha = Math.max(0, a);
      text(c, this.msg.text, W / 2, 330, 44, this.msg.color, 'center', true);
      c.globalAlpha = 1;
    }
  }

  drawFightUI() {
    const c = this.ctx, F = this.fight, SAFE = F.safe;
    // 장력 게이지 (오른쪽 세로)
    const gx = this.touchMode ? 64 : 1800, gy = 200, gw = 54, gh = 600; // 터치 모드에선 오른쪽 버튼과 겹치지 않게 왼쪽
    panel(c, gx - 26, gy - 70, gw + 52, gh + 120);
    text(c, '장력', gx + gw / 2, gy - 38, 26, '#fff', 'center');
    c.fillStyle = '#2a4a66'; c.fillRect(gx, gy, gw, gh);
    const zy = (v) => gy + gh * (1 - v);
    c.fillStyle = '#3fbf66'; c.fillRect(gx, zy(SAFE[1]), gw, zy(SAFE[0]) - zy(SAFE[1]));
    c.fillStyle = '#e14b4b'; c.fillRect(gx, gy, gw, zy(SAFE[1]) - gy);
    c.fillStyle = '#5b86b5'; c.fillRect(gx, zy(SAFE[0]), gw, gy + gh - zy(SAFE[0]));
    const my = zy(F.tension);
    const danger = F.tension >= SAFE[1] || F.tension <= SAFE[0];
    c.fillStyle = danger && Math.sin(this.t * 30) > 0 ? '#ffef7a' : '#fff';
    c.fillRect(gx - 10, my - 5, gw + 20, 10);
    text(c, '끊김', gx + gw / 2, gy + 20, 18, '#fff', 'center');
    text(c, '느슨', gx + gw / 2, gy + gh - 20, 18, '#fff', 'center');

    // 거리 진행 바 (위쪽)
    const bx = W / 2 - 380, by = 40, bw = 760, bh = 26;
    panel(c, bx - 20, by - 18, bw + 40, bh + 60);
    c.fillStyle = '#1d3954'; c.fillRect(bx, by, bw, bh);
    c.fillStyle = '#ffd23f'; c.fillRect(bx, by, bw * (1 - F.dist), bh);
    text(c, `${F.f.sp.name}?  거리 ${(F.dist * 100).toFixed(0)}%`, W / 2, by + bh + 20, 22, '#fff', 'center');
    drawFish(c, F.f.sp, bx + bw * (1 - F.dist), by + bh / 2, 46, -1, this.t, { silhouette: true, silColor: '#0b1e2e', wag: 2 });
    if (F.surge) text(c, '물고기가 저항한다!', W / 2, 160, 32, '#ff9f6b', 'center', true);
    const r = RARITY[F.f.sp.rarity];
    if (F.f.sp.rarity >= 2) text(c, `★ ${r.name} 어종의 기척 ★`, W / 2, 200, 24, r.color, 'center', true);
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
function panel(c, x, y, w, h) {
  x = snap(x); y = snap(y); w = snap(w); h = snap(h);
  const b = 4;
  c.fillStyle = '#dff1ff';
  c.fillRect(x + b, y, w - 2 * b, h); c.fillRect(x, y + b, w, h - 2 * b);
  c.fillStyle = 'rgba(10,32,58,0.92)';
  c.fillRect(x + 2 * b, y + b, w - 4 * b, h - 2 * b); c.fillRect(x + b, y + 2 * b, w - 2 * b, h - 4 * b);
}
const FONT = 'Galmuri,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","WenQuanYi Zen Hei",sans-serif';
function text(c, s, x, y, size, color, align = 'left', stroke = false) {
  size = Math.max(22, Math.round(size / 11) * 11); // 도트 폰트는 11px 배수에서 선명하다
  c.font = `bold ${size}px ${FONT}`;
  c.textAlign = align;
  if (stroke) { c.lineWidth = Math.round(size / 11) * 2; c.lineJoin = 'miter'; c.strokeStyle = '#08182a'; c.strokeText(s, x, y); }
  c.fillStyle = color;
  c.fillText(s, x, y);
}
