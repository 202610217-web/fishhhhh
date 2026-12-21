// 게임 상태 머신: title → explore(3D) → aim → (전환) → fishing(2D) → result → (전환) → explore
import { World3D } from './world3d.js';
import { Fishing2D, W as W2D, H as H2D } from './fishing2d.js';
import { FISH, RARITY, drawFish, depthLabel } from './fish.js';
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

let mode = 'loading'; // loading | title | explore | aim | busy | fishing | result | dex
let prevMode = 'explore';
const aim = { t: 0, power: 0 };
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
  $('hud').innerHTML = `🐟 낚은 물고기 <b>${save.total}</b>마리 &nbsp;·&nbsp; 📖 도감 <b>${save.species}</b> / ${FISH.length}`;
}

const TOUCH_HINTS = {
  explore: '왼쪽 <b>조이스틱</b> 이동 (끝까지 밀면 달리기) · 화면 <b>드래그</b> 시점 · 노란 표시 근처에서 <b>🎣</b>',
  aim: '<b>던지기</b> 버튼 또는 화면 탭 (노란 구간이면 희귀 어종 확률 ↑)',
};
const HINTS = {
  explore: '<b>WASD</b> 이동 · <b>Shift</b> 달리기 · <b>드래그 / ←→</b> 시점 · <b>휠</b> 줌 · <b>E</b> 낚시 · <b>B</b> 도감 · <b>M</b> 소리',
  aim: '<b>Space</b> 던지기 (노란 구간이면 희귀 어종 확률 ↑) · <b>Esc</b> 취소',
};
function setMode(m) {
  mode = m;
  const hints = input.isTouch ? TOUCH_HINTS : HINTS;
  show($('hint'), !!hints[m]);
  if (hints[m]) $('hint').innerHTML = hints[m];
  document.body.dataset.mode = m;
  show($('hud'), ['explore', 'aim', 'dex'].includes(m));
  show($('aim'), m === 'aim');
  if (m !== 'explore') show($('prompt'), false);
}

function fishCanvas(sp, w, h, caught) {
  // 1/3 크기로 그린 뒤 CSS에서 계단식 확대 → 도트 물고기
  const cv = document.createElement('canvas');
  cv.width = Math.round(w / 3); cv.height = Math.round(h / 3);
  cv.style.width = `${w}px`;
  const c = cv.getContext('2d');
  c.scale(1 / 3, 1 / 3);
  drawFish(c, sp, w / 2, h / 2, w * 0.78, 1, 0.3, caught ? {} : { silhouette: true, silColor: '#1b3a55' });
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
    card.appendChild(fishCanvas(sp, 200, 100, !!rec));
    card.insertAdjacentHTML('beforeend', `
      <div class="name">${rec ? sp.name : '???'}</div>
      <div class="rar" style="color:${r.color}">${'★'.repeat(r.stars)} ${r.name}</div>
      <div class="info">수심: ${depthLabel(sp)} · 장소: ${sp.spots.map((s) => SPOT_NAMES[s]).join(', ')}</div>
      <div class="info">${rec ? `잡은 수 ${rec.count} · 최고 ${rec.best.toFixed(1)}cm` : '아직 잡지 못했어요'}</div>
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
  const p = aim.power;
  let bonus = 0;
  if (p >= 0.8 && p <= 0.88) { bonus = 2; toast('PERFECT!', '#ffd23f'); }
  else if (p >= 0.7 && p <= 0.94) { bonus = 1; toast('GREAT!', '#7dff9a'); }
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
  fishing.start({ spot: spot.id, spotName: spot.name, power: p, bonus, onEnd: onFishingEnd });
  show($('fish2d'), true);
  setMode('fishing');
  await tween(0.6, (k) => (fade.style.opacity = 1 - k));
}

function onFishingEnd(res) {
  setMode('busy');
  if (res.ok) {
    const rec = save.record(res.sp.id, res.cm);
    updateHud();
    showResult(res, rec);
  } else backTo3D();
}

function showResult(res, rec) {
  const sp = res.sp, r = RARITY[sp.rarity];
  const box = $('resultFish');
  box.innerHTML = '';
  box.appendChild(fishCanvas(sp, 420, 200, true));
  $('resultName').textContent = sp.name;
  $('resultRar').innerHTML = `<span style="color:${r.color}">${'★'.repeat(r.stars)} ${r.name}</span>`;
  $('resultSize').textContent = `${res.cm.toFixed(1)} cm`;
  $('resultBadge').innerHTML = rec.isNew ? '<span class="badge new">도감 등록 NEW!</span>' : rec.isBest ? '<span class="badge best">최고 기록!</span>' : '';
  $('resultDesc').textContent = sp.desc;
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
  return { x: (input.mouse.x - r.left - ox) / s, y: (input.mouse.y - r.top - oy) / s, s };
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
      if (spot) $('prompt').innerHTML = input.isTouch ? `🎣 &nbsp;탭해서 ${spot.name}에서 낚시하기` : `<b>E</b> &nbsp;${spot.name}에서 낚시하기`;
      if (spot && input.wasPressed('KeyE')) {
        world.beginFishing(spot);
        aim.t = 0;
        setMode('aim');
      } else if (input.wasPressed('KeyB', 'Tab')) openDex();
      break;
    }
    case 'aim': {
      aim.t += dt;
      aim.power = 0.5 - 0.5 * Math.cos(aim.t * 2.6);
      $('aimFill').style.width = `${aim.power * 100}%`;
      if (input.wasPressed('Space') || input.mouse.clicked || input.tap) startCast();
      else if (input.wasPressed('Escape')) { world.endFishing(); setMode('explore'); }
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
    $('btnAction').textContent = mode === 'aim' ? '던지기' : phase === 'fight' ? '감기' : '챔질';
  }
  if (mode === 'aim' && $('btnAction').textContent !== '던지기') $('btnAction').textContent = '던지기';

  const in2D = !$('fish2d').classList.contains('hidden');
  if (in2D) {
    if (mode !== 'fishing') fishing.update(dt, { isDown: () => false, wasPressed: () => false, mouse: { clicked: false, down: false, moved: false } }, null);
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
window.__fish = { world, fishing, input, save, FISH, get mode() { return mode; } };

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
