// 키보드/마우스/터치 입력. 매 프레임 endFrame()으로 '이번 프레임에 눌림' 상태를 비운다.
// 터치: 왼쪽 가상 조이스틱(#stick), data-key 버튼(누르는 동안 해당 키가 눌린 것으로 처리),
//       그 밖의 화면 드래그(시점/찌 이동), 짧은 탭(tap)
const BLOCK = ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.any = false;
    this.tap = false;
    this.isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    this.mouse = { down: false, clicked: false, dx: 0, dy: 0, wheel: 0, x: 0, y: 0, moved: false };
    this.touch = { dx: 0, dy: 0 };          // 화면 드래그 이동량 (이번 프레임)
    this.stick = { x: 0, y: 0 };            // 조이스틱 -1~1
    this.drag = null;                        // 진행 중인 드래그 { id, x, y, start, moved }
    this.onTouchDetected = null;

    addEventListener('keydown', (e) => {
      if (BLOCK.includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      this.any = true;
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.mouse.down = false; this.stick.x = this.stick.y = 0; });

    addEventListener('pointerdown', (e) => {
      this.any = true;
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        this.markTouch();
        if (e.target.closest && e.target.closest('[data-key], #stick, .scroll')) return;
        if (!this.drag) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() };
        return;
      }
      if (e.button !== 0) return;
      if (e.target.closest && e.target.closest('[data-key]')) return;
      this.mouse.down = true; this.mouse.clicked = true;
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    });
    addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (d && e.pointerId === d.id) {
        this.touch.dx += e.clientX - d.x; this.touch.dy += e.clientY - d.y;
        d.x = e.clientX; d.y = e.clientY;
        return;
      }
      if (e.pointerType !== 'mouse') return;
      if (this.mouse.down) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; }
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true;
    });
    const endDrag = (e) => {
      const d = this.drag;
      if (d && e.pointerId === d.id) {
        if (e.type === 'pointerup' && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 12 && performance.now() - d.t < 350) { this.tap = true; this.tapPos = { x: e.clientX, y: e.clientY }; }
        this.drag = null;
      }
      if (e.pointerType === 'mouse') this.mouse.down = false;
    };
    addEventListener('pointerup', endDrag);
    addEventListener('pointercancel', endDrag);
    addEventListener('wheel', (e) => (this.mouse.wheel += e.deltaY), { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
    // iOS 핀치 확대/더블탭 확대 막기
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
  }

  markTouch() {
    if (this.isTouch) return;
    this.isTouch = true;
    if (this.onTouchDetected) this.onTouchDetected();
  }

  /** 화면의 data-key 버튼과 조이스틱을 연결한다 */
  bindTouchUI(root) {
    for (const el of root.querySelectorAll('[data-key]')) {
      const key = el.dataset.key;
      const release = () => { this.down.delete(key); el.classList.remove('on'); };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        this.down.add(key); this.pressed.add(key); this.any = true;
        el.classList.add('on');
      });
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
    }
    const stick = root.querySelector('#stick');
    if (!stick) return;
    const knob = stick.querySelector('.knob');
    let id = null;
    const move = (e) => {
      const r = stick.getBoundingClientRect();
      const R = r.width / 2;
      let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      this.stick.x = x; this.stick.y = y;
      knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
    };
    const end = () => { id = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      stick.setPointerCapture(id);
      move(e);
    });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    stick.addEventListener('pointerup', end);
    stick.addEventListener('pointercancel', end);
    stick.addEventListener('lostpointercapture', end);
  }

  isDown(...codes) { return codes.some((c) => this.down.has(c)); }
  wasPressed(...codes) { return codes.some((c) => this.pressed.has(c)); }
  endFrame() {
    this.pressed.clear();
    this.any = false;
    this.tap = false;
    this.touch.dx = 0; this.touch.dy = 0;
    const m = this.mouse;
    m.clicked = false; m.dx = 0; m.dy = 0; m.wheel = 0; m.moved = false;
  }
}
