// 100% 程序化 Web Audio 环境声景合成器（零外部音频资产：风声流水、大教堂圣钟泛音与脚步回响）

export function createProceduralAudio() {
  let ctx = null;
  let enabled = false;
  let masterGain = null;
  let windGain = null;
  let bellTimer = 0;

  function init() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.22;
    masterGain.connect(ctx.destination);

    // 柔和暴风城微风与运河流水白噪滤波底噪
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.35;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;

    windGain = ctx.createGain();
    windGain.gain.value = 0.12;
    noise.connect(filter);
    filter.connect(windGain);
    windGain.connect(masterGain);
    noise.start();
  }

  function playCathedralChime() {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    // 暴风城大教堂庄严大三度圣光钟鸣泛音
    const freqs = [261.63, 329.63, 392.0, 523.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.42);
      g.gain.setValueAtTime(0.0001, now + idx * 0.42);
      g.gain.exponentialRampToValueAtTime(0.09 / (idx + 1), now + idx * 0.42 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.42 + 3.2);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now + idx * 0.42);
      osc.stop(now + idx * 0.42 + 3.3);
    });
  }

  function playFootstep(isIndoors = false) {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isIndoors ? 115 : 155, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.07);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle() {
      init();
      if (!ctx) return false;
      enabled = !enabled;
      if (enabled) {
        ctx.resume?.();
        masterGain.gain.setTargetAtTime(0.24, ctx.currentTime, 0.15);
        playCathedralChime();
      } else {
        masterGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.1);
      }
      return enabled;
    },
    playFootstep,
    update(dt) {
      if (!enabled) return;
      bellTimer += dt;
      if (bellTimer >= 24.0) {
        bellTimer = 0;
        playCathedralChime();
      }
    },
    dispose() {
      if (ctx) {
        ctx.close?.();
        ctx = null;
      }
    },
  };
}
