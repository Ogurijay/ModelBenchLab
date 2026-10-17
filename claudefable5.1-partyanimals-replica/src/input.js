// 键鼠输入 → 意图(intent)。沿用原作 PC 默认键位:左键拳 / 按住抓,右键踢,中键头槌蓄力,Shift 疾跑,空格跳 / 攀爬。
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.edges = new Set();       // 本帧新按下的键
    this.mouse = { dx: 0, dy: 0, wheel: 0, down: [false, false, false], clicks: [0, 0, 0], ups: [0, 0, 0] };
    this.locked = false;
    this.sens = 1;
    this.enabled = true;
    this.hoverX = 0.5;            // 未锁定时鼠标在画面中的横向位置(用于边缘转镜头)
    this.prevKeys = new Set();

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (['Space', 'Tab', 'ShiftLeft', 'ShiftRight'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
      this.edges.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = [false, false, false]; });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.button >= 0 && e.button < 3) { this.mouse.down[e.button] = true; this.mouse.clicks[e.button]++; }
      if (!this.locked && e.button === 0 && this.wantLock) {
        canvas.requestPointerLock?.();
      }
    });
    addEventListener('pointerup', (e) => {
      if (e.button >= 0 && e.button < 3) { this.mouse.down[e.button] = false; this.mouse.ups[e.button]++; }
    });
    addEventListener('mousemove', (e) => {
      if (this.locked) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; }
      else {
        const r = canvas.getBoundingClientRect();
        this.hoverX = (e.clientX - r.left) / Math.max(1, r.width);
        if (e.buttons === 0 && this.enabled) { this.mouse.dx += e.movementX * 0.6; this.mouse.dy += e.movementY * 0.6; }
      }
    });
    canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    this.wantLock = true;
  }

  down(code) { return this.keys.has(code); }
  pressed(code) { return this.edges.has(code); }

  // 读取并清零本帧意图
  poll() {
    const k = (c) => this.keys.has(c);
    const p = (c) => this.edges.has(c);
    const mx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const mz = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    const m = this.mouse;
    const intent = {
      moveX: mx, moveZ: mz,
      sprint: k('ShiftLeft') || k('ShiftRight'),
      jump: p('Space'),
      jumpHeld: k('Space'),
      punch: m.clicks[0] > 0 || p('KeyJ'),
      grab: m.down[0] || k('KeyI'),
      kick: m.clicks[2] > 0 || p('KeyK'),
      headbutt: m.down[1] || k('KeyL'),
      drop: p('KeyF'),
      taunt: p('KeyT'),
      struggle: m.clicks[0] + m.clicks[2] + m.clicks[1] + (p('KeyJ') || p('KeyK') || p('KeyL') || p('KeyI') || p('Space') ? 1 : 0),
      lookX: m.dx * 0.0022 * this.sens + ((k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0)) * 0.045,
      lookY: m.dy * 0.0018 * this.sens,
      zoom: m.wheel,
      pause: p('Escape'),
      scoreboard: k('Tab'),
      spectateNext: m.clicks[0] > 0 || p('Space'),
      any: m.clicks[0] + m.clicks[1] + m.clicks[2] > 0 || this.edges.size > 0,
    };
    // 鼠标未锁定且不按住任何键时,光标贴近画面左右边缘也会转镜头
    if (!this.locked && this.enabled) {
      if (this.hoverX < 0.04) intent.lookX -= 0.03;
      else if (this.hoverX > 0.96) intent.lookX += 0.03;
    }
    m.dx = m.dy = m.wheel = 0;
    m.clicks = [0, 0, 0]; m.ups = [0, 0, 0];
    this.edges.clear();
    return intent;
  }

  unlock() { if (this.locked) document.exitPointerLock?.(); }
}
