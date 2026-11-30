// 海洋海况与大气光学预设 + CPU/GPU 同源海底地形与浅滩折减函数

export const ISLAND_CENTER = { x: -118.0, z: -106.0 };

/**
 * CPU 端海底与礁岛高程函数（单位：米，平均海平面 y = 0）
 * 与下方 SEABED_GLSL 严格逐项同源：
 * - 外海深水区约 -42m ~ -35m
 * - 灯塔岬角 (-118, -106) 为低矮宽阔的多脊玄武岩海岬（台地顶高约 +7.4m，坡度自然舒展，带东南向次级岩礁）
 */
export function getSeabedHeight(x, z) {
  const dx = x - ISLAND_CENTER.x;
  const dz = z - ISLAND_CENTER.z;
  const r = Math.hypot(dx, dz);
  const ang = Math.atan2(dz, dx);

  // 自然不规则海岬海岸线凹凸
  const coastWarp =
    1.0 +
    0.22 * Math.sin(ang * 2.0 + 0.5) +
    0.14 * Math.cos(ang * 3.0 - 1.1) +
    0.08 * Math.sin(ang * 6.0 + 1.9);
  const effR = r / Math.max(coastWarp, 0.45);

  // 宽缓水下礁盘基座 + 平顶海岬台地 (使用超椭圆平顶抑制尖锥感，最高海拔 ~ +7.4m)
  const reefBase = 34.5 * Math.exp(-Math.pow(effR / 92.0, 1.75));
  const headland = 15.2 * Math.exp(-Math.pow(effR / 34.0, 3.1));

  // 西南与东南两侧低矮伴生礁石脊
  const westDx = x - (ISLAND_CENTER.x - 32.0);
  const westDz = z - (ISLAND_CENTER.z + 12.0);
  const westOutcrop = 9.5 * Math.exp(-(westDx * westDx + westDz * westDz) / 520.0);

  const sx = x - (ISLAND_CENTER.x + 38.0);
  const sz = z - (ISLAND_CENTER.z + 32.0);
  const shoalSpit = 11.5 * Math.exp(-(sx * sx + sz * sz) / 1150.0);

  // 远海海床起伏
  const abyssal =
    -42.0 +
    2.8 * Math.sin(x * 0.011 + z * 0.008) +
    1.9 * Math.cos(x * 0.019 - z * 0.015);

  return abyssal + reefBase + headland + westOutcrop + shoalSpit;
}

/**
 * 浅水破浪与振幅折减系数（岸际防穿模平滑衰减）
 */
export function getCoastalWaveDamping(seabedY) {
  const stillDepth = Math.max(0.0, -seabedY);
  const t = Math.min(1.0, Math.max(0.0, stillDepth / 6.0));
  return 0.06 + 0.94 * (t * t * (3.0 - 2.0 * t));
}

export const SEABED_GLSL = /* glsl */ `
const vec2 ISLAND_POS = vec2(-118.0, -106.0);

float getSeabedHeight(vec2 xz) {
  vec2 d = xz - ISLAND_POS;
  float r = length(d);
  float ang = atan(d.y, d.x);

  float coastWarp = 1.0
    + 0.22 * sin(ang * 2.0 + 0.5)
    + 0.14 * cos(ang * 3.0 - 1.1)
    + 0.08 * sin(ang * 6.0 + 1.9);
  float effR = r / max(coastWarp, 0.45);

  float reefBase = 34.5 * exp(-pow(max(effR / 92.0, 0.0), 1.75));
  float headland = 15.2 * exp(-pow(max(effR / 34.0, 0.0), 3.1));

  vec2 wd = xz - (ISLAND_POS + vec2(-32.0, 12.0));
  float westOutcrop = 9.5 * exp(-dot(wd, wd) / 520.0);

  vec2 sd = xz - (ISLAND_POS + vec2(38.0, 32.0));
  float shoalSpit = 11.5 * exp(-dot(sd, sd) / 1150.0);

  float abyssal = -42.0
    + 2.8 * sin(xz.x * 0.011 + xz.y * 0.008)
    + 1.9 * cos(xz.x * 0.019 - xz.y * 0.015);

  return abyssal + reefBase + headland + westOutcrop + shoalSpit;
}

float getCoastalWaveDamping(float seabedY) {
  float stillDepth = max(0.0, -seabedY);
  float t = clamp(stillDepth / 6.0, 0.0, 1.0);
  return 0.06 + 0.94 * (t * t * (3.0 - 2.0 * t));
}
`;

export const OCEAN_PRESETS = {
  calm: {
    id: 'calm',
    label: '晴空蔚蓝',
    windSpeed: 8.6,
    windAngle: 34,
    waveScale: 0.96,
    choppiness: 0.78,
    swell: 0.58,
    capillary: 1.05,
    sunElev: 28.0,
    sunAzimuth: 196,
    cloudCover: 0.30,
    fogDensity: 0.06,
    sss: 1.42,
    foam: 0.96,
    biolum: 0.0,
    rainIntensity: 0.0,
    stormDarkness: 0.0,
  },
  sunset: {
    id: 'sunset',
    label: '鎏金落日',
    windSpeed: 9.4,
    windAngle: 28,
    waveScale: 1.04,
    choppiness: 0.80,
    swell: 0.68,
    capillary: 1.05,
    sunElev: 6.5,
    sunAzimuth: 205,
    cloudCover: 0.42,
    fogDensity: 0.11,
    sss: 1.48,
    foam: 0.98,
    biolum: 0.0,
    rainIntensity: 0.0,
    stormDarkness: 0.0,
  },
  tradewind: {
    id: 'tradewind',
    label: '碧海劲风',
    windSpeed: 14.8,
    windAngle: 48,
    waveScale: 1.22,
    choppiness: 0.92,
    swell: 1.02,
    capillary: 1.32,
    sunElev: 36.0,
    sunAzimuth: 178,
    cloudCover: 0.44,
    fogDensity: 0.09,
    sss: 1.45,
    foam: 1.32,
    biolum: 0.0,
    rainIntensity: 0.0,
    stormDarkness: 0.04,
  },
  fog: {
    id: 'fog',
    label: '浓雾灯塔',
    windSpeed: 7.4,
    windAngle: 18,
    waveScale: 0.88,
    choppiness: 0.68,
    swell: 0.82,
    capillary: 0.85,
    sunElev: 3.5,
    sunAzimuth: 122,
    cloudCover: 0.82,
    fogDensity: 0.68,
    sss: 0.90,
    foam: 0.92,
    biolum: 0.0,
    rainIntensity: 0.06,
    stormDarkness: 0.28,
  },
  storm: {
    id: 'storm',
    label: '狂澜雷暴',
    windSpeed: 24.5,
    windAngle: 62,
    waveScale: 1.48,
    choppiness: 1.00,
    swell: 1.75,
    capillary: 1.60,
    sunElev: 7.5,
    sunAzimuth: 215,
    cloudCover: 0.94,
    fogDensity: 0.46,
    sss: 0.95,
    foam: 1.65,
    biolum: 0.0,
    rainIntensity: 1.0,
    stormDarkness: 0.82,
  },
  biolum: {
    id: 'biolum',
    label: '星夜荧光',
    windSpeed: 10.6,
    windAngle: 36,
    waveScale: 1.08,
    choppiness: 0.86,
    swell: 0.76,
    capillary: 1.08,
    sunElev: -9.5,
    sunAzimuth: 215,
    cloudCover: 0.18,
    fogDensity: 0.08,
    sss: 0.55,
    foam: 0.78,
    biolum: 1.75,
    rainIntensity: 0.0,
    stormDarkness: 0.0,
  },
};
