// 온라인 낚시 게임의 화면: 로그인 → 내 섬 → (배로 친구 섬, 채팅, 낚시, 어항, 대장간)
import { OnlineWorld, SLOT_COLORS } from './world.js';
import { OnlineFishing } from './fishing.js';
import { OnlineSave } from './save.js';
import { api, Net } from './net.js';
import { FISH, RARITY, MUTATIONS, drawFish, depthLabel, mutatedLook, fitLen } from '../../web/src/fish.js';
import { Input } from '../../web/src/input.js';
import { Sfx } from '../../web/src/audio.js';
import { openShop, openTank, renderPanel } from '../../web/src/panels.js';
import { RODS } from '../../web/src/economy.js';
import { ROOM_RE } from '../shared/chat.js';
import fontUrl from 'galmuri/dist/Galmuri11-Bold.woff2';

const $ = (id) => document.getElementById(id);
const input = new Input(), sfx = new Sfx(), world = new OnlineWorld($('three'));
const net = new Net({ msg: onMsg, lost: onLost, stop: onStop });
const save = new OnlineSave(net), fishing = new OnlineFishing($('fishUI'), world, sfx, $('dice3d'), (m) => net.send(m));
world.onSend = (m) => net.send(m);
new FontFace('Galmuri', `url(${fontUrl})`, { weight: '100 900' }).load().then((f) => { document.fonts.add(f); world.redrawLabels(); }).catch(() => {});

let mode = 'loading', prevMode = 'explore', user = null, loaded = false, mySlot = 0, roomView = null, panelKind = '';
const SPOT_NAMES = { dock: '부두', beach: '남쪽 해변' };
const show = (el, on) => el.classList.toggle('hidden', !on);
const esc = (s) => { const e = document.createElement('i'); e.textContent = s; return e.innerHTML; };
// 브라우저 저장이 막혀 있어도 게임은 되게
const mem = { get: () => { try { return localStorage.getItem('fishhhhh-room') || ''; } catch { return ''; } }, set: (v) => { try { localStorage.setItem('fishhhhh-room', v); } catch { /* 막혀 있음 */ } } };

// ---------------- 알림과 화면 상태 ----------------
let toastTimer = 0;
function toast(html, color = '#fff', dur = 1.6) { const el = $('toast'); el.innerHTML = html; el.style.color = color; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), dur * 1000); }
let hudHtml = '';
function updateHud() {
  const r = save.rate, html = `🪙 <b>${save.coins.toLocaleString('ko-KR')}</b>${r ? ` <span class="rate">+${r.toFixed(1)}/초</span>` : ''} &nbsp;·&nbsp; 🐟 <b>${save.total}</b>마리 &nbsp;·&nbsp; 📖 <b>${save.species}</b> / ${FISH.length}`;
  if (html !== hudHtml) $('hud').innerHTML = hudHtml = html;
}
let hintHtml = '';
function setMode(m) {
  mode = m; document.body.dataset.mode = m;
  show($('hud'), ['explore', 'dex', 'busy'].includes(m)); show($('clock'), !['title', 'loading'].includes(m)); show($('title'), m === 'title' || m === 'loading');
  if (m !== 'explore') { show($('prompt'), false); show($('hint'), false); hintHtml = ''; world.flush(); closeChat(); show($('menu'), false); }
}
function drawHint() {
  const h = world.me.boat ? (input.isTouch ? '왼쪽 <b>조이스틱</b>으로 배를 몰아요 · 섬 가까이에서 내려요' : '<b>WASD</b> 배 몰기 · 섬 가까이에서 <b>E</b> 내리기')
    : input.isTouch ? '왼쪽 <b>조이스틱</b> 이동 · 화면 <b>드래그</b> 시점 · 표시된 곳에서 <b>탭</b>' : '<b>WASD</b> 이동 · <b>Shift</b> 달리기 · <b>드래그</b> 시점 · <b>E</b> 하기 · <b>Enter</b> 채팅 · <b>B</b> 도감 · <b>M</b> 소리';
  if (h !== hintHtml) { $('hint').innerHTML = hintHtml = h; show($('hint'), true); }
}

// ---------------- 로그인 ----------------
let signup = false;
function setTab(on) {
  signup = on; $('auth').classList.toggle('is-signup', on);
  $('tabLogin').setAttribute('aria-selected', !on); $('tabSignup').setAttribute('aria-selected', on);
  $('submit').textContent = on ? '가입하기' : '로그인'; $('password').autocomplete = on ? 'new-password' : 'current-password'; $('error').textContent = '';
}
$('tabLogin').onclick = () => setTab(false); $('tabSignup').onclick = () => setTab(true);
$('show').onchange = () => { for (const id of ['password', 'password2']) $(id).type = $('show').checked ? 'text' : 'password'; };
$('auth').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('name').value.trim(), password = $('password').value, err = $('error'), b = $('submit');
  err.textContent = '';
  if (!name || !password) return (err.textContent = '아이디와 비밀번호를 입력해 주세요.');
  if (signup && password !== $('password2').value) return (err.textContent = '두 비밀번호가 서로 달라요.');
  b.disabled = true;
  try { user = (await api(signup ? 'signup' : 'login', { name, password })).user; $('auth').reset(); $('show').onchange(); document.activeElement?.blur(); scrollTo(0, 0); begin(); } catch (x) { err.textContent = x.message; }
  b.disabled = false;
};
function toLogin(msg = '') { user = null; net.close(); leaveAll(); setMode('title'); show($('start'), false); show($('loading'), !loaded); show($('auth'), true); setTab(false); $('error').textContent = msg; }

/** 로그인이 됐고 섬도 불러왔으면 접속한다 */
async function begin() {
  show($('auth'), !user);
  if (!user) return;
  show($('loading'), true); $('loading').textContent = loaded ? '내 섬으로 가는 중…' : '섬을 불러오는 중…';
  if (!loaded) return;
  const link = location.hash.slice(1).toUpperCase(), last = mem.get();
  if (ROOM_RE.test(link)) { history.replaceState(null, '', location.pathname); return net.open(link); }
  if (ROOM_RE.test(last)) return net.open(last);
  makeRoom();
}
async function makeRoom() {
  try { net.open((await api('rooms', {})).code); }
  catch (x) { if (x.status === 401) return toLogin(x.message); netBox(x.message, makeRoom); }
}

// ---------------- 연결 ----------------
function netBox(msg, retry) { show($('net'), !!msg); if (!msg) return; $('netText').textContent = msg; show($('netBtn'), !!retry); $('netBtn').onclick = retry ? () => { netBox(''); retry(); } : null; }
/** 하던 일(낚시, 창)을 모두 접는다 */
function leaveAll() {
  for (const id of ['panel', 'dex', 'result', 'menu']) show($(id), false);
  closeChat(); panelKind = '';
  if (fishing.phase !== 'idle') fishing.stop();
  if (world.fishing) world.endFishing();
  if (world.inside) world.setInside(false);
  $('fade').classList.remove('on'); waiting = '';
}
function onLost() { if (!user) return; if (mode !== 'title' && mode !== 'loading') { leaveAll(); setMode('busy'); } netBox('연결이 끊겼어요. 다시 잇는 중…'); }
function onStop(code, why) {
  leaveAll(); if (mode !== 'title') setMode('busy');
  if (code === 4001) { netBox(''); return toLogin(why); }
  if (code === 4009) return netBox('다른 기기나 창에서 접속했어요.', begin);
  if (code === 4008) return netBox(why, begin);
  // 들어가려던 방이 없거나 꽉 찼으면 있던 방으로, 그것도 안 되면 새 방에서 시작한다
  const back = mem.get(); mem.set(''); netBox('');
  toast(`<span class="small">${esc(why)}</span>`, '#ffd0b0', 3);
  if (ROOM_RE.test(back) && back !== net.last) net.open(back); else makeRoom();
}
let waiting = '';
/** 자리가 바뀌는 일(배, 문)은 서버의 답을 기다린다 */
function ask(t) { if (waiting) return; world.flush(); waiting = t; setMode('busy'); sfx.select(); if (t === 'in' || t === 'out' || t === 'home') $('fade').classList.add('on'); setTimeout(() => net.send({ t }), t === 'board' || t === 'land' ? 0 : 240); }
const FISHY = new Set(['fs', 'fm', 'fc', 'fh', 'got', 'lost', 'fend']);
function onMsg(m) {
  if (FISHY.has(m.t)) { if (m.t === 'got') save.apply(m.me); return fishing.onMsg(m); }
  switch (m.t) {
    case 'hi': {
      const fresh = m.code !== $('roomCode').textContent;
      leaveAll(); netBox(''); mySlot = m.id; mem.set(m.code); $('roomCode').textContent = m.code;
      world.dayBase = m.now - Date.now(); save.apply(m.me); syncRod();
      for (const id of [...world.friends.keys()]) world.dropFriend(id);
      setRoom(m.room); world.setMe(m.s, m.e); world.yaw = -Math.PI / 2 - 0.4; world.pitch = 0.38; world.camInit = false;
      setMode('explore'); updateHud();
      if (m.away) { toast(`<span class="small">쉬는 동안 어항이<br>+${m.away.toLocaleString('ko-KR')} 🪙 벌었어요!</span>`, '#ffd98a', 3.2); sfx.coin(); }
      if (fresh) log(`방 코드 ${m.code} · 친구에게 알려 주세요!`, 'sys');
      break;
    }
    case 'room': setRoom(m.room); break;
    case 'at': world.boatAt[m.p.id] = m.p.boat; if (m.p.id !== mySlot) world.setFriend(m.p); break;
    case 'mv': world.friendMove(m); break;
    case 'act': world.friendAct(m.id, m.act); break;
    case 'pos': onPos(m); break;
    case 'house': if (world.inside && world.me.i === m.house.i) { world.me.lv = m.house.lv; world.setInside(true, m.house); } break;
    case 'me': { const diff = save.apply(m.me); syncRod(); if (diff || m.no) { syncTank(); if (mode === 'panel') openPanel(panelKind, true); if (m.no) toast('<span class="small">서버가 허락하지 않았어요</span>', '#ffb0b0', 1.4); } break; }
    case 'chat': log(m.m, '', m.name, m.id); world.say(m.id, m.m); if (m.id !== mySlot) { sfx.nibble(); if (!chatting) $('btnChat').classList.add('new'); } break;
    case 'sys': log(m.m, m.hot ? 'sys hot' : 'sys'); break;
    case 'err': if (m.me) save.apply(m.me); toast(`<span class="small">${esc(m.m)}</span>`, '#ffb0b0', 2); if (mode === 'fishing') fishing.onMsg({ t: 'lost', baits: Math.max(0, fishing.baits - 1) }); break;
  }
}
function onPos(m) {
  const done = waiting && m.why === waiting, s = m.s;
  world.boatAt[mySlot] = m.b;
  if (s.inn !== world.inside) { world.setMe({ ...s }, m.e); world.setInside(s.inn, m.house || world.house); world.setMe(s, m.e); world.facing = s.inn ? Math.PI : -Math.PI / 2; } else world.setMe(s, m.e);
  if (m.why === 'home') { world.yaw = -Math.PI / 2 - 0.4; world.camInit = false; }
  if (!done) return;
  waiting = ''; $('fade').classList.remove('on');
  if (m.why === 'board' && s.boat) sfx.splash(); if (m.why === 'land' && !s.boat) sfx.plop();
  setMode('explore');
}

// ---------------- 방과 채팅 ----------------
function setRoom(v) {
  roomView = v; world.setRoom(v, mySlot);
  $('people').replaceChildren(...v.slots.map((o, i) => { const li = document.createElement('li'), dot = document.createElement('i'); dot.style.background = o && o.on ? SLOT_COLORS[i] : '#6b4a30'; li.append(dot, !o ? '빈 섬' : i === mySlot ? `${o.name} (나)` : o.on ? o.name : `${o.name} (나감)`); if (!o || !o.on) li.className = 'off'; return li; }));
}
function log(text, cls = '', name = '', id = 0) {
  const e = document.createElement('div'); e.className = cls;
  if (name) { const b = document.createElement('b'); b.textContent = name + ' '; b.style.color = SLOT_COLORS[id]; e.append(b); }
  e.append(text); $('log').append(e); while ($('log').children.length > 7) $('log').firstChild.remove();
  setTimeout(() => e.classList.add('old'), 9000);
}
let chatting = false;
function openChat() { if (mode !== 'explore') return; chatting = true; show($('chat'), true); document.body.classList.add('chatting'); $('btnChat').classList.remove('new'); $('chatText').focus(); }
function closeChat() { if (!chatting) return; chatting = false; show($('chat'), false); document.body.classList.remove('chatting'); $('chatText').blur(); scrollTo(0, 0); }
$('chat').onsubmit = (e) => { e.preventDefault(); const v = $('chatText').value.trim(); if (v) net.send({ t: 'chat', m: v }); $('chatText').value = ''; if (!input.isTouch) closeChat(); };
$('chatClose').onclick = closeChat;
// 글자를 치거나 창을 누르는 동안 캐릭터가 움직이지 않게
for (const id of ['auth', 'chat', 'menu', 'net', 'topbar']) for (const ev of ['keydown', 'keyup', 'pointerdown', 'dblclick']) $(id).addEventListener(ev, (e) => { if (e.code === 'Escape' && ev === 'keydown') { closeChat(); show($('menu'), false); } sfx.init(); e.stopPropagation(); });
$('btnChat').onclick = () => (chatting ? closeChat() : openChat());
$('btnMenu').onclick = () => { if (mode !== 'explore') return; closeChat(); $('joinError').textContent = ''; show($('menu'), true); sfx.select(); };
$('menuClose').onclick = () => show($('menu'), false);
$('menu').addEventListener('click', (e) => { if (e.target === $('menu')) show($('menu'), false); });
$('copy').onclick = async () => { const code = $('roomCode').textContent; try { await navigator.clipboard.writeText(code); $('copy').textContent = '복사했어요!'; } catch { $('copy').textContent = `코드: ${code}`; } setTimeout(() => ($('copy').textContent = '코드 복사'), 1600); };
$('joinForm').onsubmit = (e) => {
  e.preventDefault(); const code = $('joinCode').value.trim().toUpperCase();
  if (!ROOM_RE.test(code)) return ($('joinError').textContent = '코드는 영어와 숫자 6글자예요. (0, 1, I, L, O 는 안 써요)');
  if (code === net.room) return ($('joinError').textContent = '지금 있는 방이에요.');
  $('joinCode').value = ''; document.activeElement?.blur(); show($('menu'), false); setMode('busy'); world.flush(); mem.set(net.room); net.open(code);
};
$('goHome').onclick = () => { show($('menu'), false); ask('home'); };
$('newRoom').onclick = () => { show($('menu'), false); setMode('busy'); makeRoom(); };
$('logout').onclick = async () => { try { await api('logout', {}); mem.set(''); toLogin(); } catch (x) { $('joinError').textContent = x.message; } };

// ---------------- 도감 ----------------
function fishCanvas(sp, w, h, caught, mut = -1) {
  const P = 4, cv = document.createElement('canvas'); cv.width = Math.round(w / P); cv.height = Math.round(h / P); cv.style.width = `${w}px`;
  drawFish(cv.getContext('2d'), mutatedLook(sp, mut), cv.width / 2, cv.height / 2, fitLen(sp, cv.width * 0.86, cv.height * 0.86), 1, 0.3, { px: 1, wag: 0, ...(caught ? {} : { silhouette: true, silColor: '#1b3a55' }) });
  return cv;
}
function openDex() {
  const grid = $('dexGrid'); grid.innerHTML = '';
  for (const sp of FISH) {
    const rec = save.get(sp.id), r = RARITY[sp.rarity], card = document.createElement('div');
    if (!rec && sp.rarity >= 4) continue; // 비밀 어종은 잡기 전엔 보이지 않는다
    card.className = 'card' + (rec ? '' : ' unknown'); card.appendChild(fishCanvas(sp, 200, 100, !!rec));
    card.insertAdjacentHTML('beforeend', `<div class="name">${rec ? sp.name : '???'}</div><div class="rar" style="color:${r.color}">${'★'.repeat(r.stars)} ${r.name}</div>
      <div class="info">수심: ${depthLabel(sp)} · 장소: ${sp.spots.map((s) => SPOT_NAMES[s]).join(', ')}</div>
      <div class="info">${rec ? `잡은 수 ${rec.count} · 최고 ${rec.best.toFixed(1)}cm${rec.mut >= 0 ? ` · 최고 변이 <b style="color:${MUTATIONS[rec.mut].color}">${MUTATIONS[rec.mut].name}</b>` : ''}` : '아직 잡지 못했어요'}</div>${rec ? `<div class="desc">${sp.desc}</div>` : ''}`);
    grid.appendChild(card);
  }
  $('dexCount').textContent = `${save.species} / ${FISH.length}`; prevMode = mode; show($('dex'), true); setMode('dex'); sfx.select();
}
function closeDex() { show($('dex'), false); setMode(prevMode); }

// ---------------- 집 · 어항 · 대장간 ----------------
function syncTank() { if (world.inside && world.me.i === mySlot) { world.me.lv = save.data.tankLv; world.setInside(true, { i: mySlot, lv: save.data.tankLv, tank: save.data.tank }); } }
function syncRod() { fishing.rod = RODS[save.data.rod]; world.setRod(fishing.rod.color, save.data.rod === 0); }
const panelCtx = { save, sfx, fishCanvas, toast, onTank: () => { syncTank(); updateHud(); }, onRod: () => { syncRod(); updateHud(); world.nakssi.celebrate(); } };
function openPanel(which, again) { panelKind = which; if (!again) sfx.select(); world.flush(); (which === 'tank' ? openTank : openShop)(panelCtx); show($('panel'), true); setMode('panel'); }
function closePanel() { show($('panel'), false); setMode('explore'); }
$('panelClose').addEventListener('click', () => { if (mode === 'panel') closePanel(); });
const usePlace = (p) => ({ house: () => ask('in'), exit: () => ask('out'), board: () => ask('board'), land: () => ask('land') }[p.id] || (() => openPanel(p.id)))();

// ---------------- 낚시 ----------------
function startFishing(spot) {
  setMode('busy'); world.beginFishing(spot); Object.assign(world.me, { x: spot.pos.x, z: spot.pos.z }); world.prev = { x: spot.pos.x, z: spot.pos.z }; sfx.select();
  const live = net.ws;
  setTimeout(() => { if (net.ws !== live || !net.live || !world.fishing) return; fishing.start({ spot: spot.id, spotName: spot.name, onEnd: onFishingEnd }); sfx.splash(); setMode('fishing'); }, 700);
}
function onFishingEnd(res) { setMode('busy'); if (res.ok) { updateHud(); showResult(res, fishing.recs); } else backTo3D(); }
function showResult(res, recs) {
  const best = res.catches.reduce((a, b) => (b.coins > a.coins ? b : a)), sp = best.sp, r = RARITY[sp.rarity], mut = best.mut >= 0 ? MUTATIONS[best.mut] : null;
  $('resultFish').replaceChildren(fishCanvas(sp, 420, 200, true, best.mut));
  $('resultName').innerHTML = (mut ? `<span style="color:${mut.color}">${mut.name}</span> ` : '') + sp.name;
  $('resultRar').innerHTML = `<span style="color:${r.color}">${'★'.repeat(r.stars)} ${r.name}</span>`; $('resultSize').textContent = `+${res.coins.toLocaleString('ko-KR')} 🪙`;
  const nNew = recs.filter((x) => x.isNew).length;
  $('resultBadge').innerHTML = nNew ? `<span class="badge new">도감 등록 NEW! ×${nNew}</span>` : recs.some((x) => x.isBest) ? '<span class="badge best">최고 기록!</span>' : '';
  $('resultDesc').innerHTML = res.catches.map((k) => { const m = k.mut >= 0 ? MUTATIONS[k.mut] : null; return `${m ? `<b style="color:${m.color}">${m.name}</b> ` : ''}${k.sp.name} ${k.cm.toFixed(1)}cm · +${k.coins.toLocaleString('ko-KR')}`; }).join('<br>') + '<br>🎒 가방에 담았어요. 집 어항에 넣으면 초당 골드를 벌어요!';
  show($('result'), true); setTimeout(() => { if (mode === 'busy' && world.fishing) setMode('result'); }, 350);
}
function backTo3D(caught) { show($('result'), false); fishing.stop(); world.endFishing(); if (caught) world.nakssi.celebrate(); setMode('explore'); }

// ---------------- 매 프레임 ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (input.wasPressed('KeyM')) { sfx.muted = !sfx.muted; $('btnSound').textContent = sfx.muted ? '🔇' : '🔊'; toast(sfx.muted ? '🔇 소리 끔' : '🔊 소리 켬', '#fff', 1); }
  const covered = !$('menu').classList.contains('hidden') || !$('net').classList.contains('hidden');
  switch (mode) {
    case 'explore': {
      drawHint(); updateHud();
      const spot = world.nearSpot(), place = spot ? null : world.nearPlace(), on = !covered && !chatting && (spot || place);
      show($('prompt'), !!on);
      if (on) { const verb = spot ? `${spot.name}에서 낚시` : esc(place.verb), h = input.isTouch ? `👆 &nbsp;탭해서 ${verb}` : `<b>E</b> &nbsp;${verb}`; if ($('prompt').dataset.h !== h) { $('prompt').innerHTML = h; $('prompt').dataset.h = h; } }
      if (covered) break;
      if (on && input.wasPressed('KeyE')) { world.flush(); if (spot) startFishing(spot); else usePlace(place); } else if (input.wasPressed('KeyB', 'Tab')) openDex(); else if (input.wasPressed('Enter')) openChat();
      break;
    }
    case 'dex': if (input.wasPressed('KeyB', 'Tab', 'Escape')) closeDex(); break;
    case 'panel': if (input.wasPressed('Escape', 'KeyE')) closePanel(); else renderPanel(); break;
    case 'result': if (input.wasPressed('Space', 'Enter', 'Escape') || input.mouse.clicked || input.tap) { sfx.select(); backTo3D(true); } break;
    case 'fishing': fishing.update(dt, input); break;
  }
  if (net.live) save.tick();
  const phase = mode === 'fishing' ? fishing.phase : '';
  if (document.body.dataset.phase !== phase) { document.body.dataset.phase = phase; $('btnAction').textContent = { intro: '던지기', aim: '던지기', cast: '…', wait: '…', bite: '챔질!', reel: '누르기' }[phase] || '계속'; }
  world.update(dt * (mode === 'fishing' ? fishing.timeScale : 1), input, mode === 'explore' && covered ? 'busy' : mode);
  world.render(); fishing.draw();
  const ck = world.clock(), ch = `${ck.night ? '🌙' : '☀️'} ${ck.text}`;
  if ($('clock').dataset.v !== ch) $('clock').textContent = $('clock').dataset.v = ch;
  input.endFrame(); requestAnimationFrame(frame);
}

function applyTouch() { document.body.classList.toggle('touch', input.isTouch); fishing.touchMode = input.isTouch; hintHtml = ''; }
input.onTouchDetected = applyTouch; input.bindTouchUI(document.body); applyTouch();
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sfx.init(), { passive: true }); // iOS 는 만졌을 때만 소리를 켤 수 있다
window.__fish = { world, fishing, input, save, net, get mode() { return mode; } };

setMode('loading');
requestAnimationFrame(frame);
world.load().then(() => { loaded = true; show($('loading'), false); if (mode === 'loading') setMode('title'); begin0(); }).catch((e) => { console.error(e); $('loading').textContent = '불러오기 실패: ' + e.message; });
let asked = false;
function begin0() { if (asked) begin(); }
api('me').then((d) => { user = d.user; asked = true; begin(); }).catch((e) => { netBox(e.message, () => location.reload()); });
