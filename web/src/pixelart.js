// 도트 그림처럼 보이게 하는 렌더링.
// 1) 재질마다 손으로 찍은 듯한 도트 무늬 타일을 월드 좌표로 입힌다 (멀어지면 무늬가 한 단계씩 커져 항상 또렷하다)
// 2) 낮은 해상도로 그린 뒤 깊이를 읽어 물체마다 1px 외곽선을 두르고 색 단계를 줄인다
// 3) 기기 픽셀의 정수배로만 확대해서 번짐이 없다
import * as THREE from 'three';

const ROWS = 370; // 화면 세로를 대략 이 정도 도트로

// ---------- 무늬 타일 (32x32, 값 = 밝기 배수) ----------
const T = 32;
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
const PAINT = {
  grass(p, r) {
    for (let i = 0; i < 9; i++) { // 풀포기: 어두운 뿌리 + 밝은 잎 끝
      const x = Math.floor(r() * T), y = Math.floor(r() * T);
      p(x, y, 0.84); p(x + 1, y, 0.84); p(x + 2, y, 0.84);
      p(x - 1, y - 1, 1.14); p(x + 1, y - 1, 0.9); p(x + 1, y - 2, 1.14); p(x + 3, y - 1, 1.14);
    }
    for (let i = 0; i < 10; i++) p(Math.floor(r() * T), Math.floor(r() * T), 1.09);
  },
  sand(p, r) {
    for (let i = 0; i < 16; i++) p(Math.floor(r() * T), Math.floor(r() * T), r() < 0.5 ? 0.88 : 1.08);
    for (let i = 0; i < 4; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); for (let k = 0; k < 5; k++) p(x + k, y + (k === 2 ? 1 : 0), 0.92); }
  },
  wood(p, r) {
    for (let y = 0; y < T; y += 4) {
      let x = Math.floor(r() * T);
      for (let k = 0; k < 2; k++) { const n = 5 + Math.floor(r() * 9); for (let i = 0; i < n; i++) p(x + i, y + Math.floor(r() * 1.2), k ? 1.12 : 0.82); x += n + 4; }
    }
    for (let i = 0; i < 2; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); p(x, y, 0.7); p(x + 1, y, 0.7); p(x, y + 1, 0.7); p(x + 1, y - 1, 1.12); }
  },
  roof(p) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const row = Math.floor(y / 8), xx = (x + (row & 1) * 4) % 8, yy = y % 8;
      if (yy === 0) p(x, y, 0.68); else if (xx === 0) p(x, y, 0.8); else if (yy === 1 || (yy < 4 && xx === 1)) p(x, y, 1.14);
    }
  },
  wall(p, r) {
    for (let i = 0; i < 5; i++) { // 드문드문 드러난 벽돌
      const x = Math.floor(r() * T), y = Math.floor(r() * T);
      for (let k = 0; k < 7; k++) { p(x + k, y, 0.86); p(x + k, y + 4, 0.86); }
      for (let k = 0; k < 4; k++) { p(x, y + k, 0.86); p(x + 7, y + k, 0.86); }
      p(x + 1, y + 1, 1.07); p(x + 2, y + 1, 1.07);
    }
    for (let i = 0; i < 9; i++) p(Math.floor(r() * T), Math.floor(r() * T), 0.92);
  },
  leaf(p, r) {
    for (let i = 0; i < 17; i++) { // 잎 뭉치: 위는 밝고 아래는 그늘
      const x = Math.floor(r() * T), y = Math.floor(r() * T);
      p(x + 1, y + 2, 1.2); p(x + 2, y + 2, 1.2); p(x, y + 1, 1.12); p(x + 3, y + 1, 1.0);
      p(x, y, 0.78); p(x + 1, y - 1, 0.74); p(x + 2, y - 1, 0.74); p(x + 3, y, 0.78);
    }
  },
  rock(p, r) {
    for (let i = 0; i < 5; i++) {
      let x = Math.floor(r() * T), y = Math.floor(r() * T);
      for (let k = 0; k < 7; k++) { p(x, y, 0.8); p(x, y + 1, 1.12); x += 1; if (r() < 0.5) y += r() < 0.5 ? 1 : -1; }
    }
    for (let i = 0; i < 8; i++) p(Math.floor(r() * T), Math.floor(r() * T), 0.9);
  },
};
const tiles = {};
function tile(kind) {
  if (tiles[kind]) return tiles[kind];
  const d = new Uint8Array(T * T * 4).fill(128);
  const put = (x, y, v) => { const k = ((((y % T) + T) % T) * T + (((x % T) + T) % T)) * 4; d[k] = d[k + 1] = d[k + 2] = Math.round(v * 128); };
  PAINT[kind](put, rng(kind.length * 977 + kind.charCodeAt(0)));
  const t = new THREE.DataTexture(d, T, T);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return (tiles[kind] = t);
}

const AWAY = `
  #if defined( USE_SHADOWMAP )
    if ( dot( geometryNormal, directLight.direction ) < 0.14 ) directLight.color *= 0.0; // 빛을 비껴 받는 면의 그림자 줄무늬 방지
  #endif
`;
/** 툰 재질에 도트 무늬를 입힌다. density = 1m 당 도트 수, side = 항상 옆면 기준으로 펼침(지붕·잎) */
export function dotted(mat, kind, density = 11, side = false) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.dotMap = { value: tile(kind) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDot;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDot = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const lights = THREE.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= [^\n]*directionalShadowMap[^\n]*\n)/, `$1${AWAY}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDot;\nuniform sampler2D dotMap;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 dn = abs(cross(dFdx(vDot), dFdy(vDot)));
        vec2 q = ${side ? '' : '(dn.y > dn.x && dn.y > dn.z) ? vDot.xz :'} (dn.x > dn.z ? vDot.zy : vDot.xy);
        q *= ${density.toFixed(1)};
        vec3 fw3 = fwidth(vDot) * ${density.toFixed(1)};
        float lod = clamp(ceil(log2(max(max(fw3.x, max(fw3.y, fw3.z)), 0.001))), 0.0, 5.0);
        float amt = 1.0 - smoothstep(2.6, 4.6, lod);
        float k = texture2D(dotMap, (floor(q / exp2(lod)) + 0.5) / ${T.toFixed(1)}).r * 255.0 / 128.0;
        diffuseColor.rgb *= mix(1.0, k, amt);
      }`)
      .replace('#include <lights_fragment_begin>', lights);
  };
  mat.customProgramCacheKey = () => `dot-${kind}-${density}-${side}`;
  return mat;
}

// ---------- 후처리 ----------
const POST = `
uniform sampler2D tCol, tDep;
uniform vec2 res, nf;
varying vec2 vUv;
float inv(vec2 o) {
  float z = texture2D(tDep, vUv + o / res).r * 2.0 - 1.0;
  return ((nf.y + nf.x) - z * (nf.y - nf.x)) / (2.0 * nf.x * nf.y); // 1/거리: 평면에서는 화면상 직선이라 경계만 잡힌다
}
void main() {
  vec4 src = texture2D(tCol, vUv);
  vec3 c = src.rgb;
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float d = inv(vec2(0.0));
  float ex = (2.0 * d - inv(vec2(1.0, 0.0)) - inv(vec2(-1.0, 0.0))) / d;
  float ey = (2.0 * d - inv(vec2(0.0, 1.0)) - inv(vec2(0.0, -1.0))) / d;
  float e = max(ex, ey);
  float g = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(g), c, 0.94) * 0.95 + vec3(0.045, 0.04, 0.035); // 차분하고 부드럽게
  c = floor(clamp(c, 0.0, 1.0) * 22.0 + 0.5) / 22.0;
  float near = smoothstep(1.0 / 110.0, 1.0 / 60.0, d);
  if (src.a < 0.5) e = 0.0;                                               // 물 표면(알파 0으로 표시)에는 바닥 윤곽을 그리지 않는다
  if (e > 0.035) c = mix(c, c * vec3(0.36, 0.30, 0.42), near);            // 외곽선: 원래 색을 짙게
  else if (e > 0.010 && d > 1.0 / 30.0) c = min(c * 1.13 + 0.015, 1.0);   // 모서리 하이라이트
  gl_FragColor = vec4(c, 1.0);
}`;

export class PixelPipeline {
  constructor(renderer) {
    this.r = renderer;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tCol: { value: this.rt.texture }, tDep: { value: this.rt.depthTexture }, res: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: POST, depthTest: false, depthWrite: false,
    });
    this.scene = new THREE.Scene();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    q.frustumCulled = false;
    this.scene.add(q);
    this.cam = new THREE.Camera();
  }
  resize() {
    const dpr = window.devicePixelRatio || 1, W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
    const px = Math.max(1, Math.round(H / ROWS)); // 도트 하나 = 기기 픽셀 px개
    const w = Math.ceil(W / px), h = Math.ceil(H / px);
    this.r.setSize(w, h, false);
    const st = this.r.domElement.style;
    st.width = `${(w * px) / dpr}px`; st.height = `${(h * px) / dpr}px`;
    this.rt.setSize(w, h);
    this.mat.uniforms.res.value.set(w, h);
    return w / h;
  }
  render(scene, camera) {
    this.mat.uniforms.nf.value.set(camera.near, camera.far);
    this.r.setRenderTarget(this.rt);
    this.r.render(scene, camera);
    this.r.setRenderTarget(null);
    const auto = this.r.shadowMap.autoUpdate;
    this.r.shadowMap.autoUpdate = false;
    this.r.render(this.scene, this.cam);
    this.r.shadowMap.autoUpdate = auto;
  }
}

// ---------- 풀포기·꽃 (십자로 세운 도트 그림) ----------
const PLANTS = [
  ['.....a......', '..a..a...a..', '..ab.ab..a..', 'a..b.ab.ab.a', 'ab.bbab.b.ab', '.bbbbbbbbbb.'],
  ['...a........', '...ab...a...', '.a..b..ab...', '..b.b.ab....', '...bbbb.....'],
  ['...ww.......', '..wyyw......', '...ww..ww...', '....b.wyyw..', '....b..ww...', '..a.b..b.a..', '...bbbbbb...'],
  ['....rr......', '...rrrr.....', '....rr..r...', '....b..rrr..', '..a.b...b...', '...bbbbbb...'],
];
const PCOL = { a: '#b6d96a', b: '#5f8f38', w: '#fff6e0', y: '#f5c542', r: '#ef7f8a' };
export function scatterPlants(meshes, makeMat, count = 620, avoid = () => false) {
  // 풀밭 삼각형 위에 넓이에 비례해 뿌린다
  const tris = []; let total = 0;
  for (const m of meshes) {
    const g = m.geometry, p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.matrixWorld));
      total += b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
      tris.push([a, b, c, total]);
    }
  }
  const r = rng(4242), out = [], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4();
  PLANTS.forEach((rows, k) => {
    const cv = Object.assign(document.createElement('canvas'), { width: 12, height: rows.length }), c = cv.getContext('2d');
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (PCOL[ch]) { c.fillStyle = PCOL[ch]; c.fillRect(x, y, 1, 1); } }));
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
    const h = rows.length * 0.062, w = 0.75, n = Math.round(count * [0.45, 0.35, 0.11, 0.09][k]);
    const mk = (ry) => new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY(ry);
    const A = mk(0), B = mk(Math.PI / 2), geo = new THREE.BufferGeometry();
    for (const at of ['position', 'normal', 'uv']) {
      const s = A.attributes[at].itemSize;
      const arr = at === 'normal' ? new Float32Array(24).map((_, i) => (i % 3 === 1 ? 1 : 0)) : new Float32Array([...A.attributes[at].array, ...B.attributes[at].array]);
      geo.setAttribute(at, new THREE.BufferAttribute(arr, s));
    }
    geo.setIndex([...A.index.array, ...[...B.index.array].map((i) => i + 4)]);
    const im = new THREE.InstancedMesh(geo, makeMat(t), n);
    for (let i = 0; i < n; i++) {
      const at = r() * total, tr = tris.find((x) => x[3] >= at) || tris[0];
      let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const pos = tr[0].clone().addScaledVector(tr[1].clone().sub(tr[0]), u).addScaledVector(tr[2].clone().sub(tr[0]), v);
      q.setFromAxisAngle(up, r() * Math.PI);
      im.setMatrixAt(i, M.compose(pos, q, new THREE.Vector3(1, 1, 1).multiplyScalar(avoid(pos) ? 0 : 0.85 + r() * 0.5)));
    }
    im.receiveShadow = true;
    im.frustumCulled = false;
    out.push(im);
  });
  return out;
}

// ---------- 낙씨 얼굴: 칸마다 40x40 도트로 직접 찍는다 (3x2칸: 기본 행복 놀람 / 결의 졸림 깜빡임) ----------
export function pixelFace() {
  const C = 40, cv = Object.assign(document.createElement('canvas'), { width: C * 3, height: C * 2 }), c = cv.getContext('2d');
  const SK = '#ffd9bd', INK = '#33262b', CH = '#ffada6', WH = '#ffffff', MO = '#a03a40';
  c.fillStyle = SK; c.fillRect(0, 0, C * 3, C * 2);
  ['default', 'happy', 'surprised', 'determined', 'sleepy', 'blink'].forEach((k, i) => {
    const ox = (i % 3) * C, oy = Math.floor(i / 3) * C;
    const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(ox + x, oy + y, w, h); };
    const both = (fn) => { fn((x, y, w, h, col) => R(x, y, w, h, col)); fn((x, y, w, h, col) => R(C - x - w, y, w, h, col)); };
    both((p) => {
      p(6, 23, 4, 2, CH);
      if (k === 'default' || k === 'surprised' || k === 'determined') { p(11, 17, 3, 6, INK); }
      if (k === 'determined') { p(9, 14, 3, 1, INK); p(11, 15, 3, 1, INK); p(13, 16, 2, 1, INK); }
      if (k === 'happy') { p(10, 20, 1, 1, INK); p(11, 19, 3, 1, INK); p(14, 20, 1, 1, INK); }
      if (k === 'sleepy' || k === 'blink') { p(10, 20, 1, 1, INK); p(11, 21, 3, 1, INK); p(14, 20, 1, 1, INK); }
    });
    if (k === 'default' || k === 'surprised' || k === 'determined') { R(11, 18, 1, 2, WH); R(26, 18, 1, 2, WH); }
    if (k === 'default' || k === 'blink') { R(18, 25, 1, 1, INK); R(19, 26, 2, 1, INK); R(21, 25, 1, 1, INK); }
    if (k === 'determined') R(18, 26, 4, 1, INK);
    if (k === 'happy') { R(17, 24, 6, 1, MO); R(18, 25, 4, 2, MO); R(19, 26, 2, 1, '#f0787a'); }
    if (k === 'surprised') R(19, 25, 2, 3, MO);
    if (k === 'sleepy') { R(19, 25, 2, 1, MO); R(22, 26, 1, 2, '#8fd0f5'); }
  });
  return crisp(new THREE.CanvasTexture(cv));
}
/** 무늬 아틀라스를 1/4로 줄여 또렷한 도트로 */
export function pixelAtlas(img) {
  const n = img.width / 4, cv = Object.assign(document.createElement('canvas'), { width: n, height: n }), c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.drawImage(img, 0, 0, n, n);
  return crisp(new THREE.CanvasTexture(cv));
}
function crisp(t) {
  t.flipY = false; // glTF UV
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
