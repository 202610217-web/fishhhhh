// 3D 탐험 모드: 블렌더에서 만든 섬(world3d.glb)을 불러와 3인칭으로 돌아다닌다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import glbUrl from '../../art/export/world3d.glb';

const N = 110, SIZE = 100, STEP = SIZE / N; // build_world3d.py 의 지형 격자와 동일
const PLAYER_R = 0.4;
const SPOTS = {
  FishingSpot_Dock: { id: 'dock', name: '부두', face: [-1, 0] },
  FishingSpot_Beach: { id: 'beach', name: '남쪽 해변', face: [0, 1] },
};

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerpAngle = (a, b, k) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

// ---------- 도트(픽셀아트) 스타일 ----------
const PIXEL_ROWS = 250; // 화면 세로를 이 정도 픽셀로 렌더한 뒤 계단식으로 확대
// 3단계 툰 명암 (부드러운 그라데이션 대신 색이 딱딱 끊긴다)
const TOON_RAMP = (() => {
  const t = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 210, 210, 210, 255, 255, 255, 255, 255]), 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: TOON_RAMP, ...extra });
// 레퍼런스 도트 이미지 느낌의 밝고 채도 높은 팔레트
const PALETTE = {
  M_Grass: 0x63c93c, M_GrassDark: 0x4cb233, M_Sand: 0xf0d79a, M_Seabed: 0xd9bd7c, M_Rock: 0x9aa1a8,
  M_Wood: 0x9b6534, M_WoodDark: 0x6f4422, M_Roof: 0xe0483c, M_Wall: 0xf6efdf, M_Leaf: 0x2f9e3e,
  M_LeafLight: 0x4cc04a, M_Trunk: 0x8a5528, M_FishingMarker: 0xffd23f,
};

const WATER_VERT = `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// 섬 높이맵을 읽어 해안선 거품 / 얕은 물 / 깊은 물을 단계별 색으로 칠하고, 도트 물결을 그린다
const WATER_FRAG = `
uniform float time;
uniform sampler2D hmap;
varying vec3 vW;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec2 cell = floor(vW.xz * 2.0) / 2.0;            // 0.5m 격자로 계단지게
  vec2 uv = (cell + 50.0) / 100.0;
  float h = -6.0;
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) h = texture2D(hmap, uv).r * 10.0 - 6.0;
  vec3 c = vec3(0.13, 0.47, 0.86);                  // 깊은 물
  if (h > -3.2) c = vec3(0.20, 0.58, 0.92);
  if (h > -1.6) c = vec3(0.33, 0.71, 0.95);         // 얕은 물
  float wave = 0.18 * sin(time * 1.6 + cell.x * 0.35 + cell.y * 0.25);
  if (h > -0.75 + wave) c = vec3(0.62, 0.88, 0.98);
  if (h > -0.42 + wave) c = vec3(0.95, 0.99, 1.0);  // 해안 거품
  // 물결 점선
  float row = floor(vW.z * 0.45);
  float x = vW.x * 0.09 + hash(row) * 17.0 + time * 0.12 * (hash(row + 3.0) - 0.3);
  float seg = floor(x);
  float dash = step(fract(x), 0.22) * step(0.6, hash(seg * 1.7 + row * 13.0)) * step(fract(vW.z * 0.45), 0.2);
  if (h < -0.9) c = mix(c, vec3(0.62, 0.86, 1.0), dash);
  gl_FragColor = vec4(c, 1.0);
}`;

export class World3D {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false }));
    r.setPixelRatio(1);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.BasicShadowMap; // 딱딱한 그림자 = 도트 느낌
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;

    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color(0x8fd3ff);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 900);

    s.add(new THREE.HemisphereLight(0xffffff, 0x8fae7a, 1.6));
    const sun = (this.sun = new THREE.DirectionalLight(0xfff6e4, 2.2));
    sun.position.set(30, 50, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 160 });
    sun.shadow.bias = -0.002;
    sun.shadow.normalBias = 0.12;
    s.add(sun);

    this.time = 0;
    this.yaw = 0.9; this.pitch = 0.38; this.camDist = 9;
    this.camPos = V(); this.camLook = V(); this.camInit = false;
    this.zoom = 0;
    this.pos = V(); this.facing = 0; this.groundY = 0; this.walkT = 0; this.moveAmt = 0;
    this.fishingSpot = null;
    this.castAnim = null;
    this.ripples = [];
    this.drops = [];

    this.player = this.makePlayer();
    s.add(this.player);
    this.makeBobber();
    this.makeClouds();

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    // 작은 해상도로 렌더하고 CSS(image-rendering: pixelated)로 확대 → 도트
    const px = Math.max(2, Math.round(innerHeight / PIXEL_ROWS));
    this.pixelSize = px;
    this.renderer.setSize(Math.ceil(innerWidth / px), Math.ceil(innerHeight / px), false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync(glbUrl);
    const root = (this.root = gltf.scene);
    this.scene.add(root);
    root.updateMatrixWorld(true);

    const windowMat = toon(0x6fc8f5, { emissive: 0x1f5f80 });
    const mats = {};
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const m = o.material;
      if (m.name === 'M_Water') {
        if (o.name === 'Water') {
          o.castShadow = false;
          o.receiveShadow = false;
          o.scale.set(5, 1, 5); // 수평선까지 바다가 이어지게
          this.water = o;
        } else o.material = windowMat;
      } else {
        // 툰 재질 + 도트 팔레트로 교체 (재질 이름별로 하나씩 공유)
        mats[m.name] ||= toon(PALETTE[m.name] ?? m.color.getHex(), { flatShading: true });
        o.material = mats[m.name];
      }
    });

    // 지형 높이맵 (블렌더 격자 정점에서 그대로 읽음)
    this.hf = new Float32Array((N + 1) * (N + 1)).fill(-6);
    const v = V();
    root.getObjectByName('Terrain').traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) {
        v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld);
        const i = Math.round((v.x + SIZE / 2) / STEP), j = Math.round((v.z + SIZE / 2) / STEP);
        if (i >= 0 && i <= N && j >= 0 && j <= N) this.hf[j * (N + 1) + i] = v.y;
      }
    });

    // 물: 높이맵 텍스처로 해안선 거품을 그리는 도트 셰이더
    const R = N + 1, hm = new Uint8Array(R * R * 4);
    for (let k = 0; k < R * R; k++) {
      const v8 = Math.max(0, Math.min(255, Math.round(((this.hf[k] + 6) / 10) * 255)));
      hm[k * 4] = hm[k * 4 + 1] = hm[k * 4 + 2] = v8; hm[k * 4 + 3] = 255;
    }
    const hmTex = new THREE.DataTexture(hm, R, R);
    hmTex.magFilter = hmTex.minFilter = THREE.LinearFilter;
    hmTex.needsUpdate = true;
    this.waterUniforms = { time: { value: 0 }, hmap: { value: hmTex } };
    this.water.material = new THREE.ShaderMaterial({ uniforms: this.waterUniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG });

    // 부두 발판 영역
    this.dockBox = new THREE.Box3();
    root.getObjectByName('Dock').traverse((o) => {
      if (o.isMesh && o.name.startsWith('Dock_Plank')) this.dockBox.union(new THREE.Box3().setFromObject(o));
    });

    // 충돌체: 나무/바위(원), 오두막(사각형)
    this.circles = [];
    root.traverse((o) => {
      if (/^Tree_\d+$/.test(o.name)) {
        const p = o.getWorldPosition(V());
        this.circles.push({ x: p.x, z: p.z, r: 0.55 });
      } else if (/^Rock_\d+$/.test(o.name) || /^Islet_\d+$/.test(o.name)) {
        const b = new THREE.Box3().setFromObject(o), c = b.getCenter(V()), sz = b.getSize(V());
        this.circles.push({ x: c.x, z: c.z, r: Math.max(sz.x, sz.z) * 0.42 });
      }
    });
    this.hutBox = new THREE.Box3().setFromObject(root.getObjectByName('Hut'));

    // 낚시 포인트
    this.spots = [];
    const markerMat = toon(0xffd23f, { emissive: 0xffa000, emissiveIntensity: 0.6 });
    for (const [key, info] of Object.entries(SPOTS)) {
      const node = root.getObjectByName(key);
      const vis = root.getObjectByName(key + '_Visual');
      if (vis) { vis.material = markerMat; vis.castShadow = false; }
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.7, 0.9, 32),
        new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.6, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      const p = node.getWorldPosition(V());
      ring.position.set(p.x, p.y + 0.03, p.z);
      this.scene.add(ring);
      this.spots.push({ ...info, pos: p, vis, ring, baseY: vis ? vis.position.y : 0 });
    }

    const spawn = root.getObjectByName('PlayerSpawn').getWorldPosition(V());
    this.pos.set(spawn.x, 0, spawn.z);
    this.groundY = this.heightAt(spawn.x, spawn.z).y;
    this.facing = -Math.PI / 2;
    this.yaw = -Math.PI / 2 - 0.4;
  }

  // ---------- 지형 ----------
  terrainAt(x, z) {
    const fx = (x + SIZE / 2) / STEP, fz = (z + SIZE / 2) / STEP;
    if (fx < 0 || fz < 0 || fx >= N || fz >= N) return -6;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j, R = N + 1;
    const h = this.hf;
    return (
      h[j * R + i] * (1 - u) * (1 - w) + h[j * R + i + 1] * u * (1 - w) +
      h[(j + 1) * R + i] * (1 - u) * w + h[(j + 1) * R + i + 1] * u * w
    );
  }
  onDock(x, z) {
    const b = this.dockBox;
    return x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z;
  }
  heightAt(x, z) {
    if (this.onDock(x, z)) return { y: this.dockBox.max.y, dock: true };
    return { y: this.terrainAt(x, z), dock: false };
  }
  canStand(x, z) {
    const h = this.heightAt(x, z);
    if (!h.dock && h.y < -0.45) return false; // 물에 들어가지 않음
    if (Math.hypot(x, z) > 48) return false;
    for (const c of this.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + PLAYER_R) return false;
    const b = this.hutBox;
    if (x > b.min.x - PLAYER_R && x < b.max.x + PLAYER_R && z > b.min.z - PLAYER_R && z < b.max.z + PLAYER_R) return false;
    return true;
  }

  // ---------- 캐릭터 ----------
  makePlayer() {
    const g = new THREE.Group();
    const mat = (c) => toon(c, { flatShading: true });
    const add = (parent, geo, m, x, y, z) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      parent.add(o);
      return o;
    };
    const pants = mat(0x34495e), coat = mat(0xf4c430), skin = mat(0xf2c9a0), hat = mat(0x2e6fb0), dark = mat(0x222222);
    const limb = (x, y, m, w, h) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      add(pivot, new THREE.BoxGeometry(w, h, w), m, 0, -h / 2, 0);
      g.add(pivot);
      return pivot;
    };
    this.legL = limb(-0.14, 0.72, pants, 0.22, 0.72);
    this.legR = limb(0.14, 0.72, pants, 0.22, 0.72);
    add(g, new THREE.CylinderGeometry(0.3, 0.38, 0.8, 8), coat, 0, 1.1, 0);
    this.armL = limb(-0.42, 1.42, coat, 0.16, 0.6);
    this.armR = limb(0.42, 1.42, coat, 0.16, 0.6);
    add(g, new THREE.SphereGeometry(0.26, 10, 8), skin, 0, 1.74, 0);
    add(g, new THREE.CylinderGeometry(0.42, 0.42, 0.05, 12), hat, 0, 1.93, 0);
    add(g, new THREE.CylinderGeometry(0.2, 0.25, 0.24, 10), hat, 0, 2.05, 0);
    add(g, new THREE.BoxGeometry(0.06, 0.06, 0.04), dark, -0.09, 1.78, 0.24);
    add(g, new THREE.BoxGeometry(0.06, 0.06, 0.04), dark, 0.09, 1.78, 0.24);

    // 낚싯대 (낚시할 때만 보임)
    const rod = (this.rod = new THREE.Group());
    rod.position.set(0.42, 1.15, 0.3);
    add(rod, new THREE.CylinderGeometry(0.018, 0.04, 2.6, 6).translate(0, 1.3, 0), mat(0x5a3a22), 0, 0, 0);
    add(rod, new THREE.CylinderGeometry(0.07, 0.07, 0.12, 8).rotateZ(Math.PI / 2), mat(0x888888), 0.06, 0.35, 0);
    this.rodTip = new THREE.Object3D();
    this.rodTip.position.y = 2.6;
    rod.add(this.rodTip);
    rod.visible = false;
    g.add(rod);
    return g;
  }

  makeBobber() {
    const b = (this.bobber = new THREE.Group());
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      toon(0xe8322c));
    const bot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      toon(0xffffff));
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22), toon(0xe8322c));
    stick.position.y = 0.2;
    b.add(top, bot, stick);
    b.visible = false;
    this.scene.add(b);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(25 * 3), 3));
    this.line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.scene.add(this.line);
  }

  makeClouds() {
    this.clouds = [];
    const mat = toon(0xffffff, { flatShading: true, emissive: 0x888888 });
    for (let i = 0; i < 12; i++) {
      const c = new THREE.Group();
      const n = 3 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(2 + Math.random() * 2, 0), mat);
        m.position.set(k * 2.6 - n * 1.3, Math.random() * 1.2, Math.random() * 2 - 1);
        m.scale.y = 0.6;
        c.add(m);
      }
      c.position.set(Math.random() * 240 - 120, 48 + Math.random() * 14, Math.random() * 240 - 120);
      this.scene.add(c);
      this.clouds.push(c);
    }
  }

  addRipple(x, z, size = 2, color = 0xffffff) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.04, z);
    this.scene.add(m);
    this.ripples.push({ m, t: 0, size });
  }
  splash(x, z) {
    this.addRipple(x, z, 2.2);
    setTimeout(() => this.addRipple(x, z, 1.4), 180);
    const mat = new THREE.MeshBasicMaterial({ color: 0xe8f8ff, transparent: true });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 4, 3), mat);
      m.position.set(x, 0.05, z);
      const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 1.5;
      this.scene.add(m);
      this.drops.push({ m, v: V(Math.cos(a) * sp, 3 + Math.random() * 2.5, Math.sin(a) * sp) });
    }
  }

  // ---------- 낚시 연결 ----------
  nearSpot() {
    for (const s of this.spots) if (Math.hypot(this.pos.x - s.pos.x, this.pos.z - s.pos.z) < 2.8) return s;
    return null;
  }
  facingVec() { return V(Math.sin(this.facing), 0, Math.cos(this.facing)); }

  beginFishing(spot) {
    this.fishingSpot = spot;
    this.pos.set(spot.pos.x, 0, spot.pos.z);
    this.facing = Math.atan2(spot.face[0], spot.face[1]);
    this.yaw = Math.atan2(-spot.face[0], -spot.face[1]) + 0.45; // 어깨 너머 시점
    this.pitch = 0.45;
    this.camDist = 8;
    this.rod.visible = true;
    this.rod.rotation.x = 0.95;
    this.armR.rotation.x = -1.1;
    this.armL.rotation.x = -0.8;
    if (spot.vis) spot.vis.visible = false;
    spot.ring.visible = false;
  }

  /** 낚싯대를 휘둘러 찌를 던진다. 찌가 물에 닿으면 resolve */
  cast(power) {
    return new Promise((resolve) => (this.castAnim = { t: 0, power, resolve, released: false }));
  }

  endFishing() {
    const s = this.fishingSpot;
    if (s) { if (s.vis) s.vis.visible = true; s.ring.visible = true; }
    this.fishingSpot = null;
    this.castAnim = null;
    this.bobber.visible = false;
    this.line.visible = false;
    this.rod.visible = false;
    this.armR.rotation.x = 0;
    this.armL.rotation.x = 0;
    this.zoom = 0;
  }

  // ---------- 매 프레임 ----------
  update(dt, input, mode) {
    this.time += dt;
    const t = this.time;
    if (!this.root) { this.updateCamera(dt, 'loading'); return; }

    if (mode === 'explore') this.updateMove(dt, input);
    else this.moveAmt = Math.max(0, this.moveAmt - dt * 5);

    if (mode === 'explore' || mode === 'aim') {
      this.yaw -= input.mouse.dx * 0.005 + input.touch.dx * 0.007;
      this.pitch += input.mouse.dy * 0.004 + input.touch.dy * 0.005;
      if (input.isDown('ArrowLeft')) this.yaw += 1.8 * dt;
      if (input.isDown('ArrowRight')) this.yaw -= 1.8 * dt;
      if (input.isDown('ArrowUp')) this.pitch += 1.0 * dt;
      if (input.isDown('ArrowDown')) this.pitch -= 1.0 * dt;
      this.camDist *= 1 + input.mouse.wheel * 0.001;
      this.pitch = Math.min(1.15, Math.max(0.1, this.pitch));
      this.camDist = Math.min(18, Math.max(4, this.camDist));
    }

    // 지면 높이 따라가기 (부두 올라갈 때 부드럽게)
    const h = this.heightAt(this.pos.x, this.pos.z).y;
    this.groundY += (h - this.groundY) * Math.min(1, dt * 12);
    this.player.position.set(this.pos.x, this.groundY, this.pos.z);
    this.player.rotation.y = this.facing;

    // 걷기 애니메이션
    const sw = Math.sin(this.walkT) * 0.7 * this.moveAmt;
    this.legL.rotation.x = sw;
    this.legR.rotation.x = -sw;
    if (!this.fishingSpot) { this.armL.rotation.x = -sw * 0.8; this.armR.rotation.x = sw * 0.8; }

    this.updateCast(dt);

    // 찌와 낚싯줄
    if (this.bobber.visible && !(this.castAnim && this.castAnim.flying)) {
      this.bobber.position.y = 0.04 + Math.sin(t * 2.4) * 0.035;
      if (Math.random() < dt * 0.6) this.addRipple(this.bobber.position.x, this.bobber.position.z, 0.8);
    }
    if (this.line.visible) {
      const tip = this.rodTip.getWorldPosition(V()), b = this.bobber.position;
      const arr = this.line.geometry.attributes.position.array;
      const sag = this.castAnim && this.castAnim.flying ? 0.1 : 0.25 + tip.distanceTo(b) * 0.04;
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        arr[i * 3] = tip.x + (b.x - tip.x) * u;
        arr[i * 3 + 1] = tip.y + (b.y + 0.1 - tip.y) * u - Math.sin(Math.PI * u) * sag;
        arr[i * 3 + 2] = tip.z + (b.z - tip.z) * u;
      }
      this.line.geometry.attributes.position.needsUpdate = true;
    }

    // 낚시 포인트 표시 깜빡임
    for (const s of this.spots) {
      if (s.vis) { s.vis.position.y = s.baseY + 0.9 + Math.sin(t * 2.5) * 0.15; s.vis.rotation.y = t; }
      const k = (t * 0.7) % 1;
      s.ring.scale.setScalar(0.8 + k * 1.4);
      s.ring.material.opacity = 0.7 * (1 - k);
    }

    // 물결 / 물방울
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.t += dt / 1.3;
      r.m.scale.setScalar(0.2 + r.t * r.size);
      r.m.material.opacity = 0.8 * (1 - r.t);
      if (r.t >= 1) { this.scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); this.ripples.splice(i, 1); }
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.v.y -= 12 * dt;
      d.m.position.addScaledVector(d.v, dt);
      if (d.m.position.y < 0) { this.scene.remove(d.m); this.drops.splice(i, 1); }
    }
    for (const c of this.clouds) { c.position.x += dt * 1.2; if (c.position.x > 130) c.position.x = -130; }
    if (this.waterUniforms) this.waterUniforms.time.value = t;

    this.updateCamera(dt, mode);
  }

  updateMove(dt, input) {
    const st = input.stick;
    const f = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0) - st.y;
    const s = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0) + st.x;
    let vx = -Math.sin(this.yaw) * f + Math.cos(this.yaw) * s;
    let vz = -Math.cos(this.yaw) * f - Math.sin(this.yaw) * s;
    const len = Math.hypot(vx, vz);
    const moving = len > 0.15;
    this.moveAmt += ((moving ? 1 : 0) - this.moveAmt) * Math.min(1, dt * 10);
    if (!moving) return;
    // 조이스틱: 살짝 밀면 걷고 끝까지 밀면 달린다
    const stickMag = Math.hypot(st.x, st.y);
    let speed = input.isDown('ShiftLeft', 'ShiftRight') ? 9 : 5.5;
    if (stickMag > 0.15) speed = stickMag > 0.92 ? 9 : 5.5 * Math.max(0.35, stickMag);
    vx = (vx / len) * speed * dt;
    vz = (vz / len) * speed * dt;
    if (this.canStand(this.pos.x + vx, this.pos.z)) this.pos.x += vx;
    if (this.canStand(this.pos.x, this.pos.z + vz)) this.pos.z += vz;
    this.facing = lerpAngle(this.facing, Math.atan2(vx, vz), Math.min(1, dt * 12));
    this.walkT += dt * speed * 1.7;
  }

  updateCast(dt) {
    const a = this.castAnim;
    if (!a) return;
    a.t += dt;
    const t = a.t;
    if (t < 0.35) this.rod.rotation.x = 0.95 + (-0.7 - 0.95) * ease(t / 0.35);
    else if (t < 0.55) this.rod.rotation.x = -0.7 + (1.35 + 0.7) * ((t - 0.35) / 0.2);
    else this.rod.rotation.x = 1.35 + (0.95 - 1.35) * Math.min(1, (t - 0.55) / 0.4);

    if (t >= 0.5 && !a.released) {
      a.released = true;
      a.flying = true;
      a.start = this.rodTip.getWorldPosition(V());
      a.target = this.pos.clone().addScaledVector(this.facingVec(), 5 + a.power * 9);
      a.target.y = 0.04;
      a.dur = 0.7 + a.power * 0.4;
      this.bobber.visible = true;
      this.line.visible = true;
    }
    if (a.flying) {
      const u = Math.min(1, (t - 0.5) / a.dur);
      this.bobber.position.lerpVectors(a.start, a.target, u);
      this.bobber.position.y += Math.sin(Math.PI * u) * (2.5 + a.power * 2.5);
      if (u >= 1) {
        a.flying = false;
        this.splash(a.target.x, a.target.z);
        a.resolve();
      }
    }
  }

  updateCamera(dt, mode) {
    const cam = this.camera;
    if (mode === 'title' || mode === 'loading') {
      const a = this.time * 0.06 + 2.2;
      cam.position.set(Math.sin(a) * 62, 30, Math.cos(a) * 62);
      cam.lookAt(-4, 0, 0);
      this.camInit = false;
      return;
    }
    const look = V(this.pos.x, this.groundY + 1.4, this.pos.z);
    if (this.fishingSpot) { look.addScaledVector(this.facingVec(), 3.5); look.y = this.groundY + 0.6; }
    const cp = Math.cos(this.pitch);
    const dir = V(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    // 오두막 안으로 카메라가 들어가지 않게 거리를 줄인다
    const hb = this.hutBox, desired = V();
    for (let d = this.camDist; d >= 1.5; d -= 0.25) {
      desired.copy(look).addScaledVector(dir, d);
      const inHut = desired.x > hb.min.x - 0.4 && desired.x < hb.max.x + 0.4 && desired.z > hb.min.z - 0.4 &&
        desired.z < hb.max.z + 0.4 && desired.y < hb.max.y + 0.4;
      if (!inHut) break;
    }
    desired.y = Math.max(desired.y, Math.max(this.heightAt(desired.x, desired.z).y, 0) + 0.8);

    if (!this.camInit) { this.camPos.copy(desired); this.camLook.copy(look); this.camInit = true; }
    const k = 1 - Math.exp(-8 * dt);
    this.camPos.lerp(desired, k);
    this.camLook.lerp(look, k);

    const pos = this.camPos.clone(), tgt = this.camLook.clone();
    if (this.zoom > 0 && this.bobber.visible) {
      const z = ease(this.zoom);
      const b = this.bobber.position;
      const back = this.facingVec().multiplyScalar(-1);
      pos.lerp(b.clone().addScaledVector(back, 1.4).add(V(0, 0.45, 0)), z);
      tgt.lerp(b.clone().add(V(0, -0.2, 0)), z);
    }
    cam.position.copy(pos);
    cam.lookAt(tgt);
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
