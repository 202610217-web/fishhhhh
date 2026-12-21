// 키보드/마우스 입력. 매 프레임 endFrame()으로 '이번 프레임에 눌림' 상태를 비운다.
const BLOCK = ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.any = false;
    this.mouse = { down: false, clicked: false, dx: 0, dy: 0, wheel: 0, x: 0, y: 0, moved: false };
    addEventListener('keydown', (e) => {
      if (BLOCK.includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      this.any = true;
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.mouse.down = false; });
    addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.mouse.down = true; this.mouse.clicked = true; this.any = true;
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    });
    addEventListener('pointerup', () => (this.mouse.down = false));
    addEventListener('pointermove', (e) => {
      if (this.mouse.down) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; }
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true;
    });
    addEventListener('wheel', (e) => (this.mouse.wheel += e.deltaY), { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
  }
  isDown(...codes) { return codes.some((c) => this.down.has(c)); }
  wasPressed(...codes) { return codes.some((c) => this.pressed.has(c)); }
  endFrame() {
    this.pressed.clear();
    this.any = false;
    const m = this.mouse;
    m.clicked = false; m.dx = 0; m.dy = 0; m.wheel = 0; m.moved = false;
  }
}
