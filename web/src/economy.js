// 돈 계산: 어항 수입, 어항 단계, 낚싯대. 숫자를 바꾸면 게임 밸런스가 바뀐다.
import { MUTATIONS } from './fish.js';

// 희귀도별 기본 초당 골드 (흔함 → 비밀)
const RATE = [0.1, 0.3, 1, 4, 15];
/** 어항 속 물고기 한 마리의 초당 골드 = 희귀도 × 크기(cm) × 변이 배수 */
export const fishRate = (sp, cm, mut = -1) => RATE[sp.rarity] * (0.5 + cm / 50) * (mut >= 0 ? MUTATIONS[mut].mult : 1);

export const TANKS = [
  { cap: 5, cost: 0 }, { cap: 8, cost: 300 }, { cap: 12, cost: 1200 }, { cap: 18, cost: 5000 },
  { cap: 25, cost: 20000 }, { cap: 40, cost: 80000 }, { cap: 60, cost: 300000 },
];
// reel: 감는 힘, rare: 희귀 이상이 더 나오는 정도, luck: 주사위 행운 배수, baits: 미끼 수
export const RODS = [
  { name: '대나무 낚싯대', cost: 0, color: '#a8683a', reel: 1, rare: 0, luck: 1, baits: 6, desc: '손때 묻은 첫 낚싯대.' },
  { name: '강철 낚싯대', cost: 500, color: '#8fa3b5', reel: 1.2, rare: 0.25, luck: 1.2, baits: 7, desc: '잘 휘지 않는 튼튼한 낚싯대.' },
  { name: '은빛 낚싯대', cost: 3000, color: '#e4eef8', reel: 1.4, rare: 0.6, luck: 1.5, baits: 8, desc: '달빛을 받으면 물고기가 모여든다.' },
  { name: '황금 낚싯대', cost: 15000, color: '#ffd23f', reel: 1.6, rare: 1, luck: 2, baits: 9, desc: '번쩍이는 만큼 운도 따라온다.' },
  { name: '수정 낚싯대', cost: 70000, color: '#5fe3ff', reel: 1.9, rare: 1.8, luck: 3, baits: 10, desc: '깊은 바다의 수정을 깎아 만들었다.' },
  { name: '해룡 낚싯대', cost: 300000, color: '#c77dff', reel: 2.3, rare: 3, luck: 5, baits: 12, desc: '대장장이 평생의 역작.' },
];
export const BAG_MAX = 60;
export const OFFLINE = { maxSec: 4 * 3600, k: 0.5 }; // 게임을 꺼 둔 동안: 최대 4시간, 절반만
