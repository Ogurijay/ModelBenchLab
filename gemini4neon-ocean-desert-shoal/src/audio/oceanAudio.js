// 纯 Web Audio API 实时程序化海浪拍岸 + 浅滩退潮嘶嘶声 + 沙漠海风环境音
export function createOceanAudio() {
  let ctx = null;
  let masterGain = null;
  let surfGain = null;
  let surfFilter = null;
  let swashGain = null;
  let swashFilter = null;
  let windGain = null;
  let windFilter = null;
  let enabled = false;

  function initGraph() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();

    // 生成 4 秒循环粉红噪声缓冲区（温暖低沉海浪与沙漠风声基础）
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 4;
    const pinkBuf = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = pinkBuf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
    }

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0;
    masterGain.connect(ctx.destination);

    // 1. 深沉海浪拍岸声（Lowpass）
    const surfSrc = ctx.createBufferSource();
    surfSrc.buffer = pinkBuf;
    surfSrc.loop = true;
    surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 320;
    surfGain = ctx.createGain();
    surfGain.gain.value = 0.45;
    surfSrc.connect(surfFilter).connect(surfGain).connect(masterGain);
    surfSrc.start();

    // 2. 浅滩冲刷与泡沫嘶嘶退潮声（Bandpass）
    const swashSrc = ctx.createBufferSource();
    swashSrc.buffer = pinkBuf;
    swashSrc.loop = true;
    swashFilter = ctx.createBiquadFilter();
    swashFilter.type = 'bandpass';
    swashFilter.frequency.value = 1450;
    swashFilter.Q.value = 0.85;
    swashGain = ctx.createGain();
    swashGain.gain.value = 0.12;
    swashSrc.connect(swashFilter).connect(swashGain).connect(masterGain);
    swashSrc.start();

    // 3. 沙漠高沙丘柔和海风声
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = pinkBuf;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 540;
    windFilter.Q.value = 2.4;
    windGain = ctx.createGain();
    windGain.gain.value = 0.08;
    windSrc.connect(windFilter).connect(windGain).connect(masterGain);
    windSrc.start();
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (enabled) {
      initGraph();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }
    if (ctx && masterGain) {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(enabled ? 0.55 : 0.0, now, 0.25);
    }
    return enabled;
  }

  function update(time, state, cameraPos) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // 相机距离海面越近，浪涛声越饱满
    const altAtten = Math.max(0.25, Math.min(1.0, 1.0 - (cameraPos.y - 4.0) / 90.0));
    const waveCycle = 0.5 + 0.5 * Math.sin(time * 0.92);
    const swashCycle = Math.pow(0.5 + 0.5 * Math.sin(time * 0.92 - 1.15), 2.0);

    const waveFactor = Math.max(0.25, Math.min(2.0, state.waveAmplitude));
    const windFactor = Math.max(0.25, Math.min(2.0, state.windStrength));

    surfFilter.frequency.setTargetAtTime(220 + waveCycle * 360 * waveFactor, now, 0.12);
    surfGain.gain.setTargetAtTime((0.28 + waveCycle * 0.34) * waveFactor * altAtten, now, 0.12);

    swashFilter.frequency.setTargetAtTime(1100 + swashCycle * 1150, now, 0.12);
    swashGain.gain.setTargetAtTime((0.05 + swashCycle * 0.24) * waveFactor * altAtten, now, 0.12);

    const gust = 0.55 + 0.45 * Math.sin(time * 0.37) * Math.cos(time * 0.19);
    windFilter.frequency.setTargetAtTime(360 + gust * 420 * windFactor, now, 0.2);
    windGain.gain.setTargetAtTime(0.05 + gust * 0.14 * windFactor, now, 0.2);
  }

  // 点击海面激起水波时的实时程序化落水噗通 + 水花飞溅音效（仅在开启音频后发声）
  function playSplashSound(power = 1.0) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const p = Math.max(0.3, Math.min(1.8, power));

    // 1. 低频水体空腔共振（噗通）
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165 * (0.9 + Math.random() * 0.2), now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.24 * p, now + 0.015);
    oscGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
    osc.connect(oscGain).connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.24);

    // 2. 高频水花飞溅嘶鸣（短促滤波噪声）
    const len = Math.floor(ctx.sampleRate * 0.45);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.8);
      ch[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800, now);
    bp.frequency.exponentialRampToValueAtTime(680, now + 0.42);
    bp.Q.value = 0.7;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28 * p, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    noise.connect(bp).connect(nGain).connect(masterGain);
    noise.start(now);
  }

  return {
    toggle() {
      return setEnabled(!enabled);
    },
    setEnabled,
    isEnabled() {
      return enabled;
    },
    playSplashSound,
    update,
    dispose() {
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
