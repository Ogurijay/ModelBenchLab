// WebAudio 程序化音频:音效合成器 + 前瞻调度的循环配乐。没有任何外部音频文件。
class Audio {
  constructor() {
    this.ctx = null; this.master = null; this.sfxBus = null; this.musicBus = null;
    this.vol = { master: 0.8, music: 0.3, sfx: 0.8 };
    this.track = null; this.seqTimer = null; this.nextNote = 0; this.step = 0;
    this.lastPlay = new Map();
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    this.ctx = new C();
    this.master = this.ctx.createGain(); this.master.gain.value = this.vol.master; this.master.connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = this.vol.sfx; this.sfxBus.connect(this.master);
    this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = this.vol.music; this.musicBus.connect(this.master);
    this.comp = this.ctx.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.sfxBus.disconnect(); this.sfxBus.connect(this.comp); this.comp.connect(this.master);
    if (this.pendingTrack) this.music(this.pendingTrack);
  }
  setVolumes(v) {
    Object.assign(this.vol, v);
    if (!this.ctx) return;
    this.master.gain.value = this.vol.master; this.sfxBus.gain.value = this.vol.sfx; this.musicBus.gain.value = this.vol.music;
  }

  // ---- 基础合成件 ----
  noise(dur) {
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = this.ctx.createBufferSource(); s.buffer = buf; return s;
  }
  env(gain, t, a, d, peak = 1, sustain = 0) {
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(peak, t + a);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + d);
  }
  tone(freq, type, dur, vol = 0.3, { slide = null, t0 = 0, a = 0.005, bus = null, pan = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + t0;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    const g = c.createGain(); this.env(g, t, a, dur, vol);
    const p = c.createStereoPanner(); p.pan.value = pan;
    o.connect(g); g.connect(p); p.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  burst(dur, vol, { lp = 2000, hp = 80, t0 = 0, pan = 0, q = 0.7, sweep = null } = {}) {
    const c = this.ctx, t = c.currentTime + t0;
    const n = this.noise(dur + 0.05);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lp, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(50, sweep), t + dur);
    const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp;
    const g = c.createGain(); this.env(g, t, 0.004, dur, vol);
    const p = c.createStereoPanner(); p.pan.value = pan;
    n.connect(f); f.connect(h); h.connect(g); g.connect(p); p.connect(this.sfxBus);
    n.start(t); n.stop(t + dur + 0.1);
  }

  // ---- 音效表 ----
  play(name, { pan = 0, vol = 1, rate = 1 } = {}) {
    if (!this.ctx) return;
    const now = performance.now();
    const last = this.lastPlay.get(name) || 0;
    if (now - last < 35) return; // 防止同帧叠加
    this.lastPlay.set(name, now);
    const v = vol;
    switch (name) {
      case 'punch': this.burst(0.09, 0.5 * v, { lp: 900 * rate, pan }); this.tone(140 * rate, 'sine', 0.12, 0.35 * v, { slide: 60, pan }); break;
      case 'hit_big': this.burst(0.16, 0.7 * v, { lp: 700, pan }); this.tone(90, 'sine', 0.22, 0.5 * v, { slide: 40, pan }); this.tone(400, 'square', 0.05, 0.08 * v, { pan }); break;
      case 'whoosh': this.burst(0.18, 0.18 * v, { lp: 1800, hp: 400, sweep: 500, pan }); break;
      case 'whoosh_big': this.burst(0.3, 0.3 * v, { lp: 2500, hp: 300, sweep: 300, pan }); break;
      case 'ko': for (let i = 0; i < 4; i++) this.tone(520 - i * 90, 'triangle', 0.18, 0.25 * v, { t0: i * 0.11, pan }); this.burst(0.3, 0.3 * v, { lp: 500, pan }); break;
      case 'wake': this.tone(330, 'triangle', 0.1, 0.2 * v, { pan }); this.tone(520, 'triangle', 0.14, 0.2 * v, { t0: 0.09, pan }); break;
      case 'jump': this.tone(300 * rate, 'triangle', 0.14, 0.12 * v, { slide: 650, pan }); break;
      case 'land': this.burst(0.08, 0.25 * v, { lp: 500, pan }); break;
      case 'grab': this.burst(0.05, 0.2 * v, { lp: 2500, hp: 800, pan }); break;
      case 'lift': this.tone(200, 'triangle', 0.25, 0.15 * v, { slide: 420, pan }); break;
      case 'throw': this.burst(0.25, 0.35 * v, { lp: 3000, hp: 500, sweep: 800, pan }); break;
      case 'pickup': this.tone(660, 'square', 0.06, 0.1 * v, { pan }); this.tone(990, 'square', 0.1, 0.1 * v, { t0: 0.06, pan }); break;
      case 'drop': this.burst(0.08, 0.2 * v, { lp: 1500, pan }); break;
      case 'swing': this.burst(0.22, 0.25 * v, { lp: 2200, hp: 300, sweep: 400, pan }); break;
      case 'clang': this.tone(1800, 'square', 0.25, 0.12 * v, { slide: 1200, pan }); this.tone(2600, 'sine', 0.3, 0.1 * v, { pan }); this.burst(0.1, 0.3 * v, { lp: 4000, pan }); break;
      case 'zap': { const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(900, t); const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 55; const lg = c.createGain(); lg.gain.value = 600; lfo.connect(lg); lg.connect(o.frequency); const g = c.createGain(); this.env(g, t, 0.005, 0.5, 0.18 * v); o.connect(g); g.connect(this.sfxBus); o.start(t); lfo.start(t); o.stop(t + 0.55); lfo.stop(t + 0.55); break; }
      case 'fuse': this.burst(0.3, 0.12 * v, { lp: 6000, hp: 2500, pan }); break;
      case 'boom': this.burst(0.7, 1.0 * v, { lp: 400, sweep: 60, pan }); this.tone(60, 'sine', 0.8, 0.8 * v, { slide: 25, pan }); this.burst(0.25, 0.4 * v, { lp: 5000, hp: 1000, pan }); break;
      case 'splash': this.burst(0.5, 0.6 * v, { lp: 1600, hp: 200, sweep: 300, pan }); this.tone(220, 'sine', 0.3, 0.15 * v, { slide: 90, pan }); break;
      case 'sizzle': this.burst(0.4, 0.2 * v, { lp: 7000, hp: 3000, pan }); break;
      case 'fall': this.tone(500, 'triangle', 0.7, 0.15 * v, { slide: 80, pan }); break;
      case 'wind': this.burst(1.2, 0.25 * v, { lp: 900, hp: 150, sweep: 500 }); break;
      case 'alarm': this.tone(880, 'square', 0.25, 0.08 * v); this.tone(660, 'square', 0.25, 0.08 * v, { t0: 0.3 }); break;
      case 'horn': this.tone(196, 'sawtooth', 0.8, 0.2 * v); this.tone(247, 'sawtooth', 0.8, 0.15 * v); break;
      case 'bell': this.tone(1320, 'sine', 1.2, 0.2 * v); this.tone(1980, 'sine', 0.8, 0.08 * v); this.tone(660, 'triangle', 1.5, 0.1 * v); break;
      case 'beep': this.tone(880, 'square', 0.12, 0.12 * v); break;
      case 'go': this.tone(1320, 'square', 0.35, 0.16 * v); this.tone(1760, 'square', 0.35, 0.1 * v, { t0: 0.02 }); break;
      case 'click': this.tone(1200, 'square', 0.04, 0.06 * v); break;
      case 'hover': this.tone(1800, 'sine', 0.03, 0.03 * v); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 'triangle', 0.35, 0.2 * v, { t0: i * 0.13 })); this.tone(1047, 'triangle', 0.9, 0.2 * v, { t0: 0.55 }); break;
      case 'lose': [440, 415, 392, 370].forEach((f, i) => this.tone(f, 'triangle', 0.4, 0.18 * v, { t0: i * 0.22 })); break;
      case 'elim': this.tone(600, 'triangle', 0.3, 0.15 * v, { slide: 200 }); this.burst(0.2, 0.2 * v, { lp: 800 }); break;
      case 'struggle': this.burst(0.04, 0.12 * v, { lp: 3000, hp: 1000, pan }); break;
      case 'squeak': this.tone(700 * rate, 'triangle', 0.14, 0.1 * v, { slide: 1100 * rate, pan }); break;
      case 'grunt': this.tone(180 * rate, 'sawtooth', 0.14, 0.08 * v, { slide: 120 * rate, pan }); break;
      case 'yelp': this.tone(900 * rate, 'triangle', 0.25, 0.1 * v, { slide: 300 * rate, pan }); break;
      case 'piston': this.burst(0.15, 0.4 * v, { lp: 1200, pan }); this.tone(110, 'sine', 0.2, 0.3 * v, { slide: 50, pan }); break;
      case 'train': this.burst(0.5, 0.2 * v, { lp: 600, hp: 100 }); break;
      case 'crack': this.burst(0.12, 0.5 * v, { lp: 3000, hp: 600 }); this.burst(0.3, 0.3 * v, { lp: 800, t0: 0.1 }); break;
      case 'suck': this.burst(1.0, 0.3 * v, { lp: 1200, hp: 200, sweep: 3000 }); break;
    }
  }

  // ---- 配乐:简单 16 步音序器 ----
  music(name) {
    this.pendingTrack = name;
    if (!this.ctx) return;
    if (this.track === name) return;
    this.track = name;
    if (this.seqTimer) { clearInterval(this.seqTimer); this.seqTimer = null; }
    if (!name) return;
    this.step = 0; this.nextNote = this.ctx.currentTime + 0.1;
    this.seqTimer = setInterval(() => this.schedule(), 60);
  }
  schedule() {
    const c = this.ctx;
    const T = TRACKS[this.track];
    if (!T) return;
    const spb = 60 / T.bpm / 4;
    while (this.nextNote < c.currentTime + 0.25) {
      const t = this.nextNote, s = this.step;
      const bar = Math.floor(s / 16) % T.chords.length;
      const chord = T.chords[bar];
      const i = s % 16;
      // 低音
      if (i % 4 === 0) this.mtone(chord[0] / 2, 'triangle', spb * 3.5, 0.22, t);
      // 琶音
      const arp = chord[(i + Math.floor(i / 4)) % chord.length] * (i % 8 >= 4 ? 2 : 1);
      if (T.arp[i]) this.mtone(arp, T.lead, spb * 1.6, 0.09, t);
      // 节奏
      if (T.drums) {
        if (i % 8 === 0) this.mkick(t);
        if (i % 8 === 4) this.msnare(t);
        if (i % 2 === 1) this.mhat(t, i % 4 === 3 ? 0.06 : 0.035);
      }
      this.nextNote += spb; this.step++;
    }
  }
  mtone(f, type, dur, vol, t) {
    const c = this.ctx; const o = c.createOscillator(); o.type = type; o.frequency.value = f;
    const g = c.createGain(); this.env(g, t, 0.01, dur, vol);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05);
  }
  mkick(t) { const c = this.ctx; const o = c.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12); const g = c.createGain(); this.env(g, t, 0.002, 0.18, 0.5); o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.25); }
  msnare(t) { const c = this.ctx; const n = this.noise(0.2); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; const g = c.createGain(); this.env(g, t, 0.002, 0.15, 0.25); n.connect(f); f.connect(g); g.connect(this.musicBus); n.start(t); n.stop(t + 0.25); }
  mhat(t, v) { const c = this.ctx; const n = this.noise(0.06); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = c.createGain(); this.env(g, t, 0.001, 0.05, v); n.connect(f); f.connect(g); g.connect(this.musicBus); n.start(t); n.stop(t + 0.1); }
}

const N = (m) => 440 * Math.pow(2, (m - 69) / 12);
const TRACKS = {
  menu: { bpm: 104, lead: 'triangle', drums: false, chords: [[N(60), N(64), N(67), N(71)], [N(57), N(60), N(64), N(67)], [N(65), N(69), N(72), N(76)], [N(67), N(71), N(74), N(77)]], arp: [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1] },
  battle: { bpm: 138, lead: 'square', drums: true, chords: [[N(57), N(60), N(64), N(67)], [N(55), N(59), N(62), N(65)], [N(53), N(57), N(60), N(64)], [N(52), N(56), N(59), N(62)]], arp: [1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 0] },
  sudden: { bpm: 160, lead: 'sawtooth', drums: true, chords: [[N(50), N(53), N(57), N(60)], [N(50), N(53), N(56), N(60)], [N(48), N(51), N(55), N(58)], [N(49), N(53), N(56), N(59)]], arp: [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1] },
  results: { bpm: 96, lead: 'triangle', drums: false, chords: [[N(60), N(64), N(67), N(72)], [N(65), N(69), N(72), N(77)]], arp: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0] },
};

export const audio = new Audio();
