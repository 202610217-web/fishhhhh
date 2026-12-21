// 물고기 데이터와 2D 그리기

export const RARITY = [
  { name: '흔함', color: '#a9b4bc', weight: 60, stars: 1 },
  { name: '보통', color: '#5fd37a', weight: 28, stars: 2 },
  { name: '희귀', color: '#4ea1ff', weight: 10, stars: 3 },
  { name: '전설', color: '#ffbf2e', weight: 2, stars: 4 },
  { name: '비밀', color: '#ff5fe0', weight: 0.6, stars: 5 },
];
// 등급별 기본 코인
export const RARITY_COINS = [10, 25, 80, 300, 1200];

// depth: 0 = 수면 바로 아래, 1 = 바닥
// power: 0~1, 끌어올릴 때 힘
// move: straight | zigzag | hop | dive | glide
export const FISH = [
  {
    id: 'horse_mackerel', name: '전갱이', rarity: 0, len: [15, 30], depth: [0.05, 0.4], power: 0.3, speed: 110,
    move: 'straight', shape: 'slim', back: '#4c7a90', body: '#86b2c4', belly: '#eef4f6', fin: '#5d8ea3',
    spots: ['dock', 'beach'], desc: '얕은 곳을 무리 지어 다니는 흔한 물고기.',
  },
  {
    id: 'mackerel', name: '고등어', rarity: 0, len: [25, 45], depth: [0.1, 0.45], power: 0.4, speed: 135,
    move: 'straight', shape: 'slim', back: '#2f5f72', body: '#5f9fb0', belly: '#f2f6f7', fin: '#3f7385', pattern: 'wave',
    spots: ['dock'], desc: '등의 물결무늬가 특징. 덩치에 비해 힘이 좋다.',
  },
  {
    id: 'goby', name: '망둥어', rarity: 0, len: [10, 22], depth: [0.75, 1.0], power: 0.25, speed: 70,
    move: 'hop', shape: 'goby', back: '#7f6a45', body: '#b39a6e', belly: '#e9dcc0', fin: '#9b8457', pattern: 'dots',
    spots: ['dock', 'beach'], desc: '바닥에 붙어 사는 작은 물고기. 아무거나 잘 문다.',
  },
  {
    id: 'puffer', name: '복어', rarity: 1, len: [15, 30], depth: [0.3, 0.7], power: 0.45, speed: 60,
    move: 'zigzag', shape: 'puffer', back: '#8a7a3d', body: '#d9c27a', belly: '#fbf3d6', fin: '#b9a155', pattern: 'dots',
    spots: ['dock', 'beach'], desc: '위험하면 몸을 부풀린다. 이리저리 방향을 바꾼다.',
  },
  {
    id: 'flounder', name: '가자미', rarity: 1, len: [20, 40], depth: [0.88, 1.0], power: 0.5, speed: 45,
    move: 'glide', shape: 'flat', back: '#6e5a3e', body: '#9b8565', belly: '#c9b48f', fin: '#8a7556', pattern: 'dots',
    spots: ['beach'], desc: '모래 바닥에 납작 엎드려 숨어 있다.',
  },
  {
    id: 'porgy', name: '감성돔', rarity: 1, len: [25, 50], depth: [0.45, 0.85], power: 0.6, speed: 85,
    move: 'dive', shape: 'round', back: '#3c4752', body: '#6c7a86', belly: '#c6cfd6', fin: '#4a5560', pattern: 'bars',
    spots: ['dock'], desc: '바위 근처에 사는, 낚시꾼들이 가장 좋아하는 물고기.',
  },
  {
    id: 'seabass', name: '농어', rarity: 1, len: [40, 80], depth: [0.2, 0.6], power: 0.65, speed: 120,
    move: 'straight', shape: 'slim', back: '#5d6f7a', body: '#a6b4bc', belly: '#eef2f4', fin: '#7a8a94',
    spots: ['dock', 'beach'], desc: '힘이 세고 바늘을 털어내려 몸부림친다.',
  },
  {
    id: 'redbream', name: '참돔', rarity: 2, len: [35, 70], depth: [0.5, 0.9], power: 0.75, speed: 90,
    move: 'dive', shape: 'round', back: '#c94a5a', body: '#ee7c84', belly: '#fbd7d6', fin: '#d95a68', pattern: 'bluedots',
    spots: ['dock', 'beach'], desc: '바다의 여왕. 몸의 푸른 점이 반짝인다.',
  },
  {
    id: 'yellowtail', name: '방어', rarity: 2, len: [60, 100], depth: [0.25, 0.65], power: 0.85, speed: 150,
    move: 'straight', shape: 'slim', back: '#3d6c86', body: '#8fb8c8', belly: '#f3f6f2', fin: '#d6c04a', pattern: 'line',
    spots: ['dock'], desc: '노란 줄무늬를 가진 힘센 회유어.',
  },
  {
    id: 'golden', name: '황금돔', rarity: 3, len: [50, 90], depth: [0.6, 0.95], power: 1.0, speed: 100,
    move: 'dive', shape: 'round', back: '#e0a11b', body: '#ffd24a', belly: '#fff3c4', fin: '#f2b632', pattern: 'shine',
    spots: ['dock', 'beach'], desc: '전설 속의 물고기. 실제로 본 사람은 거의 없다.',
  },
  {
    id: 'seadragon', name: '고대 해룡', rarity: 4, len: [150, 260], depth: [0.3, 0.8], power: 1.0, speed: 175,
    move: 'straight', shape: 'slim', back: '#5b2a9e', body: '#9a5cf0', belly: '#f0d9ff', fin: '#ff7ad9', pattern: 'shine',
    spots: ['dock', 'beach'], desc: '바다 깊은 곳에 산다는 비밀의 생물. 눈 깜짝할 새 지나간다.',
  },
];

// ---------- 행운 주사위 & 변이 ----------
// 맞히면 주사위 4개(×1~×6)를 굴려 곱한 값이 행운 배수. 행운이 클수록 변이가 붙을 확률이 오른다.
export const MUTATIONS = [
  { id: 'giant', name: '거대', odds: 1000, mult: 2, color: '#9fe870', scale: 1.35 },
  { id: 'gold', name: '황금', odds: 10000, mult: 5, color: '#ffd23f' },
  { id: 'rainbow', name: '무지개', odds: 100000, mult: 20, color: '#ff7ad9' },
  { id: 'divine', name: '신성', odds: 1000000, mult: 100, color: '#fff3a0' },
];
export const rollDice = () => Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 6));
/** 행운 배수로 변이를 뽑는다. 가장 높은 등급부터 (행운 / 확률) 로 시도. 없으면 -1 */
export function rollMutation(luck) {
  for (let k = MUTATIONS.length - 1; k >= 0; k--) if (Math.random() < luck / MUTATIONS[k].odds) return k;
  return -1;
}
export function coinsFor(sp, cm, mut) {
  const size = cm / ((sp.len[0] + sp.len[1]) / 2);
  return Math.max(1, Math.round(RARITY_COINS[sp.rarity] * size * (mut >= 0 ? MUTATIONS[mut].mult : 1)));
}
/** 변이에 맞게 색을 바꾼 물고기 정보 (그리기용) */
export function mutatedLook(sp, mut, t = 0) {
  if (mut < 0) return sp;
  const id = MUTATIONS[mut].id;
  if (id === 'gold') return { ...sp, back: '#c98a10', body: '#ffd23f', belly: '#fff1b0', fin: '#f2b632', pattern: 'shine' };
  if (id === 'rainbow') {
    const h = (t * 120) % 360, hsl = (o, l) => `hsl(${(h + o) % 360},90%,${l}%)`;
    return { ...sp, back: hsl(0, 45), body: hsl(60, 60), belly: hsl(120, 85), fin: hsl(200, 60), pattern: 'shine' };
  }
  if (id === 'divine') return { ...sp, back: '#e8d27a', body: '#fffbe6', belly: '#ffffff', fin: '#ffe680', pattern: 'shine' };
  return sp;
}

export const FISH_BY_ID = Object.fromEntries(FISH.map((f) => [f.id, f]));

export function depthLabel(sp) {
  const m = (sp.depth[0] + sp.depth[1]) / 2;
  if (m < 0.35) return '얕은 곳';
  if (m < 0.7) return '중간 깊이';
  return '깊은 바닥';
}

/** 장소별 확률표에서 물고기 종 하나를 뽑는다. bonus: 캐스팅 보너스(0~2)는 희귀 이상 확률을 올린다 */
export function pickSpecies(spot, bonus = 0) {
  const pool = FISH.filter((f) => f.spots.includes(spot));
  const w = pool.map((f) => RARITY[f.rarity].weight * (f.rarity >= 2 ? 1 + bonus : 1));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= w[i];
    if (r <= 0) return pool[i];
  }
  return pool[0];
}

const SHAPE_H = { slim: 0.3, round: 0.5, goby: 0.27, flat: 0.48, puffer: 0.6 };

/**
 * 물고기 그리기. (x, y) = 몸 중심, L = 몸 길이(px), dir = 1 오른쪽 / -1 왼쪽
 * o.silhouette: 단색 실루엣, o.puff: 복어 부풀기 0~1, o.wag: 꼬리 흔들기 세기
 */
export function drawFish(ctx, sp, x, y, L, dir = 1, t = 0, o = {}) {
  const puff = sp.shape === 'puffer' ? o.puff || 0 : 0;
  const H = L * SHAPE_H[sp.shape] * (1 + puff * 0.55);
  const wag = Math.sin(t * 10) * L * 0.05 * (o.wag ?? 1);
  const sil = o.silhouette;
  const col = (c) => (sil ? o.silColor || '#0d2a40' : c);

  ctx.save();
  ctx.translate(x, y);
  if (o.angle) ctx.rotate(o.angle);
  ctx.scale(dir, 1);
  ctx.lineJoin = 'round';

  // 꼬리
  ctx.fillStyle = col(sp.fin);
  ctx.beginPath();
  ctx.moveTo(-L * 0.3, 0);
  ctx.lineTo(-L * 0.52, -H * 0.5 + wag);
  ctx.quadraticCurveTo(-L * 0.42, wag * 0.6, -L * 0.52, H * 0.5 + wag);
  ctx.closePath();
  ctx.fill();

  // 등지느러미 / 배지느러미
  ctx.beginPath();
  ctx.moveTo(L * 0.14, -H * 0.4);
  ctx.quadraticCurveTo(-L * 0.04, -H * 0.85, -L * 0.24, -H * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-L * 0.02, H * 0.42);
  ctx.quadraticCurveTo(-L * 0.12, H * 0.72, -L * 0.22, H * 0.3);
  ctx.closePath();
  ctx.fill();

  // 몸통
  const body = new Path2D();
  const nose = sp.shape === 'round' || sp.shape === 'puffer' ? 0.46 : 0.5;
  body.moveTo(L * nose, H * 0.04);
  body.bezierCurveTo(L * 0.42, -H * 0.62, -L * 0.12, -H * 0.62, -L * 0.34, -H * 0.1);
  body.lineTo(-L * 0.34, H * 0.1);
  body.bezierCurveTo(-L * 0.12, H * 0.62, L * 0.42, H * 0.62, L * nose, H * 0.04);
  if (sil) {
    ctx.fillStyle = col();
    ctx.fill(body);
  } else {
    const g = ctx.createLinearGradient(0, -H / 2, 0, H / 2);
    g.addColorStop(0, sp.back);
    g.addColorStop(0.45, sp.body);
    g.addColorStop(0.75, sp.belly);
    g.addColorStop(1, sp.belly);
    ctx.fillStyle = g;
    ctx.fill(body);

    ctx.save();
    ctx.clip(body);
    drawPattern(ctx, sp, L, H, t);
    ctx.restore();

    // 아가미 선
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = Math.max(1, L * 0.015);
    ctx.beginPath();
    ctx.arc(L * 0.36, 0, H * 0.32, Math.PI * 0.7, Math.PI * 1.3);
    ctx.stroke();
    // 가슴지느러미
    ctx.fillStyle = sp.fin;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(L * 0.16, H * 0.12, L * 0.08, H * 0.1, 0.5 + Math.sin(t * 6) * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 복어 가시
  if (puff > 0.05 && !sil) {
    ctx.fillStyle = sp.back;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const rx = L * 0.38, ry = H * 0.5;
      const px = Math.cos(a) * rx, py = Math.sin(a) * ry;
      ctx.beginPath();
      ctx.moveTo(px - Math.sin(a) * 3, py + Math.cos(a) * 3);
      ctx.lineTo(px * (1 + 0.15 * puff), py * (1 + 0.15 * puff));
      ctx.lineTo(px + Math.sin(a) * 3, py - Math.cos(a) * 3);
      ctx.fill();
    }
  }

  // 눈
  const er = Math.max(2, H * (sp.shape === 'goby' ? 0.15 : 0.11));
  const ex = L * (sp.shape === 'round' ? 0.3 : 0.34), ey = -H * 0.12;
  ctx.fillStyle = sil ? 'rgba(255,255,255,0.25)' : '#fff';
  ctx.beginPath();
  ctx.arc(ex, ey, er, 0, Math.PI * 2);
  ctx.fill();
  if (!sil) {
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(ex + er * 0.25, ey, er * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPattern(ctx, sp, L, H, t) {
  const p = sp.pattern;
  if (p === 'bars') {
    ctx.fillStyle = 'rgba(20,25,35,0.22)';
    for (let i = 0; i < 5; i++) ctx.fillRect(-L * 0.25 + i * L * 0.11, -H, L * 0.045, H * 2);
  } else if (p === 'wave') {
    ctx.strokeStyle = 'rgba(15,40,55,0.55)';
    ctx.lineWidth = Math.max(1, L * 0.018);
    for (let i = 0; i < 7; i++) {
      const x0 = -L * 0.3 + i * L * 0.09;
      ctx.beginPath();
      ctx.moveTo(x0, -H * 0.45);
      ctx.quadraticCurveTo(x0 + L * 0.05, -H * 0.25, x0, -H * 0.05);
      ctx.stroke();
    }
  } else if (p === 'line') {
    ctx.fillStyle = sp.fin;
    ctx.fillRect(-L * 0.4, -H * 0.06, L, H * 0.1);
  } else if (p === 'dots' || p === 'bluedots') {
    ctx.fillStyle = p === 'dots' ? 'rgba(40,30,15,0.35)' : 'rgba(80,190,255,0.9)';
    for (let i = 0; i < 14; i++) {
      const hx = ((i * 73) % 100) / 100, hy = ((i * 37) % 100) / 100;
      ctx.beginPath();
      ctx.arc(-L * 0.28 + hx * L * 0.58, -H * 0.4 + hy * H * 0.55, Math.max(1, L * 0.014), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (p === 'shine') {
    const sx = ((t * 0.6) % 1.6 - 0.3) * L;
    const g = ctx.createLinearGradient(sx - L * 0.15, 0, sx + L * 0.15, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-L, -H, L * 2, H * 2);
  }
}
