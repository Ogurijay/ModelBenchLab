// 16 分量多向 Gerstner + 浅水浅化 + 海岸冲刷 Swash 模型（CPU 与 GPU 100% 同源）
import { getShorelineZ, getTerrainHeight } from './terrain.js';

const G = 9.81;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// 16 组精心设计的海洋波谱（主涌浪指向 -Z 海岸方向 + 中尺度风浪 + 短重力波）
// angleDeg: 0 表示沿 -Z 正面拍岸，正值偏东，负值偏西
const RAW_WAVES = [
  // 远洋主涌浪组（Swell）：长波长、平稳有力，主要朝向沙漠海岸
  { wavelength: 78.0, amplitude: 0.28, steepness: 0.24, angleDeg: -10, phase: 0.4 },
  { wavelength: 56.0, amplitude: 0.23, steepness: 0.26, angleDeg: 14, phase: 2.1 },
  { wavelength: 42.0, amplitude: 0.19, steepness: 0.25, angleDeg: -22, phase: 4.3 },
  { wavelength: 33.0, amplitude: 0.15, steepness: 0.24, angleDeg: 6, phase: 1.2 },
  // 中尺度风浪组（Wind Waves）：制造自然不规则的交叉波谷与波峰
  { wavelength: 25.5, amplitude: 0.125, steepness: 0.25, angleDeg: -34, phase: 3.7 },
  { wavelength: 20.0, amplitude: 0.105, steepness: 0.26, angleDeg: 28, phase: 5.2 },
  { wavelength: 16.2, amplitude: 0.088, steepness: 0.26, angleDeg: -16, phase: 0.9 },
  { wavelength: 13.4, amplitude: 0.072, steepness: 0.25, angleDeg: 42, phase: 2.8 },
  { wavelength: 11.1, amplitude: 0.060, steepness: 0.25, angleDeg: -48, phase: 4.9 },
  { wavelength: 9.2, amplitude: 0.050, steepness: 0.24, angleDeg: 18, phase: 1.7 },
  // 短周期碎浪组（Chop）：增强近景立体波纹与浪峰质感
  { wavelength: 7.4, amplitude: 0.038, steepness: 0.24, angleDeg: -26, phase: 3.1 },
  { wavelength: 6.1, amplitude: 0.031, steepness: 0.23, angleDeg: 55, phase: 0.5 },
  { wavelength: 5.0, amplitude: 0.025, steepness: 0.22, angleDeg: -62, phase: 4.1 },
  { wavelength: 4.1, amplitude: 0.020, steepness: 0.22, angleDeg: 11, phase: 2.4 },
  { wavelength: 3.3, amplitude: 0.015, steepness: 0.20, angleDeg: -38, phase: 5.7 },
  { wavelength: 2.7, amplitude: 0.012, steepness: 0.19, angleDeg: 33, phase: 1.1 },
];

export const WAVES = RAW_WAVES.map((w) => {
  const rad = (w.angleDeg * Math.PI) / 180;
  // 0 deg -> (0, -1) 即朝向海岸 -Z 推进
  const dx = Math.sin(rad);
  const dz = -Math.cos(rad);
  const k = (2.0 * Math.PI) / w.wavelength;
  const omega = Math.sqrt(G * k);
  return {
    dx,
    dz,
    k,
    omega,
    amplitude: w.amplitude,
    steepness: w.steepness,
    phase: w.phase,
  };
});

// 打包成 Uniform vec4 数组供 GLSL 使用：
// uWaveA[i] = (dx, dz, k, omega)
// uWaveB[i] = (amplitude, steepness, phase, 0)
export function createWaveUniformArrays() {
  const waveA = [];
  const waveB = [];
  for (const w of WAVES) {
    waveA.push([w.dx, w.dz, w.k, w.omega]);
    waveB.push([w.amplitude, w.steepness, w.phase, 0.0]);
  }
  return { waveA, waveB };
}

// 岸边平行于海岸弧线的冲刷水舌（Swash Run-up）物理近似
// 返回 { lift, crestness, maxRunupHeight, retreatFoam }
export function sampleSwash(x, z, time, waveAmp) {
  const shoreZ = getShorelineZ(x);
  const d = z - shoreZ;
  // 仅在浅滩冲刷带生效（陆上 -16m 到 海中 +24m）
  const swashZone = smoothstep(-18.0, -4.0, d) * (1.0 - smoothstep(10.0, 28.0, d));

  // 沿海岸线略微错落的波群相位，让不同弧湾段依次拍岸
  const alongShift = 0.9 * Math.sin(x * 0.042 + 0.6) + 0.45 * Math.cos(x * 0.095 - 0.8);
  const p1 = d * 0.24 + time * 0.92 + alongShift;
  const p2 = d * 0.16 + time * 0.58 - alongShift * 0.7 + 1.9;

  // 非对称拍岸波形：快冲上、慢退下
  const s1 = Math.sin(p1 + 0.32 * Math.sin(p1));
  const s2 = Math.sin(p2 + 0.25 * Math.sin(p2));
  const combined = 0.64 * s1 + 0.36 * s2; // [-1, 1]

  const ampScale = 0.24 * Math.min(1.8, Math.max(0.25, waveAmp));
  const lift = swashZone * (0.38 + 0.62 * combined) * ampScale;

  // 最大可达湿润包络高度（决定湿沙镜面带的上边界）
  const maxRunupHeight = 0.28 + 0.36 * Math.min(1.8, waveAmp) + 0.06 * Math.sin(x * 0.08);
  // 退潮阶段（导数为负且刚经过高潮）产生细腻消散蕾丝泡沫
  const deriv = 0.64 * Math.cos(p1) + 0.36 * Math.cos(p2);
  const retreatFoam = swashZone * smoothstep(-0.2, 0.75, combined) * smoothstep(0.35, -0.55, deriv);

  return { lift, maxRunupHeight, retreatFoam, swashZone };
}

// CPU 端高精度海面采样（供浮体物理、相机防穿海与遥测使用）
export function sampleOcean(x, z, time, params) {
  const waveAmp = params.waveAmplitude ?? 1.0;
  const tideLevel = params.tideLevel ?? 0.0;

  const terrainY = getTerrainHeight(x, z);
  const stillDepth = tideLevel - terrainY;

  // 浅水衰减与轻度浅化（Shoaling）
  const depthAtten = smoothstep(-0.4, 4.2, stillDepth);
  const horizAtten = smoothstep(0.15, 3.2, stillDepth);
  // 在水深 1.2m ~ 4.5m 碎浪带，波高微幅抬升
  const shoalingBoost = 1.0 + 0.16 * smoothstep(0.5, 2.2, stillDepth) * (1.0 - smoothstep(2.6, 7.5, stillDepth));

  // 控制总陡度上限防止波峰自交
  const safeSteepScale = Math.min(1.0, 1.35 / Math.max(0.5, waveAmp));

  let dispX = 0.0;
  let dispY = 0.0;
  let dispZ = 0.0;

  let txX = 1.0, txY = 0.0, txZ = 0.0;
  let tzX = 0.0, tzY = 0.0, tzZ = 1.0;

  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    // 浅水波速略微减慢（色散浅化感）
    const speedScale = 0.72 + 0.28 * smoothstep(0.0, 8.0, stillDepth);
    const phase = w.k * (w.dx * x + w.dz * z) - w.omega * speedScale * time + w.phase;
    const c = Math.cos(phase);
    const s = Math.sin(phase);

    const amp = w.amplitude * waveAmp * depthAtten * shoalingBoost;
    const q = w.steepness * safeSteepScale * horizAtten;
    const qa = q * amp;
    const ka = w.k * amp;
    const qka = q * ka;

    dispX += w.dx * qa * c;
    dispY += amp * s;
    dispZ += w.dz * qa * c;

    // 偏导用于法线
    txX -= w.dx * w.dx * qka * s;
    txY += w.dx * ka * c;
    txZ -= w.dx * w.dz * qka * s;

    tzX -= w.dx * w.dz * qka * s;
    tzY += w.dz * ka * c;
    tzZ -= w.dz * w.dz * qka * s;
  }

  const swash = sampleSwash(x, z, time, waveAmp);
  const surfaceY = tideLevel + dispY + swash.lift;
  const waterDepth = surfaceY - terrainY;

  // 叉积求法线: normalize(tz × tx)
  const nx = tzY * txZ - tzZ * txY;
  const ny = tzZ * txX - tzX * txZ;
  const nz = tzX * txY - tzY * txX;
  const invN = 1.0 / (Math.hypot(nx, ny, nz) || 1.0);

  return {
    x: x + dispX,
    y: surfaceY,
    z: z + dispZ,
    terrainY,
    waterDepth,
    stillDepth,
    normal: { x: nx * invN, y: ny * invN, z: nz * invN },
    swash,
  };
}

// 导出与 CPU 100% 数学同源的 GLSL 冲刷与波浪代码段
export const WAVES_GLSL = /* glsl */ `
const int WAVE_COUNT = 16;

// 计算岸边平行于海岸弧线的冲刷水舌（Swash Run-up）
// 返回 vec4(swashLift, maxRunupHeight, retreatFoam, swashZone)
vec4 computeSwash(vec2 xz, float time, float waveAmp) {
  float shoreZ = getShorelineZ(xz.x);
  float d = xz.y - shoreZ;
  float swashZone = smoothstep(-18.0, -4.0, d) * (1.0 - smoothstep(10.0, 28.0, d));

  float alongShift = 0.9 * sin(xz.x * 0.042 + 0.6) + 0.45 * cos(xz.x * 0.095 - 0.8);
  float p1 = d * 0.24 + time * 0.92 + alongShift;
  float p2 = d * 0.16 + time * 0.58 - alongShift * 0.7 + 1.9;

  float s1 = sin(p1 + 0.32 * sin(p1));
  float s2 = sin(p2 + 0.25 * sin(p2));
  float combined = 0.64 * s1 + 0.36 * s2;

  float ampScale = 0.24 * clamp(waveAmp, 0.25, 1.8);
  float lift = swashZone * (0.38 + 0.62 * combined) * ampScale;

  float maxRunupHeight = 0.28 + 0.36 * min(1.8, waveAmp) + 0.06 * sin(xz.x * 0.08);
  float deriv = 0.64 * cos(p1) + 0.36 * cos(p2);
  float retreatFoam = swashZone * smoothstep(-0.2, 0.75, combined) * smoothstep(0.35, -0.55, deriv);

  return vec4(lift, maxRunupHeight, retreatFoam, swashZone);
}
`;
