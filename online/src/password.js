// 비밀번호 해시: PBKDF2-SHA256. Workers 는 한 번에 10만 회까지만 허용하므로 10만 회를 6번 이어서 60만 회로 만든다.
const ROUNDS = 6, ITER = 100000;
export const ALGO = `pbkdf2-sha256-${ROUNDS}x${ITER}`;

export const toHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const fromHex = (s) => new Uint8Array(s.match(/../g).map((x) => parseInt(x, 16)));
export const randomHex = (n) => toHex(crypto.getRandomValues(new Uint8Array(n)));
export const sha256 = async (s) => toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export async function hashPassword(password, saltHex) {
  const salt = fromHex(saltHex);
  let key = new TextEncoder().encode(password.normalize('NFC'));
  for (let i = 0; i < ROUNDS; i++) {
    const k = await crypto.subtle.importKey('raw', key, 'PBKDF2', false, ['deriveBits']);
    key = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, k, 256));
  }
  return toHex(key);
}
/** 걸리는 시간으로 답을 추측하지 못하게 끝까지 비교한다 */
export function sameHash(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
