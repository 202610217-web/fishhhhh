// 3D 작살 사냥: 섬 바다 위에서 바로 한다.
// 물고기는 반투명한 물 아래에서 헤엄치는 도트 스프라이트, 조준경은 화면 위 오버레이.
// 흐름: intro → aim(조준) → shot(작살 비행) → hit(폭발) → dice(행운 주사위) → reveal(확률·변이 공개) → … → summary
import * as THREE from 'three';
import { Dice3D } from './dice3d.js';
import { pickSpecies, drawFish, RARITY, FISH, MUTATIONS, rollDice, rollMutation, coinsFor, mutatedLook, spriteAspect, fitLen } from './fish.js';

const VW = 1920, VH = 1080;          // 오버레이 UI 가상 해상도
const AMMO = 6, RELOAD = 0.5, SPEED = 32;
const LANES = [0, 3, 6, 9];   // 물이 깊어지는 지점부터의 바다 쪽 거리(m)
const MAX_FISH = 10, SIDE = 15;
const SCOPE_R = 150, SCOPE_ZOOM = 2.0;
// 확률(N분의 1)이 이 값을 넘을 때마다 크게 외친다
const TIERS = [
  [10, 'BIG!', '#9fe870'], [100, 'HUGE!', '#5fd3ff'], [1e3, 'GIGANTIC!', '#ffd23f'], [1e4, 'MASSIVE!', '#ff9f3f'],
  [1e5, 'COLOSSAL!', '#ff5f5f'], [1e6, 'TITANIC!', '#ff5fe0'], [1e7, 'GODLIKE!', '#fff3a0'],
];
const silScale = (logn) => Math.min(1.4, 0.5 + 0.13 * logn); // 확률이 낮을수록 실루엣이 커진다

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
function framesFor(sp) {
  let fr = texCache.get(sp.id);
  if (fr) return fr;
  const gw = 48, asp = spriteAspect(sp), gh = Math.round(gw * asp);
  fr = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const f = i & 3, dir = i < 4 ? 1 : -1;
    const cv = Object.assign(document.createElement('canvas'), { width: gw + 2, height: gh + 2 });
    drawFish(cv.getContext('2d'), sp, (gw + 2) / 2, (gh + 2) / 2, gw, dir, (f + 0.5) / 5.5, { px: 1 });
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  texCache.set(sp.id, fr);
  return fr;
}

export class Hunt {
  constructor(canvas, world, sfx, diceCanvas) {
    this.dice3d = new Dice3D(diceCanvas);
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.sfx = sfx;
    this.phase = 'idle';
    this.t = 0;
    this.group = new THREE.Group();
    world.scene.add(this.group);
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(V(0, 1, 0), 0.6); // y = -0.6
    this.resize();
    addEventListener('resize', () => this.resize());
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
    this.ammo = AMMO;
    this.reload = 0;
    this.aim = { x: innerWidth / 2, y: innerHeight * 0.58 };
    this.mouseActive = false;
    this.clearFish();
    // 물이 충분히 깊어지는 거리부터 물고기 줄을 깐다 (해변은 얕은 곳이 길다)
    const { fw } = this.world.huntAxes(), sp0 = this.world.fishingSpot.pos;
    this.laneBase = 5;
    for (let d = 3; d < 25; d += 0.5) if (this.world.terrainAt(sp0.x + fw.x * d, sp0.z + fw.z * d) < -1.4) { this.laneBase = Math.max(5, d + 0.5); break; }
    this.world.hunting.lookDist = this.laneBase + 5;
    this.fish = [];
    for (let i = 0; i < 7; i++) { const f = this.spawnFish(true); if (f) this.fish.push(f); }
    this.spawnT = 0.6;
    this.harpoon = null;
    this.parts = [];
    this.flash = 0;
    this.catches = [];
    this.coins = 0;
    this.cur = null;
    this.msg = null;
    this.ended = false;
  }

  clearFish() {
    for (const f of this.fish || []) this.group.remove(f.sprite);
    for (const p of this.parts || []) this.group.remove(p.m);
    if (this.harpoon) { this.group.remove(this.harpoon.obj); this.group.remove(this.harpoon.rope); }
    this.fish = [];
    this.parts = [];
    this.harpoon = null;
  }
  stop() { this.clearFish(); this.dice3d.hide(); this.phase = 'idle'; }

  // ---------- 물고기 ----------
  isWater(p, y) { return this.world.terrainAt(p.x, p.z) < y - 0.5; }
  fishPos(f) {
    const { fw, right } = this.world.huntAxes(), sp = this.world.fishingSpot.pos;
    return V(sp.x, f.y, sp.z).addScaledVector(fw, f.lane).addScaledVector(right, f.side);
  }
  spawnFish(initial) {
    const sp = pickSpecies(this.spot, 0);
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
    f.mat = new THREE.SpriteMaterial({ map: f.frames[0], alphaTest: 0.5, fog: false });
    f.sprite = new THREE.Sprite(f.mat);
    f.sprite.renderOrder = 1;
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
      let v = f.speed * slow * (f.scare > 0 ? 2.6 : 1);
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
      f.mat.color.setRGB(1 - deep * 0.3, 1 - deep * 0.1, 1).multiply(tint).multiplyScalar(1.5);
      if (Math.abs(f.side) > SIDE + 2) { this.group.remove(f.sprite); this.fish.splice(i, 1); }
    }
    if ((this.spawnT -= dt) <= 0 && this.fish.length < MAX_FISH) {
      const f = this.spawnFish(false);
      if (f) this.fish.push(f);
      this.spawnT = rand(0.5, 1.2);
    }
  }

  say(text, color = '#fff', dur = 1.4) { this.msg = { text, color, t: 0, dur }; }

  // ======================= UPDATE =======================
  update(dt, input) {
    this.t += dt;
    if (this.msg && (this.msg.t += dt) > this.msg.dur) this.msg = null;
    const tap = input.tap && input.tapPos ? input.tapPos : null;
    const action = input.wasPressed('Space', 'Enter') || input.mouse.clicked || !!tap;
    this.flash = Math.max(0, this.flash - dt * 3);
    this.reload = Math.max(0, this.reload - dt);
    this.updateParts(dt);
    this.updateFish(dt);
    if (['intro', 'aim', 'shot'].includes(this.phase)) this.updateAim(dt, input);
    this.world.hunting.aimPoint.copy(this.aimWorld() || this.world.hunting.aimPoint);

    switch (this.phase) {
      case 'intro':
        if ((this.timer += dt) > 1.3) this.phase = 'aim';
        break;
      case 'aim':
        if (input.wasPressed('Escape')) { this.toSummary(); break; }
        if (tap) { this.aim.x = tap.x; this.aim.y = tap.y; }
        if (action && this.reload <= 0 && this.ammo > 0) this.fire();
        break;
      case 'shot': this.updateHarpoon(dt); break;
      case 'hit': if ((this.timer += dt) > 0.75) this.startDice(); break;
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
  aimWorld() {
    const hit = this.rayAt(this.aim.x, this.aim.y).intersectPlane(this.plane, V());
    return hit;
  }

  fire() {
    const ray = this.rayAt(this.aim.x, this.aim.y);
    let target = ray.intersectPlane(this.plane, V());
    if (!target || target.distanceTo(ray.origin) > 60) target = ray.origin.clone().addScaledVector(ray.direction, 40);
    const start = this.world.gunTip.getWorldPosition(V());
    const obj = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: 0xe9eef2 });
    obj.add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 5).rotateX(Math.PI / 2).translate(0, 0, -0.55), m));
    obj.add(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.25, 6).rotateX(Math.PI / 2), m));
    const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([start, start]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    rope.frustumCulled = false;
    this.group.add(obj, rope);
    obj.position.copy(start);
    obj.lookAt(target);
    this.world.gunSpear.visible = false;
    this.harpoon = { obj, rope, start, target, t: 0, dur: start.distanceTo(target) / SPEED, ray: ray.clone(), splashed: false };
    this.ammo--;
    this.phase = 'shot';
    this.world.shake = Math.max(this.world.shake, 0.3);
    this.sfx.shoot();
  }

  updateHarpoon(dt) {
    const h = this.harpoon;
    h.t += dt;
    const u = Math.min(1, h.t / Math.max(0.05, h.dur));
    h.obj.position.lerpVectors(h.start, h.target, u);
    const tip = this.world.gunTip.getWorldPosition(V());
    h.rope.geometry.setFromPoints([tip, h.obj.position]);
    if (!h.splashed && h.obj.position.y < 0) { h.splashed = true; this.world.splash(h.obj.position.x, h.obj.position.z); this.sfx.plop(); }
    if (u < 1) return;

    // 도착: 쏠 때의 조준선(카메라 → 조준점)에 걸친 물고기 중 가장 앞의 것을 맞힌다
    let best = null, bestT = 1e9;
    for (const f of this.fish) {
      const r = Math.max(f.size * 0.42, f.size * f.asp * 0.42) + 0.18;
      if (h.ray.distanceToPoint(f.pos) < r) {
        const t = f.pos.clone().sub(h.ray.origin).dot(h.ray.direction);
        if (t < bestT) { best = f; bestT = t; }
      }
    }
    if (best) this.hit(best);
    else {
      this.sfx.miss();
      this.say('빗나감!', '#ffb0b0', 0.9);
      for (const f of this.fish) if (f.pos.distanceTo(h.target) < 4) { f.scare = 1.4; }
      this.endHarpoon();
      this.afterShot();
    }
  }
  endHarpoon() {
    if (!this.harpoon) return;
    this.group.remove(this.harpoon.obj, this.harpoon.rope);
    this.harpoon = null;
    this.world.gunSpear.visible = true;
  }

  hit(f) {
    this.fish.splice(this.fish.indexOf(f), 1);
    this.group.remove(f.sprite);
    this.endHarpoon();
    this.sfx.boom();
    this.world.shake = 1;
    this.flash = 1;
    this.world.splash(f.pos.x, f.pos.z);
    const cols = [0xfff6c8, 0xffd23f, 0xff9f3f, 0xff5f3f, 0xffffff];
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: cols[i % cols.length], fog: false }));
      m.position.copy(f.pos).setY(Math.max(0.1, f.pos.y));
      const a = rand(0, Math.PI * 2), e = rand(0.3, 1.3), sp = rand(3, 8);
      this.group.add(m);
      this.parts.push({ m, v: V(Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp), life: rand(0.5, 1) });
    }
    for (const g of this.fish) if (g.pos.distanceTo(f.pos) < 5) g.scare = 1.2;
    this.cur = { sp: f.sp, cm: Math.round(f.cm * 10) / 10 };
    this.phase = 'hit';
    this.timer = 0;
    this.say('명중!', '#ffdf3f', 0.9);
  }
  updateParts(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.v.y -= 14 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.scale.setScalar(Math.max(0.1, p.life));
      if ((p.life -= dt) <= 0) { this.group.remove(p.m); this.parts.splice(i, 1); }
    }
  }

  afterShot() {
    this.reload = RELOAD;
    if (this.ammo <= 0) { this.phase = 'out'; this.timer = 0; } else this.phase = 'aim';
  }
  toSummary() { this.phase = 'summary'; this.timer = 0; this.endHarpoon(); }

  // ---------- 행운 주사위 ----------
  startDice() {
    const c = this.cur;
    c.dice = rollDice();
    c.luck = c.dice.reduce((a, b) => a * b, 1);
    c.mut = rollMutation(c.luck);
    c.coins = coinsFor(c.sp, c.cm, c.mut);
    if (c.mut >= 0 && MUTATIONS[c.mut].scale) c.cm = Math.round(c.cm * MUTATIONS[c.mut].scale * 10) / 10;
    c.odds = speciesOdds(this.spot, c.sp) * (c.mut >= 0 ? MUTATIONS[c.mut].odds : 1);
    c.landed = 0; c.shown = 1;
    // 확률이 낮을수록 공개 연출이 길어진다
    c.logOdds = Math.log10(c.odds);
    c.rev = Math.min(4.6, Math.max(1.8, 1.1 + 0.5 * c.logOdds));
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
    const settled = d.settled(this.timer);
    while (c.landed < settled) { c.landed++; this.sfx.tick(); }
    const target = c.dice.slice(0, c.landed).reduce((a, b) => a * b, 1);
    c.shown += (target - c.shown) * Math.min(1, dt * 10);
    d.update(this.timer);
    if (this.timer > d.settleAt(3) + 0.9) { c.shown = c.luck; d.hide(); this.phase = 'reveal'; this.timer = 0; c.tick = 0; }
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
    if (tier > c.tier) { c.tier = tier; c.tierT = 0; this.sfx.tier(tier); this.world.shake = Math.max(this.world.shake, 0.25 + tier * 0.08); }
    if (prev < REV && this.timer >= REV) {
      this.sfx.reveal();
      if (c.mut >= 0 || c.sp.rarity >= 3) this.sfx.success();
      this.flash = 0.8;
      this.world.shake = c.mut >= 1 ? 0.7 : 0.25;
    }
    if (this.timer > REV + 0.6 && (action || this.timer > REV + 4.5)) {
      this.catches.push({ sp: c.sp, cm: c.cm, mut: c.mut, coins: c.coins });
      this.coins += c.coins;
      this.cur = null;
      this.afterShot();
    }
  }

  // ======================= DRAW (오버레이) =======================
  draw() {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    if (this.phase === 'idle' || this.phase === 'done') return;
    c.imageSmoothingEnabled = false;
    if (['intro', 'aim', 'shot', 'out'].includes(this.phase)) { this.drawLabels(); this.drawScope(); }
    if (this.flash > 0) { c.fillStyle = `rgba(255,248,220,${this.flash * 0.5})`; c.fillRect(0, 0, this.cv.width, this.cv.height); }
    c.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    this.drawUI();
  }

  // 물고기 머리 위 등급 이름표 (화면 좌표)
  drawLabels() {
    const c = this.ctx, cam = this.world.camera, k = Math.max(0.6, this.s * 1.4);
    for (const f of this.fish) {
      const top = f.pos.clone().add(V(0, f.size * f.asp * 0.5 + 0.25, 0)).project(cam);
      if (top.z > 1) continue;
      const x = (top.x * 0.5 + 0.5) * innerWidth, y = (-top.y * 0.5 + 0.5) * innerHeight;
      const r = RARITY[f.sp.rarity];
      text(c, r.name, x, y - 8, (f.sp.rarity >= 3 ? 26 : 18) * k, r.color, 'center', true, 14);
    }
  }

  // 조준경: 3D 화면의 그 부분을 확대해 원 안에 그리고 십자선
  drawScope() {
    const c = this.ctx, a = this.aim, R = SCOPE_R * Math.max(0.55, this.s), W = innerWidth, H = innerHeight;
    c.save();
    c.beginPath(); c.rect(0, 0, W, H); c.arc(a.x, a.y, R + 6, 0, Math.PI * 2, true);
    c.fillStyle = 'rgba(20,14,10,0.28)'; c.fill('evenodd');
    c.restore();
    const src = this.world.renderer.domElement, sx = src.width / W, sy = src.height / H, sw = (2 * R) / SCOPE_ZOOM;
    c.save();
    c.beginPath(); c.arc(a.x, a.y, R, 0, Math.PI * 2); c.clip();
    c.drawImage(src, (a.x - sw / 2) * sx, (a.y - sw / 2) * sy, sw * sx, sw * sy, a.x - R, a.y - R, 2 * R, 2 * R);
    c.restore();
    const ready = this.reload <= 0 && this.phase === 'aim' && this.ammo > 0;
    const lw = Math.max(3, Math.round(R / 30));
    c.lineWidth = lw * 3; c.strokeStyle = '#3b2414';
    c.beginPath(); c.arc(a.x, a.y, R + lw, 0, Math.PI * 2); c.stroke();
    c.lineWidth = lw; c.strokeStyle = '#f2c46a';
    c.beginPath(); c.arc(a.x, a.y, R - lw / 2, 0, Math.PI * 2); c.stroke();
    c.fillStyle = ready ? '#ff5040' : '#fff4dc';
    const g = R * 0.1, L = R - 8 - g, x = Math.round(a.x), y = Math.round(a.y), t2 = Math.round(lw / 2);
    c.fillRect(x - R + 8, y - t2, L, lw); c.fillRect(x + g, y - t2, L, lw);
    c.fillRect(x - t2, y - R + 8, lw, L); c.fillRect(x - t2, y + g, lw, L);
    c.fillRect(x - lw, y - lw, lw * 2, lw * 2);
    if (this.reload > 0) {
      c.fillStyle = '#3b2414'; c.fillRect(a.x - 50, a.y + R + 14, 100, 12);
      c.fillStyle = '#ffd23f'; c.fillRect(a.x - 48, a.y + R + 16, 96 * (1 - this.reload / RELOAD), 8);
    }
  }

  drawUI() {
    const c = this.ctx;
    // 왼쪽 아래: 장소 / 작살 / 코인
    const py = VH - 210;
    panel(c, 24, py, 330, 140);
    text(c, `📍 ${this.spotName}`, 48, py + 32, 33, '#fff4dc', 'left');
    text(c, '작살', 48, py + 76, 22, '#f2c46a', 'left');
    for (let i = 0; i < AMMO; i++) { c.fillStyle = i < this.ammo ? '#fff4dc' : '#6b4a30'; c.fillRect(118 + i * 36, py + 70, 28, 12); }
    text(c, `🪙 ${fmt(this.coins)}   🐟 ${this.catches.length}`, 48, py + 112, 22, '#ffd23f', 'left');

    if (this.phase === 'intro') {
      const k = Math.min(1, this.timer * 4);
      c.globalAlpha = clamp((1.3 - this.timer) * 4, 0, 1);
      panel(c, VW / 2 - 360, 150, 720, 120);
      text(c, '물고기를 쏘세요!', VW / 2, 210, 66 * (0.7 + 0.3 * k), '#ffdf3f', 'center', true);
      c.globalAlpha = 1;
    }
    const hints = this.touchMode ? {
      aim: '쏘고 싶은 곳을 탭 · 드래그로 조준 후 [발사] · 움직이는 물고기는 앞쪽을 노려요',
      reveal: '화면을 탭하면 계속', summary: '화면을 탭하면 돌아가요',
    } : {
      aim: '마우스 / ←→↑↓ 조준 · 클릭 / SPACE 발사 · 물고기 앞쪽을 노리세요 · Esc 그만하기',
      reveal: 'SPACE / 클릭으로 계속', summary: 'SPACE / 클릭으로 돌아가기',
    };
    if (hints[this.phase] && !(this.phase === 'reveal' && this.timer < this.cur.rev + 0.6)) {
      panel(c, VW / 2 - 600, VH - 74, 1200, 52);
      text(c, hints[this.phase], VW / 2, VH - 48, 22, '#fff4dc', 'center');
    }
    if (this.phase === 'dice') this.drawDice();
    if (this.phase === 'reveal') this.drawReveal();
    if (this.phase === 'summary') this.drawSummary();
    if (this.msg) {
      const a = Math.min(1, (this.msg.dur - this.msg.t) * 3, this.msg.t * 6);
      c.globalAlpha = Math.max(0, a);
      text(c, this.msg.text, VW / 2, 330, 55 * (1 + Math.max(0, 0.25 - this.msg.t) * 2), this.msg.color, 'center', true);
      c.globalAlpha = 1;
    }
  }

  dim(a) { const c = this.ctx; c.fillStyle = `rgba(24,14,8,${a})`; c.fillRect(-this.ox / this.s, -this.oy / this.s, innerWidth / this.s, innerHeight / this.s); }

  drawDice() {
    const c = this.ctx, cur = this.cur;
    this.dim(0.45);
    text(c, '행운 주사위!', VW / 2, 200, 55, '#fff4dc', 'center', true);
    // 멈춘 주사위 위에 배수 표시 (주사위 자체는 위쪽 3D 캔버스)
    for (let i = 0; i < cur.landed; i++) {
      const p = this.toV(this.dice3d.labelPos(i).x, this.dice3d.labelPos(i).y);
      text(c, `×${cur.dice[i]}`, p.x, p.y - 20, 44, cur.dice[i] >= 5 ? '#ff7a4a' : '#ffdf3f', 'center', true);
    }
    const luck = Math.round(cur.shown), big = luck >= 100;
    text(c, `LUCK ×${fmt(luck)}`, VW / 2, 760, big ? 99 : 77, big ? '#ff5fe0' : '#ffdf3f', 'center', true);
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

  drawReveal() {
    const c = this.ctx, cur = this.cur, T = this.timer, REV = cur.rev;
    this.dim(0.62);
    const cx = VW / 2, cy = 440, L0 = fitLen(cur.sp, 380, 220), r = RARITY[cur.sp.rarity];
    if (T < REV) {
      // 확률이 올라갈수록 실루엣이 커지고 더 세게 떨린다
      const logn = this.revealLog(T), n = Math.max(2, Math.pow(10, logn)), sc = silScale(logn);
      const sh = (2 + logn * 3) * Math.sin(T * 60);
      drawFish(c, cur.sp, cx + sh, cy, L0 * sc, 1, this.t, { silhouette: true, silColor: '#2a1a10', wag: 2 });
      text(c, '?', cx, cy, 66 + logn * 11, '#fff4dc', 'center', true);
      text(c, `${fmt(n)}분의 1`, cx, cy + 250, 77, cur.tier >= 0 ? TIERS[cur.tier][2] : '#fff4dc', 'center', true);
      text(c, `LUCK ×${fmt(cur.luck)}`, cx, 1000 - 40, 33, '#ffdf3f', 'center', true);
      this.drawTier(150, 88);
      return;
    }
    const mut = cur.mut >= 0 ? MUTATIONS[cur.mut] : null, u = Math.min(1, (T - REV) / 0.25);
    const sc = silScale(cur.logOdds);
    c.save(); c.translate(cx, cy); c.rotate(this.t * 0.4);
    c.fillStyle = mut ? mut.color : r.color; c.globalAlpha = 0.18;
    for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.fillRect(0, -26, 900, 52); }
    c.restore(); c.globalAlpha = 1;
    drawFish(c, mutatedLook(cur.sp, cur.mut, this.t), cx, cy, L0 * sc * (0.85 + 0.15 * u), 1, this.t, { wag: 1.5 });
    this.drawTier(95, 66);
    if (mut) text(c, `✦ ${mut.name} ✦`, cx, 175, 55, mut.color, 'center', true);
    text(c, `${'★'.repeat(r.stars)} ${r.name}`, cx, mut ? 232 : 190, 33, r.color, 'center', true);
    text(c, cur.sp.name, cx, cy + 230, 66, '#fff4dc', 'center', true);
    text(c, `${cur.cm.toFixed(1)} cm · ${fmt(cur.odds)}분의 1`, cx, cy + 296, 33, '#f2c46a', 'center', true);
    text(c, `+${fmt(cur.coins * Math.min(1, (T - REV) / 0.8))} 🪙`, cx, cy + 360, 55, '#ffd23f', 'center', true);
  }

  drawSummary() {
    const c = this.ctx, rows = this.catches;
    this.dim(0.55);
    const ph = 220 + Math.max(1, rows.length) * 64, px = VW / 2 - 520, py = Math.max(60, VH / 2 - ph / 2 - 30);
    panel(c, px, py, 1040, ph);
    text(c, '사냥 끝!', VW / 2, py + 56, 55, '#ffdf3f', 'center', true);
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
