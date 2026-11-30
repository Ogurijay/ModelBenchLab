// 确定性随机数、JONSWAP 风浪谱 + 涌浪谱、色散量化与蒲福风级
// 供 GPU 三级 Cascade FFT 与 CPU 低频同步逆 FFT 共享同一份频谱事实源

export const GRAVITY = 9.81;
export const REPEAT_PERIOD = 600.0; // 秒，ω 量化周期，保证长时间运行无相位漂移
export const OMEGA_STEP = (2.0 * Math.PI) / REPEAT_PERIOD;

// 三个波数区间首尾相接，并为中高频级联配置平滑阻尼权重以呈现长涌与细浪并存的液态海面
export const CASCADES = [
  { index: 0, L: 240.0, kMin: 0.0,  kMax: 0.48, gain: 1.05 },
  { index: 1, L: 56.0,  kMin: 0.48, kMax: 2.25, gain: 0.56 },
  { index: 2, L: 15.0,  kMin: 2.25, kMax: 12.0, gain: 0.24 }
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussianPair(rand) {
  let u1 = 0;
  let u2 = 0;
  while (u1 <= 1e-7) u1 = rand();
  u2 = rand();
  const mag = Math.sqrt(-2.0 * Math.log(u1));
  const ang = 2.0 * Math.PI * u2;
  return [mag * Math.cos(ang), mag * Math.sin(ang)];
}

/**
 * 深水重力-毛细波色散关系并量化到 OMEGA_STEP 的整数倍
 */
export function dispersionOmega(k) {
  if (k <= 1e-6) return 0.0;
  const km = 370.0; // 毛细波特征波数 (rad/m)
  const raw = Math.sqrt(GRAVITY * k * (1.0 + (k * k) / (km * km)));
  const q = Math.max(1, Math.round(raw / OMEGA_STEP));
  return q * OMEGA_STEP;
}

/**
 * JONSWAP 风浪频谱 S(ω) (Hasselmann et al. 1973)
 */
export function jonswapFrequencySpectrum(omega, windSpeed, fetchKm) {
  const U10 = Math.max(0.5, windSpeed);
  const F = Math.max(5.0, fetchKm) * 1000.0;
  const dimFetch = (GRAVITY * F) / (U10 * U10);
  const alpha = 0.076 * Math.pow(dimFetch, -0.22);
  const omegaP = 22.0 * (GRAVITY / U10) * Math.pow(dimFetch, -0.33);
  if (omega <= 1e-4) return 0;

  const sigma = omega <= omegaP ? 0.07 : 0.09;
  const r = Math.exp(-Math.pow(omega - omegaP, 2) / (2.0 * sigma * sigma * omegaP * omegaP));
  const maturity = Math.min(1.0, dimFetch / 18000.0);
  const gamma = 3.3 * (1.0 - 0.55 * maturity);

  const pm = (alpha * GRAVITY * GRAVITY / Math.pow(omega, 5)) *
    Math.exp(-1.25 * Math.pow(omegaP / omega, 4));
  return pm * Math.pow(gamma, r);
}

/**
 * 涌浪窄带频谱（给定有效波高 Hs 与峰周期 Tp 的高斯包络）
 */
export function swellFrequencySpectrum(omega, swellHeight, swellPeriod) {
  if (swellHeight <= 0.01 || omega <= 1e-4) return 0;
  const omegaP = (2.0 * Math.PI) / Math.max(4.0, swellPeriod);
  const sigma = 0.11 * omegaP;
  const variance = (swellHeight * swellHeight) / 16.0;
  const norm = 1.0 / (Math.sqrt(2.0 * Math.PI) * sigma);
  return variance * norm * Math.exp(-Math.pow(omega - omegaP, 2) / (2.0 * sigma * sigma));
}

/**
 * 余弦幂次方向分布 D(ω, θ)
 */
function directionalSpread(theta, windAngleRad, spreadControl = 1.0) {
  let d = theta - windAngleRad;
  while (d > Math.PI) d -= 2.0 * Math.PI;
  while (d < -Math.PI) d += 2.0 * Math.PI;
  const c = Math.cos(0.5 * d);
  if (c <= 0) return 0;
  const p = Math.max(2.0, 6.5 * spreadControl);
  const norm = 0.318309886 * (0.5 * p + 0.5);
  return norm * Math.pow(c, p);
}

/**
 * 为单个 Cascade 生成初始复振幅纹理数据 h0 (N×N×4) 与角频率表 omega (N×N)
 * h0 每个纹素存放: [h0_re, h0_im, h0_minus_k_re, -h0_minus_k_im]
 */
export function buildCascadeSpectrum(N, cascade, sea, seed = 20261029) {
  const { L, kMin, kMax, index, gain = 1.0 } = cascade;
  const h0 = new Float32Array(N * N * 4);
  const omegaArr = new Float32Array(N * N);

  const windRad = ((sea.windDir ?? 30) * Math.PI) / 180.0;
  const swellRad = ((sea.swellDir ?? -25) * Math.PI) / 180.0;
  const windSpeed = Math.max(0.5, sea.windSpeed ?? 8.5);
  const fetchKm = Math.max(10, sea.fetchKm ?? 160);
  const spread = Math.max(0.3, sea.spread ?? 1.0);
  const swellHeight = Math.max(0, sea.swellHeight ?? 0.6);
  const swellPeriod = Math.max(4.5, sea.swellPeriod ?? 10.5);
  const damping = Math.max(0.001, sea.damping ?? 0.008);

  const dk = (2.0 * Math.PI) / L;
  const half = N >> 1;

  const gaussRe = new Float32Array(N * N);
  const gaussIm = new Float32Array(N * N);
  const rand = mulberry32(seed + index * 10007);
  for (let i = 0; i < N * N; i++) {
    const [gr, gi] = gaussianPair(rand);
    gaussRe[i] = gr;
    gaussIm[i] = gi;
  }

  function evalAmplitude(nx, nz) {
    if (Math.abs(nx) >= half || Math.abs(nz) >= half) return 0.0;
    const kx = nx * dk;
    const kz = nz * dk;
    const k = Math.hypot(kx, kz);
    if (k < 1e-6 || k < kMin || k >= kMax) return 0.0;

    const w = Math.sqrt(GRAVITY * k);
    const dwdk = 0.5 * GRAVITY / w;
    const theta = Math.atan2(kz, kx);

    const sWind = jonswapFrequencySpectrum(w, windSpeed, fetchKm) *
      directionalSpread(theta, windRad, spread);
    const sSwell = swellFrequencySpectrum(w, swellHeight, swellPeriod) *
      directionalSpread(theta, swellRad, spread * 1.55);

    const S = sWind + sSwell;
    // 高波数毛细阻尼，抑制短波斜率发散导致的椒盐噪声
    const shortWaveRollOff = Math.exp(-k * k * damping * damping) / (1.0 + 0.06 * k * k);
    const psi = (S * dwdk / k) * shortWaveRollOff;
    return gain * Math.sqrt(Math.max(0.0, 2.0 * psi * dk * dk));
  }

  for (let j = 0; j < N; j++) {
    const nz = j - half;
    const conjJ = (N - j) % N;
    for (let i = 0; i < N; i++) {
      const nx = i - half;
      const conjI = (N - i) % N;

      const idx = j * N + i;
      const conjIdx = conjJ * N + conjI;

      const k = Math.hypot(nx * dk, nz * dk);
      omegaArr[idx] = dispersionOmega(k);

      const amp = evalAmplitude(nx, nz) * 0.70710678;
      const ampMinus = evalAmplitude(-nx, -nz) * 0.70710678;

      const base = idx * 4;
      h0[base + 0] = gaussRe[idx] * amp;
      h0[base + 1] = gaussIm[idx] * amp;
      h0[base + 2] = gaussRe[conjIdx] * ampMinus;
      h0[base + 3] = -gaussIm[conjIdx] * ampMinus;
    }
  }

  return { h0, omega: omegaArr, L, N, cascadeIndex: index };
}

/**
 * 蒲福风级与海况摘要计算
 */
export function beaufort(windSpeed) {
  const u = Math.max(0, windSpeed);
  const table = [
    [0.3, 0, '无风 · 镜海'],
    [1.6, 1, '软风 · 微澜'],
    [3.4, 2, '轻风 · 小波'],
    [5.5, 3, '微风 · 碎浪'],
    [8.0, 4, '和风 · 白沫初现'],
    [10.8, 5, '清劲风 · 中浪'],
    [13.9, 6, '强风 · 大浪白冠'],
    [17.2, 7, '疾风 · 巨浪翻卷'],
    [20.8, 8, '大风 · 浪沫飞溅'],
    [24.5, 9, '烈风 · 狂涛'],
    [99.0, 10, '暴风 · 怒海']
  ];
  for (const [limit, scale, label] of table) {
    if (u < limit) return { scale, label };
  }
  return { scale: 10, label: '暴风 · 怒海' };
}

export function computeSeaMetrics(sea) {
  const U10 = Math.max(0.5, sea.windSpeed ?? 8.5);
  const F = Math.max(5.0, sea.fetchKm ?? 160) * 1000.0;
  const dimFetch = (GRAVITY * F) / (U10 * U10);
  const omegaP = 22.0 * (GRAVITY / U10) * Math.pow(dimFetch, -0.33);
  const tpWind = (2.0 * Math.PI) / omegaP;
  const hsWind = Math.min(0.24 * (U10 * U10) / GRAVITY, 0.0016 * Math.sqrt(F / GRAVITY) * U10);
  const hsSwell = Math.max(0, sea.swellHeight ?? 0.6);
  const hs = Math.sqrt(hsWind * hsWind + hsSwell * hsSwell);
  const tp = hsSwell > hsWind ? (sea.swellPeriod ?? tpWind) : tpWind;
  const bf = beaufort(U10);
  return {
    hs: +hs.toFixed(2),
    tp: +tp.toFixed(1),
    beaufortScale: bf.scale,
    beaufortLabel: bf.label
  };
}
