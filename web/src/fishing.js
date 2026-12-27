// 바다낚시: 섬 바다 위에서 바로 한다. 물고기는 반투명한 물 아래에서 헤엄치는 도트 스프라이트.
// 흐름: intro → aim(던질 곳) → cast(찌 비행) → wait(물고기가 다가옴) → bite(입질!) → reel(감기) → leap(튀어 오름)
//       → dice(행운 주사위) → reveal(확률·변이 공개) → … → summary
import * as THREE from 'three';
import { Dice3D } from './dice3d.js';
import { Fx, RAINBOW } from './fx.js';
import { RODS } from './economy.js';
import { pickSpecies, drawFish, RARITY, FISH, MUTATIONS, rollDice, rollMutation, coinsFor, mutatedLook, spriteAspect, fitLen } from './fish.js';

const VW = 1920, VH = 1080;          // 오버레이 UI 가상 해상도
const LURE_R = 2.6;                  // 찌에서 이 거리(m) 안의 물고기가 다가온다
const BITE_T = 1.3;                  // 챔질할 수 있는 시간
const LANES = [0, 3, 6, 9];   // 물이 깊어지는 지점부터의 바다 쪽 거리(m)
const MAX_FISH = 10, SIDE = 15;
// 확률(N분의 1)이 이 값을 넘을 때마다 크게 외친다
const TIERS = [
  [10, 'BIG!', '#9fe870'], [100, 'HUGE!', '#5fd3ff'], [1e3, 'GIGANTIC!', '#ffd23f'], [1e4, 'MASSIVE!', '#ff9f3f'],
  [1e5, 'COLOSSAL!', '#ff5f5f'], [1e6, 'TITANIC!', '#ff5fe0'], [1e7, 'GODLIKE!', '#fff3a0'],
];
const growScale = (logn) => Math.min(1.55, 0.5 + 0.15 * logn); // 확률이 낮을수록 물고기가 커진다
const WARM = ['#ffffff', '#fff6b0', '#ffd23f', '#ff9f3f'], SEA = ['#ffffff', '#c8f0ff', '#7fd0f0', '#4aa8dc'];

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function speciesOdds(spot, sp) {
  const pool = FISH.filter((f) => f.spots.includes(spot));
  return pool.reduce((a, f) => a + RARITY[f.rarity].weight, 0) / RARITY[sp.rarity].weight;
}

// 어종별 꼬리 프레임 4장 텍스처 (도트 스프라이트를 그대로 텍스처로)
const texCache = new Map();
export function framesFor(sp, mut = -1) {
  const key = sp.id + mut;
  let fr = texCache.get(key);
  if (fr) return fr;
  const gw = 48, asp = spriteAspect(sp), gh = Math.round(gw * asp);
  fr = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const f = i & 3, dir = i < 4 ? 1 : -1;
    const cv = Object.assign(document.createElement('canvas'), { width: gw + 2, height: gh + 2 });
    drawFish(cv.getContext('2d'), mutatedLook(sp, mut, i * 0.25), (gw + 2) / 2, (gh + 2) / 2, gw, dir, (f + 0.5) / 5.5, { px: 1 });
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  texCache.set(key, fr);
  return fr;
}

export class Fishing {
  constructor(canvas, world, sfx, diceCanvas) {
    this.dice3d = new Dice3D(diceCanvas);
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.sfx = sfx;
    this.phase = 'idle';
    this.rod = RODS[0]; // 들고 있는 낚싯대 (economy.js)
    this.t = 0;
    this.group = new THREE.Group();
    world.scene.add(this.group);
    this.fx = new Fx();
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(V(0, 1, 0), 0); // 수면
    this.makeMarker();
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  /** 찌가 떨어질 자리 표시 (물 위 고리) */
  makeMarker() {
    const m = (this.marker = new THREE.Group());
    this.markerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, b = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.13).rotateX(-Math.PI / 2), this.markerMat);
      b.position.set(Math.cos(a) * 1.1, 0.06, Math.sin(a) * 1.1); b.rotation.y = -a + Math.PI / 2;
      m.add(b);
    }
    m.traverse((o) => (o.renderOrder = 4));
    m.visible = false;
    this.world.scene.add(m);
  }

  resize() {
    this.cv.width = innerWidth;
    this.cv.height = innerHeight;
    this.s = Math.min(innerWidth / VW, innerHeight / VH);
    this.ox = (innerWidth - VW * this.s) / 2;
    this.oy = (innerHeight - VH * this.s) / 2;
  }
  /** 화면 px → 가상 UI 좌표 */
  toV(x, y) { return { x: (x - this.ox) / this.s, y: (y - this.oy) / this.s }; }

  /** opts: { spot, spotName, onEnd({ ok, catches, coins }) } */
  start(opts) {
    Object.assign(this, opts);
    this.phase = 'intro';
    this.timer = 0;
    this.baits = this.rod.baits;
    this.reload = 0;
    this.fx.clear();
    this.timeScale = 1;
    this.aim = { x: innerWidth / 2, y: innerHeight * 0.58 };
    this.mouseActive = false;
    this.clearFish();
    // 물이 충분히 깊어지는 거리부터 물고기 줄을 깐다 (해변은 얕은 곳이 길다)
    const { fw } = this.world.seaAxes(), sp0 = this.world.fishingSpot.pos;
    this.laneBase = 5;
    for (let d = 3; d < 25; d += 0.5) if (this.world.terrainAt(sp0.x + fw.x * d, sp0.z + fw.z * d) < -1.4) { this.laneBase = Math.max(5, d + 0.5); break; }
    this.world.fishing.lookDist = this.laneBase + 5;
    this.fish = [];
    for (let i = 0; i < 7; i++) { const f = this.spawnFish(true); if (f) this.fish.push(f); }
    this.spawnT = 0.6;
    this.parts = [];
    this.lured = null;
    this.setPose('ready');
    this.catches = [];
    this.coins = 0;
    this.cur = null;
    this.msg = null;
    this.ended = false;
  }

  clearFish() {
    for (const f of this.fish || []) this.group.remove(f.sprite);
    for (const p of this.parts || []) this.group.remove(p.m);
    if (this.leapSprite) { this.group.remove(this.leapSprite); this.leapSprite = null; }
    this.fish = [];
    this.parts = [];
    this.lured = null;
    this.marker.visible = false;
  }
  stop() { this.clearFish(); this.dice3d.hide(); this.fx.clear(); this.timeScale = 1; this.phase = 'idle'; }
  setPose(p) { if (this.world.nakssi) this.world.nakssi.pose = p; }

  // ---------- 물고기 ----------
  isWater(p, y) { return this.world.terrainAt(p.x, p.z) < y - 0.5; }
  fishPos(f) {
    const { fw, right } = this.world.seaAxes(), sp = this.world.fishingSpot.pos;
    return V(sp.x, f.y, sp.z).addScaledVector(fw, f.lane).addScaledVector(right, f.side);
  }
  spawnFish(initial) {
    const sp = pickSpecies(this.spot, this.rod.rare);
    const cm = rand(sp.len[0], sp.len[1]);
    const want = rand(sp.depth[0], sp.depth[1]);
    const lane = this.laneBase + LANES[clamp(Math.floor(want * LANES.length), 0, LANES.length - 1)] + rand(-0.8, 0.8);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const f = {
      sp, cm, lane, dir, ph: rand(0, 7), scare: 0, timer: rand(1, 3),
      side: initial ? rand(-SIDE * 0.8, SIDE * 0.8) : -dir * SIDE,
      y: -0.35 - want * 0.5,
      size: (0.75 + Math.sqrt(cm) * 0.15) * (sp.art && sp.art.kind === 'seahorse' ? 0.6 : 1),
      speed: (0.9 + sp.speed / 70 + sp.rarity * 0.25) * rand(0.85, 1.15),
      asp: spriteAspect(sp),
    };
    if (!this.isWater(this.fishPos(f), f.y)) return null;
    f.frames = framesFor(sp);
    f.mat = new THREE.SpriteMaterial({ map: f.frames[0], alphaTest: 0.5, fog: false, opacity: 0.86 });
    f.sprite = new THREE.Sprite(f.mat);
    f.sprite.renderOrder = 3; // 물(2) 다음에 그려 물빛에 묻히지 않게
    this.group.add(f.sprite);
    this.placeFish(f);
    return f;
  }
  placeFish(f) {
    const p = this.fishPos(f);
    f.sprite.position.copy(p);
    f.sprite.scale.set(f.size, f.size * f.asp, 1);
    f.pos = p;
  }

  updateFish(dt) {
    const slow = this.phase === 'dice' || this.phase === 'reveal' ? 0.25 : 1;
    const tint = this.world.lightTint || new THREE.Color(1, 1, 1);
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i], sp = f.sp;
      if (f === this.lured) { this.moveLured(f, dt, tint); continue; }
      let v = f.speed * slow * (f.scare > 0 ? 2.6 : 1);
      if (f === this.chosen && this.phase === 'cast') v *= 0.15;
      f.scare -= dt;
      if (sp.move === 'zigzag' && (f.timer -= dt) < 0) { f.dir *= -1; f.timer = rand(1.5, 3); }
      if (sp.move === 'hop') v *= (this.t + f.ph) % 1.2 < 0.4 ? 2.0 : 0.3;
      f.side += f.dir * v * dt;
      const p = this.fishPos(f);
      if (!this.isWater(p, f.y)) { f.dir *= -1; f.side += f.dir * v * dt * 2; }
      const bob = sp.move === 'dive' ? 0.25 : 0.06;
      f.sprite.position.copy(p).add(V(0, Math.sin(this.t * 1.4 + f.ph) * bob, 0));
      f.pos = f.sprite.position;
      f.mat.map = f.frames[(Math.floor((this.t + f.ph) * (f.scare > 0 ? 9 : 5.5)) & 3) + (f.dir > 0 ? 0 : 4)];
      // 깊을수록 물빛, 밤엔 어둡게
      const deep = clamp(-f.y - 0.4, 0, 1);
      f.mat.color.setRGB(1 - deep * 0.3, 1 - deep * 0.1, 1).multiply(tint).multiplyScalar(1.02);
      if (Math.abs(f.side) > SIDE + 2) { this.group.remove(f.sprite); this.fish.splice(i, 1); }
    }
    if ((this.spawnT -= dt) <= 0 && this.fish.length < MAX_FISH) {
      const f = this.spawnFish(false);
      if (f) this.fish.push(f);
      this.spawnT = rand(0.5, 1.2);
    }
  }

  say(text, color = '#fff', dur = 1.4, size = 55) { this.msg = { text, color, t: 0, dur, size }; }

  // ======================= UPDATE =======================
  update(dt, input) {
    this.t += dt;
    if (this.msg && (this.msg.t += dt) > this.msg.dur) this.msg = null;
    const tap = input.tap && input.tapPos ? input.tapPos : null;
    const action = input.wasPressed('Space', 'Enter') || input.mouse.clicked || !!tap;
    const holding = input.isDown('Space', 'Enter') || input.mouse.down || !!input.drag;
    this.reload = Math.max(0, this.reload - dt);
    this.fx.update(dt);
    const wdt = dt * this.timeScale;
    this.updateParts(wdt);
    this.updateFish(wdt);
    if (this.phase === 'intro' || this.phase === 'aim') {
      this.updateAim(dt, input);
      if (tap) { this.aim.x = tap.x; this.aim.y = tap.y; }
      this.updateTarget();
    }
    this.marker.visible = this.phase === 'aim' && !!this.target;
    this.world.fishing.aimPoint.copy(this.phase === 'aim' || this.phase === 'intro' ? this.target || this.world.fishing.aimPoint : this.world.bobber.position);
    this.world.fishing.zoom = { bite: 0.35, reel: 0.3, leap: 0.25 }[this.phase] || 0;

    switch (this.phase) {
      case 'intro': if ((this.timer += dt) > 1.3) this.phase = 'aim'; break;
      case 'aim':
        if (input.wasPressed('Escape')) { this.toSummary(); break; }
        if (action && this.reload <= 0) this.cast();
        break;
      case 'cast': this.updateCast(dt); break;
      case 'wait': this.updateWait(dt, action || input.wasPressed('Escape')); break;
      case 'bite': this.updateBite(dt, action); break;
      case 'reel': this.updateReel(dt, action, holding); break;
      case 'leap': this.updateLeap(dt); break;
      case 'out': if ((this.timer += dt) > 0.9) this.toSummary(); break;
      case 'dice': this.updateDice(dt, action); break;
      case 'reveal': this.updateReveal(dt, action); break;
      case 'summary':
        if ((this.timer += dt) > 0.6 && (action || input.wasPressed('Escape')) && !this.ended) {
          this.ended = true;
          this.phase = 'done';
          this.clearFish();
          this.onEnd({ ok: this.catches.length > 0, catches: this.catches, coins: this.coins });
        }
        break;
    }
  }

  updateAim(dt, input) {
    let mx = 0, my = 0;
    if (input.isDown('ArrowLeft', 'KeyA')) mx -= 1;
    if (input.isDown('ArrowRight', 'KeyD')) mx += 1;
    if (input.isDown('ArrowUp', 'KeyW')) my -= 1;
    if (input.isDown('ArrowDown', 'KeyS')) my += 1;
    const a = this.aim, k = innerHeight / 700;
    if (mx || my) { this.mouseActive = false; a.x += mx * 420 * k * dt; a.y += my * 360 * k * dt; }
    else if (input.touch.dx || input.touch.dy) { this.mouseActive = false; a.x += input.touch.dx * 1.3; a.y += input.touch.dy * 1.3; }
    else if (input.mouse.moved) this.mouseActive = true;
    if (this.mouseActive) { a.x = input.mouse.x; a.y = input.mouse.y; }
    a.x = clamp(a.x, 10, innerWidth - 10);
    a.y = clamp(a.y, innerHeight * 0.12, innerHeight - 10);
  }

  rayAt(x, y) {
    this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), this.world.camera);
    return this.ray.ray;
  }
  /** 조준점 → 물 위 목표. 물 밖이면 null. 가까이 있는 물고기(near)도 찾는다 */
  updateTarget() {
    const p = this.rayAt(this.aim.x, this.aim.y).intersectPlane(this.plane, V());
    this.target = p && p.distanceTo(this.world.player.position) < 30 && this.world.terrainAt(p.x, p.z) < -0.7 ? p : null;
    this.near = this.target ? this.nearest(this.target, LURE_R) : null;
    if (!this.target) return;
    this.marker.position.copy(this.target);
    this.marker.rotation.y = this.t * 0.8;
    this.marker.scale.setScalar(1 + Math.sin(this.t * 6) * (this.near ? 0.12 : 0.04));
    this.markerMat.color.set(this.near ? RARITY[this.near.sp.rarity].color : '#ffffff');
  }
  nearest(p, R) {
    let best = null, bd = R;
    for (const f of this.fish) { const d = Math.hypot(f.pos.x - p.x, f.pos.z - p.z); if (d < bd) { bd = d; best = f; } }
    return best;
  }

  // ---------- 던지기 ----------
  cast() {
    if (!this.target) { this.say('물 위로 던져요!', '#ffb0b0', 0.8); this.sfx.miss(); this.reload = 0.3; return; }
    this.phase = 'cast'; this.timer = 0; this.flying = false;
    this.goal = this.target.clone().setY(0.05);
    this.chosen = this.near; // 겨냥한 물고기는 찌를 보고 멈칫한다
    this.setPose('back');
  }
  updateCast(dt) {
    this.timer += dt;
    const W = this.world;
    if (this.timer < 0.3) return;
    if (!this.flying) {
      this.flying = true; this.setPose('throw'); this.sfx.cast();
      this.from = W.nakssi.rodTip.getWorldPosition(V());
      this.dur = 0.45 + this.from.distanceTo(this.goal) * 0.028;
      W.showBobber(this.from); W.lineSag = 0.1;
    }
    const u = Math.min(1, (this.timer - 0.3) / this.dur);
    W.bobber.position.lerpVectors(this.from, this.goal, u);
    W.bobber.position.y += Math.sin(Math.PI * u) * 2.6;
    if (Math.random() < 0.6) this.spark(W.bobber.position, 1, [0xffffff, 0xbfe8ff], 0.4, 0.07);
    if (u < 1) return;
    W.splash(this.goal.x, this.goal.z); this.sfx.plop();
    this.spark(this.goal, 14, [0xffffff, 0xbfe8ff, 0x7fd0f0], 3.4);
    W.lineSag = 0.5; W.shake = Math.max(W.shake, 0.25);
    this.setPose('wait');
    this.phase = 'wait'; this.timer = 0; this.nib = 0;
    this.lure(this.fish.includes(this.chosen) ? this.chosen : this.nearest(this.goal, LURE_R));
    this.chosen = null;
  }
  lure(f) { this.lured = f; if (f) { f.scare = 0; f.excite = 0.45; this.sfx.nibble(); } }

  /** 찌에 끌린 물고기: 찌로 헤엄쳐 오고, 문 뒤에는 찌와 함께 끌려온다 */
  moveLured(f, dt, tint) {
    const { fw, right } = this.world.seaAxes(), sp = this.world.fishingSpot.pos, b = this.world.bobber.position;
    const d = V(b.x - sp.x, 0, b.z - sp.z), tl = d.dot(fw), ts = d.dot(right);
    f.excite = Math.max(0, (f.excite || 0) - dt);
    if (this.phase === 'wait' && f.excite <= 0) {
      const dl = tl - f.lane, ds = ts - f.side, L = Math.hypot(dl, ds), v = Math.min(L, 3.4 * dt);
      if (L > 0.01) { f.lane += (dl / L) * v; f.side += (ds / L) * v; }
      if (Math.abs(ds) > 0.15) f.dir = Math.sign(ds);
      f.y += (-0.35 - f.y) * Math.min(1, dt * 3);
      f.gap = L;
    } else if (this.phase !== 'wait') {
      if (this.phase === 'reel' && Math.abs(ts - f.side) > 0.02) f.dir = Math.sign(ts - f.side);
      f.lane = tl; f.side = ts; f.y = -0.3;
    }
    this.placeFish(f);
    const wild = this.phase === 'reel' ? 16 : 9;
    f.mat.map = f.frames[(Math.floor(this.t * wild) & 3) + (f.dir > 0 ? 0 : 4)];
    f.mat.color.copy(tint).multiplyScalar(1.1);
  }

  updateWait(dt, cancel) {
    this.timer += dt;
    const b = this.world.bobber.position, f = this.lured;
    b.y = 0.05 + Math.sin(this.t * 3) * 0.04;
    if (!f) {
      this.lure(this.nearest(this.goal, LURE_R * 0.8)); // 기다리는 동안 지나가는 물고기도 문다
      if (!this.lured && ((cancel && this.timer > 0.3) || this.timer > 5)) { if (!cancel) this.say('허탕… 다시 던져요', '#c8dcec', 0.9); this.backToAim(); }
      return;
    }
    if (cancel && f.gap > 0.6) this.say('쉿! 물 때까지 기다려요', '#fff4dc', 0.7);
    if (f.gap === undefined || f.gap > 0.35) return;
    // 톡, 톡 건드리다가 덥석
    this.nib += dt;
    b.y -= Math.max(0, Math.sin(this.nib * 14)) * 0.16;
    if (Math.floor(this.nib * 4.4) > Math.floor((this.nib - dt) * 4.4)) { this.sfx.nibble(); this.world.addRipple(b.x, b.z, 1.1); }
    if (this.nib > 0.75) {
      this.phase = 'bite'; this.timer = 0;
      this.sfx.bite(); this.world.splash(b.x, b.z); this.world.shake = Math.max(this.world.shake, 0.45);
      this.spark(b, 16, [0xffffff, 0xffe27a, 0x9fe0ff], 4);
      const p = this.scr(b); this.fx.ring(p.x, p.y, '#ffe27a', 260, 0.45); this.fx.lines = 0.5;
    }
  }
  updateBite(dt, action) {
    this.timer += dt;
    const b = this.world.bobber.position;
    b.y = -0.12 + Math.sin(this.t * 30) * 0.05;
    if (Math.random() < dt * 14) { this.spark(b, 2, [0xffffff, 0x9fe0ff], 2.6); this.world.addRipple(b.x, b.z, 1.4); }
    if (action) return this.hook();
    if (this.timer < BITE_T) return;
    const f = this.lured; this.lured = null; f.scare = 2; f.lane += 0.4;
    this.baits--; this.sfx.fail(); this.say('앗, 놓쳤다…', '#ffb0b0', 1.1);
    this.backToAim();
  }

  // ---------- 챔질! → 감기 ----------
  hook() {
    const f = this.lured, b = this.world.bobber.position, p = this.scr(b);
    this.phase = 'reel'; this.timer = 0; this.pull = 0.18; this.baits--;
    this.hookAt = b.clone(); this.setPose('yank'); this.world.lineSag = 0;
    this.stop01 = 0.13; // 순간 정지
    this.sfx.boom(); this.world.shake = 0.9;
    this.world.splash(b.x, b.z);
    this.spark(b, 44, [0xffffff, 0xfff6b0, 0xffd23f, 0x9fe0ff, 0xff9f3f], 7);
    const col = RARITY[f.sp.rarity].color;
    this.fx.flash(0.75); this.fx.lines = 1.1;
    this.fx.ring(p.x, p.y, '#ffffff', 520, 0.45, 5); this.fx.ring(p.x, p.y, col, 760, 0.65, 4);
    this.fx.burst(p.x, p.y, 50, [...WARM, col], 1100); this.fx.stars(p.x, p.y, 12, WARM, 260);
    this.say('히트!!', '#ffdf3f', 0.9, 143);
  }
  updateReel(dt, action, holding) {
    this.timer += dt;
    this.timeScale = (this.stop01 -= dt) > 0 ? 0.03 : 1;
    if (this.timer < 0.35) return;
    this.setPose('reel');
    const f = this.lured, rar = f.sp.rarity;
    if (action) { this.pull += (0.085 - rar * 0.007) * this.rod.reel; this.sfx.reel(); this.pump = 1; this.spark(this.world.bobber.position, 5, [0xffffff, 0x9fe0ff], 3.5); }
    if (holding) this.pull += (0.42 - rar * 0.03) * this.rod.reel * dt;
    this.pump = Math.max(0, (this.pump || 0) - dt * 6);
    this.pull = clamp(this.pull - (0.07 + rar * 0.025) * dt, 0.02, 1);
    if ((this.clk = (this.clk || 0) - dt) <= 0 && holding) { this.clk = 0.07; this.sfx.reel(); }
    // 물고기는 좌우로 버티며 앞쪽으로 끌려온다
    const { fw, right } = this.world.seaAxes(), sp = this.world.fishingSpot.pos;
    const near = V(sp.x, 0, sp.z).addScaledVector(fw, Math.max(4.2, this.laneBase - 0.4));
    const b = this.world.bobber.position, k = Math.pow(this.pull, 1.1), wob = Math.sin(this.t * 3.1) * 1.3 + Math.sin(this.t * 7.3) * 0.5;
    const want = this.hookAt.clone().lerp(near, k).addScaledVector(right, wob * (1 - k * 0.5));
    b.x += (want.x - b.x) * Math.min(1, dt * 7); b.z += (want.z - b.z) * Math.min(1, dt * 7);
    b.y = -0.05 + Math.sin(this.t * 22) * 0.06;
    if (Math.random() < dt * 26) this.spark(b, 2, [0xffffff, 0xcdf2ff, 0x7fd0f0], 3.2);
    if (Math.random() < dt * 5) this.world.addRipple(b.x, b.z, 1.5);
    this.world.shake = Math.max(this.world.shake, 0.14 + this.pull * 0.16);
    if (this.pull >= 1) this.startLeap();
  }

  // ---------- 수면을 뚫고 튀어 오른다 ----------
  startLeap() {
    const f = this.lured, b = this.world.bobber.position, p = this.scr(b), rar = f.sp.rarity, col = RARITY[rar].color;
    this.lured = null;
    this.fish.splice(this.fish.indexOf(f), 1);
    this.leapSprite = f.sprite; this.leapFish = f;
    f.sprite.renderOrder = 6; f.mat.opacity = 1; f.mat.color.setScalar(1);
    this.leapFrom = b.clone().setY(0);
    this.world.reelIn(); this.setPose('yank');
    this.phase = 'leap'; this.timer = 0; this.popped = false;
    for (let i = 0; i < 3; i++) this.world.splash(b.x + rand(-0.5, 0.5), b.z + rand(-0.5, 0.5));
    this.spark(b, 70, [0xffffff, 0xdff6ff, 0x9fe0ff, 0x5fb8e8], 9.5);
    this.sfx.boom(); this.sfx.splash(); this.world.shake = 1;
    this.fx.flash(0.45, '220,245,255'); this.fx.ring(p.x, p.y, '#dff6ff', 620, 0.6, 5);
    this.fx.burst(p.x, p.y, 70, SEA, 1300, { g: 1500 }); this.fx.burst(p.x, p.y, 20, [col, '#ffffff'], 900);
    for (const g of this.fish) if (g.pos.distanceTo(b) < 6) g.scare = 1.4;
    this.cur = { sp: f.sp, cm: Math.round(f.cm * 10) / 10 };
  }
  updateLeap(dt) {
    this.timer += dt;
    const DUR = 1.75, u = Math.min(1, this.timer / DUR), f = this.leapFish, cam = this.world.camera, s = this.leapSprite;
    this.timeScale = u > 0.3 && u < 0.85 ? 0.25 : 1; // 공중에서 슬로 모션
    // 물에서 카메라 앞까지 큰 포물선
    const front = cam.position.clone().addScaledVector(cam.getWorldDirection(V()), 5.2);
    const e = u < 0.42 ? 1 - (1 - u / 0.42) ** 2 : 1;
    s.position.lerpVectors(this.leapFrom, front, e);
    s.position.y += Math.sin(Math.PI * Math.min(1, e * 0.92)) * 1.4 + Math.sin(this.timer * 5) * 0.06;
    const w = fitLen(f.sp, 2.7, 1.5) * (0.5 + 0.5 * e);
    s.scale.set(w, w * f.asp, 1);
    f.mat.rotation = (1 - e) * Math.PI * 2 + Math.sin(this.timer * 26) * 0.12;
    f.mat.map = f.frames[Math.floor(this.timer * 16) & 3];
    if (u < 0.45) this.spark(s.position, 3, [0xffffff, 0x9fe0ff, 0xffe27a], 1.6, 0.08);
    if (!this.popped && u >= 0.42) {
      this.popped = true;
      const rar = f.sp.rarity, col = RARITY[rar].color;
      this.sfx.success(); this.fx.flash(0.6); this.world.shake = 0.8;
      this.fx.ring(VW / 2, VH / 2, col, 900, 0.7, 6); this.fx.ring(VW / 2, VH / 2, '#ffffff', 640, 0.5, 4);
      this.fx.burst(VW / 2, VH / 2, 70 + rar * 20, [...WARM, col], 1300); this.fx.stars(VW / 2, VH / 2, 18, ['#ffffff', col, '#ffe27a'], 420);
      this.fx.cannon(-1, 26); this.fx.cannon(1, 26);
    }
    if (u < 1) return;
    this.group.remove(s); this.leapSprite = null; this.timeScale = 1;
    this.setPose('cheer');
    this.fx.flash(1); this.startDice();
  }

  backToAim() { this.world.reelIn(); this.lured = null; this.afterCast(); }
  /** 월드 좌표 → 가상 UI 좌표 */
  scr(p) { const q = p.clone().project(this.world.camera); return this.toV((q.x * 0.5 + 0.5) * innerWidth, (-q.y * 0.5 + 0.5) * innerHeight); }
  /** 3D 도트 물보라·불티 */
  spark(p, n, cols, speed, size = 0.12) {
    for (let i = 0; i < n && this.parts.length < 160; i++) {
      const m = new THREE.Mesh(CUBE, partMat(cols[i % cols.length]));
      m.scale.setScalar(size);
      m.position.copy(p).setY(Math.max(0.08, p.y));
      const a = rand(0, Math.PI * 2), e = rand(0.5, 1.45), v = speed * rand(0.4, 1);
      this.group.add(m);
      this.parts.push({ m, size, v: V(Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v), life: rand(0.5, 1.1) });
    }
  }
  updateParts(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.v.y -= 14 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.scale.setScalar(p.size * Math.max(0.25, Math.min(1.2, p.life * 1.4)));
      if ((p.life -= dt) <= 0) { this.group.remove(p.m); this.parts.splice(i, 1); }
    }
  }

  afterCast() {
    this.reload = 0.25; this.timeScale = 1; this.timer = 0;
    this.setPose('ready');
    this.phase = this.baits <= 0 ? 'out' : 'aim';
  }
  toSummary() { this.phase = 'summary'; this.timer = 0; this.world.reelIn(); this.setPose(this.catches.length ? 'cheer' : null); if (this.catches.length) { this.fx.confetti(90); this.sfx.success(); } }

  // ---------- 행운 주사위 ----------
  startDice() {
    const c = this.cur;
    c.dice = rollDice();
    c.luck = c.dice.reduce((a, b) => a * b, 1) * this.rod.luck; // 좋은 낚싯대일수록 행운이 곱해진다
    c.mut = rollMutation(c.luck);
    c.coins = coinsFor(c.sp, c.cm, c.mut);
    if (c.mut >= 0 && MUTATIONS[c.mut].scale) c.cm = Math.round(c.cm * MUTATIONS[c.mut].scale * 10) / 10;
    c.odds = speciesOdds(this.spot, c.sp) * (c.mut >= 0 ? MUTATIONS[c.mut].odds : 1);
    c.landed = 0; c.shown = 1;
    // 확률이 낮을수록 공개 연출이 길어진다
    c.logOdds = Math.log10(c.odds);
    c.rev = Math.min(5.2, Math.max(2.0, 1.2 + 0.56 * c.logOdds));
    c.tier = -1; c.tierT = 0;
    this.dice3d.roll(c.dice);
    this.phase = 'dice';
    this.timer = 0;
  }
  updateDice(dt, action) {
    const c = this.cur, d = this.dice3d;
    this.timer += dt;
    if (action && this.timer > 0.3) this.timer = Math.max(this.timer, d.settleAt(3) + 0.1); // 넘기기
    const hits = d.hits(this.timer);
    while ((c.hit || 0) < hits) { this.sfx.dice(c.hit || 0); c.hit = (c.hit || 0) + 1; this.world.shake = Math.max(this.world.shake, 0.15); }
    const was = c.landed, settled = d.settled(this.timer);
    while (c.landed < settled) {
      const v = c.dice[c.landed], l = d.labelPos(c.landed), p = this.toV(l.x, l.y), hot = v >= 5;
      c.landed++; this.sfx.dice(v);
      this.fx.ring(p.x, p.y + 90, hot ? '#ff7a4a' : '#ffdf3f', hot ? 260 : 170, 0.4);
      this.fx.burst(p.x, p.y + 90, 8 + v * 5, hot ? ['#ff5f3f', '#ffd23f', '#ffffff'] : WARM, 380 + v * 90);
      c.luckT = 0;
    }
    c.luckT = (c.luckT ?? 1) + dt;
    if (was < 4 && c.landed === 4) this.luckBoom(c.luck);
    const target = c.dice.slice(0, c.landed).reduce((a, b) => a * b, 1);
    c.shown += (target - c.shown) * Math.min(1, dt * 10);
    d.update(this.timer);
    if (this.timer > d.settleAt(3) + 0.9) { c.shown = c.luck; d.hide(); this.phase = 'reveal'; this.timer = 0; c.tick = 0; }
  }
  luckBoom(luck) {
    const big = luck >= 100, col = big ? '#ff5fe0' : '#ffdf3f';
    this.fx.ring(VW / 2, 760, col, big ? 900 : 420, 0.6, 5); this.fx.burst(VW / 2, 760, big ? 90 : 36, [col, '#ffffff', '#ffd23f'], big ? 1300 : 800);
    if (big) { this.fx.flash(0.5, '255,190,245'); this.sfx.boom(); this.world.shake = 0.6; for (let i = 0; i < 4; i++) this.fx.after(i * 0.13, () => this.fx.firework(rand(300, 1620), rand(200, 600), RAINBOW)); }
  }
  /** 공개 연출 중 지금 보이는 확률의 log10 */
  revealLog(T) {
    const c = this.cur, k = Math.min(1, T / (c.rev - 0.2));
    return Math.pow(k, 1.15) * c.logOdds;
  }
  updateReveal(dt, action) {
    const c = this.cur, prev = this.timer, REV = c.rev;
    this.timer += dt;
    if (this.timer < REV) {
      if (action && prev > 0.2) this.timer = REV;
      if ((c.tick -= dt) <= 0) { c.tick = 0.07; this.sfx.tick(); }
    }
    // 단계(BIG, HUGE, …)를 넘을 때마다 외치기
    c.tierT += dt;
    const logn = this.revealLog(Math.min(this.timer, REV));
    let tier = -1;
    TIERS.forEach(([v], i) => { if (logn >= Math.log10(v)) tier = i; });
    if (tier > c.tier) { c.tier = tier; c.tierT = 0; this.sfx.tier(tier); this.world.shake = Math.max(this.world.shake, 0.3 + tier * 0.1); if (this.timer < REV) this.tierBoom(tier); }
    if (this.timer < REV && (c.suck = (c.suck || 0) - dt) <= 0) { c.suck = 0.05; this.fx.suck(VW / 2, FY, 2 + Math.floor(logn * 0.9), ['#ffffff', tier >= 0 ? TIERS[tier][2] : '#fff4dc']); }
    if (prev < REV && this.timer >= REV) {
      this.sfx.reveal(); this.sfx.boom();
      this.finale();
      if (c.mut >= 0 || c.sp.rarity >= 3) this.sfx.success();
      this.world.shake = c.mut >= 1 ? 1 : 0.6;
    }
    if (this.timer > REV + 0.6 && (action || this.timer > REV + 5.5)) {
      this.catches.push({ sp: c.sp, cm: c.cm, mut: c.mut, coins: c.coins });
      this.coins += c.coins;
      this.cur = null;
      this.fx.clear();
      this.afterCast();
    }
  }

  /** BIG! HUGE! … 단계를 넘을 때 */
  tierBoom(i) {
    const col = TIERS[i][2], x = VW / 2;
    this.fx.flash(0.28 + i * 0.05); this.fx.lines = 0.5 + i * 0.12;
    this.fx.ring(x, FY, col, 520 + i * 90, 0.55, 5); this.fx.ring(x, FY, '#ffffff', 380 + i * 70, 0.4, 3);
    this.fx.burst(x, FY, 26 + i * 12, [col, '#ffffff', '#ffe27a'], 850 + i * 130);
    if (i >= 2) { this.fx.cannon(-1, 10 + i * 4, [col, '#ffffff', '#ffd23f']); this.fx.cannon(1, 10 + i * 4, [col, '#ffffff', '#ffd23f']); }
    if (i >= 3) for (let k = 0; k < i - 1; k++) this.fx.after(k * 0.09, () => { this.fx.bolt(rand(100, 1820), -40, x + rand(-260, 260), FY + rand(-90, 90), col); this.sfx.zap(); });
  }
  /** 마지막 공개: 희귀할수록 길고 크게 */
  finale() {
    const c = this.cur, fx = this.fx, x = VW / 2, mut = c.mut >= 0 ? MUTATIONS[c.mut] : null, col = mut ? mut.color : RARITY[c.sp.rarity].color;
    const lv = Math.max(c.tier, 0), cols = c.mut >= 2 ? RAINBOW : [col, '#ffffff', '#ffd23f'];
    fx.flash(1); fx.lines = 1;
    [[col, 1100, 0.8, 7], ['#ffffff', 800, 0.6, 5], [col, 520, 0.45, 4]].forEach((a, i) => fx.after(i * 0.09, () => fx.ring(x, FY, ...a)));
    fx.burst(x, FY, 90 + lv * 16, cols, 1500);
    fx.cannon(-1, 40); fx.cannon(1, 40); fx.confetti(60 + lv * 22);
    for (let i = 0; i < 3 + lv * 2; i++) fx.after(0.25 + i * 0.2, () => { if (this.phase === 'reveal') { fx.firework(rand(180, 1740), rand(130, 620), cols.length > 3 ? cols : [...cols, ...RAINBOW]); this.sfx.pop(); } });
    if (mut) for (let i = 0; i < 5; i++) fx.after(i * 0.1, () => { fx.bolt(rand(100, 1820), -40, x + rand(-200, 200), FY, mut.color); this.sfx.zap(); });
    for (let i = 0; i < 12; i++) fx.after(0.3 + i * 0.25, () => { if (this.phase === 'reveal') fx.stars(x, FY, 4 + lv, ['#ffffff', col], 420); });
    // 동전이 왼쪽 아래 지갑으로 날아간다
    fx.onCoin = () => { this.sfx.coin(); fx.stars(80, VH - 98, 1, ['#ffd23f'], 20); };
    fx.after(1.15, () => { if (this.phase === 'reveal') fx.coins(Math.min(40, 8 + Math.round(Math.sqrt(c.coins))), x, FY + 350, 70, VH - 98); });
  }

  // ======================= DRAW (오버레이) =======================
  draw() {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    if (this.phase === 'idle' || this.phase === 'done') return;
    c.imageSmoothingEnabled = false;
    if (['intro', 'aim', 'cast', 'wait', 'out'].includes(this.phase)) this.drawLabels();
    c.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    this.fx.speedLines(c, VW / 2, VH / 2, this.fx.lines);
    if (['aim', 'wait', 'bite', 'reel', 'leap'].includes(this.phase)) this.drawFishing();
    this.drawUI();
    this.fx.draw(c);
    if (this.phase === 'reveal') this.drawRevealText();
    if (this.phase === 'dice') this.drawDiceText();
  }

  // 물고기 머리 위 등급 이름표 (화면 좌표)
  drawLabels() {
    const c = this.ctx, cam = this.world.camera, k = Math.max(0.6, this.s * 1.4);
    for (const f of this.fish) {
      const top = f.pos.clone().add(V(0, f.size * f.asp * 0.5 + 0.25, 0)).project(cam);
      if (top.z > 1) continue;
      const x = (top.x * 0.5 + 0.5) * innerWidth, y = (-top.y * 0.5 + 0.5) * innerHeight;
      const r = RARITY[f.sp.rarity];
      if (f === this.near && this.phase === 'aim') { text(c, f.sp.name, x, y - 12, 26 * k, r.color, 'center', true, 22); continue; }
      if (f === this.lured) { text(c, f.gap > 0.35 || f.gap === undefined ? '!' : '♪', x, y - 12, 40 * k, '#ffe27a', 'center', true, 22); continue; }
      text(c, r.name, x, y - 8, (f.sp.rarity >= 3 ? 26 : 18) * k, r.color, 'center', true, 14);
    }
  }

  // 조준 표시 / 입질 느낌표 / 감기 게이지 / 튀어 오를 때 글자
  drawFishing() {
    const c = this.ctx, T = this.timer;
    if (this.phase === 'aim') {
      const p = this.toV(this.aim.x, this.aim.y), g = 34 + Math.sin(this.t * 6) * 4, col = !this.target ? '#ff8a7a' : this.near ? '#ffe27a' : '#ffffff';
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (const [o, k] of [[3, '#2a1608'], [0, col]]) {
        c.fillStyle = k;
        const x = p.x + sx * g, y = p.y + sy * g;
        c.fillRect(x - (sx > 0 ? 18 : 0) - o, y - 3 - o, 18 + 2 * o, 6 + 2 * o); c.fillRect(x - 3 - o, y - (sy > 0 ? 18 : 0) - o, 6 + 2 * o, 18 + 2 * o);
      }
      if (!this.target) text(c, '물 위로!', p.x, p.y + 74, 22, '#ffb0a0', 'center', true);
    }
    if (this.phase === 'bite') {
      const p = this.scr(this.world.bobber.position), k = Math.min(1, T / 0.12), left = 1 - T / BITE_T;
      this.fx.edge(c, '#ffd23f', 0.5 + Math.sin(this.t * 24) * 0.4);
      text(c, '!', p.x, p.y - 150 - Math.abs(Math.sin(this.t * 11)) * 22, 132 * (2 - k), '#ff5040', 'center', true);
      text(c, this.touchMode ? '지금 탭!' : '지금 클릭!', VW / 2, 300, 88 + Math.sin(this.t * 22) * 8, '#ffe27a', 'center', true);
      bar(c, VW / 2 - 260, 380, 520, 26, left, left < 0.35 ? '#ff5040' : '#ffd23f');
    }
    if (this.phase === 'reel' && T > 0.35) {
      const sh = (this.pump || 0) * 8, y = 860;
      this.fx.edge(c, '#5fd3ff', 0.2 + this.pull * 0.6);
      text(c, this.touchMode ? '연타! 연타!' : '클릭 연타! (꾹 눌러도 감겨요)', VW / 2, y - 70, 44 + sh, '#fff4dc', 'center', true);
      bar(c, VW / 2 - 420 + rand(-sh, sh), y - 24 + rand(-sh, sh), 840, 48, this.pull, this.pull > 0.75 ? '#ffd23f' : '#5fd3ff');
      text(c, '🎣', VW / 2 - 470, y, 55, '#fff', 'center'); text(c, '🐟', VW / 2 + 470 + Math.sin(this.t * 26) * 6, y, 55, '#fff', 'center');
    }
    if (this.phase === 'leap' && this.popped) {
      const r = RARITY[this.cur.sp.rarity], k = Math.min(1, (T - 0.73) / 0.16), pop = 2.2 - 1.2 * k;
      c.save(); c.translate(VW / 2, 200); c.rotate(-0.05 + Math.sin(T * 9) * 0.02); c.scale(pop, pop);
      text(c, '잡았다!!', 0, 0, 132, '#ffdf3f', 'center', true); c.restore();
      text(c, `${'★'.repeat(r.stars)} ${this.cur.sp.name}`, VW / 2, 880, 77, r.color, 'center', true);
    }
  }

  drawUI() {
    const c = this.ctx;
    // 왼쪽 아래: 장소 / 미끼 / 코인
    const py = VH - 210;
    panel(c, 24, py, 330, 140);
    text(c, `📍 ${this.spotName}`, 48, py + 32, 33, '#fff4dc', 'left');
    text(c, '미끼', 48, py + 76, 22, '#f2c46a', 'left');
    const bw = 216 / this.rod.baits;
    for (let i = 0; i < this.rod.baits; i++) { c.fillStyle = i < this.baits ? '#fff4dc' : '#6b4a30'; c.fillRect(118 + i * bw, py + 70, bw - 8, 12); }
    text(c, `🪙 ${fmt(this.coins)}   🐟 ${this.catches.length}`, 48, py + 112, 22, '#ffd23f', 'left');

    if (this.phase === 'intro') {
      const k = Math.min(1, this.timer * 4);
      c.globalAlpha = clamp((1.3 - this.timer) * 4, 0, 1);
      panel(c, VW / 2 - 470, 150, 940, 120);
      text(c, '물고기 앞에 찌를 던져요!', VW / 2, 210, 66 * (0.7 + 0.3 * k), '#ffdf3f', 'center', true);
      c.globalAlpha = 1;
    }
    const hints = this.touchMode ? {
      aim: '물고기 근처를 탭하면 찌를 던져요 · 고리 색이 바뀌면 그 물고기가 물어요',
      wait: '물고기가 다가와요… 느낌표가 뜨면 탭!',
      reveal: '화면을 탭하면 계속', summary: '화면을 탭하면 돌아가요',
    } : {
      aim: '마우스 / ←→↑↓ 던질 곳 · 클릭 / SPACE 던지기 · 고리 색이 바뀌면 그 물고기가 물어요 · Esc 그만하기',
      wait: '물고기가 다가와요… 느낌표가 뜨면 클릭 / SPACE!',
      reveal: 'SPACE / 클릭으로 계속', summary: 'SPACE / 클릭으로 돌아가기',
    };
    if (hints[this.phase] && !(this.phase === 'reveal' && this.timer < this.cur.rev + 1.6)) {
      panel(c, VW / 2 - 600, VH - 74, 1200, 52);
      text(c, hints[this.phase], VW / 2, VH - 48, 22, '#fff4dc', 'center');
    }
    if (this.phase === 'dice') this.drawDice();
    if (this.phase === 'reveal') this.drawReveal();
    if (this.phase === 'summary') this.drawSummary();
    if (this.msg) {
      const a = Math.min(1, (this.msg.dur - this.msg.t) * 3, this.msg.t * 6);
      c.globalAlpha = Math.max(0, a);
      text(c, this.msg.text, VW / 2, 330, this.msg.size * (1 + Math.max(0, 0.25 - this.msg.t) * 2), this.msg.color, 'center', true);
      c.globalAlpha = 1;
    }
  }

  dim(a) { const c = this.ctx; c.fillStyle = `rgba(24,14,8,${a})`; c.fillRect(-this.ox / this.s, -this.oy / this.s, innerWidth / this.s, innerHeight / this.s); }

  drawDice() {
    const c = this.ctx, cur = this.cur;
    this.dim(0.5);
    this.fx.rays(c, VW / 2, 480, this.t * 0.25, '#ffd98a', 0.05 + cur.landed * 0.03);
    text(c, '행운 주사위!', VW / 2, 200, 55, '#fff4dc', 'center', true);
  }
  drawDiceText() {
    const c = this.ctx, cur = this.cur;
    text(c, '행운 주사위!', VW / 2, 200, 55, '#fff4dc', 'center', true);
    // 멈춘 주사위 위에 배수 표시 (주사위 자체는 위쪽 3D 캔버스)
    for (let i = 0; i < cur.landed; i++) {
      const p = this.toV(this.dice3d.labelPos(i).x, this.dice3d.labelPos(i).y);
      text(c, `×${cur.dice[i]}`, p.x, p.y - 20, cur.dice[i] >= 5 ? 66 : 44, cur.dice[i] >= 5 ? '#ff7a4a' : '#ffdf3f', 'center', true);
    }
    const luck = Math.round(cur.shown), big = luck >= 100, pop = 1 + Math.max(0, 0.3 - (cur.luckT ?? 1)) * 1.6;
    text(c, `LUCK ×${fmt(luck)}`, VW / 2, 760, (big ? 121 : 77) * pop, big ? RAINBOW[Math.floor(this.t * 10) % 7] : '#ffdf3f', 'center', true);
  }

  drawTier(y, size) {
    const c = this.ctx, cur = this.cur;
    if (cur.tier < 0) return;
    const [, word, col] = TIERS[cur.tier], k = Math.min(1, cur.tierT / 0.18);
    const pop = k < 1 ? 1.6 - 0.6 * k : 1 + Math.sin(cur.tierT * 8) * 0.03;
    c.save();
    c.translate(VW / 2, y);
    c.rotate(Math.sin(cur.tierT * 5) * 0.04 - 0.04);
    c.scale(pop, pop);
    text(c, word, 0, 0, size + cur.tier * 6, col, 'center', true);
    c.restore();
  }

  // 물고기는 처음부터 제 모습 그대로. 확률이 낮아질수록 커지고 빛난다
  drawReveal() {
    const c = this.ctx, cur = this.cur, T = this.timer, REV = cur.rev, cx = VW / 2, L0 = fitLen(cur.sp, 400, 260);
    const done = T >= REV, logn = this.revealLog(Math.min(T, REV)), mut = cur.mut >= 0 ? MUTATIONS[cur.mut] : null, r = RARITY[cur.sp.rarity];
    const col = done ? (mut ? mut.color : r.color) : cur.tier >= 0 ? TIERS[cur.tier][2] : '#fff4dc', heat = Math.min(1, logn / 6);
    this.dim(0.62);
    this.fx.rays(c, cx, FY, this.t * (done ? 0.5 : 0.3 + heat * 1.4), col, done ? 0.26 : 0.07 + heat * 0.2);
    if (done) this.fx.rays(c, cx, FY, -this.t * 0.35, '#ffffff', 0.09, 10);
    this.fx.edge(c, col, done ? 0.6 + Math.sin(this.t * 5) * 0.2 : heat * (0.7 + Math.sin(this.t * 18) * 0.3));
    const punch = Math.max(0, 0.22 - cur.tierT) * (cur.tier >= 0 ? 1.6 : 0);            // 단계를 넘을 때 쿵 커진다
    const u = done ? Math.min(1, (T - REV) / 0.35) : 0, pop = done ? 1 + Math.sin(u * Math.PI) * 0.35 : 1 + punch;
    const L = L0 * growScale(logn) * pop, sh = done ? 0 : 2 + logn * 3;
    const x = cx + Math.sin(T * 61) * sh, y = FY + Math.cos(T * 47) * sh * 0.5 + (done ? Math.sin(this.t * 2.4) * 12 : 0);
    // 색 테두리 빛
    const look = done ? mutatedLook(cur.sp, cur.mut, this.t) : cur.sp, gl = done ? 12 : cur.tier >= 0 ? 6 + cur.tier * 1.5 : 0;
    if (gl) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) drawFish(c, cur.sp, x + dx * gl, y + dy * gl, L, 1, this.t, { silhouette: true, silColor: col, wag: 1.8 });
    drawFish(c, look, x, y, L, 1, this.t, { wag: done ? 1.5 : 1.8 });
  }
  drawRevealText() {
    const c = this.ctx, cur = this.cur, T = this.timer, REV = cur.rev, cx = VW / 2, r = RARITY[cur.sp.rarity];
    if (T < REV) {
      const n = Math.max(2, Math.pow(10, this.revealLog(T))), pop = 1 + Math.max(0, 0.2 - cur.tierT) * 1.5;
      text(c, `${fmt(n)}분의 1`, cx, FY + 290, (cur.tier >= 3 ? 99 : 77) * pop, cur.tier >= 0 ? TIERS[cur.tier][2] : '#fff4dc', 'center', true);
      text(c, `LUCK ×${fmt(cur.luck)}`, cx, 960, 33, '#ffdf3f', 'center', true);
      this.drawTier(120, 99);
      return;
    }
    // 이름 → 확률 → 동전 순서로 도장 찍듯 등장
    const mut = cur.mut >= 0 ? MUTATIONS[cur.mut] : null, t = T - REV;
    const stamp = (at, s, y, size, col) => { const k = (t - at) / 0.14; if (k > 0) text(c, s, cx, y, size * (k < 1 ? 2.2 - 1.2 * k : 1), col, 'center', true); };
    this.drawTier(80, 77);
    const rb = cur.mut >= 2 ? RAINBOW[Math.floor(this.t * 9) % 7] : mut && mut.color;
    if (mut) stamp(0.25, `✦ ${mut.name} ✦`, 176, 77, rb);
    stamp(0.4, cur.sp.name, FY + 262, 99, '#fff4dc');
    stamp(0.6, `${'★'.repeat(r.stars)} ${r.name}`, FY + 340, 44, r.color);
    stamp(0.8, `${cur.cm.toFixed(1)} cm · ${fmt(cur.odds)}분의 1`, FY + 396, 33, '#f2c46a');
    if (t > 1) text(c, `+${fmt(cur.coins * Math.min(1, (t - 1) / 0.9))} 🪙`, cx, FY + 460, 66, '#ffd23f', 'center', true);
  }

  drawSummary() {
    const c = this.ctx, rows = this.catches;
    this.dim(0.55);
    const ph = 220 + Math.max(1, rows.length) * 64, px = VW / 2 - 520, py = Math.max(60, VH / 2 - ph / 2 - 30);
    panel(c, px, py, 1040, ph);
    text(c, '낚시 끝!', VW / 2, py + 56, 55, '#ffdf3f', 'center', true);
    if (!rows.length) text(c, '이번엔 한 마리도 못 잡았어요…', VW / 2, py + 150, 33, '#fff4dc', 'center');
    rows.forEach((k, i) => {
      const y = py + 130 + i * 64, r = RARITY[k.sp.rarity], mut = k.mut >= 0 ? MUTATIONS[k.mut] : null;
      drawFish(c, mutatedLook(k.sp, k.mut, this.t), px + 90, y, fitLen(k.sp, 100, 56), 1, this.t);
      text(c, k.sp.name, px + 160, y, 33, '#fff4dc', 'left');
      text(c, r.name, px + 400, y, 22, r.color, 'left');
      if (mut) text(c, mut.name, px + 500, y, 22, mut.color, 'left');
      text(c, `${k.cm.toFixed(1)}cm`, px + 640, y, 22, '#f2c46a', 'left');
      text(c, `+${fmt(k.coins)} 🪙`, px + 1000, y, 33, '#ffd23f', 'right');
    });
    text(c, `합계 ${fmt(this.coins)} 🪙`, VW / 2, py + ph - 44, 44, '#ffd23f', 'center', true);
  }
}

const FY = 470; // 공개 화면에서 물고기 중심 높이
const CUBE = new THREE.BoxGeometry(1, 1, 1), PMATS = {};
const partMat = (c) => (PMATS[c] ||= new THREE.MeshBasicMaterial({ color: c, fog: false }));
function bar(c, x, y, w, h, k, col) {
  panel(c, x - 8, y - 8, w + 16, h + 16);
  c.fillStyle = '#2a1608'; c.fillRect(x, y, w, h);
  const f = Math.round((w * clamp(k, 0, 1)) / 12) * 12;
  c.fillStyle = col; c.fillRect(x, y, f, h);
  c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(x, y, f, 6);
}

// 나무 판자 느낌의 도트 패널 (따뜻한 갈색 + 금색 테두리)
function panel(c, x, y, w, h) { panelColor(c, x, y, w, h, 'rgba(74,44,26,0.94)', '#f2c46a'); }
function panelColor(c, x, y, w, h, fill, border) {
  const b = 4;
  x = Math.round(x); y = Math.round(y);
  c.fillStyle = '#2a1608';
  c.fillRect(x + b, y - b, w - 2 * b, h + 2 * b); c.fillRect(x - b, y + b, w + 2 * b, h - 2 * b); c.fillRect(x, y, w, h);
  c.fillStyle = border;
  c.fillRect(x + b, y, w - 2 * b, h); c.fillRect(x, y + b, w, h - 2 * b);
  c.fillStyle = fill;
  c.fillRect(x + 2 * b, y + b, w - 4 * b, h - 2 * b); c.fillRect(x + b, y + 2 * b, w - 2 * b, h - 4 * b);
}
const FONT = 'Galmuri,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","WenQuanYi Zen Hei",sans-serif';
function text(c, s, x, y, size, color, align = 'left', stroke = false, min = 22) {
  size = Math.max(min, Math.round(size / 11) * 11);
  c.font = `bold ${size}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  if (stroke) { c.lineWidth = Math.round(size / 11) * 2; c.lineJoin = 'miter'; c.strokeStyle = '#2a1608'; c.strokeText(s, x, y); }
  c.fillStyle = color;
  c.fillText(s, x, y);
}

export { text, panel, VW, VH, LURE_R, BITE_T };
