// 섬의 대장간과 집 안(어항 방). 집 안은 섬에서 멀리 떨어진 곳에 따로 만들어 두고 들어갈 때만 보인다.
import * as THREE from 'three';
import { dotted } from './pixelart.js';
import { framesFor } from './fishing.js';
import { FISH_BY_ID, spriteAspect } from './fish.js';
import { TANKS, RODS } from './economy.js';

const rand = (a, b) => a + Math.random() * (b - a);
const kit = (toon) => {
  const cache = {};
  const mat = (color, kind, den = 12, side = false) => (cache[`${color}${kind}${side}`] ||= kind ? dotted(toon(color, { flatShading: true }), kind, den, side) : toon(color, { flatShading: true }));
  const box = (g, w, h, d, x, y, z, m, ry = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true;
    g.add(o); return o;
  };
  return { mat, box };
};

// ---------- 글자 표지판 (멀리서도 도트 크기가 일정하다) ----------
export function makeLabel(text, color = '#fff4dc') {
  const cv = document.createElement('canvas'), t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthWrite: false, fog: false, alphaTest: 0.5 }));
  s.renderOrder = 8;
  s.redraw = (txt = text) => {
    text = txt;
    const c = cv.getContext('2d'), font = '12px Galmuri,"Apple SD Gothic Neo","Noto Sans KR","WenQuanYi Zen Hei",sans-serif';
    c.font = font;
    cv.width = Math.ceil(c.measureText(text).width) + 12; cv.height = 19;
    c.fillStyle = '#2a1608'; c.fillRect(1, 0, cv.width - 2, 19); c.fillRect(0, 1, cv.width, 17);
    c.fillStyle = '#f2c46a'; c.fillRect(1, 1, cv.width - 2, 17);
    c.fillStyle = '#4a2c1a'; c.fillRect(2, 2, cv.width - 4, 15);
    c.font = font; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(text, 6, 10);
    t.dispose(); t.needsUpdate = true;
  };
  s.fit = (rows, fov) => { const k = (2 * Math.tan((fov * Math.PI) / 360)) / rows; s.scale.set(cv.width * k, cv.height * k, 1); };
  s.redraw();
  return s;
}

// ======================= 대장간 =======================
export class Smithy {
  constructor(toon) {
    const g = (this.group = new THREE.Group()), { mat, box } = kit(toon);
    const rock = mat(0x9a958c, 'rock', 11), wood = mat(0xa8683a, 'wood', 13), dark = mat(0x6e4226, 'wood', 13), wall = mat(0xd9bd8e, 'wall', 11),
      slate = mat(0x5f6f86, 'roof', 14, true), iron = toon(0x5a6270, { flatShading: true });
    const F = 0.35; // 바닥 높이
    box(g, 5.8, 2.4, 4.6, 0, F - 1.2, 0, rock);
    box(g, 5.2, 2.7, 0.25, 0, F + 1.35, 2.0, wall);                       // 뒷벽
    for (const s of [-1, 1]) {
      box(g, 0.25, 1.0, 3.9, s * 2.5, F + 0.5, 0.1, dark);                // 옆 낮은 벽
      box(g, 0.28, 2.8, 0.28, s * 2.5, F + 1.4, -1.9, dark);              // 앞기둥
      box(g, 0.28, 2.8, 0.28, s * 2.5, F + 1.4, 1.9, dark);
    }
    box(g, 5.4, 0.25, 0.25, 0, F + 2.75, -1.9, dark);
    // 지붕
    const rg = new THREE.BufferGeometry(), y0 = F + 2.8, y1 = F + 4.5, X = 3.2, Z = 2.8;
    const v = [[-X, y0, -Z], [X, y0, -Z], [X, y1, 0], [-X, y1, 0], [-X, y0, Z], [X, y0, Z]];
    const tri = [[0, 3, 2], [0, 2, 1], [3, 4, 5], [3, 5, 2], [0, 4, 3], [1, 2, 5], [0, 1, 5], [0, 5, 4]];
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri.flat().flatMap((i) => v[i])), 3));
    rg.computeVertexNormals();
    const roof = new THREE.Mesh(rg, slate); roof.castShadow = roof.receiveShadow = true; g.add(roof);
    // 화덕과 굴뚝
    box(g, 1.7, 1.0, 1.3, 1.45, F + 0.5, 1.1, rock);
    box(g, 1.7, 0.9, 0.4, 1.45, F + 1.45, 1.6, rock);
    box(g, 0.9, 4.2, 0.8, 1.45, F + 3.3, 1.5, rock);
    this.coal = toon(0xff7a2a, { emissive: 0xff5a10, emissiveIntensity: 1 });
    box(g, 1.2, 0.16, 0.7, 1.45, F + 1.05, 0.95, this.coal);
    this.light = new THREE.PointLight(0xff8a3a, 8, 9, 1.6);
    this.light.position.set(1.1, F + 1.7, 0.2); g.add(this.light);
    // 모루
    box(g, 0.6, 0.55, 0.6, -0.1, F + 0.27, -1.0, dark);
    box(g, 0.45, 0.2, 0.35, -0.1, F + 0.65, -1.0, iron);
    box(g, 1.0, 0.22, 0.45, -0.1, F + 0.84, -1.0, iron);
    this.blade = toon(0xffb050, { emissive: 0xff7a20, emissiveIntensity: 0.8 });
    box(g, 0.7, 0.07, 0.12, -0.1, F + 0.98, -1.0, this.blade);
    // 낚싯대 진열대 + 물통
    box(g, 1.3, 0.12, 0.5, -1.65, F + 0.55, 1.55, wood); box(g, 1.3, 0.1, 0.12, -1.65, F + 1.75, 1.8, wood);
    RODS.slice(1).forEach((r, i) => {
      const m = box(g, 0.07, 2.0, 0.07, -2.15 + i * 0.25, F + 1.55, 1.68, toon(new THREE.Color(r.color).getHex(), { emissive: new THREE.Color(r.color).getHex(), emissiveIntensity: 0.25 }));
      m.rotation.x = 0.08;
    });
    box(g, 0.75, 0.75, 0.75, -1.95, F + 0.37, -0.9, wood); box(g, 0.6, 0.04, 0.6, -1.95, F + 0.76, -0.9, toon(0x5fb0d8));
    this.makeBear(toon, box, F);
    // 연기와 불티
    this.puffs = Array.from({ length: 7 }, (_, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), toon(0xd8d4cc, { transparent: true, depthWrite: false }));
      g.add(m); return { m, t: i / 7 };
    });
    const sm = new THREE.MeshBasicMaterial({ color: 0xffe27a });
    this.sparks = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), sm); m.visible = false; g.add(m); return { m, v: new THREE.Vector3() }; });
    this.F = F; this.t = 0; this.hit = 0;
  }
  /** 곰 대장장이 */
  makeBear(toon, box, F) {
    const b = (this.bear = new THREE.Group()), fur = toon(0x8a5a38), light = toon(0xd9b48a), apron = toon(0x5a3a50), ink = toon(0x2a1a14);
    const ball = (r, x, y, z, m, sy = 1, p = b) => { const o = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), m); o.position.set(x, y, z); o.scale.y = sy; o.castShadow = true; p.add(o); return o; };
    ball(0.52, 0, 0.78, 0, fur, 1.1); ball(0.45, 0, 0.78, 0.13, apron, 1.1);
    const head = (this.head = new THREE.Group()); head.position.y = 1.55; b.add(head);
    ball(0.45, 0, 0, 0, fur, 0.92, head); ball(0.2, 0, -0.1, 0.36, light, 0.8, head); ball(0.07, 0, -0.02, 0.55, ink, 0.8, head);
    for (const s of [-1, 1]) {
      ball(0.15, s * 0.33, 0.34, 0, fur, 1, head); ball(0.055, s * 0.17, 0.08, 0.42, ink, 1.3, head);
      ball(0.2, s * 0.24, 0.16, 0.04, fur, 0.9);
    }
    box(head, 0.78, 0.12, 0.7, 0, 0.27, 0.03, toon(0xc4573c)); // 머리띠
    const arm = (s) => { const a = new THREE.Group(); a.position.set(s * 0.5, 1.1, 0.05); b.add(a); ball(0.17, 0, -0.2, 0.05, fur, 1.5, a); ball(0.14, 0, -0.42, 0.1, light, 1, a); return a; };
    this.armR = arm(-1); this.armL = arm(1); this.armL.rotation.x = -0.7;
    box(this.armR, 0.08, 0.08, 0.7, 0, -0.42, 0.35, toon(0x9c6b3f)); box(this.armR, 0.24, 0.36, 0.24, 0, -0.42, 0.72, toon(0x6a7280));
    b.position.set(-0.05, F, 0.1); b.rotation.y = Math.PI; b.scale.setScalar(1.05);
    this.group.add(b);
  }
  update(dt, night) {
    this.t += dt;
    const k = (this.t * 0.9) % 1, up = k < 0.7 ? Math.sin((k / 0.7) * Math.PI * 0.5) : 1 - (k - 0.7) / 0.1; // 천천히 들고 빠르게 내려친다
    this.armR.rotation.x = -0.55 - Math.max(0, up) * 1.5;
    this.head.rotation.x = 0.18 - Math.max(0, up) * 0.15;
    const F = this.F;
    if (k > 0.79 && this.hit === 0) { this.hit = 1; for (const s of this.sparks) { s.m.visible = true; s.m.position.set(-0.1, F + 1.05, -1); s.v.set(rand(-2, 2), rand(1.5, 3.5), rand(-2, 1)); } }
    if (k < 0.5) this.hit = 0;
    for (const s of this.sparks) if (s.m.visible) { s.v.y -= 9 * dt; s.m.position.addScaledVector(s.v, dt); if (s.m.position.y < F + 0.05) s.m.visible = false; }
    this.coal.emissiveIntensity = 0.8 + Math.sin(this.t * 7) * 0.2;
    this.light.intensity = (night ? 12 : 5) + Math.sin(this.t * 9) * 1.2;
    for (const p of this.puffs) {
      p.t = (p.t + dt * 0.16) % 1;
      p.m.position.set(1.45 + Math.sin(p.t * 5) * 0.25 + p.t * 0.8, F + 5.4 + p.t * 3, 1.5);
      p.m.scale.setScalar(0.6 + p.t * 1.6); p.m.material.opacity = 0.75 * (1 - p.t); p.m.rotation.y = p.t * 4;
    }
  }
}

// ======================= 집 안 =======================
const RW = 6, RD = 4.5, RH = 4.4; // 방 반폭, 반깊이, 높이
export class Room {
  constructor(toon) {
    this.toon = toon;
    const g = (this.group = new THREE.Group()), { mat, box } = (this.kit = kit(toon));
    const wood = mat(0xa8683a, 'wood', 13), dark = mat(0x6e4226, 'wood', 13), floor = mat(0xc48a54, 'wood', 13), wall = mat(0xf0dcb4, 'wall', 11);
    const plane = (w, h, x, y, z, ry, m, rx = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); g.add(o); return o; };
    plane(RW * 2, RD * 2, 0, 0, 0, 0, floor, -Math.PI / 2);
    for (let i = 1; i < 9; i++) plane(RW * 2, 0.04, 0, 0.005, -RD + i, 0, dark, -Math.PI / 2); // 마루 틈
    // 벽은 안쪽에서만 보여서 카메라가 벽 뒤로 가도 방 안이 보인다
    for (const [w, x, z, ry] of [[RW * 2, 0, -RD, 0], [RW * 2, 0, RD, Math.PI], [RD * 2, -RW, 0, Math.PI / 2], [RD * 2, RW, 0, -Math.PI / 2]]) {
      const n = [Math.sin(ry) * 0.02, Math.cos(ry) * 0.02];
      plane(w, RH, x, RH / 2, z, ry, wall);
      plane(w, 0.9, x + n[0], 0.45, z + n[1], ry, wood); plane(w, 0.1, x + n[0] * 2, 0.93, z + n[1] * 2, ry, dark); plane(w, 0.18, x + n[0] * 2, RH - 0.09, z + n[1] * 2, ry, dark);
    }
    // 창문 (바깥 하늘색을 따라간다)
    this.sky = new THREE.MeshBasicMaterial({ color: 0x9fd0e6 });
    for (const [s, z] of [[-1, 0.4], [1, 0.4]]) {
      const ry = -s * Math.PI / 2, x = s * RW;
      plane(1.9, 1.5, x - s * 0.04, 2.35, z, ry, dark); plane(1.6, 1.2, x - s * 0.06, 2.35, z, ry, this.sky);
      plane(0.08, 1.2, x - s * 0.08, 2.35, z, ry, dark); plane(1.6, 0.08, x - s * 0.08, 2.35, z, ry, dark);
      for (const q of [-1, 1]) plane(0.42, 1.9, x - s * 0.1, 2.3, z + q * 1.0, ry, mat(0xc4573c));
    }
    // 문과 발판
    plane(1.4, 2.4, 0, 1.2, RD - 0.05, Math.PI, dark); plane(1.15, 2.2, 0, 1.1, RD - 0.07, Math.PI, wood);
    plane(1.7, 0.9, 0, 0.015, RD - 0.75, 0, mat(0x5f8f6a, 'leaf', 10), -Math.PI / 2);
    // 양탄자
    plane(5.2, 3.2, 0, 0.012, 0.3, 0, mat(0xb8503e), -Math.PI / 2); plane(4.8, 2.8, 0, 0.018, 0.3, 0, mat(0xe9c98a), -Math.PI / 2); plane(4.3, 2.3, 0, 0.024, 0.3, 0, mat(0x3f7f8a), -Math.PI / 2);
    // 침대
    box(g, 1.8, 0.45, 3.0, -4.9, 0.3, 2.6, dark); box(g, 1.6, 0.25, 2.8, -4.9, 0.6, 2.6, mat(0xfff4e0)); box(g, 1.66, 0.28, 1.8, -4.9, 0.63, 2.05, mat(0x4f86b8));
    box(g, 1.2, 0.22, 0.55, -4.9, 0.8, 3.6, mat(0xffffff)); box(g, 1.8, 1.2, 0.15, -4.9, 0.6, 4.2, dark);
    // 탁자, 의자, 등불
    box(g, 1.7, 0.12, 1.3, 4.6, 0.95, 2.7, wood); for (const a of [-1, 1]) for (const b of [-1, 1]) box(g, 0.12, 0.9, 0.12, 4.6 + a * 0.7, 0.45, 2.7 + b * 0.5, dark);
    box(g, 0.6, 0.1, 0.6, 3.2, 0.55, 2.7, wood); box(g, 0.5, 0.5, 0.5, 3.2, 0.25, 2.7, dark);
    box(g, 0.2, 0.3, 0.2, 4.9, 1.16, 2.5, dark); box(g, 0.34, 0.34, 0.34, 4.9, 1.45, 2.5, toon(0xffe0a0, { emissive: 0xffb040, emissiveIntensity: 0.9 }));
    box(g, 0.5, 0.1, 0.36, 4.3, 1.06, 2.9, mat(0x3f7f8a)); box(g, 0.46, 0.08, 0.34, 4.3, 1.15, 2.9, mat(0xc4573c));
    // 화분 두 개
    for (const [x, z] of [[-5.4, -3.8], [5.4, -3.8]]) {
      box(g, 0.6, 0.6, 0.6, x, 0.3, z, mat(0xb8603e));
      for (let i = 0; i < 6; i++) { const l = box(g, 0.14, 1.1, 0.34, x + Math.sin(i) * 0.12, 1.05, z + Math.cos(i) * 0.12, mat(0x4a9e5e, 'leaf', 10, true), i * 1.05); l.rotation.x = 0.35; }
    }
    this.blocks = [[-6, 1.0, -4, 4.5], [2.85, 1.95, 5.5, 3.4], [-5.9, -4.3, -5, -3.4], [5, -4.3, 5.9, -3.4]]; // 못 지나가는 곳 [x0,z0,x1,z1]
    this.tank = new THREE.Group(); g.add(this.tank);
    this.fish = []; this.bubbles = []; this.t = 0;
    this.label = makeLabel('어항'); g.add(this.label);
    // 발밑 그림자 (집 안에는 해 그림자가 없다)
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a0c04, transparent: true, opacity: 0.35, depthWrite: false }));
    this.blob.renderOrder = 1; g.add(this.blob);
  }
  /** 어항 단계에 맞게 크기를 다시 만들고 물고기를 넣는다 */
  setTank(lv, list, rate) {
    const { toon } = this, { mat, box } = this.kit, T = this.tank;
    if (this.lv !== lv) {
      this.lv = lv;
      for (const o of [...T.children]) { T.remove(o); if (o.geometry && !o.isSprite) o.geometry.dispose(); }
      this.bubbles = [];
      const k = lv / (TANKS.length - 1), W = 3.6 + k * 5, H = 1.7 + k * 0.8, D = 1.3, y0 = 0.75, z = -RD + 0.15 + D / 2;
      Object.assign(this, { W, H, D, y0, tz: z });
      const trim = [mat(0x6e4226, 'wood', 13), mat(0x6e4226, 'wood', 13), mat(0x7d8894), mat(0x7d8894), mat(0xe0b040), mat(0xe0b040), mat(0x7fd8e8)][lv];
      box(T, W + 0.3, y0, D + 0.2, 0, y0 / 2, z, mat(0x8a5530, 'wood', 13)); box(T, W + 0.4, 0.12, D + 0.3, 0, y0, z, trim);
      box(T, W + 0.3, 0.14, D + 0.2, 0, y0 + H + 0.12, z, trim);
      for (const s of [-1, 1]) for (const q of [-1, 1]) box(T, 0.1, H + 0.1, 0.1, s * (W / 2), y0 + H / 2 + 0.05, z + q * (D / 2), trim);
      // 물 뒷배경: 위는 밝고 아래는 짙은 물 + 빛줄기 + 수초
      const px = 28, cw = Math.round(W * px), ch = Math.round(H * px), cv = Object.assign(document.createElement('canvas'), { width: cw, height: ch }), c = cv.getContext('2d');
      ['#8fe0ee', '#6ccbe4', '#4fb2d8', '#3c98c6', '#2f7fb0', '#28689a'].forEach((col, i) => { c.fillStyle = col; c.fillRect(0, Math.floor((i * ch) / 6), cw, ch); });
      c.fillStyle = 'rgba(255,255,255,.13)';
      for (let i = 0; i < W * 1.2; i++) { const x = rand(0, cw), w = rand(3, 8); for (let y = 0; y < ch * 0.8; y++) c.fillRect(Math.round(x - y * 0.35), y, w, 1); }
      for (let i = 0; i < W * 2.4; i++) {
        const x = Math.round(rand(4, cw - 4)), h = Math.round(rand(0.25, 0.65) * ch); c.fillStyle = Math.random() < 0.5 ? '#2f8f5a' : '#1f6f58';
        for (let y = 0; y < h; y++) c.fillRect(x + Math.round(Math.sin(y * 0.22 + i) * 2), ch - y, y > h - 4 ? 1 : 3, 1);
      }
      for (let i = 0; i < W * 0.8; i++) { const x = Math.round(rand(6, cw - 10)), y = ch - Math.round(rand(8, 14)); c.fillStyle = Math.random() < 0.5 ? '#ff8f8f' : '#ffb35f'; for (const [a, b] of [[0, 0], [3, -4], [6, 0], [3, 3], [-3, -2], [9, -3]]) { c.fillRect(x + a, y + b, 3, 14); } }
      const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
      const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex })); back.position.set(0, y0 + 0.05 + H / 2, z - D / 2 + 0.02); T.add(back);
      const side = new THREE.MeshBasicMaterial({ color: 0x6fc8e4, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(D, H), side); p.position.set(s * W / 2, y0 + H / 2, z); p.rotation.y = Math.PI / 2; p.renderOrder = 5; T.add(p); }
      const top = new THREE.Mesh(new THREE.PlaneGeometry(W, D), side); top.rotation.x = -Math.PI / 2; top.position.set(0, y0 + H - 0.05, z); top.renderOrder = 5; T.add(top);
      box(T, W - 0.06, 0.2, D - 0.06, 0, y0 + 0.14, z, mat(0xe8c98a, 'sand', 12));
      // 유리 반사
      const glass = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false });
      for (const [x, w] of [[-W * 0.36, 0.28], [-W * 0.36 + 0.34, 0.1], [W * 0.3, 0.18]]) {
        const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(w, 0); s.lineTo(w + H * 0.35, H); s.lineTo(H * 0.35, H); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), glass);
        m.position.set(x, y0 + 0.06, z + D / 2 + 0.01); m.renderOrder = 6; T.add(m);
      }
      const bm = new THREE.MeshBasicMaterial({ color: 0xe8fbff });
      for (let i = 0; i < 10 + lv * 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), bm); T.add(m); this.bubbles.push({ m, x: (i % 2 ? 1 : -1) * W * 0.4 + rand(-0.15, 0.15), t: Math.random(), v: rand(0.25, 0.5) }); }
      this.fish.forEach((f) => T.add(f.s));
      this.label.position.set(0, y0 + H + 0.75, z + 0.2);
    }
    // 물고기 맞추기 (이미 있는 물고기는 헤엄치던 자리 그대로)
    const keep = new Map(this.fish.map((f) => [f.src, f]));
    this.fish = list.map((src) => {
      const old = keep.get(src);
      if (old) { keep.delete(src); return old; }
      const sp = FISH_BY_ID[src.id], fr = framesFor(sp, src.mut), m = new THREE.SpriteMaterial({ map: fr[0], alphaTest: 0.5, fog: false }), s = new THREE.Sprite(m);
      const L = Math.min(1.5, 0.3 + Math.sqrt(src.cm) * 0.058), asp = spriteAspect(sp), q = Math.min(1, 1.15 / (L * asp));
      s.scale.set(L * q, L * asp * q, 1); s.renderOrder = 4; T.add(s);
      const bottom = sp.depth[0] > 0.7;
      return { src, s, m, fr, L: L * q, h: L * asp * q, x: rand(-1, 1) * this.W * 0.35, dir: Math.random() < 0.5 ? 1 : -1, k: bottom ? rand(0, 0.08) : rand(0.1, 0.95), z: rand(-0.38, 0.38), v: 0.25 + sp.speed / 320, ph: rand(0, 9), turn: rand(2, 8) };
    });
    for (const f of keep.values()) { T.remove(f.s); f.m.dispose(); }
    this.label.redraw(`어항 ${list.length}/${TANKS[lv].cap} · 초당 +${rate.toFixed(1)}G`);
  }
  /** 방 안 좌표에 설 수 있는지 */
  canStand(x, z, r) {
    if (Math.abs(x) > RW - r || z > RD - r || z < this.tz + this.D / 2 + 0.2 + r && Math.abs(x) < this.W / 2 + 0.2 + r || z < -RD + r) return false;
    return !this.blocks.some(([a, b, c, d]) => x > a - r && x < c + r && z > b - r && z < d + r);
  }
  update(dt, px, pz, sky) {
    this.t += dt;
    const t = this.t, { W, H, y0, tz } = this;
    this.sky.color.copy(sky); this.blob.position.set(px, 0.03, pz);
    for (const f of this.fish) {
      const lim = Math.max(0.05, W / 2 - f.L / 2 - 0.08);
      f.x += f.dir * f.v * dt * (0.8 + 0.4 * Math.sin(t * 0.7 + f.ph));
      if ((f.turn -= dt) < 0) { f.turn = rand(4, 11); if (Math.random() < 0.5) f.dir *= -1; }
      if (f.x > lim) { f.x = lim; f.dir = -1; } else if (f.x < -lim) { f.x = -lim; f.dir = 1; }
      const lo = y0 + 0.24 + f.h / 2, hi = Math.max(lo, y0 + H - 0.08 - f.h / 2);
      f.s.position.set(f.x, Math.max(lo, Math.min(hi, lo + (hi - lo) * f.k + Math.sin(t * 0.9 + f.ph) * 0.07)), tz + f.z);
      f.m.map = f.fr[(Math.floor((t + f.ph) * 5.5) & 3) + (f.dir > 0 ? 0 : 4)];
    }
    for (const b of this.bubbles) { b.t = (b.t + dt * b.v) % 1; b.m.position.set(b.x + Math.sin(b.t * 14 + b.x * 9) * 0.05, y0 + 0.25 + b.t * (H - 0.35), tz + 0.3); }
  }
}
