// 온라인 낚시 게임 Worker: 가입, 로그인, 로그아웃, 내 정보, 방 만들기와 접속 확인
import { ALGO, randomHex, sameHash, sha256 } from './password.js';
import { hasBad, ROOM_ABC, ROOM_RE } from '../shared/chat.js';
export { Guard } from './guard.js';
export { Room } from './room.js';

const COOKIE = '__Host-session', DAYS = 30, MAX_SESSIONS = 5, MAX_BODY = 1024;
// [최대 횟수, 기간(초)]
const LIMIT = { loginIp: [30, 900], loginIdIp: [5, 900], loginId: [50, 900], signupIp: [5, 3600], newRoom: [30, 600], join: [60, 600] };
const NAME = /^[A-Za-z0-9가-힣_]{2,12}$/;
const WEAK = new Set(['12345678', '123456789', '1234567890', 'password', 'password1', 'qwertyui', 'qwerty123', '11111111', '00000000', 'abcd1234', 'asdf1234', '1q2w3e4r']);

class Fail extends Error { constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; } }
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const cookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const readCookie = (req) => (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';

/** 접속 주소를 그대로 저장하지 않도록 해시로 바꾼 열쇠. IPv6 는 한 집이 쓰는 앞쪽 64비트만 본다 */
async function ipKey(req) {
  let ip = req.headers.get('cf-connecting-ip') || 'unknown';
  if (ip.includes(':')) { const [a, b = ''] = ip.split('::'), l = a.split(':').filter(Boolean), r = b.split(':').filter(Boolean); if (ip.includes('::')) while (l.length + r.length < 8) l.push('0'); ip = [...l, ...r].slice(0, 4).join(':'); }
  return (await sha256('ip:' + ip)).slice(0, 32);
}
const guard = (env, name) => env.GUARD.get(env.GUARD.idFromName(name));
async function limit(g, key, [max, sec]) {
  const left = await g.hit(key, max, sec);
  if (left) throw new Fail(429, `너무 많이 시도했어요. ${Math.ceil(left / 60)}분 뒤에 다시 해 주세요.`, { retryAfter: left });
}

/** 다른 사이트에서 몰래 보낸 요청을 막고, 작은 JSON 만 받는다 */
async function readBody(req, url) {
  if (req.headers.get('origin') !== url.origin) throw new Fail(403, '허용되지 않은 곳에서 온 요청이에요.');
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new Fail(415, '잘못된 요청이에요.');
  if (+(req.headers.get('content-length') || 0) > MAX_BODY) throw new Fail(413, '요청이 너무 커요.');
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Fail(413, '요청이 너무 커요.');
  let b; try { b = JSON.parse(text); } catch { b = null; }
  if (!b || typeof b !== 'object') throw new Fail(400, '잘못된 요청이에요.');
  return b;
}
function readAccount(b) {
  if (typeof b.name !== 'string' || typeof b.password !== 'string') throw new Fail(400, '아이디와 비밀번호를 입력해 주세요.');
  const name = b.name.normalize('NFC').trim();
  return { name, key: name.toLowerCase(), password: b.password };
}

async function startSession(env, user, extraStatus = 200) {
  const token = randomHex(32), now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND (expires_at < ?2 OR token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ?1 ORDER BY expires_at DESC LIMIT ?3))').bind(user.id, now, MAX_SESSIONS - 1),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), user.id, now + DAYS * 864e5),
  ]);
  return json({ user: { name: user.name } }, extraStatus, { 'set-cookie': cookie(token, DAYS * 86400) });
}
export async function currentUser(req, env) {
  const t = readCookie(req);
  if (!/^[0-9a-f]{64}$/.test(t)) return null;
  return env.DB.prepare('SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?').bind(await sha256(t), Date.now()).first();
}

async function signup(req, env, url) {
  const { name, key, password } = readAccount(await readBody(req, url));
  if (!NAME.test(name)) throw new Fail(400, '아이디는 한글, 영어, 숫자, _ 로 2~12글자여야 해요.');
  if (hasBad(name)) throw new Fail(400, '그 아이디는 쓸 수 없어요.');
  if (password.length < 8 || password.length > 64) throw new Fail(400, '비밀번호는 8~64글자여야 해요.');
  if (WEAK.has(password.toLowerCase()) || password.toLowerCase().includes(key)) throw new Fail(400, '너무 쉬운 비밀번호예요. 다른 걸로 정해 주세요.');
  const taken = () => new Fail(409, '이미 있는 아이디예요.');
  const ip = await ipKey(req);
  await limit(guard(env, 'ip:' + ip), 'login', LIMIT.loginIp); // 아이디가 있는지 마구 물어보는 것도 센다
  if (await env.DB.prepare('SELECT 1 FROM users WHERE name_key = ?').bind(key).first()) throw taken();
  await limit(guard(env, 'ip:' + ip), 'signup', LIMIT.signupIp);
  const salt = randomHex(16), hash = await guard(env, 'id:' + key).hash(password, salt);
  const r = await env.DB.prepare('INSERT INTO users (name, name_key, salt, hash, algo, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id').bind(name, key, salt, hash, ALGO, Date.now()).first();
  if (!r) throw taken();
  return startSession(env, { id: r.id, name }, 201);
}

async function login(req, env, url) {
  const { key, password } = readAccount(await readBody(req, url));
  const wrong = () => new Fail(401, '아이디나 비밀번호가 맞지 않아요.');
  const ip = await ipKey(req);
  await limit(guard(env, 'ip:' + ip), 'login', LIMIT.loginIp);
  if (!NAME.test(key) || password.length > 64) throw wrong();
  const g = guard(env, 'id:' + key);
  await limit(g, 'ip:' + ip, LIMIT.loginIdIp); // 한 곳에서 계속 틀리면 그곳만 막는다 (주인은 계속 들어올 수 있게)
  await limit(g, 'all', LIMIT.loginId);
  const u = await env.DB.prepare('SELECT id, name, salt, hash FROM users WHERE name_key = ?').bind(key).first();
  // 없는 아이디도 똑같이 계산해서, 걸린 시간으로 아이디가 있는지 알 수 없게 한다
  const hash = await g.hash(password, u ? u.salt : '00'.repeat(16));
  if (!u || !sameHash(hash, u.hash)) throw wrong();
  await g.clear('ip:' + ip);
  return startSession(env, u);
}

async function logout(req, env, url) {
  await readBody(req, url);
  const t = readCookie(req);
  if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(t)).run();
  return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
}

// ---------- 방 ----------
const room = (env, code) => env.ROOM.get(env.ROOM.idFromName(code));
async function newRoom(req, env, url) {
  await readBody(req, url);
  const u = await currentUser(req, env);
  if (!u) throw new Fail(401, '다시 로그인해 주세요.');
  await limit(guard(env, 'user:' + u.id), 'newRoom', LIMIT.newRoom);
  for (let i = 0; i < 5; i++) {
    const code = [...crypto.getRandomValues(new Uint32Array(6))].map((v) => ROOM_ABC[v % ROOM_ABC.length]).join('');
    if (await room(env, code).create(code)) return json({ code }, 201);
  }
  throw new Fail(503, '방을 만들지 못했어요. 다시 해 주세요.');
}
/** 브라우저는 웹소켓이 거절된 까닭을 알 수 없어서, 일단 받은 뒤 번호와 함께 닫는다 */
function refuse(code, reason) {
  const [a, b] = Object.values(new WebSocketPair());
  b.accept(); b.send(JSON.stringify({ t: 'bye', c: code, why: reason })); b.close(code, reason);
  return new Response(null, { status: 101, webSocket: a });
}
async function connect(req, env, url) {
  if (req.headers.get('upgrade') !== 'websocket') throw new Fail(426, '웹소켓으로 접속해야 해요.');
  if (req.headers.get('origin') !== url.origin) throw new Fail(403, '허용되지 않은 곳에서 온 요청이에요.');
  const code = (url.searchParams.get('room') || '').toUpperCase(), u = await currentUser(req, env);
  if (!u) return refuse(4001, '다시 로그인해 주세요.');
  if (!ROOM_RE.test(code)) return refuse(4004, '그런 방이 없어요.');
  if (await guard(env, 'user:' + u.id).hit('join', ...LIMIT.join)) return refuse(4008, '너무 자주 접속했어요. 잠시 뒤에 다시 해 주세요.');
  // 방에는 서버가 확인한 사람 정보만 새로 만들어 넘긴다
  return room(env, code).fetch(new Request('https://room/', { headers: { upgrade: 'websocket', 'x-uid': String(u.id), 'x-name': encodeURIComponent(u.name), 'x-room': code } }));
}

const ROUTES = {
  'POST /api/rooms': newRoom,
  'GET /api/ws': connect,
  'POST /api/signup': signup,
  'POST /api/login': login,
  'POST /api/logout': logout,
  'GET /api/me': async (req, env) => { const u = await currentUser(req, env); return json({ user: u && { name: u.name } }); },
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      const f = ROUTES[`${req.method} ${url.pathname}`];
      if (!f) throw new Fail(404, '없는 주소예요.');
      return await f(req, env, url);
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.message, ...e.extra }, e.status, e.extra.retryAfter ? { 'retry-after': String(e.extra.retryAfter) } : {});
      console.error(e.stack || String(e)); // 비밀번호나 쿠키는 기록하지 않는다
      return json({ error: '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.' }, 500);
    }
  },
};
