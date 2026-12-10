// 全程序化声景（Web Audio）：风、浪、雨、雷、炮。无任何音频文件。
export class SoundScape {
  constructor() { this.ctx = null; this.on = false; }

  start() {
    if (this.ctx) { this.ctx.resume(); this.on = true; this.master.gain.setTargetAtTime(0.55, this.ctx.currentTime, 0.3); return; }
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    const len = ctx.sampleRate * 3;
    const mk = (brown) => {
      const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
      }
      return buf;
    };
    this.white = mk(false); this.brown = mk(true);
    const src = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    const filt = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    this.master = gain(0.55); this.master.connect(ctx.destination);
    const chain = (...nodes) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 2]; };

    this.windF = filt('bandpass', 420, 0.6); this.windG = gain();
    chain(src(this.white), this.windF, this.windG, this.master);
    this.howlF = filt('bandpass', 1500, 7); this.howlG = gain();
    chain(src(this.white), this.howlF, this.howlG, this.master);
    this.seaF = filt('lowpass', 380); this.seaG = gain();
    chain(src(this.brown), this.seaF, this.seaG, this.master);
    this.hissG = gain();
    chain(src(this.white), filt('highpass', 3200), this.hissG, this.master);
    this.rainG = gain();
    chain(src(this.white), filt('highpass', 1700), filt('lowpass', 9000), this.rainG, this.master);
    this.on = true;
    this.t = 0;
  }
  stop() { if (this.ctx) { this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); this.on = false; } }

  update(dt, wind, rain, hs) {
    if (!this.on) return;
    const now = this.ctx.currentTime, set = (p, v, tc = 0.25) => p.setTargetAtTime(v, now, tc);
    this.t += dt;
    const gust = 0.75 + 0.25 * Math.sin(this.t * 0.7) * Math.sin(this.t * 0.23 + 1);
    const w = Math.min(wind / 26, 1.2);
    set(this.windG.gain, 0.02 + 0.5 * w * w * gust);
    set(this.windF.frequency, 300 + 520 * w * gust);
    set(this.howlG.gain, 0.12 * Math.max(0, w - 0.5) * gust);
    set(this.howlF.frequency, 1100 + 900 * gust * w);
    const wash = 0.7 + 0.3 * Math.sin(this.t * 0.55) * Math.sin(this.t * 0.19);
    set(this.seaG.gain, (0.22 + Math.min(hs, 7) * 0.13) * wash);
    set(this.seaF.frequency, 260 + 80 * Math.min(hs, 6));
    set(this.hissG.gain, (0.012 + 0.02 * Math.min(hs, 6)) * (1.3 - wash));
    set(this.rainG.gain, rain * rain * 0.4);
  }

  _burst(buf, type, f0, f1, peak, attack, decay, delay = 0) {
    if (!this.on) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + decay);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 2); s.stop(t + attack + decay + 0.1);
  }
  thunder(dist) {
    const delay = Math.min(dist / 343, 9), near = Math.max(0.25, 1 - dist / 3200);
    if (dist < 1500) this._burst(this.white, 'highpass', 900, 300, 0.5 * near, 0.01, 0.25, delay);
    this._burst(this.brown, 'lowpass', 420, 60, 1.5 * near, 0.06, 3.5 + Math.random() * 3, delay + 0.03);
    this._burst(this.brown, 'lowpass', 160, 45, 1.0 * near, 0.5, 5 + Math.random() * 3, delay + 0.6);
  }
  cannon(delay = 0) {
    this._burst(this.brown, 'lowpass', 900, 70, 1.6, 0.005, 0.9, delay);
    this._burst(this.white, 'bandpass', 1400, 300, 0.35, 0.003, 0.18, delay);
  }
  splash(size = 1) { this._burst(this.white, 'bandpass', 2600, 700, 0.12 * size, 0.01, 0.5); }
}
