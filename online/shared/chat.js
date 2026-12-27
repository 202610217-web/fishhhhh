// 글자 채팅 다듬기: 길이, 줄바꿈, 나쁜 말 가리기 (완벽하지는 않다)
export const CHAT_MAX = 100;
const BAD = ['시발', '씨발', '시팔', '씨팔', '씨빨', 'ㅅㅂ', 'ㅆㅂ', '병신', '븅신', 'ㅂㅅ', '개새끼', '개색기', '개색끼', '썅', '좆', '존나', '졸라', '지랄', 'ㅈㄹ', '느금마', '니애미', '니애비', '엠창', '창녀', '걸레년', '미친년', '미친놈', '섹스', '꼴값', '자살해', '뒤져라', 'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'nigger', 'faggot'];
// 글자 사이에 점이나 숫자 아닌 기호를 끼운 것도 찾는다 (띄어쓰기는 '다시 발견' 같은 말 때문에 뺀다)
const RE = new RegExp(BAD.map((w) => [...w].join('[^\\p{L}\\p{N}\\s]*')).join('|'), 'giu');
export const hasBad = (s) => { RE.lastIndex = 0; return RE.test(s); };
export function cleanChat(s) {
  if (typeof s !== 'string') return '';
  const t = s.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
  return [...t].slice(0, CHAT_MAX).join('').replace(RE, (m) => '*'.repeat([...m].length));
}
/** 방 코드: 헷갈리는 글자(0 O 1 I L)는 뺐다 */
export const ROOM_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_RE = new RegExp(`^[${ROOM_ABC}]{6}$`);
