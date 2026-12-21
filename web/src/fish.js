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

// depth: 0 = 수면 바로 아래, 1 = 바닥 · move: straight | zigzag | hop | dive | glide
// art: 도트 스프라이트 설명 (fishart.js) — kind, 꼬리(tail), 등/뒷지느러미(dorsal/anal), 무늬(bands/hbands/spots/wave)
const B = ['dock', 'beach'];
export const FISH = [
  // ---------- 흔함 ----------
  { id: 'horse_mackerel', name: '전갱이', rarity: 0, len: [15, 30], depth: [0.05, 0.4], speed: 110, move: 'straight',
    back: '#4c7a90', body: '#9cc0cc', belly: '#eef4f6', fin: '#c9b45a', spots: B,
    art: { h: 0.5, hbands: [[0.47, 0.05, '#e6d27a']] }, desc: '얕은 곳을 무리 지어 다니는 흔한 물고기.' },
  { id: 'mackerel', name: '고등어', rarity: 0, len: [25, 45], depth: [0.1, 0.45], speed: 135, move: 'straight',
    back: '#2f6a7e', body: '#7fb3c2', belly: '#f2f6f7', fin: '#3f7385', spots: ['dock'],
    art: { h: 0.5, nose: 'point', wave: '#1d3d4a', pal: ['#1d3d4a'] }, desc: '등의 물결무늬가 특징. 덩치에 비해 힘이 좋다.' },
  { id: 'goby', name: '망둥어', rarity: 0, len: [10, 22], depth: [0.75, 1.0], speed: 70, move: 'hop',
    back: '#7f6a45', body: '#b39a6e', belly: '#e9dcc0', fin: '#9b8457', spots: B,
    art: { h: 0.45, cy: 0.56, tail: 'round', dorsal: 'long', spots: { c: '#5e4c30', n: 7, s: 0.05 }, pal: ['#5e4c30'], eye: [0.8, 0.36] }, desc: '바닥에 붙어 사는 작은 물고기. 아무거나 잘 문다.' },
  { id: 'clownfish', name: '흰동가리', rarity: 0, len: [7, 11], depth: [0.4, 0.8], speed: 80, move: 'zigzag',
    back: '#f07a1c', body: '#f78a2a', belly: '#ffb45a', fin: '#f07a1c', spots: ['beach'],
    art: { h: 0.62, tail: 'round', dorsal: 'small', bands: [[0.27, 0.07, '#ffffff'], [0.5, 0.09, '#ffffff'], [0.74, 0.07, '#ffffff']] }, desc: '말미잘 사이에 숨어 사는 주황색 물고기. 흰 띠 세 줄이 트레이드마크.' },
  { id: 'neon', name: '네온테트라', rarity: 0, len: [3, 4], depth: [0.2, 0.6], speed: 120, move: 'zigzag',
    back: '#3a5a8a', body: '#c9d6e6', belly: '#e6eef6', fin: '#b9c8d8', spots: ['beach'],
    art: { h: 0.45, hbands: [[0.38, 0.1, '#3fd3ff'], [0.5, 0.12, '#ff3a4a']] }, desc: '형광 파랑·빨강 줄이 빛나는 아주 작은 물고기. 떼로 다닌다.' },
  { id: 'guppy', name: '구피', rarity: 0, len: [3, 6], depth: [0.1, 0.5], speed: 90, move: 'zigzag',
    back: '#e0e0e8', body: '#f2f2f4', belly: '#ffffff', fin: '#ff4a3a', spots: ['beach'],
    art: { h: 0.4, x0: 0.38, tail: 'veil', dorsal: 'small', anal: 'none', spots: { c: '#ff4a3a', n: 2, s: 0.09 } }, desc: '꼬리가 몸보다 화려한 작은 물고기.' },
  { id: 'goldfish', name: '금붕어', rarity: 0, len: [8, 20], depth: [0.2, 0.6], speed: 65, move: 'zigzag',
    back: '#f05a1a', body: '#ff8a2a', belly: '#ffc070', fin: '#ffb59a', spots: ['beach'],
    art: { h: 0.6, x0: 0.26, tail: 'veil', dorsal: 'small' }, desc: '바닷가로 떠내려온 듯한 금붕어. 헤엄이 느긋하다.' },
  { id: 'striped_bream', name: '줄무늬돔', rarity: 0, len: [15, 30], depth: [0.3, 0.7], speed: 95, move: 'dive',
    back: '#c9d2dc', body: '#e6ebf0', belly: '#ffffff', fin: '#d6c04a', spots: B,
    art: { h: 0.66, dorsal: 'spiky', bands: [[0.3, 0.06, '#2a4a8a'], [0.44, 0.06, '#2a4a8a'], [0.58, 0.06, '#2a4a8a'], [0.72, 0.05, '#2a4a8a']] }, desc: '몸에 굵은 세로줄이 있는 돔. 바위 근처를 맴돈다.' },
  // ---------- 보통 ----------
  { id: 'puffer', name: '복어', rarity: 1, len: [15, 30], depth: [0.3, 0.7], speed: 60, move: 'zigzag',
    back: '#a08a45', body: '#e2c98a', belly: '#fbf3d6', fin: '#c9a85a', spots: B,
    art: { kind: 'puffer' }, desc: '위험하면 몸을 부풀린다. 이리저리 방향을 바꾼다.' },
  { id: 'spotted_puffer', name: '점박이복어', rarity: 1, len: [20, 40], depth: [0.3, 0.8], speed: 55, move: 'zigzag',
    back: '#8a6a3a', body: '#c9a26a', belly: '#f6ead0', fin: '#b98a4a', spots: ['dock'],
    art: { kind: 'puffer', spots: { c: '#5a3e1e', n: 12, s: 0.045, top: true }, pal: ['#5a3e1e'] }, desc: '갈색 점이 가득한 복어. 가시가 꼿꼿하다.' },
  { id: 'flounder', name: '가자미', rarity: 1, len: [20, 40], depth: [0.88, 1.0], speed: 45, move: 'glide',
    back: '#6e5a3e', body: '#8f7752', belly: '#b9a07a', fin: '#a08a62', spots: ['beach'],
    art: { kind: 'flat', spots: { c: '#5a4630', n: 9, s: 0.05 }, pal: ['#5a4630'] }, desc: '모래 바닥에 납작 엎드려 숨어 있다.' },
  { id: 'porgy', name: '감성돔', rarity: 1, len: [25, 50], depth: [0.45, 0.85], speed: 85, move: 'dive',
    back: '#3c4752', body: '#7c8a96', belly: '#c6cfd6', fin: '#4a5560', spots: ['dock'],
    art: { h: 0.66, dorsal: 'spiky', bands: [[0.32, 0.05, '#55626e'], [0.46, 0.05, '#55626e'], [0.6, 0.05, '#55626e']], pal: ['#55626e'] }, desc: '바위 근처에 사는, 낚시꾼들이 가장 좋아하는 물고기.' },
  { id: 'yellow_tang', name: '옐로우탱', rarity: 1, len: [12, 20], depth: [0.3, 0.7], speed: 85, move: 'zigzag',
    back: '#f7d21a', body: '#ffe23a', belly: '#fff0a0', fin: '#f2c40a', spots: ['beach'],
    art: { aspect: 0.9, h: 0.6, x0: 0.18, nose: 'snout', tail: 'lunate', dorsal: 'long', anal: 'long' }, desc: '샛노란 원반 같은 열대어.' },
  { id: 'blue_tang', name: '블루탱', rarity: 1, len: [15, 30], depth: [0.3, 0.7], speed: 95, move: 'straight',
    back: '#1a3aa0', body: '#2a5ae0', belly: '#5a8af0', fin: '#ffd21a', spots: ['beach'],
    art: { aspect: 0.72, h: 0.62, nose: 'snout', tail: 'lunate', dorsal: 'long', anal: 'long', hbands: [[0.32, 0.1, '#0f1f60']], pal: ['#0f1f60'] }, desc: '파란 몸에 노란 꼬리. 바다의 인기 스타.' },
  { id: 'butterflyfish', name: '나비고기', rarity: 1, len: [10, 20], depth: [0.3, 0.7], speed: 75, move: 'zigzag',
    back: '#f7d21a', body: '#ffe24a', belly: '#fff3b0', fin: '#f2c40a', spots: ['beach'],
    art: { aspect: 0.82, h: 0.66, nose: 'snout', tail: 'round', dorsal: 'long', anal: 'long', bands: [[0.3, 0.05, '#ffffff'], [0.44, 0.05, '#ffffff'], [0.58, 0.05, '#ffffff'], [0.76, 0.05, '#2a2a2a']], pal: ['#2a2a2a'] }, desc: '나비처럼 팔랑이는 노란 열대어.' },
  { id: 'moorish_idol', name: '무리수', rarity: 1, len: [15, 22], depth: [0.3, 0.7], speed: 80, move: 'glide',
    back: '#f0f0e8', body: '#fbfbf2', belly: '#ffffff', fin: '#f2d21a', spots: ['beach'],
    art: { aspect: 1.0, h: 0.5, cy: 0.58, x0: 0.18, nose: 'snout', tail: 'lunate', dorsal: 'pennant', anal: 'tall', bands: [[0.36, 0.13, '#1a1a1a'], [0.62, 0.1, '#1a1a1a'], [0.5, 0.06, '#f2d21a']], pal: ['#1a1a1a'] }, desc: '긴 깃발 같은 지느러미를 휘날리는 열대어.' },
  { id: 'angelfish', name: '엔젤피쉬', rarity: 1, len: [12, 25], depth: [0.3, 0.7], speed: 70, move: 'glide',
    back: '#4a2ad0', body: '#6a4af0', belly: '#9a8af0', fin: '#ffd21a', spots: ['beach'],
    art: { aspect: 0.8, h: 0.64, tail: 'fan', dorsal: 'long', anal: 'long', hbands: [[0.28, 0.08, '#ffd21a']], pal: ['#3a1aa0'] }, desc: '보라와 노랑이 어우러진 우아한 물고기.' },
  { id: 'catfish', name: '메기', rarity: 1, len: [40, 90], depth: [0.8, 1.0], speed: 60, move: 'glide',
    back: '#4a4a52', body: '#7a7a82', belly: '#c9c9cc', fin: '#5a5a62', spots: ['dock'],
    art: { aspect: 0.44, h: 0.52, cy: 0.48, x1: 0.97, nose: 'snout', tail: 'round', dorsal: 'small', anal: 'long', whiskers: true, mouth: [0.96, 0.6], spots: { c: '#3a3a40', n: 5, s: 0.08 } }, desc: '긴 수염으로 바닥을 더듬는 물고기.' },
  { id: 'salmon', name: '연어', rarity: 1, len: [50, 90], depth: [0.2, 0.6], speed: 140, move: 'straight',
    back: '#5a6a72', body: '#a8b4ba', belly: '#e8eef0', fin: '#6a7a82', spots: ['dock'],
    art: { h: 0.46, nose: 'point', hbands: [[0.48, 0.09, '#f08a9a']], spots: { c: '#3a4a52', n: 6, s: 0.04, top: true }, pal: ['#3a4a52'] }, desc: '분홍 옆줄이 있는 힘찬 회유어.' },
  { id: 'seabass', name: '농어', rarity: 1, len: [40, 80], depth: [0.2, 0.6], speed: 120, move: 'straight',
    back: '#5d6f7a', body: '#a6b4bc', belly: '#eef2f4', fin: '#7a8a94', spots: B,
    art: { h: 0.5, dorsal: 'spiky', spots: { c: '#4a5a64', n: 6, s: 0.035, top: true } }, desc: '힘이 세고 바늘을 털어내려 몸부림친다.' },
  // ---------- 희귀 ----------
  { id: 'redbream', name: '참돔', rarity: 2, len: [35, 70], depth: [0.5, 0.9], speed: 90, move: 'dive',
    back: '#d0505e', body: '#f08088', belly: '#fbd7d6', fin: '#e0606e', spots: B,
    art: { h: 0.66, dorsal: 'spiky', spots: { c: '#5ac0f0', n: 9, s: 0.035, top: true }, pal: ['#5ac0f0'] }, desc: '바다의 여왕. 몸의 푸른 점이 반짝인다.' },
  { id: 'yellowtail', name: '방어', rarity: 2, len: [60, 100], depth: [0.25, 0.65], speed: 150, move: 'straight',
    back: '#3d6c86', body: '#9fc4d2', belly: '#f3f6f2', fin: '#e6c84a', spots: ['dock'],
    art: { h: 0.48, nose: 'point', tail: 'lunate', hbands: [[0.46, 0.07, '#f2d24a']] }, desc: '노란 줄무늬를 가진 힘센 회유어.' },
  { id: 'betta', name: '베타피쉬', rarity: 2, len: [5, 8], depth: [0.1, 0.5], speed: 70, move: 'glide',
    back: '#b0101a', body: '#e0202a', belly: '#f05a5a', fin: '#d01020', spots: ['beach'],
    art: { aspect: 0.8, h: 0.34, cy: 0.42, x0: 0.36, tail: 'veil', dorsal: 'flowing', anal: 'tall', pal: ['#8a0a12'] }, desc: '불꽃 같은 지느러미를 펄럭이는 싸움꾼.' },
  { id: 'koi', name: '비단잉어', rarity: 2, len: [40, 80], depth: [0.2, 0.6], speed: 75, move: 'glide',
    back: '#fbfbf6', body: '#fdfdf8', belly: '#ffffff', fin: '#f6e6e0', spots: ['beach'],
    art: { h: 0.5, tail: 'fan', dorsal: 'long', whiskers: true, mouth: [0.97, 0.55], spots: { c: '#e8401a', n: 4, s: 0.13, top: true }, pal: ['#e8401a'] }, desc: '붉은 무늬가 아름다운 관상어. 어쩌다 바다까지 왔을까.' },
  { id: 'eel', name: '장어', rarity: 2, len: [50, 100], depth: [0.7, 1.0], speed: 85, move: 'glide',
    back: '#4a4a2a', body: '#8a8040', belly: '#d8c870', fin: '#6a6a3a', spots: B,
    art: { kind: 'eel' }, desc: '바닥 틈새를 꿈틀꿈틀 헤엄치는 긴 물고기.' },
  { id: 'seahorse', name: '해마', rarity: 2, len: [10, 20], depth: [0.4, 0.85], speed: 35, move: 'hop',
    back: '#e08a10', body: '#f6b02a', belly: '#ffd86a', fin: '#ffe08a', spots: ['beach'],
    art: { kind: 'seahorse' }, desc: '꼬리를 말고 꼿꼿이 서서 헤엄친다.' },
  { id: 'ray', name: '가오리', rarity: 2, len: [60, 150], depth: [0.75, 1.0], speed: 70, move: 'glide',
    back: '#2a3a6a', body: '#3a4a80', belly: '#e8eef6', fin: '#2a3a6a', spots: ['dock'],
    art: { kind: 'ray' }, desc: '날개처럼 넓은 지느러미로 바닥 위를 미끄러진다.' },
  { id: 'tuna', name: '참치', rarity: 2, len: [100, 200], depth: [0.2, 0.6], speed: 170, move: 'straight',
    back: '#1a3a7a', body: '#5a7ac0', belly: '#e8eef6', fin: '#f2d21a', spots: ['dock'],
    art: { h: 0.56, nose: 'point', tail: 'lunate', dorsal: 'shark', hbands: [[0.42, 0.05, '#7aa0e0']] }, desc: '바다를 가장 빠르게 가르는 물고기 중 하나.' },
  // ---------- 전설 ----------
  { id: 'golden', name: '황금돔', rarity: 3, len: [50, 90], depth: [0.6, 0.95], speed: 100, move: 'dive',
    back: '#e0a11b', body: '#ffd24a', belly: '#fff3c4', fin: '#f2b632', spots: B,
    art: { h: 0.66, dorsal: 'spiky', shine: true }, desc: '전설 속의 물고기. 실제로 본 사람은 거의 없다.' },
  { id: 'turtle', name: '바다거북', rarity: 3, len: [60, 120], depth: [0.2, 0.7], speed: 60, move: 'glide',
    back: '#3a8a3a', body: '#9ad06a', belly: '#e6e0a0', fin: '#9ad06a', spots: ['beach'],
    art: { kind: 'turtle', pal: ['#2a6a2a'] }, desc: '오래 사는 바다의 어르신. 느긋하게 지나간다.' },
  { id: 'dolphin', name: '돌고래', rarity: 3, len: [150, 250], depth: [0.1, 0.5], speed: 180, move: 'dive',
    back: '#5a6a9a', body: '#8a9ac6', belly: '#e8ecf6', fin: '#5a6a9a', spots: ['dock'],
    art: { h: 0.44, nose: 'snout', tail: 'lunate', dorsal: 'shark', anal: 'none', pect: 'big', mouth: [0.96, 0.55] }, desc: '영리하고 장난기 많은 바다의 친구.' },
  { id: 'shark', name: '상어', rarity: 3, len: [200, 400], depth: [0.2, 0.7], speed: 160, move: 'straight',
    back: '#5a6a8a', body: '#7a8aaa', belly: '#eef0f6', fin: '#5a6a8a', spots: ['dock'],
    art: { h: 0.42, nose: 'point', tail: 'shark', dorsal: 'shark', anal: 'small', pect: 'big', gills: 0.66 }, desc: '바다의 사냥꾼. 작살이 아니면 감히 상대 못 한다.' },
  { id: 'swordfish', name: '황새치', rarity: 3, len: [150, 300], depth: [0.2, 0.6], speed: 190, move: 'straight',
    back: '#2a3a8a', body: '#6a7ab0', belly: '#eef0f6', fin: '#2a3a8a', spots: ['dock'],
    art: { aspect: 0.5, h: 0.4, cy: 0.56, bill: 0.24, nose: 'point', tail: 'lunate', dorsal: 'shark', anal: 'small' }, desc: '칼 같은 주둥이로 물을 가른다.' },
  { id: 'marlin', name: '청새치', rarity: 3, len: [200, 350], depth: [0.2, 0.6], speed: 200, move: 'straight',
    back: '#1a3aa0', body: '#5a7ad0', belly: '#eef0f6', fin: '#2a4ac0', spots: ['dock'],
    art: { aspect: 0.56, h: 0.36, cy: 0.62, bill: 0.22, nose: 'point', tail: 'lunate', dorsal: 'sail', anal: 'small', bands: [[0.35, 0.025, '#8ab0ff'], [0.45, 0.025, '#8ab0ff'], [0.55, 0.025, '#8ab0ff']] }, desc: '돛 같은 등지느러미를 펼치는 바다의 귀족.' },
  // ---------- 비밀 ----------
  { id: 'seadragon', name: '고대 해룡', rarity: 4, len: [150, 260], depth: [0.3, 0.8], speed: 175, move: 'straight',
    back: '#5b2a9e', body: '#9a5cf0', belly: '#f0d9ff', fin: '#ff7ad9', spots: B,
    art: { kind: 'eel', spines: true, shine: true }, desc: '바다 깊은 곳에 산다는 비밀의 생물. 눈 깜짝할 새 지나간다.' },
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
  if (id === 'gold') return { ...sp, back: '#c98a10', body: '#ffd23f', belly: '#fff1b0', fin: '#f2b632', shine: true };
  if (id === 'rainbow') {
    const h = (Math.floor(t * 4) % 12) * 30, hsl = (o, l) => `hsl(${(h + o) % 360},90%,${l}%)`;
    return { ...sp, back: hsl(0, 50), body: hsl(60, 60), belly: hsl(120, 82), fin: hsl(200, 60), shine: true };
  }
  if (id === 'divine') return { ...sp, back: '#e8d27a', body: '#fffbe6', belly: '#ffffff', fin: '#ffe680', shine: true };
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

export { drawFish, spriteAspect, fitLen } from './fishart.js';
