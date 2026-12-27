// 마스코트 '낙씨' (art/export/nakssi.glb): 뼈를 직접 돌려 걷기·대기·낚시·점프를 만들고 표정을 바꾼다.
import * as THREE from 'three';

const FACES = { default: [0, 0], happy: [1, 0], surprised: [2, 0], determined: [0, 1], sleepy: [1, 1], blink: [2, 1] };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// 낚시 동작: [오른팔 x, 낚싯대 x, 몸 x, 왼팔이 대를 잡는 정도]  (+x = 앞으로 숙임, 팔은 -가 앞으로 들기)
const POSES = {
  ready: [-0.35, 0.1, 0, 0], back: [-1.5, -1.5, -0.12, 0], throw: [-1.0, 0.75, 0.2, 0], wait: [-0.45, 0.35, 0, 0],
  reel: [-0.8, -0.35, -0.2, 1], yank: [-1.7, -0.9, -0.3, 1], cheer: [-0.3, 0, -0.05, 0],
};
const HOLD_L = V(-0.42, -0.12, 0.42).normalize();
const ROD_TIP = V(-0.911, 1.406, 0.772); // 기본 자세의 낚싯대 끝 (모델 좌표)
const _e = new THREE.Euler(), _q = new THREE.Quaternion();

export class Nakssi {
  constructor(root, makeMat) {
    this.root = root;
    this.bones = {};
    const mats = {};
    root.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = false; // 저해상도에서 얼굴에 그림자 얼룩이 지지 않게
      o.frustumCulled = false;
      const m = o.material;
      if (!mats[m.name]) {
        mats[m.name] = makeMat(m.map, m.name);
        if (m.name === 'M_NakssiFace') this.faceMap = mats[m.name].map;
      }
      o.material = mats[m.name];
    });
    this.splitRod(root);
    this.hangLine = root.getObjectByName('FishingLine');
    this.lineOut = false;   // 찌를 던져 놓은 동안 매달린 줄을 숨긴다
    this.pose = null;       // 낚시 동작 이름 (POSES)
    this.pv = [0, 0, 0, 0];
    // 뼈마다 기본 자세를 기억해 두고, 회전은 항상 모델 축(x 좌우, y 위, z 앞) 기준으로 준다
    root.updateMatrixWorld(true);
    const inv = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.rest = {};
    for (const [k, b] of Object.entries(this.bones)) {
      const p = b.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv);
      this.rest[k] = { local: b.quaternion.clone(), parent: p, parentInv: p.clone().invert() };
    }
    const dir = (a, b) => root.worldToLocal(this.bones[b].getWorldPosition(V())).sub(root.worldToLocal(this.bones[a].getWorldPosition(V()))).normalize();
    this.holdL = new THREE.Quaternion().setFromUnitVectors(dir('UpperArmL', 'LowerArmL'), HOLD_L);
    this.rodTip = new THREE.Object3D();
    this.rodTip.position.copy(this.bones.Rod.worldToLocal(root.localToWorld(ROD_TIP.clone())));
    this.bones.Rod.add(this.rodTip);
    this.t = 0; this.idle = 0; this.jump = 0;
    this.bob = { x: 0, vx: 0, z: 0, vz: 0 }; this.lastTurn = null;
    this.nextBlink = 2; this.mood = null; this.moodT = 0;
  }

  /** 낚싯대만 따로 떼어 색을 바꿀 수 있게 한다 (Rod 뼈에만 붙은 삼각형) */
  splitRod(root) {
    this.rodParts = [];
    const skins = [];
    root.traverse((o) => { if (o.isSkinnedMesh) skins.push(o); });
    for (const o of skins) {
      const ri = o.skeleton.bones.findIndex((b) => b.name === 'Rod'), g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      const on = (v) => [0, 1, 2, 3].some((k) => si.getComponent(v, k) === ri && sw.getComponent(v, k) > 0.9);
      const rod = [], rest = [], ix = g.index.array;
      if (o.name.startsWith('FishingLine')) continue;
      for (let i = 0; i < ix.length; i += 3) (on(ix[i]) && on(ix[i + 1]) && on(ix[i + 2]) ? rod : rest).push(ix[i], ix[i + 1], ix[i + 2]);
      if (!rod.length || !rest.length) { if (rod.length) this.rodParts.push({ mesh: o, base: o.material }); continue; }
      const g2 = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(g.attributes)) g2.setAttribute(k, a);
      g2.setIndex(rod); g.setIndex(rest);
      const m = new THREE.SkinnedMesh(g2, o.material);
      m.castShadow = true; m.frustumCulled = false; m.bind(o.skeleton, o.bindMatrix); m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
      o.parent.add(m);
      this.rodParts.push({ mesh: m, base: o.material });
    }
  }
  /** mat 가 없으면 기본 대나무 낚싯대 */
  setRod(mat) { for (const r of this.rodParts) r.mesh.material = mat || r.base; }

  turn(name, q) {
    const r = this.rest[name];
    this.bones[name].quaternion.copy(r.parentInv).multiply(q).multiply(r.parent).multiply(r.local);
  }
  rot(name, x, y = 0, z = 0) { this.turn(name, _q.setFromEuler(_e.set(x, y, z))); }

  face(name) {
    if (this.cur === name) return;
    this.cur = name;
    this.faceMap.offset.set(FACES[name][0] / 3, FACES[name][1] / 2);
  }
  /** 잠깐 표정을 바꾼다 */
  feel(name, sec = 2) { this.mood = name; this.moodT = sec; }
  /** 신나서 폴짝폴짝 */
  celebrate() { this.jump = 1.5; this.feel('happy', 3); }

  update(dt, { walkT, move, turn, night }) {
    this.t += dt;
    const t = this.t, s = Math.sin(walkT), c = Math.cos(walkT);
    this.idle = move > 0.05 || this.pose ? 0 : this.idle + dt;
    if (move > 0.05) this.jump = 0;
    this.jump = Math.max(0, this.jump - dt);
    const hop = this.jump > 0 ? Math.abs(Math.sin(this.jump * Math.PI * 2)) : 0, cheer = Math.min(1, this.jump * 4);
    const breathe = Math.sin(t * 2.2) * (1 - move);

    // 다리: 앞으로 나갈 때 무릎을 접는다
    const A = 0.75 * move;
    this.rot('LegL', s * A - hop * 0.3, 0, hop * 0.25);
    this.rot('LegR', -s * A - hop * 0.1, 0, -hop * 0.25);
    this.rot('FootL', Math.max(0, -c) * 0.7 * move + hop * 0.6);
    this.rot('FootR', Math.max(0, c) * 0.7 * move + hop * 0.8);
    this.root.position.y = Math.abs(c) * 0.05 * move + hop * 0.32;
    // 낚시 동작은 목표 자세로 빠르게 따라간다
    const tp = POSES[this.pose] || [0, 0, 0, 0], pk = 1 - Math.exp(-dt * (this.pose === 'throw' || this.pose === 'yank' ? 26 : 11));
    this.pv = this.pv.map((v, i) => v + (tp[i] - v) * pk);
    const [armX, rodX, bodyX, holdK] = this.pv, tug = this.pose === 'reel' ? Math.sin(t * 24) * 0.05 : 0;
    this.rot('Body', 0.08 * move + bodyX + tug, s * 0.1 * move, 0);
    this.rot('Head', breathe * 0.018 - 0.05 * move - bodyX * 0.5, -s * 0.07 * move, c * 0.035 * move + Math.sin(t * 0.9) * 0.02 * (1 - move));

    // 팔: 걷기 흔들기 / 만세 / 낚싯대 잡기
    const free = new THREE.Quaternion().setFromEuler(_e.set(-s * 0.7 * move, 0, breathe * 0.03 - 0.1 * move + 1.5 * cheer));
    this.turn('UpperArmL', free.slerp(this.holdL, holdK));
    this.rot('LowerArmL', -0.45 * move, 0, 0);
    this.rot('UpperArmR', s * 0.3 * move + armX, 0, -(breathe * 0.03 - 0.1 * move + 0.35 * cheer));
    this.rot('LowerArmR', -0.45 * move, 0, 0);
    this.rot('Rod', rodX + tug * 2, 0, 0);
    if (this.hangLine) this.hangLine.visible = !this.lineOut;

    // 찌 장식: 움직임에 한 박자 늦게 출렁이는 용수철. 지느러미와 가방도 살랑살랑
    if (this.lastTurn === null) this.lastTurn = turn;
    let dTurn = turn - this.lastTurn;
    dTurn = Math.atan2(Math.sin(dTurn), Math.cos(dTurn));
    this.lastTurn = turn;
    const b = this.bob, h = Math.min(dt, 0.04);
    b.vx += (-90 * (b.x + 0.16 * move + 0.1 * c * move + hop * 0.25) - 7 * b.vx) * h;
    b.vz += (-90 * b.z - 7 * b.vz) * h + dTurn * 2.5;
    b.x += b.vx * h; b.z = Math.max(-0.6, Math.min(0.6, b.z + b.vz * h));
    this.rot('Bobber', b.x, 0, b.z);
    const flap = Math.sin(t * (move > 0.05 || hop ? 13 : 2.4)) * (0.08 + 0.14 * move + 0.2 * cheer);
    this.rot('FinL', 0, flap, 0);
    this.rot('FinR', 0, -flap, 0);
    this.rot('Pouch', -Math.abs(s) * 0.18 * move, 0, s * 0.12 * move);

    // 표정
    this.moodT -= dt;
    this.nextBlink -= dt;
    if (this.nextBlink < -0.13) this.nextBlink = 2 + Math.random() * 3;
    let f = 'default';
    if (this.moodT > 0) f = this.mood;
    else if (this.pose) f = 'determined';
    else if (night && this.idle > 6) f = 'sleepy';
    if (f === 'default' && this.nextBlink < 0) f = 'blink';
    this.face(f);
  }
}
