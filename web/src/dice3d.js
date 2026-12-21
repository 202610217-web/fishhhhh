// 3D 행운 주사위: 오버레이 위 별도 WebGL 캔버스에서 실제로 던져 굴러가는 주사위 4개.
// 모든 움직임은 던진 뒤 시간(t)의 함수라서 넘기기(시간 점프)도 자연스럽다.
import * as THREE from 'three';

const N = 4;
const PIXEL = 3;                         // 저해상도로 렌더해 도트 느낌
// BoxGeometry 면 순서: +x, -x, +y, -y, +z, -z  (마주보는 면의 합 = 7)
const FACE_VAL = [3, 4, 2, 5, 1, 6];
const FACE_N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((v) => new THREE.Vector3(...v));
const PIPS = {
  1: [[0.5, 0.5]], 2: [[0.27, 0.27], [0.73, 0.73]], 3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]],
};
const ease = (k) => 1 - Math.pow(1 - k, 3);

function faceTex(v) {
  const S = 20, cv = Object.assign(document.createElement('canvas'), { width: S, height: S }), c = cv.getContext('2d');
  c.fillStyle = '#c9a878'; c.fillRect(0, 0, S, S);
  c.fillStyle = '#fff4dc'; c.fillRect(1, 1, S - 2, S - 2);
  c.fillStyle = '#fffaf0'; c.fillRect(2, 2, S - 4, 2);
  c.fillStyle = v === 1 ? '#d0401f' : v >= 5 ? '#b0301a' : '#3b2414';
  const r = v === 1 ? 3 : 2;
  for (const [u, w] of PIPS[v]) c.fillRect(Math.round(u * S - r / 2 - 0.5), Math.round(w * S - r / 2 - 0.5), r + (v === 1 ? 1 : 0), r + (v === 1 ? 1 : 0));
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Dice3D {
  constructor(canvas) {
    this.cv = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false }));
    r.setPixelRatio(1);
    r.setClearColor(0x000000, 0);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.BasicShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const s = (this.scene = new THREE.Scene());
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    s.add(new THREE.HemisphereLight(0xfff4dc, 0x6a4a30, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-3, 10, 6);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    sun.shadow.mapSize.set(512, 512);
    s.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.55;
    floor.receiveShadow = true;
    s.add(floor);
    const mats = FACE_VAL.map((v) => new THREE.MeshLambertMaterial({ map: faceTex(v) }));
    const geo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
    this.dice = Array.from({ length: N }, () => {
      const m = new THREE.Mesh(geo, mats);
      m.castShadow = true;
      s.add(m);
      return m;
    });
    this.active = false;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.renderer.setSize(Math.ceil(innerWidth / PIXEL), Math.ceil(innerHeight / PIXEL), false);
    const a = innerWidth / innerHeight;
    this.camera.aspect = a;
    const d = a < 1.5 ? 11 * (1.5 / a) : 11; // 좁은 화면이면 뒤로 물러나 4개가 다 보이게
    this.camera.position.set(0, d * 0.62, d * 0.78);
    this.camera.lookAt(0, -0.3, 0);
    this.camera.updateProjectionMatrix();
    this.camDir = this.camera.position.clone().normalize();
  }

  /** values: 주사위 4개의 결과(1~6) */
  roll(values) {
    this.active = true;
    this.plan = values.map((v, i) => {
      const x = (i - (N - 1) / 2) * 2.3;
      // 나온 눈이 카메라를 향하게 하는 최종 회전 (+ 카메라 축으로 살짝 비틀기)
      const target = new THREE.Quaternion().setFromUnitVectors(FACE_N[FACE_VAL.indexOf(v)], this.camDir);
      target.premultiply(new THREE.Quaternion().setFromAxisAngle(this.camDir, (Math.random() - 0.5) * 0.5));
      return {
        start: new THREE.Vector3(x - 3 - Math.random() * 2, 4.5 + Math.random(), -3.5),
        end: new THREE.Vector3(x + (Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.4),
        t0: i * 0.16,                         // 던지는 시각
        land: 0.55 + i * 0.16 + Math.random() * 0.05, // 처음 바닥에 닿는 시각 (던진 뒤)
        q0: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: 22 + Math.random() * 10,
        target,
      };
    });
  }
  /** 바닥에 완전히 멈춘 시각 */
  settleAt(i) { const p = this.plan[i]; return p.t0 + p.land + 0.55; }
  /** 처음 바닥에 닿은 주사위 수 (소리용) */
  hits(t) { return this.plan.filter((p) => t >= p.t0 + p.land).length; }
  settled(t) { return this.plan.filter((p, i) => t >= this.settleAt(i)).length; }

  update(t) {
    if (!this.active) return;
    const q = new THREE.Quaternion();
    this.plan.forEach((p, i) => {
      const m = this.dice[i], lt = Math.max(0, t - p.t0);
      // 위치: 포물선으로 날아와 바닥에 닿고 두 번 튕긴다
      const pos = m.position;
      if (lt < p.land) {
        const u = lt / p.land;
        pos.lerpVectors(p.start, p.end, ease(u) * 0.85);
        pos.y = p.start.y * (1 - u * u);
      } else {
        const b = lt - p.land, u = Math.min(1, b / 0.55);
        pos.lerpVectors(p.start, p.end, 0.85 + 0.15 * ease(u));
        const h1 = 0.22, h2 = 0.32;
        pos.y = b < h1 ? Math.sin((b / h1) * Math.PI) * 0.55 : b < h1 + h2 ? Math.sin(((b - h1) / h2) * Math.PI) * 0.18 : 0;
      }
      // 회전: 빠르게 구르다(지수적으로 느려짐) 마지막에 나온 눈으로 맞춰진다
      const ang = (p.spin * (1 - Math.exp(-2.2 * lt))) / 2.2;
      q.copy(p.q0).premultiply(new THREE.Quaternion().setFromAxisAngle(p.axis, ang));
      const k = Math.min(1, Math.max(0, (lt - p.land + 0.25) / 0.7));
      m.quaternion.copy(q).slerp(p.target, ease(k));
      m.visible = t >= p.t0;
    });
    this.renderer.render(this.scene, this.camera);
  }
  /** i번째 주사위 위쪽의 화면 좌표(px) */
  labelPos(i) {
    const v = this.dice[i].position.clone().add(new THREE.Vector3(0, 1.1, 0)).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }
  hide() {
    if (!this.active) return;
    this.active = false;
    this.renderer.clear();
  }
}
