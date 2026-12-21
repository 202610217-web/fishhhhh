// 게임 상태 머신: title → explore(3D) → (던지기·전환) → fishing(2D 작살 사냥) → result → (전환) → explore
import { World3D } from './world3d.js';
import { Fishing2D, W as W2D, H as H2D } from './fishing2d.js';
import { FISH, RARITY, MUTATIONS, drawFish, depthLabel, mutatedLook, fitLen } from './fish.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { Save } from './save.js';
import fontUrl from 'galmuri/dist/Galmuri11-Bold.woff2';

// 한글 도트 폰트 (Galmuri, OFL)
const pixelFont = new FontFace('Galmuri', `url(${fontUrl})`, { weight: '100 900' });
pixelFont.load().then((f) => document.fonts.add(f)).catch(() => {});

const $ = (id) => document.getElementById(id);
const input = new Input();
const sfx = new Sfx();
const save = new Save();
const world = new World3D($('three'));
const fishing = new Fishing2D($('fish2d'), sfx);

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

function updateHud() {
  $('hud').innerHTML = `🪙 <b>${save.coins.toLocaleString('ko-KR')}</b> &nbsp;·&nbsp; 🐟 잡은 물고기 <b>${save.total}</b>마리 &nbsp;·&nbsp; 📖 도감 <b>${save.species}</b> / ${FISH.length}`;
}

const TOUCH_HINTS = {
  explore: '왼쪽 <b>조이스틱</b> 이동 (끝까지 밀면 달리기) · 화면 <b>드래그</b> 시점 · 노란 표시 근처에서 <b>🔱</b> 작살 사냥',
};
const HINTS = {
  explore: '<b>WASD</b> 이동 · <b>Shift</b> 달리기 · <b>드래그 / ←→</b> 시점 · <b>휠</b> 줌 · <b>E</b> 작살 사냥 · <b>B</b> 도감 · <b>M</b> 소리',
};
function setMode(m) {
  mode = m;
  const hints = input.isTouch ? TOUCH_HINTS : HINTS;
  show($('hint'), !!hints[m]);
  if (hints[m]) $('hint').innerHTML = hints[m];
  document.body.dataset.mode = m;
  show($('hud'), ['explore', 'dex'].includes(m));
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

// ---------------- 흐름 ----------------
async function startCast() {
  setMode('busy');
  const p = 0.65;
  sfx.cast();
  await world.cast(p);
  sfx.splash();
  await wait(0.55);

  // 3D → 2D 전환: 찌로 카메라가 다가가며 물속으로 페이드
  const fade = $('fade');
  fade.className = 'dive';
  await tween(1.0, (k) => {
    world.zoom = k;
    fade.style.opacity = Math.max(0, (k - 0.5) / 0.5);
  });
  sfx.plop();
  const spot = world.fishingSpot;
  fishing.start({ spot: spot.id, spotName: spot.name, onEnd: onFishingEnd });
  show($('fish2d'), true);
  setMode('fishing');
  await tween(0.6, (k) => (fade.style.opacity = 1 - k));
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
  }).join('<br>');
  show($('result'), true);
  setTimeout(() => setMode('result'), 350);
}

async function backTo3D() {
  setMode('busy');
  show($('result'), false);
  const fade = $('fade');
  fade.className = 'surface';
  await tween(0.45, (k) => (fade.style.opacity = k));
  show($('fish2d'), false);
  world.endFishing();
  world.camInit = false;
  await tween(0.6, (k) => (fade.style.opacity = 1 - k));
  setMode('explore');
}

// ---------------- 2D 캔버스 마우스 좌표 ----------------
function mouse2D() {
  const r = $('fish2d').getBoundingClientRect();
  const s = Math.min(r.width / W2D, r.height / H2D);
  const ox = (r.width - W2D * s) / 2, oy = (r.height - H2D * s) / 2;
  const conv = (px, py) => ({ x: (px - r.left - ox) / s, y: (py - r.top - oy) / s });
  const m = conv(input.mouse.x, input.mouse.y);
  return { ...m, s, tap: input.tap && input.tapPos ? conv(input.tapPos.x, input.tapPos.y) : null };
}

// ---------------- 메인 루프 ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (input.wasPressed('KeyM')) { sfx.muted = !sfx.muted; toast(sfx.muted ? '🔇 소리 끔' : '🔊 소리 켬', '#fff', 1); }

  switch (mode) {
    case 'title':
      if (input.any) { sfx.init(); sfx.select(); show($('title'), false); updateHud(); setMode('explore'); }
      break;
    case 'explore': {
      const spot = world.nearSpot();
      show($('prompt'), !!spot);
      if (spot) $('prompt').innerHTML = input.isTouch ? `🔱 &nbsp;탭해서 ${spot.name}에서 작살 사냥` : `<b>E</b> &nbsp;${spot.name}에서 작살 사냥`;
      if (spot && input.wasPressed('KeyE')) {
        world.beginFishing(spot);
        startCast();
      } else if (input.wasPressed('KeyB', 'Tab')) openDex();
      break;
    }
    case 'dex':
      if (input.wasPressed('KeyB', 'Tab', 'Escape')) closeDex();
      break;
    case 'result':
      if (input.wasPressed('Space', 'Enter', 'Escape') || input.mouse.clicked || input.tap) { sfx.select(); backTo3D(); }
      break;
    case 'fishing':
      fishing.update(dt, input, mouse2D());
      break;
  }

  // 터치 버튼 표시용: 2D 낚시 단계와 액션 버튼 글자
  const phase = mode === 'fishing' ? fishing.phase : '';
  if (document.body.dataset.phase !== phase) {
    document.body.dataset.phase = phase;
    $('btnAction').textContent = ['aim', 'shot', 'intro'].includes(phase) ? '발사' : '계속';
  }

  const in2D = !$('fish2d').classList.contains('hidden');
  if (in2D) {
    if (mode !== 'fishing') fishing.update(dt, { isDown: () => false, wasPressed: () => false, mouse: { clicked: false, down: false, moved: false }, touch: null }, null);
    fishing.draw();
  } else {
    world.update(dt, input, mode);
    world.render();
  }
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
  show($('loading'), false);
  show($('start'), true);
  setMode('title');
}).catch((e) => {
  $('loading').textContent = '불러오기 실패: ' + e.message;
  console.error(e);
});
setMode('loading');
requestAnimationFrame(frame);
