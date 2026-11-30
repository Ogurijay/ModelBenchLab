import { decodeText } from './textFx.js';

const CIRCUMFERENCE = 2 * Math.PI * 42; // r=42 -> 263.89

export class PreloaderController {
  constructor({ onCharge, onEnter }) {
    this.onCharge = onCharge;
    this.onEnter = onEnter;

    this.el = document.getElementById('preloader');
    this.btn = document.getElementById('enter-btn');
    this.label = document.getElementById('enter-label');
    this.sub = document.getElementById('enter-sub');
    this.loadStatus = document.getElementById('load-status');
    this.loadPercent = document.getElementById('load-percent');
    this.ring = document.getElementById('hold-progress-circle');

    this.ready = false;
    this.entered = false;
    this.holding = false;
    this.charge = 0;
    this.lastTime = performance.now();

    this._bindEvents();
    this._tick();
  }

  setProgress(p) {
    const pct = Math.round(Math.max(0, Math.min(1, p)) * 100);
    if (this.loadPercent) this.loadPercent.textContent = `${String(pct).padStart(2, '0')}%`;
    if (!this.ready && this.label) {
      this.label.textContent = `INITIALIZING ATELIER ${String(pct).padStart(2, '0')}%`;
    }
  }

  markReady() {
    if (this.ready) return;
    this.ready = true;
    this.btn.disabled = false;
    this.loadStatus.textContent = 'ATELIER READY · 28,000-POINT LIDAR & PBR LOADED';
    this.loadPercent.textContent = '100%';
    decodeText(this.label, 'HOLD TO ENTER THE ATELIER', 520);
  }

  _bindEvents() {
    const startHold = (e) => {
      if (!this.ready || this.entered) return;
      e.preventDefault();
      this.holding = true;
      this.btn.classList.add('is-holding');
    };

    const endHold = () => {
      if (!this.holding) return;
      this.holding = false;
      this.btn.classList.remove('is-holding');
    };

    this.btn.addEventListener('pointerdown', startHold);
    window.addEventListener('pointerup', endHold);
    window.addEventListener('pointercancel', endHold);

    // Quick double-click or Enter key accessibility shortcut
    this.btn.addEventListener('dblclick', () => {
      if (this.ready && !this.entered) this._completeEntry();
    });

    window.addEventListener('keydown', (e) => {
      if (this.entered || !this.ready) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this._completeEntry();
      }
    });
  }

  _completeEntry() {
    if (this.entered) return;
    this.entered = true;
    this.holding = false;
    this.charge = 1;
    if (this.ring) this.ring.style.strokeDashoffset = '0';
    if (this.onCharge) this.onCharge(1);

    this.el.classList.add('is-exiting');
    if (this.onEnter) this.onEnter();
  }

  _tick = () => {
    if (this.entered) return;
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (this.holding && this.ready) {
      // 1.65s cinematic charge so user watches 0%->50% core canopy/pool wireframe -> 95% radial columns & LiDAR tree
      this.charge = Math.min(1, this.charge + dt / 1.65);
      if (this.charge >= 1) {
        this._completeEntry();
        return;
      }
    } else if (this.charge > 0) {
      this.charge = Math.max(0, this.charge - dt * 1.85);
    }

    if (this.ring) {
      this.ring.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - this.charge));
    }
    if (this.onCharge) {
      this.onCharge(this.charge);
    }

    requestAnimationFrame(this._tick);
  };
}
