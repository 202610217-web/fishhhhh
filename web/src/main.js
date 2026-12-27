// 게임 상태 머신: title → explore(3D) → fishing(3D 바다낚시, 오버레이 UI) → result → explore
import { World3D } from './world3d.js';
import { Fishing } from './fishing.js';
import { FISH, RARITY, MUTATIONS, drawFish, depthLabel, mutatedLook, fitLen } from './fish.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { Save } from './save.js';
import { openShop, openTank, renderPanel } from './panels.js';
import { RODS } from './economy.js';
import fontUrl from 'galmuri/dist/Galmuri11-Bold.woff2';

// 한글 도트 폰트 (Galmuri, OFL)
const pixelFont = new FontFace('Galmuri', `url(${fontUrl})`, { weight: '100 900' });
pixelFont.load().then((f) => { document.fonts.add(f); world.redrawLabels(); }).catch(() => {});

const $ = (id) => document.getElementById(id);
const input = new Input();
const sfx = new Sfx();
const save = new Save();
const world = new World3D($('three'));
const fishing = new Fishing($('fishUI'), world, sfx, $('dice3d'));

let mode = 'loading'; // loading | title | explore | busy | fishing | result | dex
let prevMode = 'explore';
const SPOT_NAMES = { dock: '부두', beach: '남쪽 해변' };

const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const tween = (dur, fn) => new Promise((res) => {
  const s = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - s) / 1000 / dur);
    fn(k);
    if (k < 1) requestAnimationFrame(step); else res();
  };
  step();
});
const show = (el, on) => el.classList.toggle('hidden', !on);

// ---------------- UI ----------------
let toastTimer = 0;
function toast(textHtml, color = '#fff', dur = 1.6) {
  const el = $('toast');
  el.innerHTML = textHtml;
  el.style.color = color;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), dur * 1000);
}

let hudHtml = '';
function updateHud() {
  const r = save.rate, html = `🪙 <b>${save.coins.toLocaleString('ko-KR')}</b>${r ? ` <span class="rate">+${r.toFixed(1)}/초</span>` : ''} &nbsp;·&nbsp; 🐟 잡은 물고기 <b>${save.total}</b>마리 &nbsp;·&nbsp; 📖 도감 <b>${save.species}</b> / ${FISH.length}`;
  if (html !== hudHtml) $('hud').innerHTML = hudHtml = html;
}

const TOUCH_HINTS = {
  explore: '왼쪽 <b>조이스틱</b> 이동 · 화면 <b>드래그</b> 시점 · 표시된 곳에서 <b>탭</b>해 낚시·입장',
};
const HINTS = {
  explore: '<b>WASD</b> 이동 · <b>Shift</b> 달리기 · <b>드래그 / ←→</b> 시점 · <b>휠</b> 줌 · <b>E</b> 낚시·들어가기 · <b>B</b> 도감 · <b>M</b> 소리',
};
function setMode(m) {
  mode = m;
  const hints = input.isTouch ? TOUCH_HINTS : HINTS;
  show($('hint'), !!hints[m]);
  if (hints[m]) $('hint').innerHTML = hints[m];
  document.body.dataset.mode = m;
  show($('hud'), ['explore', 'dex', 'busy'].includes(m));
  show($('clock'), !['title', 'loading'].includes(m));
  if (m !== 'explore') show($('prompt'), false);
}

function fishCanvas(sp, w, h, caught, mut = -1) {
  // 도트 한 칸 = 캔버스 1px 로 그린 뒤 CSS에서 계단식 확대
  const P = 4, cv = document.createElement('canvas');
  cv.width = Math.round(w / P); cv.height = Math.round(h / P);
  cv.style.width = `${w}px`;
  const c = cv.getContext('2d');
  const L = fitLen(sp, cv.width * 0.86, cv.height * 0.86);
  drawFish(c, mutatedLook(sp, mut), cv.width / 2, cv.height / 2, L, 1, 0.3, { px: 1, wag: 0, ...(caught ? {} : { silhouette: true, silColor: '#1b3a55' }) });
  return cv;
}

function openDex() {
  const grid = $('dexGrid');
  grid.innerHTML = '';
  for (const sp of FISH) {
    const rec = save.get(sp.id);
    const r = RARITY[sp.rarity];
    const card = document.createElement('div');
    card.className = 'card' + (rec ? '' : ' unknown');
    if (!rec && sp.rarity >= 4) continue; // 비밀 어종은 잡기 전엔 도감에 안 보인다
    card.appendChild(fishCanvas(sp, 200, 100, !!rec));
    card.insertAdjacentHTML('beforeend', `
      <div class="name">${rec ? sp.name : '???'}</div>
      <div class="rar" style="color:${r.color}">${'★'.repeat(r.stars)} ${r.name}</div>
      <div class="info">수심: ${depthLabel(sp)} · 장소: ${sp.spots.map((s) => SPOT_NAMES[s]).join(', ')}</div>
      <div class="info">${rec ? `잡은 수 ${rec.count} · 최고 ${rec.best.toFixed(1)}cm${rec.mut >= 0 ? ` · 최고 변이 <b style="color:${MUTATIONS[rec.mut].color}">${MUTATIONS[rec.mut].name}</b>` : ''}` : '아직 잡지 못했어요'}</div>
      ${rec ? `<div class="desc">${sp.desc}</div>` : ''}`);
    grid.appendChild(card);
  }
  $('dexCount').textContent = `${save.species} / ${FISH.length}`;
  prevMode = mode;
  show($('dex'), true);
  setMode('dex');
  sfx.select();
}
function closeDex() {
  show($('dex'), false);
  setMode(prevMode);
}

// ---------------- 집 · 어항 · 대장간 ----------------
const syncTank = () => world.room.setTank(save.data.tankLv, save.data.tank, save.rate);
function syncRod() { fishing.rod = RODS[save.data.rod]; world.setRod(fishing.rod.color, save.data.rod === 0); }
const panelCtx = { save, sfx, fishCanvas, toast, onTank: () => { syncTank(); updateHud(); }, onRod: () => { syncRod(); updateHud(); world.nakssi.celebrate(); } };
function openPanel(which) {
  sfx.select();
  (which === 'tank' ? openTank : openShop)(panelCtx);
  show($('panel'), true);
  setMode('panel');
}
function closePanel() { show($('panel'), false); setMode('explore'); }
$('panelClose').addEventListener('click', () => { if (mode === 'panel') closePanel(); });
async function goThrough(inside) {
  setMode('busy');
  sfx.select();
  $('fade').classList.add('on');
  await wait(0.28);
  if (inside) syncTank();
  world.setInside(inside);
  await wait(0.12);
  $('fade').classList.remove('on');
  setMode('explore');
}
function usePlace(p) {
  if (p.id === 'house') goThrough(true);
  else if (p.id === 'exit') goThrough(false);
  else openPanel(p.id);
}

// ---------------- 흐름 ----------------
async function startFishing(spot) {
  setMode('busy');
  world.beginFishing(spot);
  sfx.select();
  await wait(0.7); // 카메라가 어깨 너머 시점으로 옮겨 가는 동안
  fishing.start({ spot: spot.id, spotName: spot.name, onEnd: onFishingEnd });
  sfx.splash();
  setMode('fishing');
}

function onFishingEnd(res) {
  setMode('busy');
  if (res.ok) {
    const recs = res.catches.map((k) => save.record(k.sp.id, k.cm, k.mut, k.coins));
    updateHud();
    showResult(res, recs);
  } else backTo3D();
}

// 가장 값진 포획물을 크게, 나머지는 목록으로
function showResult(res, recs) {
  const best = res.catches.reduce((a, b) => (b.coins > a.coins ? b : a));
  const sp = best.sp, r = RARITY[sp.rarity], mut = best.mut >= 0 ? MUTATIONS[best.mut] : null;
  const box = $('resultFish');
  box.innerHTML = '';
  box.appendChild(fishCanvas(sp, 420, 200, true, best.mut));
  $('resultName').innerHTML = (mut ? `<span style="color:${mut.color}">${mut.name}</span> ` : '') + sp.name;
  $('resultRar').innerHTML = `<span style="color:${r.color}">${'★'.repeat(r.stars)} ${r.name}</span>`;
  $('resultSize').textContent = `+${res.coins.toLocaleString('ko-KR')} 🪙`;
  const nNew = recs.filter((x) => x.isNew).length;
  $('resultBadge').innerHTML = nNew ? `<span class="badge new">도감 등록 NEW! ×${nNew}</span>` : recs.some((x) => x.isBest) ? '<span class="badge best">최고 기록!</span>' : '';
  $('resultDesc').innerHTML = res.catches.map((k) => {
    const m = k.mut >= 0 ? MUTATIONS[k.mut] : null;
    return `${m ? `<b style="color:${m.color}">${m.name}</b> ` : ''}${k.sp.name} ${k.cm.toFixed(1)}cm · +${k.coins.toLocaleString('ko-KR')}`;
  }).join('<br>') + '<br>🎒 가방에 담았어요. 집 어항에 넣으면 초당 골드를 벌어요!';
  show($('result'), true);
  setTimeout(() => setMode('result'), 350);
}

function backTo3D(caught = false) {
  show($('result'), false);
  fishing.stop();
  world.endFishing();
  if (caught) world.nakssi.celebrate();
  setMode('explore');
}

// ---------------- 메인 루프 ----------------
let last = performance.now(), awayGain = null;
addEventListener('pagehide', () => save.store());
document.addEventListener('visibilitychange', () => { if (document.hidden) save.store(); });
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (input.wasPressed('KeyM')) { sfx.muted = !sfx.muted; toast(sfx.muted ? '🔇 소리 끔' : '🔊 소리 켬', '#fff', 1); }

  switch (mode) {
    case 'title':
      if (input.any) { sfx.init(); sfx.select(); show($('title'), false); updateHud(); setMode('explore'); }
      break;
    case 'explore': {
      const spot = world.nearSpot(), place = spot ? null : world.nearPlace();
      show($('prompt'), !!(spot || place));
      if (place) { const h = input.isTouch ? `👆 &nbsp;탭해서 ${place.verb}` : `<b>E</b> &nbsp;${place.verb}`; if ($('prompt').dataset.h !== h) { $('prompt').innerHTML = h; $('prompt').dataset.h = h; } } else $('prompt').dataset.h = '';
      if (spot) $('prompt').innerHTML = input.isTouch ? `🎣 &nbsp;탭해서 ${spot.name}에서 낚시` : `<b>E</b> &nbsp;${spot.name}에서 낚시`;
      if (spot && input.wasPressed('KeyE')) {
        startFishing(spot);
      } else if (place && input.wasPressed('KeyE')) {
        usePlace(place);
      } else if (input.wasPressed('KeyB', 'Tab')) openDex();
      break;
    }
    case 'dex':
      if (input.wasPressed('KeyB', 'Tab', 'Escape')) closeDex();
      break;
    case 'panel':
      if (input.wasPressed('Escape', 'KeyE')) closePanel(); else renderPanel();
      break;
    case 'result':
      if (input.wasPressed('Space', 'Enter', 'Escape') || input.mouse.clicked || input.tap) { sfx.select(); backTo3D(true); }
      break;
    case 'fishing':
      fishing.update(dt, input);
      break;
  }

  // 어항 수입 (자리를 비웠다 돌아오면 그동안 번 골드를 알려 준다)
  if (mode !== 'loading') {
    if (mode !== 'title') { const away = save.tick(); if (away) awayGain = away; }
    if (awayGain && mode === 'explore') { toast(`<span class="small">쉬는 동안 어항이<br>+${Math.floor(awayGain.gain).toLocaleString('ko-KR')} 🪙 벌었어요!</span>`, '#ffd98a', 3.2); sfx.coin(); awayGain = null; }
    if (mode === 'explore') updateHud();
  }

  // 터치 버튼 표시용: 낚시 단계와 액션 버튼 글자
  const phase = mode === 'fishing' ? fishing.phase : '';
  if (document.body.dataset.phase !== phase) {
    document.body.dataset.phase = phase;
    $('btnAction').textContent = { intro: '던지기', aim: '던지기', cast: '…', wait: '…', bite: '챔질!', reel: '감기!' }[phase] || '계속';
  }

  world.update(dt * (mode === 'fishing' ? fishing.timeScale : 1), input, mode);
  world.render();
  fishing.draw();
  const ck = world.clock();
  const clockHtml = `${ck.night ? '🌙' : '☀️'} ${ck.text}`;
  if ($('clock').dataset.v !== clockHtml) { $('clock').dataset.v = clockHtml; $('clock').innerHTML = clockHtml; }
  input.endFrame();
  requestAnimationFrame(frame);
}

// 터치 조작 연결
function applyTouch() {
  document.body.classList.toggle('touch', input.isTouch);
  fishing.touchMode = input.isTouch;
  $('start').textContent = input.isTouch ? '화면을 터치해 시작' : '클릭하거나 아무 키나 눌러 시작';
  setMode(mode);
}
input.onTouchDetected = applyTouch;
input.bindTouchUI(document.body);
applyTouch();
// iOS는 사용자 동작 안에서만 소리를 켤 수 있다
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sfx.init(), { passive: true });

// 디버그/테스트용 핸들
window.__fish = { world, fishing, input, save, FISH, drawFish, mutatedLook, get mode() { return mode; } };

world.load().then(() => {
  syncTank(); syncRod(); world.redrawLabels();
  show($('loading'), false);
  show($('start'), true);
  setMode('title');
}).catch((e) => {
  $('loading').textContent = '불러오기 실패: ' + e.message;
  console.error(e);
});
setMode('loading');
requestAnimationFrame(frame);
