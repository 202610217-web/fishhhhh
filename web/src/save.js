// 도감/기록 저장 (localStorage, 막혀 있으면 메모리에만)
const KEY = 'fishhhhh-save-v1';

export class Save {
  constructor() {
    try { this.data = JSON.parse(localStorage.getItem(KEY)); } catch { this.data = null; }
    if (!this.data || !this.data.fish) this.data = { fish: {}, total: 0 };
    this.data.coins ||= 0;
  }
  record(id, cm, mut = -1, coins = 0) {
    const f = (this.data.fish[id] ||= { count: 0, best: 0 });
    f.mut = Math.max(f.mut ?? -1, mut);
    this.data.coins += coins;
    const isNew = f.count === 0;
    const isBest = !isNew && cm > f.best;
    f.count++;
    if (cm > f.best) f.best = cm;
    this.data.total++;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {}
    return { isNew, isBest };
  }
  get(id) { return this.data.fish[id]; }
  get total() { return this.data.total; }
  get coins() { return this.data.coins; }
  get species() { return Object.keys(this.data.fish).length; }
}
