// 마스코트 '낙씨' (art/export/nakssi.glb): 뼈를 직접 돌려 걷기·대기·조준·점프를 만들고 표정을 바꾼다.
import * as THREE from 'three';

const FACES = { default: [0, 0], happy: [1, 0], surprised: [2, 0], determined: [0, 1], sleepy: [1, 1], blink: [2, 1] };
const X = new THREE.Vector3(1, 0, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// 총을 잡을 때 팔이 뻗는 방향 (모델 공간, +z = 앞)
const AIM_R = V(-0.04, -0.08, 0.46).normalize(), AIM_L = V(-0.33, -0.06, 0.4).normalize();
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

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
        mats[m.name] = makeMat(m.map);
        if (m.name === 'M_NakssiFace') this.faceMap = m.map;
      }
      o.material = mats[m.name];
    });
    this.rod = root.getObjectByName('FishingRod');
    // 뼈마다 기본 자세를 기억해 두고, 회전은 항상 모델 축(x 좌우, y 위, z 앞) 기준으로 준다
    root.updateMatrixWorld(true);
    const inv = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.rest = {};
    for (const [k, b] of Object.entries(this.bones)) {
      const p = b.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv);
      this.rest[k] = { local: b.quaternion.clone(), parent: p, parentInv: p.clone().invert() };
    }
    const dir = (a, b) => root.worldToLocal(this.bones[b].getWorldPosition(V())).sub(root.worldToLocal(this.bones[a].getWorldPosition(V()))).normalize();
    this.aimR = new THREE.Quaternion().setFromUnitVectors(dir('UpperArmR', 'LowerArmR'), AIM_R);
    this.aimL = new THREE.Quaternion().setFromUnitVectors(dir('UpperArmL', 'LowerArmL'), AIM_L);
    this.t = 0; this.idle = 0; this.aimK = 0; this.jump = 0;
    this.bob = { x: 0, vx: 0, z: 0, vz: 0 }; this.lastTurn = null;
    this.nextBlink = 2; this.mood = null; this.moodT = 0;
  }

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

  update(dt, { walkT, move, turn, aim, night }) {
    this.t += dt;
    const t = this.t, s = Math.sin(walkT), c = Math.cos(walkT);
    this.idle = move > 0.05 || aim !== null ? 0 : this.idle + dt;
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
    this.rot('Body', 0.08 * move, s * 0.1 * move, 0);
    this.rot('Head', breathe * 0.018 - 0.05 * move + (aim !== null ? 0.06 : 0), -s * 0.07 * move, c * 0.035 * move + Math.sin(t * 0.9) * 0.02 * (1 - move));

    // 팔: 걷기 흔들기 / 만세 / 총 조준
    this.aimK += ((aim !== null ? 1 : 0) - this.aimK) * Math.min(1, dt * 10);
    const k = this.aimK, pitch = _q2.setFromAxisAngle(X, aim ?? 0).clone();
    const arm = (side, swing, aimQ) => {
      const sg = side === 'L' ? 1 : -1;
      const free = new THREE.Quaternion().setFromEuler(_e.set(swing, 0, sg * (breathe * 0.03 - 0.1 * move + (side === 'L' ? 1.5 : 0.35) * cheer)));
      this.turn('UpperArm' + side, free.slerp(pitch.clone().multiply(aimQ), k));
      this.rot('LowerArm' + side, -0.45 * move * (1 - k), 0, 0);
    };
    arm('L', -s * 0.7 * move, this.aimL);
    arm('R', s * 0.3 * move, this.aimR);
    if (this.rod) this.rod.visible = aim === null;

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
    else if (aim !== null) f = 'determined';
    else if (night && this.idle > 6) f = 'sleepy';
    if (f === 'default' && this.nextBlink < 0) f = 'blink';
    this.face(f);
  }
}
