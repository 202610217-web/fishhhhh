// WebAudio로 합성하는 간단한 효과음 (외부 파일 없음)
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; }
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
  get ok() { return this.ctx && !this.muted; }
  tone(freq, dur, type = 'sine', vol = 0.15, slide = 0, delay = 0) {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.linearRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, vol = 0.2, freq = 1000, delay = 0) {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime + delay;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(); s.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = c.createGain(); g.gain.value = vol;
    s.connect(f).connect(g).connect(c.destination);
    s.start(t);
  }
  splash() { this.noise(0.5, 0.35, 1400); this.tone(260, 0.25, 'sine', 0.08, -160); }
  plop() { this.noise(0.15, 0.15, 900); this.tone(500, 0.1, 'sine', 0.08, -300); }
  cast() { this.noise(0.35, 0.12, 2500); this.tone(900, 0.3, 'sine', 0.05, -600); }
  tick() { this.tone(1600, 0.04, 'square', 0.04); }
  nibble() { this.tone(420, 0.06, 'sine', 0.1, -100); }
  bite() { this.tone(880, 0.08, 'square', 0.1); this.tone(1320, 0.14, 'square', 0.1, 0, 0.09); }
  reel() { this.tone(2400 + Math.random() * 300, 0.02, 'square', 0.025); }
  snap() { this.noise(0.2, 0.4, 4000); this.tone(220, 0.35, 'sawtooth', 0.12, -160); }
  fail() { [392, 330, 262].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.12, 0, i * 0.13)); }
  success() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.14, 0, i * 0.09)); }
  boom() { this.noise(0.6, 0.5, 700); this.tone(110, 0.45, 'sawtooth', 0.14, -70); }
  dice(i = 0) { this.tone(700 + i * 180, 0.09, 'square', 0.08); this.noise(0.05, 0.15, 3000); }
  reveal() { [523, 784, 1046, 1568].forEach((f, i) => this.tone(f, 0.3, 'square', 0.08, 0, i * 0.07)); }
  miss() { this.tone(300, 0.2, 'triangle', 0.1, -150); }
  tier(i = 0) { const f = 520 * Math.pow(1.19, i); [0, 0.07, 0.14].forEach((d, k) => this.tone(f * [1, 1.25, 1.5][k], 0.16, 'square', 0.09, 0, d)); this.noise(0.12, 0.12, 2500); }
  zap() { this.noise(0.14, 0.2, 6000); this.tone(1500, 0.12, 'sawtooth', 0.05, -1200); }
  pop() { this.noise(0.25, 0.14, 1800); this.tone(900, 0.18, 'square', 0.03, -500); }
  coin() { this.tone(1320, 0.05, 'square', 0.035); this.tone(1760, 0.09, 'square', 0.035, 0, 0.05); }
  select() { this.tone(660, 0.06, 'triangle', 0.08); }
}
