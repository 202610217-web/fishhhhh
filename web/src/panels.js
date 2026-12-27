// 어항 창과 대장간 창 (HTML)
import { RARITY, MUTATIONS, FISH_BY_ID } from './fish.js';
import { TANKS, RODS, BAG_MAX } from './economy.js';
import { rateOf, byRate } from './save.js';

const $ = (id) => document.getElementById(id);
const won = (n) => Math.floor(n).toLocaleString('ko-KR');
let ctx = null, kind = '', shown = '';

const btn = (html, cls, fn) => { const b = document.createElement('button'); b.className = `pbtn ${cls}`; b.innerHTML = html; b.addEventListener('click', () => { b.blur(); fn(); }); return b; };
const h3 = (html) => { const e = document.createElement('h3'); e.innerHTML = html; return e; };
const poor = (cost) => { ctx.sfx.miss(); ctx.toast(`골드가 ${won(cost - ctx.save.data.coins + 1)} 모자라요`, '#ffb0b0', 1.1); };

/** 매 프레임: 골드 표시와 살 수 있는지만 갱신 */
export function renderPanel() {
  const { save } = ctx, s = `🪙 <b>${won(save.data.coins)}</b>` + (kind === 'tank' ? ` · 초당 <b>+${save.rate.toFixed(1)}</b> · 🐟 <b>${save.data.tank.length}/${save.cap}</b>` : '');
  if (s === shown) return;
  shown = s;
  $('panelStat').innerHTML = s;
  for (const b of $('panel').querySelectorAll('[data-cost]')) b.classList.toggle('off', save.data.coins < +b.dataset.cost);
}
function refresh(build) {
  const el = $('panel'), y = el.scrollTop;
  $('panelBtns').replaceChildren(); $('panelBody').replaceChildren();
  build();
  shown = ''; renderPanel();
  el.scrollTop = y;
}

// ---------- 어항 ----------
function fishCard(f, fn) {
  const sp = FISH_BY_ID[f.id], r = RARITY[sp.rarity], m = f.mut >= 0 ? MUTATIONS[f.mut] : null, e = document.createElement('button');
  e.className = 'fcard'; e.style.borderColor = m ? m.color : r.color;
  e.appendChild(ctx.fishCanvas(sp, 116, 58, true, f.mut));
  e.insertAdjacentHTML('beforeend', `<div class="n">${m ? `<span style="color:${m.color}">${m.name}</span> ` : ''}${sp.name}</div>
    <div class="s"><span style="color:${r.color}">${'★'.repeat(r.stars)}</span> ${f.cm.toFixed(1)}cm</div><div class="r">초당 +${rateOf(f).toFixed(2)}</div>`);
  e.addEventListener('click', fn);
  return e;
}
export function openTank(c) {
  ctx = c; kind = 'tank';
  $('panelTitle').textContent = '🐠 우리 집 어항'; $('panel').scrollTop = 0;
  const { save, sfx } = c;
  const build = () => {
    const d = save.data, next = TANKS[d.tankLv + 1], done = () => { c.onTank(); refresh(build); };
    $('panelBtns').append(btn('⭐ 좋은 순서로 채우기', 'green', () => { save.fillBest(); sfx.splash(); done(); }), ' ');
    if (next) {
      const b = btn(`⬆ 어항 업그레이드 (${save.cap} → ${next.cap}마리) 🪙 ${won(next.cost)}`, '', () => { if (!save.buyTank()) return poor(next.cost); sfx.success(); c.toast(`어항이 커졌어요! 최대 ${next.cap}마리`, '#9fe870', 1.4); done(); });
      b.dataset.cost = next.cost; $('panelBtns').append(b, ' ');
    } else $('panelBtns').append('최고 단계 어항! ');
    const grid = (list, empty, move) => {
      const g = document.createElement('div'); g.className = 'grid';
      for (const f of [...list].sort(byRate)) g.append(fishCard(f, () => move(f)));
      if (!list.length) g.innerHTML = `<div class="empty panel">${empty}</div>`;
      return g;
    };
    $('panelBody').append(
      h3(`어항 <small>누르면 가방으로 꺼내요</small>`),
      grid(d.tank, '어항이 비어 있어요. 아래 가방에서 물고기를 눌러 넣어 보세요!', (f) => { if (!save.toBag(f)) { sfx.miss(); return c.toast('가방이 가득 찼어요', '#ffb0b0', 1); } sfx.plop(); done(); }),
      h3(`🎒 가방 ${d.bag.length}/${BAG_MAX} <small>누르면 어항에 넣어요 · 가득 차면 적게 버는 물고기부터 놓아줘요</small>`),
      grid(d.bag, '가방이 비어 있어요. 부두나 해변에서 물고기를 잡아 오세요!', (f) => { if (!save.toTank(f)) { sfx.miss(); return c.toast('어항이 가득 찼어요!', '#ffb0b0', 1); } sfx.plop(); done(); }),
    );
  };
  refresh(build);
}

// ---------- 대장간 ----------
function rodIcon(color) {
  const cv = Object.assign(document.createElement('canvas'), { width: 24, height: 24 }), c = cv.getContext('2d');
  const dot = (x, y, w, h, k) => { c.fillStyle = k; c.fillRect(x, y, w, h); };
  for (let i = 0; i < 18; i++) { dot(2 + i, 20 - i, 3, 3, '#2a1608'); }
  for (let i = 0; i < 18; i++) { dot(3 + i, 21 - i, 1, 1, color); if (i < 6) dot(3 + i, 20 - i, 2, 2, '#e0b080'); }
  dot(8, 16, 4, 4, '#2a1608'); dot(9, 17, 2, 2, '#fff4dc');
  for (let y = 4; y < 14; y++) dot(21, y, 1, 1, '#fff4dc');
  dot(20, 14, 3, 2, '#e8322c'); dot(20, 16, 3, 1, '#ffffff');
  return cv;
}
export function openShop(c) {
  ctx = c; kind = 'smithy';
  $('panelTitle').textContent = '🔨 곰 대장간'; $('panel').scrollTop = 0;
  const { save, sfx } = c;
  const build = () => {
    const g = document.createElement('div'); g.className = 'grid rods';
    RODS.forEach((r, i) => {
      const e = document.createElement('div'), now = i === save.data.rod;
      e.className = 'rcard' + (now ? ' now' : '');
      e.append(rodIcon(r.color));
      e.insertAdjacentHTML('beforeend', `<div class="t"><b style="color:${i ? r.color : '#fff4dc'}">${r.name}</b><br>${r.desc}<br>감는 힘 ×${r.reel} · 행운 ×${r.luck}<br>희귀 물고기 ×${1 + r.rare} · 미끼 ${r.baits}개</div>`);
      if (now) e.insertAdjacentHTML('beforeend', '<div class="r" style="color:#9fe870">사용 중</div>');
      else if (i > save.data.rod) {
        const b = btn(`🪙 ${won(r.cost)}<br>구매`, '', () => { if (!save.buyRod(i)) return poor(r.cost); sfx.success(); sfx.zap(); c.toast(`${r.name} 획득!`, r.color, 1.6); c.onRod(); refresh(build); });
        b.dataset.cost = r.cost; e.append(b);
      }
      g.append(e);
    });
    $('panelBody').append(h3('어서 와! 좋은 낚싯대일수록 희귀한 물고기가 잘 물지. <small>사면 바로 바꿔 들어요</small>'), g);
  };
  refresh(build);
}
