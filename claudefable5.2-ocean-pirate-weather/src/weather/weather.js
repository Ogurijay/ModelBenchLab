// 动态天气系统：预设 → 目标状态 → 指数平滑的当前状态 → 每帧派生出光照/大气/海况参数。
// 海况（seaWind）滞后于风速，模拟风浪成长与消衰；自动模式按马尔可夫链在天气间演变。
import { lerp, smooth, damp, angDiff, TAU, mulberry } from '../core/util.js';
import { transmittance, skyRadiance } from '../sky/sky.js';

export const PRESETS = {
  clear:    { name: '晴空', icon: '☀', wind: 6,   windDir: 215, cover: 0.27, rain: 0,    fog: 0,    lightning: 0,    time: 10.5, swell: 0.5, chop: 1.1 },
  breeze:   { name: '信风', icon: '🌤', wind: 11,  windDir: 240, cover: 0.38, rain: 0,    fog: 0.02, lightning: 0,    time: 14.5, swell: 0.9, chop: 1.15 },
  sunset:   { name: '落日', icon: '🌇', wind: 7.5, windDir: 200, cover: 0.42, rain: 0,    fog: 0.05, lightning: 0,    time: 17.62, swell: 0.8, chop: 1.1 },
  overcast: { name: '阴云', icon: '☁', wind: 10,  windDir: 260, cover: 0.9,  rain: 0,    fog: 0.1,  lightning: 0,    time: 12.5, swell: 1.1, chop: 1.15 },
  fog:      { name: '海雾', icon: '🌫', wind: 2.6, windDir: 180, cover: 0.55, rain: 0,    fog: 0.8,  lightning: 0,    time: 7.3,  swell: 0.45, chop: 1.0 },
  rain:     { name: '骤雨', icon: '🌧', wind: 14,  windDir: 250, cover: 0.96, rain: 0.65, fog: 0.22, lightning: 0.08, time: 15,   swell: 1.3, chop: 1.2 },
  storm:    { name: '风暴', icon: '⛈', wind: 25,  windDir: 275, cover: 1,    rain: 1,    fog: 0.15, lightning: 1,    time: 15.2, swell: 2.2, chop: 1.3 },
  night:    { name: '月夜', icon: '🌙', wind: 5,   windDir: 205, cover: 0.24, rain: 0,    fog: 0.02, lightning: 0,    time: 23.4, swell: 0.6, chop: 1.1 },
};
// 自动演变的转移表
const CHAIN = {
  clear: ['breeze', 'breeze', 'sunset', 'fog'], breeze: ['clear', 'overcast', 'overcast', 'sunset'],
  sunset: ['night', 'night', 'overcast'], overcast: ['rain', 'rain', 'breeze', 'fog'],
  fog: ['clear', 'overcast'], rain: ['storm', 'storm', 'overcast'], storm: ['rain', 'overcast', 'night'],
  night: ['clear', 'fog', 'storm'],
};
const KEYS = ['wind', 'windDir', 'cover', 'rain', 'fog', 'lightning', 'time', 'swell', 'waveScale', 'chop'];
const BEAUFORT = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
const BF_NAME = ['无风', '软风', '轻风', '微风', '和风', '清劲风', '强风', '疾风', '大风', '烈风', '狂风', '暴风', '飓风'];
const SEA_NAME = ['镜面', '微波', '小浪', '轻浪', '中浪', '大浪', '巨浪', '狂浪', '狂涛', '怒涛'];
const I_SUN = 22, I_MOON = 0.14;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const lift = (v, m) => norm([v[0], Math.max(v[1], m), v[2]]);

export class Weather {
  constructor() {
    this.cur = Object.assign({ waveScale: 1, chop: 1.1 }, PRESETS.clear);
    this.tgt = Object.assign({}, this.cur);
    this.preset = 'clear';
    this.auto = false;
    this.autoT = 40;
    this.transition = 14; // 过渡时长（秒）
    this.timeSpeed = 0; // 时间流速：小时/秒
    this.seaWind = this.cur.wind;
    this.cloudOff = [0.13, 0.41];
    this.gustOff = [0, 0];
    this.fastT = 0;
    this.rand = mulberry(977);
    this.flash = 0;
    this.flashDir = [1, 0, 0];
    this.pulses = [];
    this.strikeT = 4;
    this.clock = 0;
    this.onStrike = null;
    this.onPreset = null;
    this.d = {};
    this.compute(0);
  }

  setPreset(id, instant = false) {
    const p = PRESETS[id];
    if (!p) return;
    this.preset = id;
    for (const k of KEYS) if (k in p) this.tgt[k] = p[k];
    if (instant) { Object.assign(this.cur, this.tgt); this.seaWind = this.cur.wind; }
    this.autoT = 38 + this.rand() * 30;
    if (this.onPreset) this.onPreset(id);
  }

  /** 手动覆盖单个参数（滑块） */
  set(key, value) {
    this.tgt[key] = value;
    this.preset = null;
    this.fastT = 1.2;
    if (this.onPreset) this.onPreset(null);
  }

  update(dt) {
    this.clock += dt;
    const c = this.cur, t = this.tgt;
    if (this.auto) {
      this.autoT -= dt;
      if (this.autoT <= 0) {
        const opts = CHAIN[this.preset] || Object.keys(PRESETS);
        this.setPreset(opts[Math.floor(this.rand() * opts.length)]);
      }
    }
    if (this.timeSpeed > 0) {
      const dh = this.timeSpeed * dt;
      c.time = (c.time + dh) % 24; t.time = (t.time + dh) % 24;
    }
    this.fastT = Math.max(0, this.fastT - dt);
    const tau = this.fastT > 0 ? 0.35 : this.transition / 3;
    for (const k of KEYS) {
      if (k === 'time') {
        let d = (((t.time - c.time) % 24) + 36) % 24 - 12;
        c.time = (c.time + d * (1 - Math.exp(-dt / tau)) + 24) % 24;
      } else if (k === 'windDir') {
        const d = angDiff((t.windDir * Math.PI) / 180, (c.windDir * Math.PI) / 180);
        c.windDir = (c.windDir + ((d * 180) / Math.PI) * (1 - Math.exp(-dt / tau)) + 360) % 360;
      } else c[k] = damp(c[k], t[k], tau, dt);
    }
    this.seaWind = damp(this.seaWind, c.wind, Math.max(3, tau * 2.4), dt);

    // 闪电
    if (c.lightning > 0.02) {
      this.strikeT -= dt * c.lightning;
      if (this.strikeT <= 0) this.strike();
    }
    let f = 0;
    for (const p of this.pulses) { const s = this.clock - p.t; if (s >= 0) f += p.a * Math.exp(-s / p.d); }
    this.pulses = this.pulses.filter((p) => this.clock - p.t < 1.5);
    this.flash = Math.min(f, 1.6);

    this.compute(dt);
  }

  strike(az = this.rand() * TAU, dist = 500 + this.rand() * 2600) {
    this.strikeT = 2.2 + this.rand() * 8;
    this.flashDir = [Math.cos(az), 0, Math.sin(az)];
    const n = 2 + Math.floor(this.rand() * 3);
    let t = this.clock;
    for (let i = 0; i < n; i++) {
      this.pulses.push({ t, a: 0.5 + this.rand() * 0.7, d: 0.05 + this.rand() * 0.07 });
      t += 0.06 + this.rand() * 0.16;
    }
    if (this.onStrike) this.onStrike({ az, dist, dur: t - this.clock + 0.2 });
  }

  compute(dt) {
    const c = this.cur, d = this.d;
    const br = (c.windDir * Math.PI) / 180; // 来风方位（0=北 / -z，90=东 / +x）
    d.windTo = [-Math.sin(br), Math.cos(br)]; // 风吹向的 (x,z) 单位向量
    d.windAngle = Math.atan2(d.windTo[1], d.windTo[0]);
    d.swellAngle = d.windAngle + 0.55;

    const a = ((c.time - 6) / 12) * Math.PI;
    const sun = [Math.cos(a), 0.883 * Math.sin(a), -0.469 * Math.sin(a)];
    const am = a + Math.PI * 0.93;
    const moon = norm([Math.cos(am), 0.94 * Math.sin(am), 0.34 * Math.sin(am)]);
    d.sun = sun; d.moon = moon;
    d.dayF = smooth(-0.1, 0.03, sun[1]);
    d.night = 1 - smooth(-0.16, -0.02, sun[1]);

    d.dark = smooth(0.8, 1, c.cover) * Math.max(smooth(9, 22, c.wind), c.rain * 0.8);
    d.haze = 1 + 7 * c.fog + 1.5 * c.cover + 2 * c.rain;
    const sunUp = smooth(-0.045, 0.012, sun[1]), moonUp = smooth(-0.03, 0.06, moon[1]);
    const sT = transmittance(lift(sun, 0.004), d.haze), mT = transmittance(lift(moon, 0.004), d.haze);
    const sunCol = sT.map((v) => v * I_SUN * sunUp);
    const moonCol = [0.78 * mT[0], 0.88 * mT[1], mT[2]].map((v) => v * I_MOON * moonUp);
    d.vis = 1 - 0.985 * smooth(0.5, 0.93, c.cover);
    const useSun = lum(sunCol) >= lum(moonCol);
    d.lightDir = lift(useSun ? sun : moon, 0.03);
    d.lightRaw = useSun ? sunCol : moonCol;
    d.lightCol = d.lightRaw.map((v) => v * d.vis);
    d.sunDisk = sT.map((v) => v * 600 * sunUp);
    d.moonDisk = [1.0, 0.97, 0.9].map((v) => v * 1.5 * moonUp * (0.25 + 0.75 * d.night));
    d.sunI = I_SUN; d.moonI = I_MOON;

    // 天空取样（与 GPU LUT 同一模型）
    const zen = [0, 1, 2].map(() => 0);
    const add = (dst, src) => { dst[0] += src[0]; dst[1] += src[1]; dst[2] += src[2]; };
    add(zen, skyRadiance([0, 1, 0], sun, I_SUN, d.haze)); add(zen, skyRadiance([0, 1, 0], moon, I_MOON, d.haze));
    const hor = [0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const az = (i / 4) * TAU + 0.6, rd = [Math.cos(az) * 0.9986, 0.052, Math.sin(az) * 0.9986];
      add(hor, skyRadiance(rd, sun, I_SUN, d.haze)); add(hor, skyRadiance(rd, moon, I_MOON, d.haze));
    }
    for (let i = 0; i < 3; i++) { hor[i] = hor[i] / 4 + 0.002; zen[i] += 0.002; }
    const eTop = lum(sT) * I_SUN * sunUp * Math.max(sun[1], 0.06) + lum(mT) * I_MOON * moonUp * Math.max(moon[1], 0.06);
    const og = eTop * 0.08 * (1 - 0.78 * d.dark);
    const over = [og * 0.92, og * 0.97, og * 1.05];
    d.ambTop = mix3(zen.map((v) => v * 1.25), over, Math.pow(c.cover, 1.5));
    d.ambBot = d.ambTop.map((v) => v * lerp(0.55, 0.3, d.dark));
    const clearAmb = [0, 1, 2].map((i) => (zen[i] + hor[i]) * 0.5);
    d.skyAmb = mix3(clearAmb, over.map((v) => v * 0.6), smooth(0.3, 0.95, c.cover));
    const occl = smooth(0.45, 0.95, c.cover);
    d.fogCol = [0, 1, 2].map((i) => hor[i] * lerp(1, 0.012, occl) + d.ambBot[i] * occl * 1.4);
    d.fogK = 3.2e-5 + c.fog * c.fog * 0.012 + c.rain * 0.0007 + c.cover * 2e-5;

    d.cloudDensity = 0.0035 + 0.006 * c.cover + 0.008 * d.dark;
    this.cloudOff[0] += d.windTo[0] * c.wind * dt * 0.000045 * 3;
    this.cloudOff[1] += d.windTo[1] * c.wind * dt * 0.000045 * 3;
    this.gustOff[0] -= d.windTo[0] * c.wind * dt * 0.0008 * 0.8;
    this.gustOff[1] -= d.windTo[1] * c.wind * dt * 0.0008 * 0.8;

    // 曝光：夜间抬升（日拍夜），阴天略升，风暴保持压抑
    const target = Math.exp(lerp(Math.log(11), 0, Math.pow(d.dayF, 0.6))) * (1 + 0.9 * c.cover * (1 - 0.45 * d.dark) * d.dayF) * (1 - 0.5 * c.fog * d.dayF);
    d.exposure = d.exposure === undefined ? target : damp(d.exposure, target, 1.2, dt);
    d.saturation = lerp(1.06, 0.8, Math.max(d.dark, c.fog * 0.6));
    d.tint = mix3([1, 1, 1], [0.93, 1.0, 1.04], d.dark);

    d.waterCol = mix3(mix3([0.0009, 0.0046, 0.0105], [0.0022, 0.0066, 0.0088], smooth(0.5, 1, c.cover)), [0.0042, 0.0085, 0.0085], d.dark);
    d.sssCol = mix3([0.04, 0.62, 0.5], [0.1, 0.5, 0.42], d.dark);
    d.absorb = [0.42, 0.09, 0.06].map((v) => v * (1 + d.dark));

    const sw = this.seaWind;
    d.foamThr = lerp(0.85, 0.77, smooth(5, 24, sw)); // 破碎判据近似常数：风越大雅可比分布越宽，白浪自然增多
    d.foamAmt = smooth(3, 7, sw);
    d.foamLife = 2.5 + 3.5 * smooth(8, 24, sw);
    let bf = 0;
    while (bf < 12 && c.wind >= BEAUFORT[bf]) bf++;
    d.beaufort = bf; d.beaufortName = BF_NAME[bf];
  }

  static seaName(hs) {
    const lim = [0.02, 0.1, 0.5, 1.25, 2.5, 4, 6, 9, 14];
    let i = 0;
    while (i < 9 && hs >= lim[i]) i++;
    return SEA_NAME[i];
  }
}
