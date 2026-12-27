// 3D 탐험 모드: 블렌더에서 만든 섬(world3d.glb)을 불러와 3인칭으로 돌아다닌다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import glbUrl from '../../art/export/world3d.glb';
import nakssiUrl from '../../art/export/nakssi.glb';
import { Nakssi } from './nakssi.js';
import { Smithy, Room, makeLabel } from './buildings.js';
import { PixelPipeline, dotted, scatterPlants, pixelFace, pixelAtlas } from './pixelart.js';

const N = 110, SIZE = 100, STEP = SIZE / N; // build_world3d.py 의 지형 격자와 동일
const PLAYER_R = 0.4;
const ROOM = 300;           // 집 안이 놓인 곳 (x)
const SMITHY = [-7.5, 7];   // 대장간 자리 (x, z). 앞은 -z 쪽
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

// ---------- 도트(픽셀아트) 스타일 ----------
// 3단계 툰 명암 (부드러운 그라데이션 대신 색이 딱딱 끊긴다)
const TOON_RAMP = (() => {
  const t = new THREE.DataTexture(new Uint8Array([165, 160, 170, 255, 215, 212, 214, 255, 255, 255, 255, 255]), 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: TOON_RAMP, ...extra });
// 차분하고 따뜻한 농장 게임 느낌의 팔레트 (노란기 도는 풀, 따뜻한 나무색, 청록 잎)
const PALETTE = {
  M_Grass: 0x86b84a, M_GrassDark: 0x6aa23e, M_Sand: 0xe8c98a, M_Seabed: 0xc9a86a, M_Rock: 0x9a958c,
  M_Wood: 0xa8683a, M_WoodDark: 0x6e4226, M_Roof: 0xc4573c, M_Wall: 0xe9d2a6, M_Leaf: 0x2f7f5a,
  M_LeafLight: 0x4a9e5e, M_Trunk: 0x7a4e2c, M_FishingMarker: 0xffcf5a,
};
// 재질별 도트 무늬: [무늬, 1m당 도트 수, 옆면 기준]
const DOTS = {
  M_Grass: ['grass', 13], M_GrassDark: ['grass', 13], M_Sand: ['sand', 12], M_Seabed: ['sand', 7], M_Rock: ['rock', 11],
  M_Wood: ['wood', 13], M_WoodDark: ['wood', 13], M_Roof: ['roof', 14, true], M_Wall: ['wall', 11], M_Leaf: ['leaf', 10, true],
  M_LeafLight: ['leaf', 10, true], M_Trunk: ['wood', 13],
};

// ---------- 하루 시간 (0~24시) 별 색 ----------
// [시각, 하늘, 빛 색, 해 세기, 주변광 세기]
const SKY_KEYS = [
  [0, 0x18264a, 0x7484c4, 0.0, 0.85],
  [4.5, 0x223058, 0x7a86c0, 0.0, 0.9],
  [6, 0xf0b890, 0xffc8a0, 0.9, 0.95],
  [8, 0xa9d6e6, 0xfff2dc, 1.8, 1.35],
  [12, 0x9fd0e6, 0xfff8ea, 2.1, 1.45],
  [16.5, 0xb4d6de, 0xffeccc, 1.8, 1.35],
  [18.3, 0xf2a870, 0xffb070, 0.9, 1.0],
  [19.5, 0x6a4c78, 0xa890c8, 0.2, 0.9],
  [21, 0x1c2a50, 0x7484c4, 0.0, 0.85],
  [24, 0x18264a, 0x7484c4, 0.0, 0.85],
];
const _ca = new THREE.Color(), _cb = new THREE.Color();
function skyAt(h) {
  let i = 0;
  while (i < SKY_KEYS.length - 2 && h >= SKY_KEYS[i + 1][0]) i++;
  const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], k = (h - a[0]) / (b[0] - a[0]);
  return {
    sky: _ca.setHex(a[1]).lerp(_cb.setHex(b[1]), k).clone(),
    light: _ca.setHex(a[2]).lerp(_cb.setHex(b[2]), k).clone(),
    sun: a[3] + (b[3] - a[3]) * k,
    amb: a[4] + (b[4] - a[4]) * k,
  };
}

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
uniform vec3 tint;
varying vec3 vW;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec2 cell = floor(vW.xz * 2.0) / 2.0;            // 0.5m 격자로 계단지게
  vec2 uv = (cell + 50.0) / 100.0;
  float h = -6.0;
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) h = texture2D(hmap, uv).r * 10.0 - 6.0;
  vec3 c = vec3(0.2, 0.5, 0.68);                    // 깊은 물
  float a = 1.0;
  if (h > -3.2) c = vec3(0.25, 0.58, 0.74);
  if (h > -1.6) { c = vec3(0.33, 0.66, 0.76); a = 0.82; } // 얕은 물
  float wave = 0.18 * sin(time * 1.6 + cell.x * 0.35 + cell.y * 0.25);
  if (h > -0.75 + wave) { c = vec3(0.58, 0.82, 0.84); a = 0.95; }
  if (h > -0.42 + wave) { c = vec3(0.93, 0.96, 0.9); a = 1.0; }  // 해안 거품
  // 물결 점선
  float row = floor(vW.z * 0.45);
  float x = vW.x * 0.09 + hash(row) * 17.0 + time * 0.12 * (hash(row + 3.0) - 0.3);
  float seg = floor(x);
  float dash = step(fract(x), 0.22) * step(0.6, hash(seg * 1.7 + row * 13.0)) * step(fract(vW.z * 0.45), 0.2);
  if (h < -0.9) { c = mix(c, vec3(0.6, 0.82, 0.88), dash); a = mix(a, 1.0, dash); }
  gl_FragColor = vec4(pow(c * tint, vec3(2.2)), a);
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
    s.background = new THREE.Color(0x9fd0e6);
    s.fog = new THREE.Fog(0x9fd0e6, 80, 260);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 900);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x9a8a5a, 1.45);
    s.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(0xfff2dc, 2.0));
    sun.position.set(30, 50, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 160 });
    sun.shadow.bias = -0.002;
    sun.shadow.normalBias = 0.12;
    s.add(sun);

    this.time = 0;
    this.hour = 7;          // 게임 속 시각 (0~24). 낮 1시간 = 20초, 밤은 두 배 빠르게
    this.shake = 0;
    this.fishing = null;    // { aimPoint } 낚시 중
    this.yaw = 0.9; this.pitch = 0.38; this.camDist = 9;
    this.camPos = V(); this.camLook = V(); this.camInit = false;
    this.pos = V(); this.facing = 0; this.groundY = 0; this.walkT = 0; this.moveAmt = 0;
    this.fishingSpot = null;
    this.ripples = [];
    this.drops = [];

    this.pipe = new PixelPipeline(r);
    this.player = new THREE.Group();
    s.add(this.player);
    this.makeBobber();
    this.makeClouds();
    this.makeSky();

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.camera.aspect = this.pipe.resize();
    this.camera.updateProjectionMatrix();
  }

  async load() {
    const [gltf, hero] = await Promise.all([new GLTFLoader().loadAsync(glbUrl), new GLTFLoader().loadAsync(nakssiUrl)]);
    this.nakssi = new Nakssi(hero.scene, (map, name) => toon(0xffffff, { map: name === 'M_NakssiFace' ? pixelFace() : pixelAtlas(map.image) }));
    this.player.add(hero.scene);
    const root = (this.root = gltf.scene);
    this.scene.add(root);
    root.updateMatrixWorld(true);

    const windowMat = (this.windowMat = toon(0x8fc8d8, { emissive: 0xffc060, emissiveIntensity: 0 }));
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
        if (!mats[m.name]) {
          const mt = (mats[m.name] = toon(PALETTE[m.name] ?? m.color.getHex(), { flatShading: true }));
          if (DOTS[m.name]) dotted(mt, ...DOTS[m.name]);
        }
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

    // 풀밭에 풀포기와 꽃
    const lawns = [];
    root.getObjectByName('Terrain').traverse((o) => { if (o.isMesh && (o.material === mats.M_Grass || o.material === mats.M_GrassDark)) lawns.push(o); });
    if (lawns.length) this.scene.add(...scatterPlants(lawns, (map) => toon(0xffffff, { map, alphaTest: 0.5, side: THREE.DoubleSide, transparent: true, depthWrite: false }), 620,
      (p) => Math.abs(p.x - SMITHY[0]) < 3.2 && Math.abs(p.z - SMITHY[1]) < 2.6).map((m) => { m.renderOrder = 3; return m; }));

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
    this.waterUniforms.tint = { value: new THREE.Color(1, 1, 1) };
    this.water.material = new THREE.ShaderMaterial({ uniforms: this.waterUniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.ZeroFactor });
    this.water.renderOrder = 2;
    // 섬 밖 깊은 바다 바닥 (물이 반투명이라 비쳐 보인다)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0x163a52, fog: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -6.5;
    this.scene.add(floor);
    this.floorMat = floor.material;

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

    // 밤에 켜지는 등불: 부두 끝, 오두막 앞
    this.lamps = [];
    const lampAt = (p) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 0.12), toon(0x6e4226));
      post.position.set(p.x, p.y + 0.8, p.z);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), toon(0xffe0a0, { emissive: 0xffb040, emissiveIntensity: 0 }));
      head.position.set(p.x, p.y + 1.75, p.z);
      const light = new THREE.PointLight(0xffb860, 0, 14, 1.6);
      light.position.set(p.x, p.y + 1.9, p.z);
      this.scene.add(post, head, light);
      this.lamps.push({ head, light });
    };
    for (const sp of this.spots) lampAt(sp.pos.clone().add(V(-sp.face[1] * 1.1 - sp.face[0] * 2.5, 0, sp.face[0] * 1.1 - sp.face[1] * 2.5)));
    const hc = this.hutBox.getCenter(V());
    lampAt(V(hc.x + 2.2, this.heightAt(hc.x + 2.2, this.hutBox.max.z + 1.2).y, this.hutBox.max.z + 1.2));

    // 대장간
    this.smithy = new Smithy(toon);
    const [sx, sz] = SMITHY, sy = Math.max(...[-2.6, 2.6].flatMap((a) => [-2.1, 2.1].map((b) => this.terrainAt(sx + a, sz + b))));
    this.smithy.group.position.set(sx, sy - 0.2, sz);
    this.scene.add(this.smithy.group);
    // 집 안 (들어갈 때만 보인다)
    this.room = new Room(toon);
    this.room.group.position.x = ROOM;
    this.room.group.visible = false;
    this.scene.add(this.room.group);
    this.inside = false;
    // 문 앞 표시와 이름표
    const hb = this.hutBox, door = V(hb.min.x - 0.9, 0, hb.getCenter(V()).z);
    this.places = [
      { id: 'house', name: '우리 집', verb: '집에 들어가기', x: door.x, z: door.z, r: 1.7, label: makeLabel('우리 집'), y: hb.max.y - 1.0 },
      { id: 'smithy', name: '대장간', verb: '대장간 — 낚싯대 사기', x: sx, z: sz - 3.1, r: 2.2, label: makeLabel('대장간', '#ffd98a'), y: sy + 5.0, lz: sz - 1.5 },
    ];
    for (const p of this.places) { p.label.position.set(p.x, p.y, p.lz ?? p.z); this.scene.add(p.label); }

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
    if (this.inside) return { y: 0, dock: false };
    if (this.onDock(x, z)) return { y: this.dockBox.max.y, dock: true };
    return { y: this.terrainAt(x, z), dock: false };
  }
  canStand(x, z) {
    if (this.inside) return this.room.canStand(x - ROOM, z, PLAYER_R);
    const q = SMITHY;
    if (Math.abs(x - q[0]) < 2.9 + PLAYER_R && Math.abs(z - q[1]) < 2.3 + PLAYER_R) return false;
    const h = this.heightAt(x, z);
    if (!h.dock && h.y < -0.45) return false; // 물에 들어가지 않음
    if (Math.hypot(x, z) > 48) return false;
    for (const c of this.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + PLAYER_R) return false;
    const b = this.hutBox;
    if (x > b.min.x - PLAYER_R && x < b.max.x + PLAYER_R && z > b.min.z - PLAYER_R && z < b.max.z + PLAYER_R) return false;
    return true;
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
    b.scale.setScalar(1.5);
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
    const mat = (this.cloudMat = toon(0xffffff, { flatShading: true, emissive: 0x888888 }));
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

  makeSky() {
    const n = 500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = 0.08 + Math.random() * 1.3, r = 400;
      pos.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff6d8, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }));
    this.scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.CircleGeometry(9, 10), new THREE.MeshBasicMaterial({ color: 0xfff4d0, fog: false, transparent: true }));
    this.scene.add(this.moon);
  }

  /** 시각에 맞춰 하늘·빛·물·등불을 바꾼다 */
  updateDay(dt) {
    const night = this.hour >= 20 || this.hour < 5;
    this.hour = (this.hour + (dt / 20) * (night ? 2 : 1)) % 24;
    const h = this.hour, k = skyAt(h);
    this.scene.background.copy(k.sky);
    this.scene.fog.color.copy(k.sky);
    this.hemi.color.copy(k.light);
    this.hemi.groundColor.copy(k.light).multiply(_cb.setHex(0x9a8a5a));
    this.hemi.intensity = k.amb * 1.25;
    // 해: 6시에 동쪽(+x)에서 떠서 18시에 서쪽으로 진다. 밤에는 달빛으로 약하게
    const ang = ((h - 6) / 12) * Math.PI;
    const day = k.sun > 0.05;
    const sx = Math.cos(ang), sy = Math.max(0.25, Math.sin(ang));
    this.sun.position.set(day ? sx * 60 : -20, day ? sy * 60 : 50, 22);
    this.sun.color.copy(day ? k.light : _ca.setHex(0x8090d0));
    this.sun.intensity = day ? k.sun * 0.85 : 0.35;
    const nightK = Math.max(0, Math.min(1, (0.6 - k.sun) / 0.6));
    this.stars.material.opacity = nightK * 0.9;
    const ma = ((h + 6) / 12) * Math.PI; // 달은 해 반대편
    this.moon.position.set(Math.cos(ma) * 380, Math.max(-50, Math.sin(ma) * 300), -120);
    this.moon.lookAt(0, 0, 0);
    this.moon.material.opacity = nightK;
    const tint = _ca.setRGB(1, 1, 1).lerp(k.light, 0.45).multiplyScalar(0.5 + k.amb * 0.38);
    if (this.waterUniforms) this.waterUniforms.tint.value.copy(tint);
    if (this.floorMat) this.floorMat.color.setHex(0x163a52).multiply(tint);
    this.cloudMat.emissive.copy(k.sky).multiplyScalar(0.5);
    if (this.windowMat) this.windowMat.emissiveIntensity = nightK * 1.6;
    for (const l of this.lamps || []) { l.light.intensity = nightK * 9; l.head.material.emissiveIntensity = nightK * 2; }
    this.lightTint = tint;
  }
  /** 시계 표시용 */
  clock() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour % 1) * 6) * 10;
    const ampm = h < 12 ? '오전' : '오후', hh = h % 12 === 0 ? 12 : h % 12;
    return { text: `${ampm} ${hh}:${String(m).padStart(2, '0')}`, night: this.hour >= 19.5 || this.hour < 5.5 };
  }

  // ---------- 낚시 ----------
  beginFishing(spot) {
    this.fishingSpot = spot;
    this.pos.set(spot.pos.x, 0, spot.pos.z);
    this.facing = Math.atan2(spot.face[0], spot.face[1]);
    this.fishing = { aimPoint: this.pos.clone().addScaledVector(this.facingVec(), 9), blend: 0 };
    if (spot.vis) spot.vis.visible = false;
    spot.ring.visible = false;
  }
  endFishing() {
    const s = this.fishingSpot;
    if (s) { if (s.vis) s.vis.visible = true; s.ring.visible = true; }
    this.fishingSpot = null;
    this.fishing = null;
    this.reelIn();
    this.nakssi.pose = null;
    this.camInit = false;
    this.yaw = this.facing + Math.PI; // 낚시하던 방향을 등 뒤에서 본다
    this.pitch = 0.38;
  }
  /** 낚시 시점의 바다 쪽 기준 벡터 (앞, 오른쪽) */
  seaAxes() {
    const f = this.facingVec(), base = this.fishingSpot ? this.fishingSpot.face : [f.x, f.z];
    const fw = V(base[0], 0, base[1]).normalize();
    return { fw, right: V(-fw.z, 0, fw.x) };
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
  /** 말을 걸거나 들어갈 수 있는 가까운 곳: { id, verb } */
  nearPlace() {
    if (this.inside) {
      const x = this.pos.x - ROOM, z = this.pos.z, r = this.room;
      if (Math.abs(x) < 1.3 && z > 2.9) return { id: 'exit', verb: '밖으로 나가기' };
      if (z < r.tz + r.D / 2 + 1.9 && Math.abs(x) < r.W / 2 + 0.8) return { id: 'tank', verb: '어항 돌보기' };
      return null;
    }
    return this.places.find((p) => Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < p.r) || null;
  }
  setInside(on) {
    this.inside = on;
    // 빛은 그대로 두고(셰이더 재컴파일 방지) 나머지 바깥 풍경만 숨긴다
    const keep = new Set([this.player, this.bobber, this.line, this.room.group]);
    if (on) { this.hidden = this.scene.children.filter((o) => !o.isLight && !keep.has(o) && o.visible); for (const o of this.hidden) o.visible = false; }
    else { for (const o of this.hidden || []) o.visible = true; this.hidden = []; }
    this.room.group.visible = on;
    if (on) { this.pos.set(ROOM, 0, 2.6); this.facing = Math.PI; this.yaw = 0; this.pitch = 0.34; this.outDist = this.camDist; this.camDist = 7.5; }
    else { const p = this.places[0]; this.pos.set(p.x - 0.2, 0, p.z); this.facing = -Math.PI / 2; this.yaw = -Math.PI / 2 - 0.4; this.pitch = 0.38; this.camDist = this.outDist; }
    this.groundY = this.heightAt(this.pos.x, this.pos.z).y;
    this.moveAmt = 0; this.camInit = false;
  }
  setRod(color, plain) { this.nakssi.setRod(plain ? null : toon(new THREE.Color(color).getHex(), { emissive: new THREE.Color(color).getHex(), emissiveIntensity: 0.3 })); }
  redrawLabels() { for (const p of this.places || []) p.label.redraw(); if (this.room) this.room.label.redraw(); }

  facingVec() { return V(Math.sin(this.facing), 0, Math.cos(this.facing)); }

  /** 찌를 내놓는다 (위치는 fishing.js가 움직인다) */
  showBobber(p) { this.bobber.position.copy(p); this.bobber.visible = this.line.visible = true; this.nakssi.lineOut = true; }
  /** 찌를 거두고 낚싯대에 다시 매단다 */
  reelIn() { this.bobber.visible = this.line.visible = false; if (this.nakssi) this.nakssi.lineOut = false; }

  // ---------- 매 프레임 ----------
  update(dt, input, mode) {
    this.time += dt;
    const t = this.time;
    this.updateDay(dt);
    if (this.inside) { // 집 안은 늘 따뜻하고 밝다
      this.room.update(dt, this.pos.x - ROOM, this.pos.z, this.scene.background);
      this.scene.background.setHex(0x2a1810); this.scene.fog.color.setHex(0x2a1810);
      this.hemi.color.setHex(0xfff0d8); this.hemi.groundColor.setHex(0xc09a70); this.hemi.intensity = 1.9;
      this.sun.color.setHex(0xffe8c8); this.sun.intensity = 1.5; this.sun.position.set(18, 50, 40);
    } else if (this.smithy) this.smithy.update(dt, this.clock().night);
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
      this.camDist = Math.min(this.inside ? 10 : 18, Math.max(4, this.camDist));
    }

    // 지면 높이 따라가기 (부두 올라갈 때 부드럽게)
    const h = this.heightAt(this.pos.x, this.pos.z).y;
    this.groundY += (h - this.groundY) * Math.min(1, dt * 12);
    this.player.position.set(this.pos.x, this.groundY, this.pos.z);
    this.player.rotation.y = this.facing;

    if (this.fishing) {
      // 찌를 던질 곳 쪽으로 몸을 돌린다
      const hp = this.fishing.aimPoint, gp = this.player.position;
      this.facing = lerpAngle(this.facing, Math.atan2(hp.x - gp.x, hp.z - gp.z), Math.min(1, dt * 10));
    }

    this.nakssi.update(dt, { walkT: this.walkT, move: this.moveAmt, turn: this.facing, night: this.clock().night });

    // 낚싯줄
    if (this.line.visible) {
      const tip = this.nakssi.rodTip.getWorldPosition(V()), b = this.bobber.position;
      const arr = this.line.geometry.attributes.position.array;
      const sag = (this.lineSag ?? 0.3) * (0.4 + tip.distanceTo(b) * 0.09);
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        arr[i * 3] = tip.x + (b.x - tip.x) * u;
        arr[i * 3 + 1] = tip.y + (b.y + 0.3 - tip.y) * u - Math.sin(Math.PI * u) * sag;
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
    this.shake = Math.max(0, this.shake - dt * 2.5);
    if (this.waterUniforms) this.waterUniforms.time.value = t;

    this.updateCamera(dt, mode);
    const rows = this.pipe.mat.uniforms.res.value.y, exp = mode !== 'title' && !this.fishing;
    if (this.inside) { this.room.label.fit(rows, this.camera.fov); this.room.label.visible = mode === 'explore' && this.pos.z > 0.6; }
    else for (const p of this.places) { p.label.fit(rows, this.camera.fov); p.label.visible = exp && Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < 26; }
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

  updateCamera(dt, mode) {
    const cam = this.camera;
    if (mode === 'title' || mode === 'loading') {
      const a = this.time * 0.06 + 2.2;
      cam.position.set(Math.sin(a) * 62, 30, Math.cos(a) * 62);
      cam.lookAt(-4, 0, 0);
      this.camInit = false;
      return;
    }
    if (this.fishing) {
      // 어깨 너머로 바다를 내려다보는 고정 시점. 조준점 쪽으로 살짝 따라간다
      const { fw, right } = this.seaAxes(), p = this.player.position;
      const want = p.clone().addScaledVector(fw, -2.6 - Math.max(0, (this.fishing.lookDist || 10) - 11) * 0.45).addScaledVector(right, 1.7).add(V(0, 5.2, 0));
      const lookAt = p.clone().addScaledVector(fw, this.fishing.lookDist || 10).addScaledVector(right, 0.4).add(V(0, -1.6, 0));
      lookAt.lerp(this.fishing.aimPoint, 0.06);
      if (!this.camInit) { this.camPos.copy(want); this.camLook.copy(lookAt); this.camInit = true; }
      const k = 1 - Math.exp(-4 * dt);
      this.camPos.lerp(want, k);
      this.camLook.lerp(lookAt, k);
      const zoom = this.fishing.zoom || 0; // 챔질·포획 순간 확 당겨 보기
      cam.fov += (50 - zoom * 16 - cam.fov) * Math.min(1, dt * 14);
      cam.updateProjectionMatrix();
      const sk = this.shake * this.shake * 0.35;
      cam.position.copy(this.camPos).add(V((Math.random() - 0.5) * sk, (Math.random() - 0.5) * sk, (Math.random() - 0.5) * sk));
      cam.lookAt(this.camLook);
      return;
    }
    if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
    const look = V(this.pos.x, this.groundY + 1.4, this.pos.z);
    const cp = Math.cos(this.pitch);
    const dir = V(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    // 오두막 안으로 카메라가 들어가지 않게 거리를 줄인다
    const hb = this.hutBox, desired = V();
    const q = SMITHY, qy = this.smithy.group.position.y + 5;
    for (let d = this.camDist; d >= 1.5; d -= 0.25) {
      desired.copy(look).addScaledVector(dir, d);
      if (this.inside) break;
      if (Math.abs(desired.x - q[0]) < 3.5 && Math.abs(desired.z - q[1]) < 3.1 && desired.y < qy) continue;
      const inHut = desired.x > hb.min.x - 0.4 && desired.x < hb.max.x + 0.4 && desired.z > hb.min.z - 0.4 &&
        desired.z < hb.max.z + 0.4 && desired.y < hb.max.y + 0.4;
      if (!inHut) break;
    }
    desired.y = Math.max(desired.y, Math.max(this.heightAt(desired.x, desired.z).y, 0) + 0.8);

    if (!this.camInit) { this.camPos.copy(desired); this.camLook.copy(look); this.camInit = true; }
    const k = 1 - Math.exp(-8 * dt);
    this.camPos.lerp(desired, k);
    this.camLook.lerp(look, k);

    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
  }

  render() { this.pipe.render(this.scene, this.camera); }
}
