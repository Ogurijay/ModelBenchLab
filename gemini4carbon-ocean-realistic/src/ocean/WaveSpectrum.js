import * as THREE from 'three';
import { getSeabedHeight, getCoastalWaveDamping } from '../config/presets.js';

export const WAVE_COUNT = 26; // 24 JONSWAP 风浪分量 + 2 远洋交叉长涌浪
const GRAVITY = 9.81;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 26 分量物理 JONSWAP 方向波浪谱 + 双远洋涌浪引擎
 * - CPU 与 GPU 使用完全一致的 26 组 (dx, dz, k, omega, amp, latAmp, phase0, wavelength)
 * - CPU 端采用两步不动点反演修正 Gerstner 水平偏移，使船只、航标与浮体在陡峭风暴浪尖仍毫米级贴合水面
 */
export class WaveSpectrum {
  constructor(seed = 20261111) {
    this.seed = seed;
    this.params = {
      windSpeed: 8.8,
      windAngle: 34,
      waveScale: 1.0,
      choppiness: 0.76,
      swell: 0.62,
    };

    // 预分配 GPU Uniform 数组
    this.uWaveDirK = Array.from({ length: WAVE_COUNT }, () => new THREE.Vector4());
    this.uWaveAmpPhase = Array.from({ length: WAVE_COUNT }, () => new THREE.Vector4());

    // CPU 扁平化定长数组，避免每帧 GC
    this.dx = new Float64Array(WAVE_COUNT);
    this.dz = new Float64Array(WAVE_COUNT);
    this.k = new Float64Array(WAVE_COUNT);
    this.omega = new Float64Array(WAVE_COUNT);
    this.amp = new Float64Array(WAVE_COUNT);
    this.latAmp = new Float64Array(WAVE_COUNT);
    this.phase0 = new Float64Array(WAVE_COUNT);
    this.wavelength = new Float64Array(WAVE_COUNT);

    // 准随机基础种子参数（使重设风速时连续平滑过渡，不会跳变相位）
    this._baseFreqJitter = new Float64Array(WAVE_COUNT);
    this._baseAngleU = new Float64Array(WAVE_COUNT);
    this._basePhase = new Float64Array(WAVE_COUNT);
    this._baseAmpJitter = new Float64Array(WAVE_COUNT);

    this.significantWaveHeight = 1.5;
    this.meanPeriod = 5.2;

    this.reseed(seed);
  }

  reseed(seed = (Math.random() * 0xffffffff) >>> 0) {
    this.seed = seed >>> 0;
    const rng = mulberry32(this.seed);
    const golden = 0.6180339887498949;
    let halton = rng();

    for (let i = 0; i < WAVE_COUNT; i++) {
      halton = (halton + golden) % 1.0;
      this._baseFreqJitter[i] = (rng() - 0.5) * 0.62;
      // 使用准均匀序列结合微扰采样方向展开，杜绝离散波束共线干涉条纹
      this._baseAngleU[i] = (halton * 0.78 + rng() * 0.22) * 2.0 - 1.0;
      this._basePhase[i] = rng() * Math.PI * 2.0;
      this._baseAmpJitter[i] = 0.84 + 0.32 * rng();
    }
    this.rebuildSpectrum();
  }

  updateParams(partial) {
    let dirty = false;
    for (const key of ['windSpeed', 'windAngle', 'waveScale', 'choppiness', 'swell']) {
      if (partial[key] !== undefined && Math.abs(partial[key] - this.params[key]) > 1e-5) {
        this.params[key] = partial[key];
        dirty = true;
      }
    }
    if (dirty) {
      this.rebuildSpectrum();
    }
  }

  /**
   * 计算 JONSWAP 频谱能量密度 S(omega)
   */
  _jonswapDensity(omega, omegaPeak, alpha = 0.0115, gamma = 3.3) {
    const sigma = omega <= omegaPeak ? 0.07 : 0.09;
    const r = Math.exp(-Math.pow(omega - omegaPeak, 2) / (2.0 * sigma * sigma * omegaPeak * omegaPeak));
    const pm =
      ((alpha * GRAVITY * GRAVITY) / Math.pow(omega, 5)) *
      Math.exp(-1.25 * Math.pow(omegaPeak / omega, 4));
    return pm * Math.pow(gamma, r);
  }

  rebuildSpectrum() {
    const U10 = Math.max(1.2, this.params.windSpeed);
    const windRad = (this.params.windAngle * Math.PI) / 180.0;
    const waveScale = this.params.waveScale;
    const choppiness = this.params.choppiness;
    const swellAmp = this.params.swell;

    // JONSWAP 谱峰角频率 omega_p = 0.855 * g / U10（无因次风区成熟海况）
    const omegaPeak = (0.855 * GRAVITY) / Math.max(3.2, U10);

    // 24 个风浪分量覆盖波长 [2.9m, 142m]，对数空间非谐波分布杜绝周期性瓷砖感
    const N_WIND = 24;
    const lambdaMin = 2.9;
    const lambdaMax = 142.0;
    const logMin = Math.log(lambdaMin);
    const logMax = Math.log(lambdaMax);

    let m0 = 0.0;
    let m2 = 0.0;

    for (let i = 0; i < N_WIND; i++) {
      // 从长波到短波排列（i=0 最长波，i=23 最短碎波）
      const frac = (N_WIND - 1 - i + 0.5 + this._baseFreqJitter[i] * 0.45) / N_WIND;
      const clampedFrac = Math.min(0.995, Math.max(0.005, frac));
      const wl = Math.exp(logMin + (logMax - logMin) * clampedFrac);
      const k = (Math.PI * 2.0) / wl;
      const omega = Math.sqrt(GRAVITY * k);

      // 对数频率区间宽度 dOmega = 0.5 * omega * d(ln lambda)
      const dLnLambda = (logMax - logMin) / N_WIND;
      const dOmega = 0.5 * omega * dLnLambda;

      const S = this._jonswapDensity(omega, omegaPeak);

      // Hasselmann 频率相关方向展开：谱峰附近方向集中，高频碎波扇面更宽
      const freqRatio = omega / omegaPeak;
      const spreadMax = freqRatio < 1.15 ? 0.52 : Math.min(1.18, 0.52 + (freqRatio - 1.15) * 0.34);
      const relAngle = this._baseAngleU[i] * spreadMax;
      const dirWeight = Math.pow(Math.cos(relAngle * 0.85), 1.6);

      // 离散波幅 A_i = sqrt(2 * S(omega) * dOmega)
      const rawAmp = Math.sqrt(2.0 * S * dOmega) * dirWeight * this._baseAmpJitter[i];
      // 微风时保留轻柔细浪基底
      const breezeFloor = U10 < 4.5 ? 0.012 * Math.pow(wl / 12.0, 0.45) : 0.0;
      const amp = (rawAmp + breezeFloor) * waveScale;

      const theta = windRad + relAngle;
      this.dx[i] = Math.cos(theta);
      this.dz[i] = Math.sin(theta);
      this.k[i] = k;
      this.omega[i] = omega;
      this.amp[i] = amp;
      this.phase0[i] = this._basePhase[i];
      this.wavelength[i] = wl;

      m0 += 0.5 * amp * amp;
      m2 += 0.5 * amp * amp * omega * omega;
    }

    // 第 24、25 分量：远洋双交叉长周期涌浪（Swell A & Swell B）
    const swells = [
      {
        idx: 24,
        wl: 168.0,
        angleOffset: -0.44, // 偏离主风向 ~ -25°，形成真实海面交叉涌（Cross-sea）
        ampFactor: 0.56,
      },
      {
        idx: 25,
        wl: 236.0,
        angleOffset: 0.31, // 偏离主风向 ~ +18°
        ampFactor: 0.44,
      },
    ];

    for (const sw of swells) {
      const idx = sw.idx;
      const k = (Math.PI * 2.0) / sw.wl;
      const omega = Math.sqrt(GRAVITY * k);
      const theta = windRad + sw.angleOffset;
      const amp = swellAmp * sw.ampFactor * waveScale * this._baseAmpJitter[idx];

      this.dx[idx] = Math.cos(theta);
      this.dz[idx] = Math.sin(theta);
      this.k[idx] = k;
      this.omega[idx] = omega;
      this.amp[idx] = amp;
      this.phase0[idx] = this._basePhase[idx];
      this.wavelength[idx] = sw.wl;

      m0 += 0.5 * amp * amp;
      m2 += 0.5 * amp * amp * omega * omega;
    }

    // 计算 Gerstner 水平拉拽振幅 latAmp，严格限制陡度总和 sum(k_i * latAmp_i) <= 0.80 防止波峰自交翻转
    let totalSteepness = 0.0;
    for (let i = 0; i < WAVE_COUNT; i++) {
      // 中短风浪赋予稍高陡峭权重，远洋长涌浪较圆润
      const steepBoost = i >= 24 ? 0.62 : 0.88 + 0.24 * Math.min(1.0, this.k[i] * 2.5);
      const desiredLat = choppiness * steepBoost * this.amp[i];
      this.latAmp[i] = desiredLat;
      totalSteepness += this.k[i] * desiredLat;
    }

    const maxSafeSteepness = 0.80;
    if (totalSteepness > maxSafeSteepness && totalSteepness > 1e-6) {
      const normScale = maxSafeSteepness / totalSteepness;
      for (let i = 0; i < WAVE_COUNT; i++) {
        this.latAmp[i] *= normScale;
      }
    }

    // 统计有效波高 Hs = 4 * sqrt(m0) 与平均跨零周期 Tz
    this.significantWaveHeight = Math.max(0.12, 4.0 * Math.sqrt(m0));
    this.meanPeriod = m2 > 1e-6 ? Math.PI * 2.0 * Math.sqrt(m0 / m2) : 5.0;

    // 同步至 GPU Uniform Vector4 数组
    for (let i = 0; i < WAVE_COUNT; i++) {
      this.uWaveDirK[i].set(this.dx[i], this.dz[i], this.k[i], this.omega[i]);
      this.uWaveAmpPhase[i].set(this.amp[i], this.latAmp[i], this.phase0[i], this.wavelength[i]);
    }
  }

  /**
   * 评估参考水平点 (x0, z0) 的水平 Gerstner 位移（供两步不动点反演调用）
   */
  _evalHorizontalShift(x0, z0, time, coastalDamp) {
    let sx = 0.0;
    let sz = 0.0;
    for (let i = 0; i < WAVE_COUNT; i++) {
      const lat = this.latAmp[i] * coastalDamp;
      if (lat < 1e-5) continue;
      const phi = this.k[i] * (this.dx[i] * x0 + this.dz[i] * z0) - this.omega[i] * time + this.phase0[i];
      const s = Math.sin(phi) * lat;
      sx -= this.dx[i] * s;
      sz -= this.dz[i] * s;
    }
    return { sx, sz };
  }

  /**
   * 精确采样世界坐标 (worldX, worldZ) 处的海面高度、法线、水质点轨道速度与雅可比行列式
   */
  sampleWave(worldX, worldZ, time, target = {}) {
    const seabed = getSeabedHeight(worldX, worldZ);
    const coastalDamp = getCoastalWaveDamping(seabed);

    // 2 步不动点反演：求解 p0 使得 p0 + dispXZ(p0) = (worldX, worldZ)
    const d0 = this._evalHorizontalShift(worldX, worldZ, time, coastalDamp);
    const p1x = worldX - d0.sx;
    const p1z = worldZ - d0.sz;
    const d1 = this._evalHorizontalShift(p1x, p1z, time, coastalDamp);
    const x0 = worldX - d1.sx;
    const z0 = worldZ - d1.sz;

    let y = 0.0;
    let vx = 0.0;
    let vy = 0.0;
    let vz = 0.0;

    let jxx = 1.0;
    let jzz = 1.0;
    let jxz = 0.0;
    let dydx = 0.0;
    let dydz = 0.0;

    for (let i = 0; i < WAVE_COUNT; i++) {
      const a = this.amp[i] * coastalDamp;
      if (a < 1e-5) continue;
      const l = this.latAmp[i] * coastalDamp;
      const dxi = this.dx[i];
      const dzi = this.dz[i];
      const ki = this.k[i];
      const wi = this.omega[i];

      const phi = ki * (dxi * x0 + dzi * z0) - wi * time + this.phase0[i];
      const c = Math.cos(phi);
      const s = Math.sin(phi);

      y += a * c;

      // 水质点三维轨道速度 dP/dt
      const vOrbLat = wi * l * c;
      vx += dxi * vOrbLat;
      vz += dzi * vOrbLat;
      vy += wi * a * s;

      // 切向量偏导数与水平雅可比矩阵
      const klc = ki * l * c;
      jxx -= klc * dxi * dxi;
      jzz -= klc * dzi * dzi;
      jxz -= klc * dxi * dzi;

      const kas = ki * a * s;
      dydx -= kas * dxi;
      dydz -= kas * dzi;
    }

    // 上向曲面法线 N = normalize(Tz x Tx)
    // Tz = (jxz, dydz, jzz), Tx = (jxx, dydx, jxz)
    const nx = dydz * jxz - jzz * dydx;
    const ny = jzz * jxx - jxz * jxz;
    const nz = jxz * dydx - dydz * jxx;
    const invN = 1.0 / Math.max(1e-6, Math.hypot(nx, ny, nz));

    const jacobian = ny; // J = jxx * jzz - jxz^2
    const foamProxy = Math.max(0.0, Math.min(1.0, (0.58 - jacobian) / 0.42));

    target.height = y;
    target.seabed = seabed;
    target.depth = Math.max(0.0, y - seabed);
    target.jacobian = jacobian;
    target.foamProxy = foamProxy;

    if (!target.normal) target.normal = new THREE.Vector3();
    target.normal.set(nx * invN, ny * invN, nz * invN);

    if (!target.velocity) target.velocity = new THREE.Vector3();
    target.velocity.set(vx, vy, vz);

    return target;
  }

  static getBeaufortInfo(windSpeed) {
    const scales = [
      [0.3, 0, '无风'],
      [1.6, 1, '软风'],
      [3.4, 2, '轻风'],
      [5.5, 3, '微风'],
      [8.0, 4, '和风'],
      [10.8, 5, '清风'],
      [13.9, 6, '强风'],
      [17.2, 7, '疾风'],
      [20.8, 8, '大风'],
      [24.5, 9, '烈风'],
      [28.5, 10, '狂风'],
      [32.7, 11, '暴风'],
      [999, 12, '飓风'],
    ];
    for (const [limit, bf, name] of scales) {
      if (windSpeed < limit) return { bf, name };
    }
    return { bf: 12, name: '飓风' };
  }
}
