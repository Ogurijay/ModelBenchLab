// 沙漠浅滩与水下沙洲解析地形模型（CPU 与 GLSL 100% 数学同源）
// 坐标系：X 沿海岸线，+Z 向深海，-Z 向沙漠腹地，Y 向上（平均海平面 Y = 0）

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function fract(x) {
  return x - Math.floor(x);
}

// 轻量快速确定性 2D 噪声（CPU 与 GLSL 逐 bit 级公式一致）
function hash21(px, pz) {
  const s = Math.sin(px * 127.1 + pz * 311.7) * 43758.5453123;
  return fract(s);
}

export function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uz = fz * fz * (3.0 - 2.0 * fz);
  const a = hash21(ix, iz);
  const b = hash21(ix + 1.0, iz);
  const c = hash21(ix, iz + 1.0);
  const d = hash21(ix + 1.0, iz + 1.0);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// 弯曲海岸线 Z 坐标：中部形成优雅弯月浅滩湾，东侧伸出金色沙咀，西侧微凸成岩岬
export function getShorelineZ(x) {
  let sz =
    13.5 * Math.sin(x * 0.0115 + 0.35) +
    7.0 * Math.sin(x * 0.024 - 1.15) +
    2.8 * Math.cos(x * 0.052 + 0.65);

  // 东侧 (x ≈ 72) 延伸向海的低缓沙咀（Sand Spit）
  const spitDx = (x - 74.0) / 42.0;
  sz += 16.5 * Math.exp(-spitDx * spitDx);

  // 西侧 (x ≈ -86) 温和海角
  const headDx = (x + 86.0) / 36.0;
  sz += 9.5 * Math.exp(-headDx * headDx);

  return sz;
}

// 非对称风成沙丘折脊（迎风面缓、背风面陡、脊线锐利流畅）
function duneRidge(p, sharpness = 0.022) {
  const skewed = p + 0.36 * Math.sin(p) + 0.09 * Math.sin(2.0 * p);
  const s = Math.sin(skewed);
  return 1.0 - Math.sqrt(s * s + sharpness);
}

// 主高程函数（单位：米）
export function getTerrainHeight(x, z) {
  const shoreZ = getShorelineZ(x);
  // d > 0 向海，d < 0 向沙漠腹地
  const d = z - shoreZ;

  // 1. 基础海床 + 宽阔极缓浅滩 + 沙滩坡度
  let h = 0.0;
  if (d >= 0.0) {
    // 海洋侧：0~28m 极缓浅滩（坡度 ~3.3%），随后逐步变深进入中深海与远洋
    const shoalDrop = -0.033 * d;
    const midDrop = -0.068 * Math.max(0.0, d - 28.0) * smoothstep(22.0, 75.0, d);
    const deepDrop = -0.085 * Math.max(0.0, d - 95.0) * smoothstep(85.0, 210.0, d);
    h = shoalDrop + midDrop + deepDrop;
    // 远海最大深度平稳钳位在约 -46m，避免极端深度导致浮点精度浪费
    h = Math.max(h, -46.0);
  } else {
    // 陆地侧：0~-18m 为细腻宽缓的湿沙/干沙海滩（坡度 ~4.4%），随后平滑抬升进入沙漠基地
    const landDist = -d;
    const beachSlope = 0.044 * landDist;
    const berm = 0.34 * Math.exp(-Math.pow((landDist - 13.5) / 7.5, 2.0));
    const desertBase = 0.042 * Math.max(0.0, landDist - 22.0) * smoothstep(18.0, 85.0, landDist);
    h = beachSlope + berm + desertBase;
  }

  // 2. 浅滩水下沙洲与潮汐浅沟（造就航拍与近景绝美的翠绿-蓝绿渐变条纹！）
  const shoalBand = smoothstep(4.0, 18.0, d) * (1.0 - smoothstep(48.0, 92.0, d));
  if (shoalBand > 0.0001) {
    const barWarp = 8.5 * Math.sin(x * 0.022 + 0.5) + 4.0 * Math.cos(x * 0.047);
    // 第一道离岸浅沙洲（距岸 ~26m，水深仅 0.4~0.8m）
    const bar1 = Math.exp(-Math.pow((d - (25.0 + barWarp * 0.45)) / 9.5, 2.0));
    // 第二道外侧浅滩沙脊（距岸 ~52m）
    const bar2 = Math.exp(-Math.pow((d - (52.0 - barWarp * 0.35)) / 13.0, 2.0));
    // 潮汐水道略微切开沙洲，制造真实天然流道
    const channelCut = Math.exp(-Math.pow((x - 10.0 - 0.18 * d) / 15.0, 2.0));
    const shoalMod = (0.48 * bar1 + 0.62 * bar2) * (1.0 - 0.52 * channelCut);
    h += shoalBand * shoalMod;

    // 浅滩海底轻柔水下大沙波（megaripples）
    const subRip = (valueNoise2D(x * 0.09, z * 0.09) - 0.5) * 0.14;
    h += shoalBand * subRip;
  }

  // 3. 海岸线微型海滩弧（Beach Cusps），让冲上岸的波浪前缘呈优美月牙弧
  const cuspBand = Math.exp(-Math.pow(d / 11.0, 2.0));
  h += cuspBand * 0.085 * Math.sin(x * 0.19 + 0.4 * Math.sin(x * 0.04));

  // 4. 沙漠风成沙丘系统（仅在陆地内侧 d < -14m 平滑升起）
  const foreduneMask = smoothstep(-13.0, -42.0, d);
  const megaDuneMask = smoothstep(-30.0, -92.0, d);

  if (foreduneMask > 0.0001) {
    // 沿主风向旋转沙丘坐标系（东南/西南海风塑形）
    const rx1 = x * 0.86 + z * 0.51;
    const rz1 = -x * 0.51 + z * 0.86;

    // 温和域扭曲，形成自然的月牙形弯曲沙脊线
    const warpA = 14.0 * Math.sin(rx1 * 0.014 + 0.7) + 6.5 * Math.cos(rz1 * 0.019 - 0.4);
    const warpB = 9.0 * Math.sin(rz1 * 0.017 + 1.2) - 5.0 * Math.sin(rx1 * 0.023);

    // 前缘过渡沙丘（高度 3.5 ~ 8.5m，自然连接海滩与后方巨型沙丘）
    const forePhase = (rz1 + warpB * 0.65) * 0.082 + 0.45 * Math.sin((rx1 + warpA) * 0.032);
    const foreRidge = duneRidge(forePhase, 0.035);
    const foreMod = 0.65 + 0.35 * valueNoise2D(x * 0.015 + 3.1, z * 0.015 - 2.4);
    h += foreduneMask * foreRidge * 5.8 * foreMod;

    // 后方巍峨主沙丘群（高度 16 ~ 38m，丝滑流畅的纳米布风成沙脊！）
    if (megaDuneMask > 0.0001) {
      const megaPhase1 = (rz1 * 0.78 + rx1 * 0.28 + warpA * 1.15) * 0.036;
      const megaRidge1 = duneRidge(megaPhase1, 0.032);

      const megaPhase2 = (rx1 * 0.65 - rz1 * 0.42 + warpB * 1.25) * 0.024 + 1.4;
      const megaRidge2 = duneRidge(megaPhase2, 0.036);

      // 组合星形/新月形沙脊，既宏伟又绝不规则重复
      const combinedMega = Math.max(megaRidge1 * 0.88, megaRidge2 * 0.76) + 0.26 * megaRidge1 * megaRidge2;
      const macroAmp = 14.5 + 15.5 * valueNoise2D(x * 0.0055 + 7.2, z * 0.0055 + 1.8);
      // 越深入沙漠内陆，沙丘略微更巍峨
      const depthBoost = 1.0 + 0.45 * smoothstep(-95.0, -340.0, d);
      h += megaDuneMask * combinedMega * macroAmp * depthBoost;

      // 在海岸湾右后方 (x ≈ 55, z ≈ -95) 和左后方 (x ≈ -68, z ≈ -115) 塑造两座标志性黄金主沙峰，构图极佳
      const peak1 = Math.exp(-(Math.pow((x - 52.0) / 58.0, 2.0) + Math.pow((z + 96.0) / 48.0, 2.0)));
      const peak2 = Math.exp(-(Math.pow((x + 76.0) / 66.0, 2.0) + Math.pow((z + 124.0) / 56.0, 2.0)));
      h += megaDuneMask * (peak1 * 11.5 + peak2 * 13.0);
    }

    // 中尺度沙坡自然不规则起伏
    const mediumSand = (valueNoise2D(x * 0.042, z * 0.042) - 0.5) * 0.65;
    h += foreduneMask * mediumSand;
  }

  return h;
}

// 中心差分法线
export function getTerrainNormal(x, z, eps = 0.35) {
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2.0 * eps;
  const nz = hD - hU;
  const invLen = 1.0 / Math.hypot(nx, ny, nz);
  return { x: nx * invLen, y: ny * invLen, z: nz * invLen };
}

// 导出与 CPU 100% 数学同源的 GLSL 地形代码段，供海面与沙漠着色器直接复用
export const TERRAIN_GLSL = /* glsl */ `
float tHash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float tValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = tHash21(i);
  float b = tHash21(i + vec2(1.0, 0.0));
  float c = tHash21(i + vec2(0.0, 1.0));
  float d = tHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float getShorelineZ(float x) {
  float sz = 13.5 * sin(x * 0.0115 + 0.35)
           + 7.0 * sin(x * 0.024 - 1.15)
           + 2.8 * cos(x * 0.052 + 0.65);
  float spitDx = (x - 74.0) / 42.0;
  sz += 16.5 * exp(-spitDx * spitDx);
  float headDx = (x + 86.0) / 36.0;
  sz += 9.5 * exp(-headDx * headDx);
  return sz;
}

float tDuneRidge(float p, float sharpness) {
  float skewed = p + 0.36 * sin(p) + 0.09 * sin(2.0 * p);
  float s = sin(skewed);
  return 1.0 - sqrt(s * s + sharpness);
}

float getTerrainHeight(vec2 xz) {
  float x = xz.x;
  float z = xz.y;
  float shoreZ = getShorelineZ(x);
  float d = z - shoreZ;

  float h = 0.0;
  if (d >= 0.0) {
    float shoalDrop = -0.033 * d;
    float midDrop = -0.068 * max(0.0, d - 28.0) * smoothstep(22.0, 75.0, d);
    float deepDrop = -0.085 * max(0.0, d - 95.0) * smoothstep(85.0, 210.0, d);
    h = max(shoalDrop + midDrop + deepDrop, -46.0);
  } else {
    float landDist = -d;
    float beachSlope = 0.044 * landDist;
    float berm = 0.34 * exp(-pow((landDist - 13.5) / 7.5, 2.0));
    float desertBase = 0.042 * max(0.0, landDist - 22.0) * smoothstep(18.0, 85.0, landDist);
    h = beachSlope + berm + desertBase;
  }

  float shoalBand = smoothstep(4.0, 18.0, d) * (1.0 - smoothstep(48.0, 92.0, d));
  if (shoalBand > 0.0001) {
    float barWarp = 8.5 * sin(x * 0.022 + 0.5) + 4.0 * cos(x * 0.047);
    float bar1 = exp(-pow((d - (25.0 + barWarp * 0.45)) / 9.5, 2.0));
    float bar2 = exp(-pow((d - (52.0 - barWarp * 0.35)) / 13.0, 2.0));
    float channelCut = exp(-pow((x - 10.0 - 0.18 * d) / 15.0, 2.0));
    float shoalMod = (0.48 * bar1 + 0.62 * bar2) * (1.0 - 0.52 * channelCut);
    h += shoalBand * shoalMod;
    float subRip = (tValueNoise(xz * 0.09) - 0.5) * 0.14;
    h += shoalBand * subRip;
  }

  float cuspBand = exp(-pow(d / 11.0, 2.0));
  h += cuspBand * 0.085 * sin(x * 0.19 + 0.4 * sin(x * 0.04));

  float foreduneMask = smoothstep(-13.0, -42.0, d);
  float megaDuneMask = smoothstep(-30.0, -92.0, d);

  if (foreduneMask > 0.0001) {
    float rx1 = x * 0.86 + z * 0.51;
    float rz1 = -x * 0.51 + z * 0.86;
    float warpA = 14.0 * sin(rx1 * 0.014 + 0.7) + 6.5 * cos(rz1 * 0.019 - 0.4);
    float warpB = 9.0 * sin(rz1 * 0.017 + 1.2) - 5.0 * sin(rx1 * 0.023);

    float forePhase = (rz1 + warpB * 0.65) * 0.082 + 0.45 * sin((rx1 + warpA) * 0.032);
    float foreRidge = tDuneRidge(forePhase, 0.035);
    float foreMod = 0.65 + 0.35 * tValueNoise(xz * 0.015 + vec2(3.1, -2.4));
    h += foreduneMask * foreRidge * 5.8 * foreMod;

    if (megaDuneMask > 0.0001) {
      float megaPhase1 = (rz1 * 0.78 + rx1 * 0.28 + warpA * 1.15) * 0.036;
      float megaRidge1 = tDuneRidge(megaPhase1, 0.032);
      float megaPhase2 = (rx1 * 0.65 - rz1 * 0.42 + warpB * 1.25) * 0.024 + 1.4;
      float megaRidge2 = tDuneRidge(megaPhase2, 0.036);

      float combinedMega = max(megaRidge1 * 0.88, megaRidge2 * 0.76) + 0.26 * megaRidge1 * megaRidge2;
      float macroAmp = 14.5 + 15.5 * tValueNoise(xz * 0.0055 + vec2(7.2, 1.8));
      float depthBoost = 1.0 + 0.45 * smoothstep(-95.0, -340.0, d);
      h += megaDuneMask * combinedMega * macroAmp * depthBoost;

      float p1x = (x - 52.0) / 58.0;
      float p1z = (z + 96.0) / 48.0;
      float peak1 = exp(-(p1x * p1x + p1z * p1z));
      float p2x = (x + 76.0) / 66.0;
      float p2z = (z + 124.0) / 56.0;
      float peak2 = exp(-(p2x * p2x + p2z * p2z));
      h += megaDuneMask * (peak1 * 11.5 + peak2 * 13.0);
    }

    float mediumSand = (tValueNoise(xz * 0.042) - 0.5) * 0.65;
    h += foreduneMask * mediumSand;
  }

  return h;
}

vec3 getTerrainNormal(vec2 xz) {
  float eps = 0.45;
  float hL = getTerrainHeight(xz - vec2(eps, 0.0));
  float hR = getTerrainHeight(xz + vec2(eps, 0.0));
  float hD = getTerrainHeight(xz - vec2(0.0, eps));
  float hU = getTerrainHeight(xz + vec2(0.0, eps));
  return normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
}
`;
