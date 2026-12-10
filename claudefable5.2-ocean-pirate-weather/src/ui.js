// 界面：天气预设 / 滑块 / 开关、HUD 读数、罗盘、快捷键
import { PRESETS, Weather } from './weather/weather.js';

const $ = (s) => document.querySelector(s);
const pct = (v) => Math.round(v * 100) + '%';
const CARD = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
const hhmm = (h) => { const m = Math.round(h * 60) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

const SLIDERS = {
  'sl-atmo': [
    { key: 'time', label: '时刻', min: 0, max: 24, step: 0.05, fmt: hhmm },
    { key: 'cover', label: '云量', min: 0, max: 1, step: 0.01, fmt: pct },
    { key: 'rain', label: '降雨', min: 0, max: 1, step: 0.01, fmt: pct },
    { key: 'fog', label: '雾', min: 0, max: 1, step: 0.01, fmt: pct },
    { key: 'lightning', label: '雷电', min: 0, max: 1, step: 0.01, fmt: pct },
  ],
  'sl-sea': [
    { key: 'wind', label: '风速', min: 0, max: 32, step: 0.1, fmt: (v) => v.toFixed(1) + ' m/s' },
    { key: 'windDir', label: '来风', min: 0, max: 360, step: 1, fmt: (v) => CARD[Math.round(v / 45) % 8] + ' ' + Math.round(v) + '°' },
    { key: 'swell', label: '涌浪', min: 0, max: 4, step: 0.05, fmt: (v) => v.toFixed(2) + ' m' },
    { key: 'waveScale', label: '浪高', min: 0.3, max: 2, step: 0.01, fmt: (v) => '×' + v.toFixed(2) },
    { key: 'chop', label: '尖锐度', min: 0, max: 1.6, step: 0.01, fmt: (v) => v.toFixed(2) },
  ],
  'sl-pace': [
    { key: 'transition', own: true, label: '过渡', min: 2, max: 40, step: 0.5, fmt: (v) => v.toFixed(0) + ' s' },
    { key: 'timeSpeed', own: true, label: '时间流', min: 0, max: 0.6, step: 0.01, fmt: (v) => (v < 0.005 ? '静止' : v.toFixed(2) + ' h/s') },
  ],
};

export class UI {
  constructor(app) {
    this.app = app;
    const w = app.weather;
    this.sliders = [];
    this.t = 0;
    this.frames = 0; this.fpsT = 0;

    // 预设
    const box = $('#presets');
    this.presetBtns = {};
    for (const [id, p] of Object.entries(PRESETS)) {
      const b = document.createElement('button');
      b.innerHTML = `<span class="ico" aria-hidden="true">${p.icon}</span><span class="nm">${p.name}</span>`;
      b.setAttribute('aria-label', `天气预设：${p.name}`);
      b.onclick = () => { w.setPreset(id); this.toast(`天气转向 · ${p.name}`); };
      box.appendChild(b);
      this.presetBtns[id] = b;
    }
    w.onPreset = (id) => this.markPreset(id);
    this.markPreset(w.preset);

    // 滑块
    for (const [host, defs] of Object.entries(SLIDERS)) {
      const el = $('#' + host);
      for (const d of defs) {
        const row = document.createElement('div');
        row.className = 'sl';
        row.innerHTML = `<label>${d.label}</label><input type="range" min="${d.min}" max="${d.max}" step="${d.step}" aria-label="${d.label}"><output></output>`;
        const input = row.querySelector('input'), out = row.querySelector('output');
        const paint = (v) => { out.textContent = d.fmt(v); input.style.setProperty('--p', ((v - d.min) / (d.max - d.min)) * 100 + '%'); };
        input.addEventListener('input', () => {
          const v = parseFloat(input.value);
          if (d.own) w[d.key] = v; else w.set(d.key, v);
          paint(v);
        });
        el.appendChild(row);
        this.sliders.push({ d, input, paint });
      }
    }
    this.syncSliders(true);

    // 开关
    $('#t-auto').onchange = (e) => { w.auto = e.target.checked; this.toast(w.auto ? '天气自动演变 · 开' : '天气自动演变 · 关'); };
    $('#t-sail').onchange = (e) => { app.ship.mode = e.target.checked ? 'sail' : 'anchor'; this.toast(e.target.checked ? '扬帆启航' : '收帆漂泊'); };
    $('#t-sound').onchange = (e) => { if (e.target.checked) app.sound.start(); else app.sound.stop(); };
    $('#quality').onclick = (e) => {
      const q = e.target.dataset.q; if (!q) return;
      for (const b of $('#quality').children) b.classList.toggle('on', b === e.target);
      app.setQuality(q);
    };
    $('#btn-collapse').onclick = () => $('#panel').classList.toggle('collapsed');
    $('#cams').onclick = (e) => { const c = e.target.closest('button')?.dataset.cam; if (c) this.setCam(c); };
    $('#btn-drop').onclick = () => app.drop();
    $('#btn-fire').onclick = () => app.fire();
    $('#btn-bolt').onclick = () => app.bolt();
    $('#btn-cine').onclick = () => this.toggleCine();

    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
      const k = e.key.toLowerCase();
      if (k >= '1' && k <= '4') this.setCam(['orbit', 'deck', 'mast', 'skim'][+k - 1]);
      else if (k === ' ') { e.preventDefault(); app.drop(); }
      else if (k === 'f') app.fire();
      else if (k === 'l') app.bolt();
      else if (k === 'c') this.toggleCine();
      else if (k === 'h') document.body.classList.toggle('hide-ui');
    });

    const ticks = $('#compass .cp-ticks');
    for (let i = 0; i < 24; i++) {
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      l.setAttribute('y1', -44); l.setAttribute('y2', i % 6 === 0 ? -37 : -40.5);
      l.setAttribute('transform', `rotate(${i * 15})`);
      ticks.appendChild(l);
    }
  }

  setCam(mode) {
    this.app.setCam(mode);
    for (const b of $('#cams').children) b.classList.toggle('on', b.dataset.cam === mode);
  }
  toggleCine() {
    const on = this.app.toggleCine();
    $('#btn-cine').classList.toggle('on', on);
  }
  markPreset(id) {
    for (const [k, b] of Object.entries(this.presetBtns)) b.classList.toggle('on', k === id);
    this.syncSliders(true);
  }
  syncSliders(force = false) {
    const w = this.app.weather;
    for (const s of this.sliders) {
      if (!force && document.activeElement === s.input) continue;
      const v = s.d.own ? w[s.d.key] : w.tgt[s.d.key];
      if (Math.abs(parseFloat(s.input.value) - v) > 1e-6 || force) { s.input.value = v; s.paint(v); }
    }
  }
  toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(this._tt);
    this._tt = setTimeout(() => t.classList.remove('show'), 2200);
  }

  update(dt, realDt) {
    this.frames++; this.fpsT += realDt;
    if (this.fpsT >= 0.5) { $('#s-fps').textContent = Math.round(this.frames / this.fpsT); this.frames = 0; this.fpsT = 0; }
    this.t += realDt;
    if (this.t < 0.2) return;
    this.t = 0;
    const { weather: w, ship, bank } = this.app, c = w.cur, d = w.d;
    $('#s-weather').textContent = (w.preset ? PRESETS[w.preset].name : '自定义') + (w.auto ? ' · 自动' : '');
    $('#s-wind').textContent = `${d.beaufort} 级 ${d.beaufortName} · ${c.wind.toFixed(1)} m/s`;
    $('#s-sea').textContent = `${Weather.seaName(bank.hs)} · Hs ${bank.hs.toFixed(1)} m`;
    $('#s-speed').textContent = `${(Math.abs(ship.speed) * 1.944).toFixed(1)} 节`;
    $('#s-heel').textContent = `${((ship.heel * 180) / Math.PI).toFixed(1)}°`;
    $('#s-time').textContent = hhmm(c.time);
    $('#cp-wind').setAttribute('transform', `rotate(${c.windDir})`);
    $('#cp-ship').setAttribute('transform', `rotate(${this.app.shipBearing()})`);
    if (w.auto || w.timeSpeed > 0) this.syncSliders();
  }
}
