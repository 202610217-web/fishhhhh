// 화면 위 도트 이펙트: 불꽃, 충격파, 색종이, 별, 동전, 번개, 집중선, 빛살. 좌표는 1920x1080 가상 화면.
const P = 6; // 이펙트 도트 크기
const VW = 1920, VH = 1080;
const snap = (v) => Math.round(v / P) * P;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const RAINBOW = ['#ff5f5f', '#ff9f3f', '#ffd23f', '#9fe870', '#5fd3ff', '#b48cff', '#ff7fd8'];
const MAX = 620;

export class Fx {
  constructor() { this.clear(); }
  clear() { this.ps = []; this.rings = []; this.bolts = []; this.flashA = 0; this.flashC = '255,248,220'; this.lines = 0; this.later = []; this.onCoin = null; }
  add(p) { if (this.ps.length < MAX) this.ps.push({ t: 0, g: 0, drag: 0, size: 2, kind: 'sq', ...p }); }
  after(sec, fn) { this.later.push({ t: sec, fn }); }
  flash(a, c = '255,248,220') { this.flashA = Math.max(this.flashA, a); this.flashC = c; }

  burst(x, y, n, colors, speed = 700, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), v = speed * rand(0.25, 1);
      this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 700, drag: 1.6, life: rand(0.5, 1.2), size: pick([1, 2, 2, 3]), color: pick(colors), ...o });
    }
  }
  /** 불꽃놀이 한 발: 가지런한 고리 + 잔불 */
  firework(x, y, colors, r = 620) {
    const n = 22, c1 = pick(colors), c2 = pick(colors);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      for (const [k, c] of [[1, c1], [0.55, c2]]) this.add({ x, y, vx: Math.cos(a) * r * k, vy: Math.sin(a) * r * k, g: 260, drag: 2.2, life: rand(0.7, 1.1), size: k === 1 ? 2 : 3, color: c, trail: true });
    }
    this.ring(x, y, '#ffffff', 170, 0.35);
  }
  ring(x, y, color, max = 500, dur = 0.5, w = 4) { this.rings.push({ x, y, color, max, dur, w, t: 0 }); }
  stars(x, y, n, colors, r = 300) {
    for (let i = 0; i < n; i++) this.add({ kind: 'star', x: x + rand(-r, r), y: y + rand(-r, r) * 0.6, vx: 0, vy: -20, life: rand(0.4, 0.9), size: pick([2, 3, 4]), color: pick(colors) });
  }
  confetti(n, colors = RAINBOW) {
    for (let i = 0; i < n; i++) this.add({ kind: 'confetti', x: rand(0, VW), y: rand(-500, -20), vx: rand(-60, 60), vy: rand(220, 420), life: 4.5, size: pick([2, 3]), color: pick(colors), ph: rand(0, 7) });
  }
  cannon(side, n, colors = RAINBOW) {
    for (let i = 0; i < n; i++) this.add({ kind: 'confetti', x: side < 0 ? -10 : VW + 10, y: VH * 0.9, vx: -side * rand(400, 1500), vy: -rand(700, 1700), g: 1400, drag: 0.9, life: 3, size: pick([2, 3]), color: pick(colors), ph: rand(0, 7) });
  }
  /** 바깥에서 빨려 들어오는 기운 */
  suck(x, y, n, colors, r = 760) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), d = r * rand(0.6, 1), life = rand(0.35, 0.6);
      this.add({ kind: 'suck', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.7, tx: x, ty: y, life, size: pick([1, 2, 3]), color: pick(colors), vx: 0, vy: 0 });
    }
  }
  coins(n, x, y, tx, ty) {
    for (let i = 0; i < n; i++) this.add({ kind: 'coin', x, y, vx: rand(-520, 520), vy: rand(-900, -300), g: 1500, life: 1.05 + i * 0.035, tx, ty, size: 5, color: '#ffd23f', ph: rand(0, 7) });
  }
  bolt(x0, y0, x1, y1, color) {
    const pts = [[x0, y0]], n = 11;
    for (let i = 1; i < n; i++) { const k = i / n; pts.push([x0 + (x1 - x0) * k + rand(-60, 60), y0 + (y1 - y0) * k + rand(-20, 20)]); }
    pts.push([x1, y1]);
    this.bolts.push({ pts, color, t: 0, dur: 0.24 });
  }

  update(dt) {
    this.flashA = Math.max(0, this.flashA - dt * 2.6);
    this.lines = Math.max(0, this.lines - dt * 1.8);
    for (let i = this.later.length - 1; i >= 0; i--) if ((this.later[i].t -= dt) <= 0) { const [l] = this.later.splice(i, 1); l.fn(); }
    for (let i = this.ps.length - 1; i >= 0; i--) {
      const p = this.ps[i];
      p.t += dt;
      if (p.t >= p.life) { if (p.kind === 'coin' && this.onCoin) this.onCoin(); this.ps.splice(i, 1); continue; }
      if (p.kind === 'suck') { const k = Math.min(1, (dt / Math.max(0.02, p.life - p.t)) * 1.3); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; continue; }
      if (p.kind === 'coin' && p.t > p.life - 0.45) { const k = Math.min(1, dt / Math.max(0.02, p.life - p.t)); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; continue; }
      p.vy += p.g * dt;
      const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'confetti') p.x += Math.sin(p.t * 5 + p.ph) * 60 * dt;
    }
    for (const L of [this.rings, this.bolts]) for (let i = L.length - 1; i >= 0; i--) if ((L[i].t += dt) >= L[i].dur) L.splice(i, 1);
  }

  /** 가운데에서 퍼지는 빛살 (두 가지 색 번갈아) */
  rays(c, x, y, t, color, alpha, n = 14, r = 1500) {
    c.save();
    c.translate(x, y); c.rotate(t);
    c.globalAlpha = alpha; c.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, w = (Math.PI / n) * (i & 1 ? 0.35 : 0.62);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a - w) * r, Math.sin(a - w) * r); c.lineTo(Math.cos(a + w) * r, Math.sin(a + w) * r); c.fill();
    }
    c.restore();
  }
  /** 만화 집중선 */
  speedLines(c, x, y, a, color = '#ffffff') {
    if (a <= 0) return;
    c.save(); c.fillStyle = color; c.globalAlpha = Math.min(1, a) * 0.75;
    for (let i = 0; i < 46; i++) {
      const an = rand(0, Math.PI * 2), r0 = rand(430, 640), r1 = 1500, w = rand(0.006, 0.02), cs = Math.cos, sn = Math.sin;
      c.beginPath(); c.moveTo(x + cs(an) * r0 * 1.25, y + sn(an) * r0 * 0.8); c.lineTo(x + cs(an - w) * r1, y + sn(an - w) * r1); c.lineTo(x + cs(an + w) * r1, y + sn(an + w) * r1); c.fill();
    }
    c.restore();
  }
  /** 화면 가장자리 도트 빛 */
  edge(c, color, a) {
    if (a <= 0) return;
    c.save(); c.fillStyle = color;
    for (let i = 0; i < 6; i++) {
      c.globalAlpha = a * (1 - i / 6) * 0.5; const k = i * 18;
      c.fillRect(-400, -200 + k, VW + 800, 18 + 200 * (i === 0)); c.fillRect(-400, VH - k - 18, VW + 800, 18);
      c.fillRect(k, 0, 18, VH); c.fillRect(VW - k - 18, 0, 18, VH);
    }
    c.restore();
  }

  draw(c) {
    for (const r of this.rings) {
      const k = r.t / r.dur, R = r.max * (1 - (1 - k) ** 3), n = Math.max(12, Math.round((R * 6.28) / (P * 2.4)));
      c.fillStyle = r.color; c.globalAlpha = 1 - k;
      const w = Math.max(1, Math.round(r.w * (1 - k))) * P;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; c.fillRect(snap(r.x + Math.cos(a) * R - w / 2), snap(r.y + Math.sin(a) * R - w / 2), w, w); }
    }
    for (const b of this.bolts) {
      c.globalAlpha = 1 - b.t / b.dur;
      for (const [w, col] of [[P * 4, b.color], [P * 1.5, '#ffffff']]) {
        c.strokeStyle = col; c.lineWidth = w; c.lineJoin = 'miter';
        c.beginPath(); b.pts.forEach(([x, y], i) => (i ? c.lineTo(snap(x), snap(y)) : c.moveTo(snap(x), snap(y)))); c.stroke();
      }
    }
    for (const p of this.ps) {
      const k = p.t / p.life, x = snap(p.x), y = snap(p.y);
      c.globalAlpha = k > 0.75 && p.kind !== 'coin' ? 0.55 : 1;
      c.fillStyle = p.color;
      if (p.kind === 'star') {
        const L = Math.round(p.size * Math.sin(Math.min(1, k) * Math.PI)) * P;
        c.fillRect(x - L, y, L * 2 + P, P); c.fillRect(x, y - L, P, L * 2 + P);
        c.fillStyle = '#ffffff'; c.fillRect(x, y, P, P);
      } else if (p.kind === 'confetti') {
        const f = Math.abs(Math.sin(p.t * 8 + p.ph)); c.fillRect(x, y, p.size * P, Math.max(1, Math.round(p.size * f)) * P);
      } else if (p.kind === 'coin') {
        const w = Math.max(1, Math.round(p.size * Math.abs(Math.cos(p.t * 9 + p.ph)))) * P, h = p.size * P;
        c.fillStyle = '#8a5a14'; c.fillRect(x - w / 2 - P, y - h / 2 - P, w + 2 * P, h + 2 * P);
        c.fillStyle = '#ffd23f'; c.fillRect(x - w / 2, y - h / 2, w, h);
        c.fillStyle = '#fff6b0'; c.fillRect(x - w / 2, y - h / 2, P, h - P);
      } else {
        const s = Math.max(1, Math.round(p.size * (1 - k * 0.6))) * P;
        c.fillRect(x, y, s, s);
        if (p.trail) { c.globalAlpha *= 0.4; c.fillRect(snap(p.x - p.vx * 0.04), snap(p.y - p.vy * 0.04), P, P); }
      }
    }
    c.globalAlpha = 1;
    if (this.flashA > 0) { c.fillStyle = `rgba(${this.flashC},${Math.min(1, this.flashA)})`; c.fillRect(-600, -600, VW + 1200, VH + 1200); }
  }
}
