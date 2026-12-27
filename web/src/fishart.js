// 도트 물고기 스프라이트 생성기.
// 각 어종의 art 설명(몸 모양, 꼬리, 지느러미, 무늬)으로 작은 격자에 그린 뒤
// 알파를 0/1로 자르고, 어종 팔레트 색으로 맞추고, 어두운 1px 외곽선을 둘러 도트 그림으로 만든다.
// 스프라이트는 (어종, 색, 크기, 꼬리 프레임)별로 캐시한다.

const OUT = '#1b1a2e';
const cache = new Map();
let norm = null; // 처음 쓸 때 만든다 (서버에서 물고기 정보만 불러올 때는 document 가 없다)
const rgbCache = new Map();
function rgb(c) {
  let v = rgbCache.get(c);
  if (v) return v;
  norm ||= document.createElement('canvas').getContext('2d');
  norm.fillStyle = '#000';
  norm.fillStyle = c;
  const s = norm.fillStyle;
  if (s[0] === '#') v = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  else v = s.match(/[\d.]+/g).slice(0, 3).map(Number);
  rgbCache.set(c, v);
  return v;
}
function hash(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }
function rng(seed) { let s = seed || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)), ((s >>>= 0) % 10000) / 10000); }

const ASPECT = { fish: 0.6, eel: 0.34, ray: 0.56, seahorse: 1.5, turtle: 0.64, puffer: 0.86, flat: 0.62 };
export function spriteAspect(sp) { const a = sp.art || {}; return a.aspect || ASPECT[a.kind || 'fish']; }
/** 주어진 칸(w×h) 안에 들어가는 몸 길이 */
export function fitLen(sp, w, h) { return Math.min(w, h / spriteAspect(sp)); }

/**
 * 물고기 그리기. (x, y) = 스프라이트 중심, L = 스프라이트 폭(px), dir = 1 오른쪽 / -1 왼쪽
 * o.px: 도트 한 칸 크기(기본 4), o.silhouette / o.silColor, o.puff 0~1, o.wag 꼬리 속도, o.angle
 */
export function drawFish(ctx, sp, x, y, L, dir = 1, t = 0, o = {}) {
  const ps = o.px || 4;
  const gw = Math.max(8, Math.round(L / ps));
  const gh = Math.max(5, Math.round(gw * spriteAspect(sp)));
  const frame = o.wag === 0 ? 0 : Math.floor(t * (3 + 2.5 * (o.wag ?? 1))) & 3;
  const puff = (sp.art && sp.art.kind) === 'puffer' ? Math.round((o.puff || 0) * 2) / 2 : 0;
  const sil = o.silhouette ? o.silColor || '#000' : '';
  const key = `${sp.id}|${sp.back}|${sp.body}|${sp.belly}|${sp.fin}|${sp.shine ? 1 : 0}|${gw}|${frame}|${sil}|${puff}`;
  let spr = cache.get(key);
  if (!spr) {
    if (cache.size > 900) cache.clear();
    spr = build(sp, gw, gh, frame, puff, sil);
    cache.set(key, spr);
  }
  ctx.save();
  ctx.translate(Math.round(x / ps) * ps, Math.round(y / ps) * ps);
  if (o.angle) ctx.rotate(o.angle);
  if (dir < 0) ctx.scale(-1, 1);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(spr, (-gw * ps) / 2, (-gh * ps) / 2, gw * ps, gh * ps);
  ctx.restore();
}

function build(sp, W, H, frame, puff, sil) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const a = sp.art || {};
  // 1px 여백을 둔 정규화 좌표 (u: 0~1 가로, v: 0~1 세로)
  const X = (u) => 1 + u * (W - 2), Y = (v) => 1 + v * (H - 2);
  const SX = (u) => u * (W - 2), SY = (v) => v * (H - 2);
  const d = {
    g, W, H, X, Y, SX, SY, a, sp, frame, puff,
    ell(u, v, ru, rv, c, rot = 0) { g.fillStyle = c; g.beginPath(); g.ellipse(X(u), Y(v), Math.max(0.5, SX(ru)), Math.max(0.5, SY(rv)), rot, 0, 7); g.fill(); },
    poly(pts, c) { g.fillStyle = c; g.beginPath(); pts.forEach(([u, v], i) => (i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v)))); g.closePath(); g.fill(); },
    rect(u, v, w, h, c) { g.fillStyle = c; g.fillRect(X(u), Y(v), SX(w), SY(h)); },
    mode(m) { g.globalCompositeOperation = m; },
  };
  const eye = (KINDS[a.kind || 'fish'])(d) || [0.8, 0.4];
  g.globalCompositeOperation = 'source-over';

  // 도트화: 알파 자르기 → 팔레트 색 맞추기 → 외곽선
  const im = g.getImageData(0, 0, W, H), px = im.data;
  const extra = [...(a.bands || []).map((b) => b[2]), ...(a.hbands || []).map((b) => b[2]), a.spots && a.spots.c, a.wave, a.spike].filter(Boolean);
  const pal = [sp.back, sp.body, sp.belly, sp.fin, ...(a.pal || []), ...extra, '#ffffff', '#151515'].map(rgb);
  const solid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const k = i * 4;
    if (px[k + 3] < 120) { px[k + 3] = 0; continue; }
    solid[i] = 1;
    px[k + 3] = 255;
    let best = pal[0], bd = 1e9;
    for (const p of pal) {
      const dd = (p[0] - px[k]) ** 2 + (p[1] - px[k + 1]) ** 2 + (p[2] - px[k + 2]) ** 2;
      if (dd < bd) { bd = dd; best = p; }
    }
    px[k] = best[0]; px[k + 1] = best[1]; px[k + 2] = best[2];
  }
  const out = rgb(sil || OUT), silc = sil ? rgb(sil) : null;
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
    const i = yy * W + xx, k = i * 4;
    if (solid[i]) {
      if (silc) { px[k] = silc[0]; px[k + 1] = silc[1]; px[k + 2] = silc[2]; }
      continue;
    }
    const nb = (xx > 0 && solid[i - 1]) || (xx < W - 1 && solid[i + 1]) || (yy > 0 && solid[i - W]) || (yy < H - 1 && solid[i + W]);
    if (nb) { px[k] = out[0]; px[k + 1] = out[1]; px[k + 2] = out[2]; px[k + 3] = 255; }
  }
  // 등 쪽 윗줄을 살짝 밝게 (빛 받는 느낌)
  if (!sil && W >= 16) {
    for (let xx = 0; xx < W; xx++) for (let yy = 1; yy < H; yy++) {
      const i = yy * W + xx;
      if (solid[i] && !solid[i - W]) {
        const k = i * 4;
        if (yy + 1 < H && solid[i + W]) { px[k] = Math.min(255, px[k] + 40); px[k + 1] = Math.min(255, px[k + 1] + 40); px[k + 2] = Math.min(255, px[k + 2] + 40); }
        break;
      }
    }
  }
  g.putImageData(im, 0, 0);
  if (sil) return cv;

  // 눈, 반짝임, 수염 같은 1px 디테일
  const P = (u, v, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(Math.round(X(u)), Math.round(Y(v)), w, h); };
  const es = W >= 70 ? 3 : W >= 26 ? 2 : 1;
  if (es === 1) P(eye[0], eye[1], '#111');
  else {
    const ex = Math.round(X(eye[0]) - es / 2), ey = Math.round(Y(eye[1]) - es / 2);
    g.fillStyle = '#fff'; g.fillRect(ex, ey, es, es);
    g.fillStyle = '#111'; g.fillRect(ex + es - Math.ceil(es / 2), ey + Math.floor(es / 3), Math.ceil(es / 2), Math.ceil(es / 2) + (es > 2 ? 1 : 0));
  }
  if (a.whiskers && W >= 18) {
    const [mu, mv] = a.mouth || [0.97, 0.56];
    for (let i = 1; i <= Math.max(2, Math.round(W / 14)); i++) { P(mu - i / W, mv + (i * 1.3) / H, OUT); P(mu - (i * 0.4) / W, mv + (i * 1.6) / H, OUT); }
  }
  if (a.gills && W >= 24) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) P(a.gills - i * 2.2 / W, 0.45 + j / H + (i * 0.4) / H, OUT);
  if (sp.shine || a.shine) {
    const r = rng(hash(sp.id) + frame);
    for (let i = 0; i < Math.max(2, W / 10); i++) {
      const u = 0.3 + r() * 0.5, v = 0.3 + r() * 0.35;
      const xx = Math.round(X(u)), yy = Math.round(Y(v));
      if (solid[yy * W + xx]) P(u, v, '#fffbe0');
    }
  }
  return cv;
}

// ---------------- 몸 모양별 그리기 ----------------
const WAG = [0, 1, 0, -1];

function fins(d, kind, bx, cy, rx, ry, top) {
  // 등지느러미(top=true) / 뒷지느러미 모양
  const s = top ? -1 : 1, c = d.sp.fin, f = WAG[d.frame] * 0.03;
  const P = (du, dv) => [bx + rx * du, cy + s * ry * dv];
  if (kind === 'small') d.poly([P(-0.4, 0.8), P(-0.05, 1.35), P(0.25, 0.8)], c);
  else if (kind === 'long') d.poly([P(-0.75, 0.7), P(-0.55, 1.25), P(0.15, 1.3), P(0.4, 0.8)], c);
  else if (kind === 'tall') d.poly([P(-0.45, 0.8), P(-0.75 + f, 2.0), P(0.25, 0.85)], c);
  else if (kind === 'sail') d.poly([P(-0.75, 0.7), P(-0.45, 2.1), P(0.2, 2.2), P(0.55, 0.8)], c);
  else if (kind === 'shark') d.poly([P(-0.25, 0.85), P(-0.4, 1.75), P(0.2, 0.85)], c);
  else if (kind === 'pennant') d.poly([P(-0.1, 0.9), P(-1.25 + f, 2.15), P(-0.95, 2.05), P(0.25, 0.95)], c);
  else if (kind === 'flowing') d.poly([P(-0.85, 0.6), P(-1.05 + f, 1.9), P(-0.2, 1.6), P(0.3, 0.85)], c);
  else if (kind === 'spiky') for (let i = 0; i < 5; i++) { const u = -0.7 + i * 0.3; d.poly([P(u - 0.1, 0.8), P(u, 1.45), P(u + 0.12, 0.8)], c); }
}

function tail(d, kind, x0, cy, ry) {
  const c = d.sp.fin, t = WAG[d.frame] * 0.05, cl = (v) => Math.max(0, Math.min(1, v));
  if (kind === 'none') return;
  if (kind === 'fork') d.poly([[x0 + 0.04, cy - ry * 0.18], [0, cl(cy - ry * 1.05 + t)], [0.08, cy + t], [0, cl(cy + ry * 1.05 + t)], [x0 + 0.04, cy + ry * 0.18]], c);
  else if (kind === 'round' || kind === 'fan') {
    const k = kind === 'fan' ? 1.15 : 0.85;
    d.poly([[x0 + 0.04, cy - ry * 0.2], [0.04, cl(cy - ry * k + t)], [0, cl(cy - ry * k * 0.45 + t)], [0, cl(cy + ry * k * 0.45 + t)],
      [0.04, cl(cy + ry * k + t)], [x0 + 0.04, cy + ry * 0.2]], c);
  } else if (kind === 'lunate') d.poly([[x0 + 0.04, cy - ry * 0.12], [0.01, cl(cy - ry * 1.35 + t)], [0.1, cy + t], [0.01, cl(cy + ry * 1.35 + t)], [x0 + 0.04, cy + ry * 0.12]], c);
  else if (kind === 'shark') d.poly([[x0 + 0.04, cy - ry * 0.12], [0, cl(cy - ry * 1.5 + t)], [0.09, cy + 0.02 + t], [0.03, cl(cy + ry * 0.8 + t)], [x0 + 0.04, cy + ry * 0.15]], c);
  else if (kind === 'veil') {
    d.poly([[x0 + 0.05, cy - ry * 0.35], [x0 * 0.45, cl(cy - 0.3 + t)], [0.02, cl(cy - 0.44 + t * 1.5)], [0, cl(cy + t * 2)],
      [0.03, cl(cy + 0.46 + t * 1.5)], [x0 * 0.5, cl(cy + 0.34 + t)], [x0 + 0.05, cy + ry * 0.35]], c);
  }
}

const KINDS = {
  fish(d) {
    const a = d.a, cy = a.cy ?? 0.5, h = a.h ?? 0.62, x0 = a.x0 ?? 0.2;
    const billL = a.bill || 0, x1 = (a.x1 ?? 0.97) - billL;
    const noseL = a.nose === 'point' ? 0.12 : a.nose === 'snout' ? 0.1 : 0;
    const ex0 = x0 + (a.ped ?? 0.07), ex1 = x1 - noseL;
    const bx = (ex0 + ex1) / 2, rx = (ex1 - ex0) / 2, ry = h / 2;
    const body = d.sp.body;
    // 몸통
    d.ell(bx, cy, rx, ry, body);
    d.poly([[bx - rx * 0.7, cy - ry * 0.6], [x0, cy - ry * 0.22], [x0, cy + ry * 0.22], [bx - rx * 0.7, cy + ry * 0.6]], body);
    if (a.nose === 'point') d.poly([[bx + rx * 0.55, cy - ry * 0.8], [x1, cy + ry * 0.08], [bx + rx * 0.55, cy + ry * 0.75]], body);
    if (a.nose === 'snout') d.poly([[bx + rx * 0.6, cy - ry * 0.55], [x1, cy - ry * 0.05], [x1, cy + ry * 0.25], [bx + rx * 0.6, cy + ry * 0.55]], body);
    if (billL) d.poly([[x1 - 0.03, cy - ry * 0.12], [x1 + billL, cy + ry * 0.02], [x1 - 0.03, cy + ry * 0.1]], d.sp.back);
    // 무늬 (몸 위에만)
    d.mode('source-atop');
    d.rect(0, 0, 1, cy - ry * (a.backTo ?? 0.3), d.sp.back);
    d.rect(0, cy + ry * (a.bellyFrom ?? 0.35), 1, 1, d.sp.belly);
    pattern(d, a, bx, cy, rx, ry);
    // 지느러미 (몸 뒤에)
    d.mode('destination-over');
    tail(d, a.tail || 'fork', x0, cy, ry);
    fins(d, a.dorsal || 'small', bx, cy, rx, ry, true);
    if (a.anal !== 'none') fins(d, a.anal || 'small', bx - rx * 0.15, cy, rx * 0.8, ry, false);
    if (a.pect === 'big') d.poly([[bx + rx * 0.25, cy + ry * 0.5], [bx - rx * 0.15, cy + ry * 1.35], [bx + rx * 0.05, cy + ry * 0.55]], d.sp.fin);
    d.mode('source-over');
    if (a.pect !== 'big' && a.pect !== 'none') d.ell(bx + rx * 0.25, cy + ry * 0.2, Math.max(0.03, rx * 0.16), ry * 0.2, d.sp.fin, 0.5);
    return a.eye || [ex1 - rx * 0.22, cy - ry * 0.22];
  },

  puffer(d) {
    const a = d.a, p = d.puff, rx = 0.33 * (1 + p * 0.15), ry = 0.36 * (1 + p * 0.25), cx = 0.55, cy = 0.52;
    d.ell(cx, cy, rx, ry, d.sp.body);
    d.mode('source-atop');
    d.rect(0, 0, 1, cy - ry * 0.25, d.sp.back);
    d.rect(0, cy + ry * 0.3, 1, 1, d.sp.belly);
    pattern(d, a, cx, cy, rx, ry);
    d.mode('destination-over');
    const n = 14;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2, s = 1 + 0.18 * (1 + p);
      const c = Math.cos(ang), sn = Math.sin(ang);
      if (c > 0.85) continue;
      d.poly([[cx + c * rx * 0.85 - sn * 0.03, cy + sn * ry * 0.85 + c * 0.03], [cx + c * rx * s, cy + sn * ry * s], [cx + c * rx * 0.85 + sn * 0.03, cy + sn * ry * 0.85 - c * 0.03]], a.spike || d.sp.fin);
    }
    tail(d, 'fan', 0.2, cy, 0.25);
    d.mode('source-over');
    d.ell(cx + 0.03, cy + 0.06, 0.05, 0.08, d.sp.fin, 0.5);
    return [0.74, 0.4];
  },

  flat(d) {
    const a = d.a, cx = 0.52, cy = 0.55;
    d.ell(cx, cy, 0.36, 0.3, d.sp.body);
    d.mode('source-atop');
    d.rect(0, cy + 0.18, 1, 1, d.sp.belly);
    pattern(d, a, cx, cy, 0.36, 0.3);
    d.mode('destination-over');
    d.ell(cx - 0.02, cy, 0.42, 0.4, d.sp.fin);
    tail(d, 'round', 0.14, cy, 0.25);
    d.mode('source-over');
    return [0.8, 0.38];
  },

  eel(d) {
    const a = d.a, n = Math.max(14, d.W), ph = d.frame * (Math.PI / 2);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const u = 0.03 + (i / n) * 0.84;
      pts.push([u, 0.5 + Math.sin(u * 8 - ph) * 0.2 * (1.1 - u), 0.14 * (0.35 + 0.65 * Math.min(1, u * 1.4))]);
    }
    const chain = (c, k, dv = 0) => { for (const [u, v, r] of pts) d.ell(u, v + dv * r, r * 0.5 * k * (d.H / d.W) * 1.0, r * k, c); };
    // 지느러미 띠 → 몸 → 등 색
    chain(d.sp.fin, 1.35);
    chain(d.sp.body, 1);
    const [hu, hv] = pts[pts.length - 1];
    d.ell(hu + 0.04, hv, 0.08, 0.16, d.sp.body);
    d.mode('source-atop');
    chain(d.sp.back, 0.75, -0.45);
    d.ell(hu + 0.03, hv - 0.06, 0.07, 0.1, d.sp.back);
    d.mode('source-over');
    if (a.spines) for (let i = 2; i < pts.length - 2; i += 3) { const [u, v, r] = pts[i]; d.poly([[u - 0.015, v - r * 0.9], [u, v - r * 1.7], [u + 0.015, v - r * 0.9]], d.sp.fin); }
    return [hu + 0.07, hv - 0.06];
  },

  ray(d) {
    const f = WAG[d.frame] * 0.07;
    d.g.strokeStyle = d.sp.back; d.g.lineWidth = Math.max(1.4, d.H * 0.05);
    d.g.beginPath(); d.g.moveTo(d.X(0.3), d.Y(0.55));
    d.g.quadraticCurveTo(d.X(0.15), d.Y(0.5 + f), d.X(0.0), d.Y(0.45 - f)); d.g.stroke();
    d.poly([[0.26, 0.56], [0.5, 0.06 + f], [0.66, 0.3], [0.94, 0.5], [0.66, 0.72], [0.5, 0.95 - f]], d.sp.body);
    d.mode('source-atop');
    d.poly([[0.2, 0.4], [0.5, 0.0], [0.66, 0.3], [1, 0.5], [0.2, 0.52]], d.sp.back);
    d.rect(0, 0.66, 1, 1, d.sp.belly);
    d.mode('source-over');
    return [0.82, 0.44];
  },

  seahorse(d) {
    const f = WAG[d.frame] * 0.02;
    const b = d.sp.body;
    d.mode('source-over');
    d.ell(0.5, 0.16, 0.18, 0.08, b, -0.15);                                         // 머리
    d.poly([[0.58, 0.13], [0.98, 0.16], [0.98, 0.205], [0.6, 0.22]], b);           // 주둥이
    d.poly([[0.38, 0.1], [0.46, 0.0], [0.58, 0.09]], d.sp.back);                    // 볏
    d.ell(0.46, 0.36, 0.22, 0.15, b, -0.3);                                        // 가슴
    d.ell(0.5, 0.53, 0.25, 0.13, b);                                               // 배
    const tailPts = [];
    for (let i = 0; i <= 14; i++) { const k = i / 14; tailPts.push([0.45 - k * 0.06, 0.62 + k * 0.2, 0.13 * (1 - k * 0.6)]); }
    for (let i = 0; i <= 16; i++) { const k = i / 16, an = Math.PI + k * Math.PI * 1.5; tailPts.push([0.54 + Math.cos(an) * 0.15 * (1 - k * 0.5), 0.86 + Math.sin(an) * 0.08 * (1 - k * 0.5), 0.05 * (1 - k * 0.6)]); }
    for (const [u, v, r] of tailPts) d.ell(u, v, r, r * 0.66, b);
    d.mode('source-atop');
    for (let v = 0.3; v < 0.85; v += 0.065) d.rect(0, v, 1, 0.018, d.sp.back);    // 마디
    d.rect(0.55, 0.3, 1, 0.4, d.sp.belly);
    d.mode('destination-over');
    d.ell(0.22, 0.45, 0.13 + f, 0.1, d.sp.fin);                                    // 등지느러미
    d.mode('source-over');
    return [0.56, 0.15];
  },

  turtle(d) {
    const f = WAG[d.frame] * 0.05, skin = d.sp.body;
    d.ell(0.64, 0.74 + f, 0.17, 0.07, skin, 0.5 + f * 3);   // 앞발
    d.ell(0.22, 0.7 - f, 0.1, 0.06, skin, -0.4);             // 뒷발
    d.poly([[0.12, 0.5], [0.02, 0.56], [0.14, 0.58]], skin); // 꼬리
    d.poly([[0.72, 0.42], [0.86, 0.4], [0.86, 0.6], [0.72, 0.6]], skin);
    d.ell(0.88, 0.47, 0.1, 0.13, skin);                      // 머리
    d.ell(0.46, 0.48, 0.34, 0.31, d.sp.back);                // 등딱지
    d.mode('source-atop');
    d.rect(0, 0.62, 0.8, 1, d.sp.belly);
    const pc = (d.a.pal || [])[0] || d.sp.fin;
    for (const [u, v] of [[0.32, 0.36], [0.47, 0.3], [0.62, 0.36], [0.4, 0.5], [0.55, 0.5], [0.25, 0.5]]) d.ell(u, v, 0.06, 0.07, pc);
    d.mode('source-over');
    return [0.92, 0.43];
  },
};

function pattern(d, a, bx, cy, rx, ry) {
  for (const [u, w, c] of a.bands || []) d.rect(u, 0, w, 1, c);
  for (const [v, h, c] of a.hbands || []) d.rect(0, v, 1, h, c);
  if (a.spots) {
    const r = rng(hash(d.sp.id));
    const { c, n = 6, s = 0.06, top } = a.spots;
    for (let i = 0; i < n; i++) {
      const u = bx + (r() * 2 - 1) * rx * 0.85, v = cy + (r() * 2 - (top ? 1.6 : 1)) * ry * 0.7;
      d.ell(u, v, s * (0.7 + r() * 0.6) * (d.H / d.W), s * (0.7 + r() * 0.6), c);
    }
  }
  if (a.wave) { // 고등어 같은 등 물결무늬
    for (let i = 0; i < 6; i++) { const u = bx - rx * 0.8 + i * rx * 0.3; d.poly([[u, cy - ry], [u + 0.04, cy - ry * 0.45], [u + 0.07, cy - ry * 0.45], [u + 0.03, cy - ry]], a.wave); }
  }
}
