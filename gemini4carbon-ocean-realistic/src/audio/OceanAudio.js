/**
 * 纯程序化 Web Audio 海洋环境声景合成器（零外部音频资产依赖）
 * - 涌浪低频起伏呼吸声 (Brown/Pink Filtered Swell)
 * - 浪花泡沫高频嘶鸣 (Whitecap Fizz)
 * - 科考船柴油主机低鸣 (Engine Hum)
 * - 远近延迟合成滚雷与浮物入水声 (Synthesized Thunder & Splash)
 */
export class OceanAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
  }

  _initContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(this.ctx.destination);

    // 生成 4 秒循环粉红/布朗噪声缓冲
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 4;
    const noiseBuf = this.ctx.createBuffer(1, length, sampleRate);
    const out = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
    this.noiseBuffer = noiseBuf;

    // 1. 主涌浪低通滤波声道
    const swellSrc = this.ctx.createBufferSource();
    swellSrc.buffer = noiseBuf;
    swellSrc.loop = true;

    this.swellFilter = this.ctx.createBiquadFilter();
    this.swellFilter.type = 'lowpass';
    this.swellFilter.frequency.value = 260;
    this.swellFilter.Q.value = 0.85;

    this.swellGain = this.ctx.createGain();
    this.swellGain.gain.value = 0.38;

    swellSrc.connect(this.swellFilter);
    this.swellFilter.connect(this.swellGain);
    this.swellGain.connect(this.masterGain);
    swellSrc.start();

    // 2. 碎浪泡沫带通嘶嘶声道
    const foamSrc = this.ctx.createBufferSource();
    foamSrc.buffer = noiseBuf;
    foamSrc.loop = true;

    this.foamFilter = this.ctx.createBiquadFilter();
    this.foamFilter.type = 'bandpass';
    this.foamFilter.frequency.value = 1150;
    this.foamFilter.Q.value = 0.65;

    this.foamGain = this.ctx.createGain();
    this.foamGain.gain.value = 0.08;

    foamSrc.connect(this.foamFilter);
    this.foamFilter.connect(this.foamGain);
    this.foamGain.connect(this.masterGain);
    foamSrc.start();

    // 3. 科考船推进低频谐振
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 46;

    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 120;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc.connect(engFilter);
    engFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();
  }

  toggle() {
    this._initContext();
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.enabled = !this.enabled;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.55 : 0.0, now, 0.18);
    return this.enabled;
  }

  update({ time, windSpeed, shipSpeedKnots, isUnderwater }) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 随海浪周期呼吸起伏
    const wavePulse = 0.5 + 0.5 * Math.sin(time * 0.95) * Math.cos(time * 0.37);
    const windNorm = Math.min(1.5, windSpeed / 16.0);

    const baseCutoff = isUnderwater ? 140 : 190 + windNorm * 240 + wavePulse * 165;
    this.swellFilter.frequency.setTargetAtTime(baseCutoff, now, 0.12);
    this.swellGain.gain.setTargetAtTime(0.26 + windNorm * 0.28 + wavePulse * 0.12, now, 0.12);

    const fizzLevel = isUnderwater ? 0.01 : (0.03 + windNorm * 0.12) * (0.4 + 0.6 * wavePulse);
    this.foamGain.gain.setTargetAtTime(fizzLevel, now, 0.12);

    const engRatio = Math.min(1.0, shipSpeedKnots / 14.0);
    this.engineOsc.frequency.setTargetAtTime(44 + engRatio * 34, now, 0.1);
    this.engineGain.gain.setTargetAtTime(engRatio * 0.08, now, 0.15);
  }

  playSplash(intensity = 0.6) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(780, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.45);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 2.0, 0.55);
  }

  playThunder(distance = 300) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const delay = Math.min(1.2, distance / 340.0 * 0.45);
    const startAt = this.ctx.currentTime + delay;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, startAt);
    filter.frequency.exponentialRampToValueAtTime(68, startAt + 2.8);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, startAt);
    g.gain.linearRampToValueAtTime(0.75, startAt + 0.08);
    g.gain.exponentialRampToValueAtTime(0.002, startAt + 3.1);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(startAt, 0, 3.2);
  }
}
