// 온라인 바다: 섬 5개, 친구 캐릭터, 배.
// 화면의 (0,0) 은 언제나 '내가 있는 섬'의 가운데다. 배로 다른 섬에 가까워지면 그 섬이 가운데가 되도록 통째로 옮긴다.
// 섬은 모두 같은 모양이라 눈에는 보이지 않고, 한 섬용으로 만든 기존 코드를 그대로 쓸 수 있다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import nakssiUrl from '../../art/export/nakssi.glb';
import { World3D } from '../../web/src/world3d.js';
import { Nakssi } from '../../web/src/nakssi.js';
import { makeLabel } from '../../web/src/buildings.js';
import { pixelAtlas, pixelFace } from '../../web/src/pixelart.js';
import { RODS } from '../../web/src/economy.js';
import { tankRate } from '../shared/progress.js';
import * as Sim from '../shared/sim.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ROOM = 300, DECK = 0.42, SEND = 8; // 방 위치(x), 갑판 높이, 입력을 보내는 간격(칸)
export const SLOT_COLORS = ['#ff6b5a', '#4ea1ff', '#5fd37a', '#ffbf2e', '#c77dff'];
const ang = (a) => (a / 256) * Math.PI * 2;
const lerpAng = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export class OnlineWorld extends World3D {
  constructor(canvas) {
    super(canvas);
    this.me = Sim.spawn(0); this.prev = { x: 0, z: 0 }; this.slot = 0; this.epoch = 0;
    this.names = Array(Sim.SLOTS).fill(null);
    this.origin = 0; this.acc = 0; this.segs = []; this.pending = 0;
    this.friends = new Map(); this.pool = [];
    this.crowd = new THREE.Group(); this.fleet = new THREE.Group(); this.signs = new THREE.Group();
    this.scene.add(this.crowd, this.fleet, this.signs);
    this.dayBase = 0;
    this.scene.fog.near = 110; this.scene.fog.far = 330;
    this.onSend = () => {};
  }

  async load() {
    const [, buf] = await Promise.all([super.load(), fetch(nakssiUrl).then((r) => r.arrayBuffer())]);
    this.heroBuf = buf;
    // 툰 재질은 기존 것에서 빌려 온다 (같은 명암 단계)
    const base = this.windowMat;
    this.toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: base.gradientMap, ...o });
    this.makeIsles();
    this.makeSea();
    this.boats = SLOT_COLORS.map((c) => { const b = this.makeBoat(c); b.visible = false; this.fleet.add(b); return b; });
    this.isleSigns = this.names.map((_, i) => { const l = makeLabel('빈 섬', '#fff4dc'); this.signs.add(l); return l; });
    this.boatSign = makeLabel('내 배', '#9fe0ff'); this.signs.add(this.boatSign);
    this.setOrigin(0);
  }

  // ---------- 섬 네 개를 더 놓기 ----------
  /** 섬을 재질별로 하나의 덩어리로 합쳐서 가볍게 만든다 */
  makeIsles() {
    this.scene.updateMatrixWorld(true);
    const groups = new Map(), plain = [];
    const add = (o) => {
      if (!o.isMesh || o === this.water || /_Visual$/.test(o.name) || !o.material.gradientMap || (o.material.transparent && o.material.opacity < 1)) return;
      const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      const m = o.material;
      if (m === this.windowMat || /^dot-/.test(m.customProgramCacheKey())) { if (!groups.has(m)) groups.set(m, []); groups.get(m).push(g); return; }
      // 무늬 없는 재질은 색을 꼭짓점에 칠해 한 덩어리로 모은다
      const c = m.color, n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); plain.push(g);
    };
    this.root.traverse(add);
    const puffs = new Set([...this.smithy.puffs, ...this.smithy.sparks].map((p) => p.m));
    this.smithy.group.traverse((o) => { if (!puffs.has(o)) add(o); });
    const parts = [...groups].map(([m, gs]) => [mergeGeometries(gs), m]);
    if (plain.length) parts.push([mergeGeometries(plain), this.toon(0xffffff, { vertexColors: true, flatShading: true })]);
    const plants = this.scene.children.filter((o) => o.isInstancedMesh);
    this.isles = Array.from({ length: Sim.SLOTS - 1 }, () => {
      const g = new THREE.Group();
      for (const [geo, m] of parts) { const o = new THREE.Mesh(geo, m); o.receiveShadow = false; g.add(o); }
      for (const p of plants) { const o = new THREE.InstancedMesh(p.geometry, p.material, 0); o.instanceMatrix = p.instanceMatrix; o.count = p.count; o.renderOrder = 3; o.frustumCulled = false; g.add(o); }
      this.scene.add(g); return g;
    });
  }
  /** 물 셰이더가 섬 다섯 개의 해안선을 모두 그리게 한다 */
  makeSea() {
    const m = this.water.material, U = this.waterUniforms;
    U.org = { value: new THREE.Vector2() }; U.isl = { value: Sim.ISLES.map(([x, z]) => new THREE.Vector2(x, z)) };
    const swap = (a, b) => { if (!m.fragmentShader.includes(a)) throw new Error('물 셰이더가 바뀌었어요: ' + a); m.fragmentShader = m.fragmentShader.split(a).join(b); };
    swap('uniform float time;', 'uniform float time;\nuniform vec2 org;\nuniform vec2 isl[5];');
    swap('vW.xz', '(vW.xz + org)'); swap('vW.z', '(vW.z + org.y)'); swap('vW.x ', '(vW.x + org.x) ');
    swap('vec2 uv = (cell + 50.0) / 100.0;', 'vec2 uv = vec2(-1.0);\n  for (int i = 0; i < 5; i++) { vec2 q = (cell - isl[i] + 50.0) / 100.0; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) uv = q; }');
    m.needsUpdate = true;
  }
  /** i 번 섬을 화면의 가운데로 */
  setOrigin(i) {
    const [ox, oz] = Sim.ISLES[this.origin], [nx, nz] = Sim.ISLES[i], d = V(ox - nx, 0, oz - nz);
    if (i !== this.origin) { this.camPos.add(d); this.camLook.add(d); for (const r of this.ripples) r.m.position.add(d); }
    this.origin = i;
    let k = 0;
    for (let j = 0; j < Sim.SLOTS; j++) if (j !== i) this.isles[k++].position.set(Sim.ISLES[j][0] - nx, 0, Sim.ISLES[j][1] - nz);
    this.waterUniforms.org.value.set(nx, nz);
    this.nameHouse();
  }
  nameHouse() { const n = this.names[this.origin]; this.places[0].label.redraw(this.origin === this.slot ? '우리 집' : n ? `${n.name}의 집` : '빈집'); }
  /** 섬 기준 좌표 → 화면 좌표 */
  at(i, x, z) { const a = Sim.ISLES[i], b = Sim.ISLES[this.origin]; return [a[0] - b[0] + x, a[1] - b[1] + z]; }

  makeBoat(color) {
    const g = new THREE.Group(), box = (w, h, d, x, y, z, c, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' || typeof c === 'string' ? this.toon(c, { flatShading: true }) : c); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = true; g.add(o); return o; };
    const wood = 0xa8683a, dark = 0x6e4226;
    box(1.7, 0.16, 3.0, 0, 0.26, 0, wood);                                     // 바닥
    for (const s of [-1, 1]) { box(0.16, 0.6, 3.0, s * 0.88, 0.42, 0, dark); box(0.24, 0.12, 3.1, s * 0.88, 0.76, 0, color); box(0.16, 0.6, 1.25, s * 0.45, 0.42, 1.93, dark, -s * 0.78); box(0.24, 0.12, 1.3, s * 0.45, 0.76, 1.95, color, -s * 0.78); }
    box(1.9, 0.6, 0.16, 0, 0.42, -1.5, dark); box(1.98, 0.12, 0.24, 0, 0.76, -1.5, color);
    box(1.5, 0.12, 0.4, 0, 0.55, -0.95, wood);                                 // 앉는 자리
    box(0.13, 3.4, 0.13, 0, 1.9, 0.95, dark); box(1.9, 0.1, 0.1, 0, 3.35, 0.95, dark); box(1.6, 0.1, 0.1, 0, 1.75, 0.95, dark);
    box(1.65, 1.5, 0.06, 0, 2.55, 1.0, 0xfff4dc); box(1.67, 0.34, 0.08, 0, 2.55, 1.0, color); // 돛과 색 줄
    return g;
  }

  // ---------- 기존 월드에 끼워 넣기 ----------
  heightAt(x, z) { return this.me.boat && x === this.pos.x && z === this.pos.z ? { y: DECK, dock: false } : super.heightAt(x, z); }
  /** 모두 같은 시각을 본다 (낮 300초 + 밤 90초) */
  updateDay() {
    const t = (((Date.now() + this.dayBase) / 1000) % 390 + 390) % 390;
    this.hour = (t < 300 ? 5 + t / 20 : 20 + (t - 300) / 10) % 24;
    super.updateDay(0);
  }
  nearSpot() { return this.me.boat || this.me.inn || this.origin !== this.slot ? null : super.nearSpot(); }
  nearPlace() {
    const s = this.me, mine = s.i === this.slot;
    if (s.boat) { if (--this.landT > 0) return this.landHere; this.landT = 8; return (this.landHere = Sim.landing(s) ? { id: 'land', verb: '배에서 내리기' } : null); }
    if (s.inn) { const p = super.nearPlace(); return p && p.id === 'tank' && !mine ? null : p; }
    const b = this.boatAt[this.slot];
    if (b && Sim.nearBoat(s, b)) return { id: 'board', verb: '배 타기' };
    const p = super.nearPlace();
    if (p && !mine) return p.id === 'house' && this.names[s.i] ? { id: 'house', verb: `${this.names[s.i].name}의 집 구경하기` } : null;
    return p;
  }
  setInside(on, house) {
    if (on) { this.house = house; this.room.setTank(house.lv, house.tank, tankRate(house)); }
    if (on !== this.inside) { super.setInside(on); this.hidden = this.hidden.filter((o) => o !== this.crowd); this.crowd.visible = true; }
  }

  // ---------- 나 ----------
  /** 서버가 정한 내 상태로 맞춘다 */
  setMe(s, e) {
    const was = this.me;
    this.me = { ...s }; this.epoch = e; this.segs = []; this.pending = 0; this.acc = 0; this.prev = { x: s.x, z: s.z };
    if (s.i !== this.origin) this.setOrigin(s.i);
    const jump = was.i !== s.i || Math.hypot(was.x - s.x, was.z - s.z) > 6 || was.inn !== s.inn;
    this.putMe(1);
    if (jump) { this.facing = ang(s.a); this.camInit = false; this.groundY = this.heightAt(this.pos.x, this.pos.z).y; }
    if (s.boat && !was.boat) this.camDist = Math.max(this.camDist, 13); else if (!s.boat && was.boat) this.camDist = 9;
    this.landT = 0;
  }
  putMe(k) { const s = this.me, p = this.prev, ox = s.inn ? ROOM : 0; this.pos.set(ox + p.x + (s.x - p.x) * k, 0, p.z + (s.z - p.z) * k); }

  updateMove(dt, input) {
    const st = input.stick, f = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0) - st.y, r = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0) + st.x;
    const vx = -Math.sin(this.yaw) * f + Math.cos(this.yaw) * r, vz = -Math.cos(this.yaw) * f - Math.sin(this.yaw) * r, moving = Math.hypot(vx, vz) > 0.15, mag = Math.hypot(st.x, st.y), s = this.me;
    let sp = 0;
    if (moving) sp = mag > 0.15 ? (mag > 0.92 ? 90 : Math.round(55 * Math.max(0.35, mag))) : input.isDown('ShiftLeft', 'ShiftRight') ? 90 : 55;
    if (s.boat && moving) sp = mag > 0.15 ? Math.round(90 * Math.min(1, mag)) : 90;
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= Sim.TICK) {
      this.acc -= Sim.TICK;
      if (!(this.pending % 4) || !this.cmd) this.cmd = [moving ? Math.round((Math.atan2(vx, vz) / Math.PI) * 128) & 255 : 0, sp]; // 방향은 4칸에 한 번만 바꾼다
      const [a, v] = this.cmd, i = s.i;
      this.prev = { x: s.x, z: s.z };
      if (!v && !(s.boat && s.v)) { this.flush(); this.cmd = null; continue; }
      Sim.step(s, a, v);
      const l = this.segs.at(-1);
      if (l && l[0] === a && l[1] === v) l[2]++; else this.segs.push([a, v, 1]);
      if (s.i !== i) { this.prev = { x: s.x, z: s.z }; this.setOrigin(s.i); }
      if (++this.pending >= SEND) this.flush();
    }
    this.putMe(this.acc / Sim.TICK);
    this.moveAmt += ((moving && !s.boat ? 1 : 0) - this.moveAmt) * Math.min(1, dt * 10);
    if (s.boat) this.facing = ang(s.h);
    else if (moving) { this.facing = lerpAng(this.facing, Math.atan2(vx, vz), Math.min(1, dt * 12)); this.walkT += dt * sp * 0.17; }
  }
  /** 쌓인 입력을 보낸다 */
  flush() {
    if (!this.segs.length) return;
    const s = this.me;
    this.onSend({ t: 'm', e: this.epoch, s: this.segs, i: s.i, x: s.x, z: s.z });
    this.segs = []; this.pending = 0;
  }

  // ---------- 친구 ----------
  setRoom(room, slot) {
    this.slot = slot; this.names = room.slots;
    this.names.forEach((o, i) => { this.isleSigns[i].redraw(i === slot ? '내 섬' : o ? `${o.name}의 섬${o.on ? '' : ' (나감)'}` : '빈 섬'); });
    this.boatAt = [];
    const ids = new Set();
    for (const p of room.ps) { this.boatAt[p.id] = p.boat; if (p.id !== slot) { ids.add(p.id); this.setFriend(p); } }
    for (const id of [...this.friends.keys()]) if (!ids.has(id)) this.dropFriend(id);
    this.nameHouse();
  }
  async setFriend(p) {
    let f = this.friends.get(p.id);
    const name = this.names[p.id] ? this.names[p.id].name : '';
    if (!f) {
      f = { id: p.id, x: 0, z: 0, y: 0, f: ang(p.a), walk: 0, mv: 0, g: new THREE.Group(), label: makeLabel(name, SLOT_COLORS[p.id]), bub: makeLabel(' '), bubT: 0, seen: false, act: null };
      f.g.add(f.label, f.bub); f.bub.visible = false;
      this.friends.set(p.id, f); this.crowd.add(f.g);
      this.giveBody(f);
    }
    f.label.redraw(name);
    Object.assign(f, { p, act: p.act }); f.rodLv = p.rod; this.boatAt[p.id] = p.boat;
    if (f.hero) this.dressFriend(f);
  }
  async giveBody(f) {
    let h = this.pool.pop();
    if (!h) {
      const gl = await new GLTFLoader().parseAsync(this.heroBuf.slice(0), '');
      this.atlas ||= null;
      const hero = new Nakssi(gl.scene, (map, nm) => this.toon(0xffffff, { map: nm === 'M_NakssiFace' ? pixelFace() : (this.atlas ||= pixelAtlas(map.image)) }));
      const bob = this.bobber.clone(), line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), this.line.material);
      line.frustumCulled = false; h = { scene: gl.scene, hero, bob, line };
    }
    if (this.friends.get(f.id) !== f) { this.pool.push(h); return; } // 불러오는 사이 나갔다
    Object.assign(f, { body: h, hero: h.hero }); f.g.add(h.scene); this.crowd.add(h.bob, h.line); h.bob.visible = h.line.visible = false;
    this.dressFriend(f);
  }
  dressFriend(f) { if (f.dressed === f.rodLv) return; f.dressed = f.rodLv; const c = new THREE.Color(RODS[f.rodLv].color).getHex(); f.hero.setRod(f.rodLv ? this.toon(c, { emissive: c, emissiveIntensity: 0.3 }) : null); }
  dropFriend(id) {
    const f = this.friends.get(id); if (!f) return;
    this.friends.delete(id); this.crowd.remove(f.g);
    if (f.body) { f.g.remove(f.body.scene); this.crowd.remove(f.body.bob, f.body.line); f.hero.pose = null; f.hero.lineOut = false; f.hero.setRod(null); this.pool.push(f.body); }
  }
  friendMove(m) {
    if (m.id === this.slot) return;
    const f = this.friends.get(m.id); if (!f) return;
    Object.assign(f.p, { i: m.i, x: m.x, z: m.z, a: m.a, v: m.v }); f.moveT = 0.35;
    if (f.p.b) Object.assign(f.p.boat, { i: m.i, x: m.x, z: m.z, h: m.a });
  }
  friendAct(id, act) { const f = this.friends.get(id); if (!f) return; f.act = act; if (act && act.p === 'cheer' && f.hero) { f.hero.celebrate(); setTimeout(() => { if (f.act === act) f.act = { p: 'ready' }; }, 2500); } }
  say(id, text) {
    const t = [...text].length > 24 ? [...text].slice(0, 23).join('') + '…' : text;
    if (id === this.slot) { this.myBub ||= (() => { const l = makeLabel(' '); this.crowd.add(l); return l; })(); this.myBub.redraw(t); this.myBubT = 5; return; }
    const f = this.friends.get(id); if (f) { f.bub.redraw(t); f.bubT = 5; }
  }

  updateFriends(dt, rows) {
    const me = this.me, fov = this.camera.fov;
    for (const f of this.friends.values()) {
      const p = f.p, here = !!p.n === !!me.inn && (!me.inn || p.i === me.i);
      f.g.visible = here;
      if (f.body) f.body.bob.visible = f.body.line.visible = false;
      if (!here) { f.seen = false; continue; }
      const [tx, tz] = me.inn ? [ROOM + p.x, p.z] : this.at(p.i, p.x, p.z);
      if (this.origin !== f.org) { f.org = this.origin; f.seen = f.seen && false; }
      if (!f.seen || Math.hypot(tx - f.x, tz - f.z) > 14) { f.x = tx; f.z = tz; f.f = ang(p.a); f.seen = true; f.y = this.floorAt(p, tx, tz); }
      const k = 1 - Math.exp(-9 * dt), ox = f.x, oz = f.z;
      f.x += (tx - f.x) * k; f.z += (tz - f.z) * k;
      f.y += (this.floorAt(p, f.x, f.z) - f.y) * Math.min(1, dt * 12);
      const act = f.act, sp = Math.hypot(f.x - ox, f.z - oz) / Math.max(dt, 1e-3);
      let face = ang(p.a);
      const bob = act && act.x !== undefined ? this.at(p.i, act.x, act.z) : null;
      if (bob) face = Math.atan2(bob[0] - f.x, bob[1] - f.z);
      f.f = lerpAng(f.f, face, Math.min(1, dt * 10));
      f.mv += ((!p.b && sp > 0.6 ? 1 : 0) - f.mv) * Math.min(1, dt * 10); f.walk += dt * Math.min(9, sp) * 1.7;
      f.g.position.set(f.x, f.y, f.z);
      if (f.hero) {
        f.body.scene.rotation.y = f.f; f.hero.pose = act ? act.p : null; f.hero.lineOut = !!bob;
        f.hero.update(dt, { walkT: f.walk, move: f.mv, turn: f.f, night: false });
        if (bob && !me.inn) {
          const { bob: b, line } = f.body, jig = act.p === 'reel' ? Math.sin(this.time * 14) * 0.25 : 0;
          b.visible = line.visible = true; b.position.set(bob[0] + jig, 0.05 + Math.sin(this.time * 3) * 0.04, bob[1] + jig);
          const tip = f.hero.rodTip.getWorldPosition(V()), a = line.geometry.attributes.position; a.setXYZ(0, tip.x, tip.y, tip.z); a.setXYZ(1, b.position.x, b.position.y + 0.3, b.position.z); a.needsUpdate = true;
        }
      }
      f.label.position.y = 2.7; f.label.fit(rows, fov); f.label.visible = Math.hypot(f.x - this.pos.x, f.z - this.pos.z) < 70;
      f.bubT -= dt; f.bub.visible = f.bubT > 0; f.bub.position.y = 3.45; f.bub.fit(rows, fov);
    }
    if (this.myBub) { this.myBubT -= dt; this.myBub.visible = this.myBubT > 0; this.myBub.position.set(this.pos.x, this.groundY + 3.1, this.pos.z); this.myBub.fit(rows, fov); }
  }
  floorAt(p, x, z) { return p.n ? 0 : p.b ? DECK : super.heightAt(x, z).y; }

  updateBoats(dt, mode, rows) {
    this.boats.forEach((g, i) => {
      const b = this.boatAt && this.boatAt[i], f = this.friends.get(i);
      g.visible = !!b && !this.inside;
      if (!g.visible) return;
      const bobY = Math.sin(this.time * 1.7 + i * 2) * 0.05;
      if (i === this.slot && this.me.boat) { Object.assign(b, { i: this.me.i, x: this.me.x, z: this.me.z, h: this.me.h }); g.position.set(this.pos.x, bobY, this.pos.z); g.rotation.y = ang(b.h); this.wake(g, this.me.v, dt); }
      else if (f && f.p.b && f.seen) { g.position.set(f.x, bobY, f.z); g.rotation.y = f.f; this.wake(g, f.p.v / 6, dt); }
      else { const [x, z] = this.at(b.i, b.x, b.z); g.position.set(x, bobY, z); g.rotation.y = ang(b.h); }
      g.rotation.z = Math.sin(this.time * 1.3 + i) * 0.03;
    });
    const out = mode !== 'title' && mode !== 'loading' && !this.inside && !this.fishing, b = this.boatAt && this.boatAt[this.slot];
    this.isleSigns.forEach((l, i) => {
      const [x, z] = this.at(i, -4, 0), d = Math.hypot(x - this.pos.x, z - this.pos.z);
      l.visible = out && d > 45; l.position.set(x, 17, z); l.fit(rows, this.camera.fov);
    });
    const g = this.boats[this.slot], d = b && Math.hypot(g.position.x - this.pos.x, g.position.z - this.pos.z);
    this.boatSign.visible = out && !!b && !this.me.boat && d < 40; this.boatSign.position.set(g.position.x, 4.6, g.position.z); this.boatSign.fit(rows, this.camera.fov);
  }
  /** 배가 지나간 물결 */
  wake(g, v, dt) { if (v < 2) return; g.wk = (g.wk || 0) - dt * v; if (g.wk < 0) { g.wk = 3; this.addRipple(g.position.x - Math.sin(g.rotation.y) * 1.6, g.position.z - Math.cos(g.rotation.y) * 1.6, 1.8); } }

  update(dt, input, mode) {
    super.update(dt, input, mode);
    if (!this.isles) return;
    const rows = this.pipe.mat.uniforms.res.value.y;
    this.updateFriends(dt, rows); this.updateBoats(dt, mode, rows);
  }
  redrawLabels() { super.redrawLabels(); for (const l of [...(this.isleSigns || []), this.boatSign, ...[...this.friends.values()].map((f) => f.label)]) if (l) l.redraw(); }
}
