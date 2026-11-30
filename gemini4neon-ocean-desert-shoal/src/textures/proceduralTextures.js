// 高分辨率无缝程序化 PBR 物理纹理工坊（零外部资产、纯内存极速烘焙、严格无缝平铺 + Mipmap + 各向异性过滤）
// 1. foamTexture (512x512 RGBA): R=浓厚翻卷泡沫, G=多孔蜂窝气泡网, B=细碎蕾丝水沫, A=泡沫微高度
// 2. sandRippleNormalMap (512x512): 带自然 Y 型分叉的风成沙纹法线图
// 3. sandMicroAlbedoMap (512x512): 多尺度细沙颗粒与氧化铁微色差
// 4. sandstoneAlbedoMap / sandstoneNormalMap (512x512): 水平沉积岩层理风化砂岩贴图
// 5. weatheredWoodAlbedoMap / weatheredWoodNormalMap (512x512): 海盐风化开裂老木板贴图
// 6. causticsTexture (512x512): 高频光学聚焦焦散光丝纹理
import * as THREE from 'three/webgpu';

// 严格周期性 2D 哈希（保证 u=0 与 u=period 完全相等，零接缝！）
function hashTile(ix, iy, px, py, seed) {
  const wx = ((ix % px) + px) % px;
  const wy = ((iy % py) + py) % py;
  let n = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// 严格周期无缝平滑值噪声
function tileNoise(u, v, freqX, freqY, seed) {
  const x = u * freqX;
  const y = v * freqY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hashTile(ix, iy, freqX, freqY, seed);
  const b = hashTile(ix + 1, iy, freqX, freqY, seed);
  const c = hashTile(ix, iy + 1, freqX, freqY, seed);
  const d = hashTile(ix + 1, iy + 1, freqX, freqY, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function tileFbm(u, v, baseFreq, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(u, v, freq, freq, seed + o * 31);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

// 严格周期无缝 Worley / Cellular 距离场（返回 [F1, F2 - F1]，用于气泡孔洞与光学焦散光丝！）
function tileWorley(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 10.0;
  let f2 = 10.0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const rx = hashTile(cx, cy, cells, cells, seed);
      const ry = hashTile(cx, cy, cells, cells, seed + 97);
      const px = cx + rx;
      const py = cy + ry;
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return [f1, f2 - f1];
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// 从无缝高度场生成高质量法线图 DataTexture
function buildNormalTextureFromHeight(heightField, size, strength) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heightField[y * size + xm];
      const hR = heightField[y * size + xp];
      const hD = heightField[ym * size + x];
      const hU = heightField[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const inv = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * inv * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function makeDataTexture(data, size, isSRGB = false) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 1. 照片级自然粉状海浪泡沫图集 (512x512 RGBA，彻底弃用规则几何 Worley 网格！)
// R: 柔和丝绒粉状湍流浪花云（多八度 Curl-warped FBM，模拟真实翻卷细腻白沫）
// G: 自然有机细微气泡侵蚀层（高频柔和细泡，绝无多边形蜘蛛网假格子！）
// B: 沿水流轻柔拉长的淡白消散水沫丝纹（浪退后水中柔和飘散的极淡泡沫雾痕）
// A: 柔和泡沫立体厚度（用于微弱自然光影，避免塑料硬块感）
function createFoamTexture(size = 512) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // 多级柔和流体卷曲扭曲（模拟真实海浪翻卷湍流）
      const w1x = (tileFbm(u, v, 4, 3, 17) - 0.5) * 0.18;
      const w1y = (tileFbm(u + 0.37, v + 0.19, 4, 3, 31) - 0.5) * 0.18;
      const su = u + w1x;
      const sv = v + w1y;

      const w2x = (tileFbm(su, sv, 10, 3, 59) - 0.5) * 0.065;
      const w2y = (tileFbm(su + 0.23, sv - 0.31, 10, 3, 73) - 0.5) * 0.065;
      const fu = su + w2x;
      const fv = sv + w2y;

      // R: 柔和粉状多尺度湍流泡沫（无硬边块状，边缘如真实浪花般羽毛柔和渐变）
      const cloudMacro = tileFbm(fu, fv, 6, 4, 97);
      const cloudMid = tileFbm(fu, fv, 18, 3, 131);
      const powderyFroth = smoothstep(0.24, 0.80, cloudMacro * 0.58 + cloudMid * 0.42);

      // G: 有机微小气孔侵蚀纹理（高频细腻 FBM + 微粒噪点，像真实千万微小气泡聚集而非大格子）
      const fineA = tileFbm(fu, fv, 28, 3, 173);
      const fineB = tileNoise(u, v, 72, 72, 229);
      const fineC = tileNoise(u, v, 144, 144, 281);
      const organicPores = clamp01(fineA * 0.52 + fineB * 0.30 + fineC * 0.18);

      // B: 沿水流方向（V 轴）轻柔拉长的消散气雾丝纹（低对比、高自然度）
      const streakA = tileNoise(fu, fv, 20, 6, 337);
      const streakB = tileNoise(fu + 0.15, fv - 0.22, 40, 12, 397);
      const streakMask = tileFbm(u, v, 8, 3, 449);
      const softStreaks = smoothstep(0.32, 0.78, (streakA * 0.58 + streakB * 0.42) * (0.55 + 0.65 * streakMask));

      // A: 柔和泡沫厚度
      const thickness = clamp01(powderyFroth * 0.68 + organicPores * 0.32);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(powderyFroth * 255);
      data[idx + 1] = Math.round(organicPores * 255);
      data[idx + 2] = Math.round(softStreaks * 255);
      data[idx + 3] = Math.round(thickness * 255);
    }
  }
  return makeDataTexture(data, size, false);
}

// 2. 柔和自然的水下光学焦散纹理 (512x512 RGBA，温和柔和光斑，告别霓虹硬网格！)
function createCausticsTexture(size = 512) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const wx = (tileFbm(u, v, 4, 2, 701) - 0.5) * 0.10;
      const wy = (tileFbm(u + 0.4, v + 0.2, 4, 2, 733) - 0.5) * 0.10;

      const [, e1] = tileWorley(u + wx, v + wy, 9, 809);
      const [, e2] = tileWorley(u - wy * 0.8 + 0.37, v + wx * 0.8 + 0.19, 14, 863);

      // 柔和聚焦光带（指数温和、不过分尖锐生硬）
      const strand1 = Math.pow(1.0 - smoothstep(0.0, 0.34, e1), 2.1);
      const strand2 = Math.pow(1.0 - smoothstep(0.0, 0.32, e2), 2.2);
      const combined = clamp01(strand1 * 0.55 + strand2 * 0.50 + strand1 * strand2 * 0.75);

      const [, e3] = tileWorley(u + 0.19 - wx, v + 0.43 + wy, 12, 919);
      const strand3 = Math.pow(1.0 - smoothstep(0.0, 0.33, e3), 2.1);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(combined * 255);
      data[idx + 1] = Math.round(clamp01(strand3) * 255);
      data[idx + 2] = Math.round(clamp01((strand1 + strand3) * 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  return makeDataTexture(data, size, false);
}

// 3. 沙漠自然分叉风成沙纹法线图 + 微观砂粒色差图 (512x512)
function createDesertSandTextures(size = 512) {
  const heights = new Float32Array(size * size);
  const albedoData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // 周期域扭曲制造自然 Y 型分叉风纹（绝对无缝、毫无直线条纹机械感！）
      const warpA = tileFbm(u, v, 3, 3, 1201);
      const warpB = tileFbm(u + 0.5, v + 0.25, 6, 2, 1259);
      // 用两组轻微错频的相位混合实现天然沙纹分叉汇合
      const p1 = (v * 14.0 + warpA * 2.3 + Math.sin(u * Math.PI * 4.0) * 0.22) * Math.PI * 2.0;
      const p2 = (v * 18.0 - warpB * 1.8 + Math.cos(u * Math.PI * 6.0) * 0.18) * Math.PI * 2.0;
      const blendMask = smoothstep(0.28, 0.72, tileNoise(u, v, 4, 4, 1307));

      // 非对称风纹剖面：迎风缓坡、背风微陡峭
      const r1 = Math.sin(p1 + 0.34 * Math.sin(p1));
      const r2 = Math.sin(p2 + 0.30 * Math.sin(p2));
      const ripple = r1 * (1.0 - blendMask) + r2 * blendMask;

      // 极细腻石英砂粒微噪点
      const grain = tileNoise(u, v, 64, 64, 1409) * 0.65 + tileNoise(u, v, 128, 128, 1451) * 0.35;
      heights[y * size + x] = ripple * 0.55 + (grain - 0.5) * 0.28;

      // 砂粒微色差 + 石英高光晶粒掩码存入 Alpha
      const tone = 0.90 + 0.12 * grain + 0.05 * ripple;
      const sparkleMask = grain > 0.84 ? smoothstep(0.84, 0.98, grain) : 0.0;
      const idx = (y * size + x) * 4;
      albedoData[idx] = Math.round(clamp01(tone) * 255);
      albedoData[idx + 1] = Math.round(clamp01(tone * 0.985) * 255);
      albedoData[idx + 2] = Math.round(clamp01(tone * 0.96) * 255);
      albedoData[idx + 3] = Math.round(sparkleMask * 255);
    }
  }

  return {
    sandRippleNormalMap: buildNormalTextureFromHeight(heights, size, 3.6),
    sandMicroAlbedoMap: makeDataTexture(albedoData, size, false),
  };
}

// 4. 水平沉积层理风化砂岩 Albedo + Normal (512x512)
function createSandstoneTextures(size = 512) {
  const heights = new Float32Array(size * size);
  const albedoData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const strataWarp = (tileFbm(u, v, 4, 3, 2003) - 0.5) * 0.12;
      const sv = v + strataWarp;
      // 多频率水平沉积岩层带
      const band1 = Math.sin(sv * Math.PI * 2.0 * 11.0);
      const band2 = Math.sin(sv * Math.PI * 2.0 * 27.0 + 1.2);
      const fine = tileFbm(u, v, 16, 4, 2111);
      const [, crackEdge] = tileWorley(u, v, 8, 2207);
      const crack = 1.0 - smoothstep(0.0, 0.09, crackEdge);

      const h = band1 * 0.34 + band2 * 0.16 + (fine - 0.5) * 0.45 - crack * 0.55;
      heights[y * size + x] = h;

      // 氧化铁赭红、暖棕褐、浅米砂岩夹层自然交错
      const layerMix = clamp01(0.5 + 0.35 * band1 + 0.18 * band2);
      const r = (0.42 + 0.28 * layerMix + (fine - 0.5) * 0.14) * (1.0 - crack * 0.42);
      const g = (0.29 + 0.20 * layerMix + (fine - 0.5) * 0.11) * (1.0 - crack * 0.42);
      const b = (0.20 + 0.13 * layerMix + (fine - 0.5) * 0.08) * (1.0 - crack * 0.42);

      const idx = (y * size + x) * 4;
      albedoData[idx] = Math.round(clamp01(r) * 255);
      albedoData[idx + 1] = Math.round(clamp01(g) * 255);
      albedoData[idx + 2] = Math.round(clamp01(b) * 255);
      albedoData[idx + 3] = 255;
    }
  }

  return {
    sandstoneAlbedoMap: makeDataTexture(albedoData, size, true),
    sandstoneNormalMap: buildNormalTextureFromHeight(heights, size, 5.2),
  };
}

// 5. 海盐风化开裂老木板 Albedo + Normal (512x512)
function createWeatheredWoodTextures(size = 512) {
  const heights = new Float32Array(size * size);
  const albedoData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // 沿 U 方向拉伸的木纤维年轮与干裂纹
      const grainWarp = tileFbm(u, v, 3, 3, 3011) * 0.22;
      const fiber = tileNoise(u + grainWarp * 0.2, v, 6, 64, 3083);
      const ring = Math.sin((v * 22.0 + grainWarp * 14.0) * Math.PI * 2.0) * 0.5 + 0.5;
      const split = smoothstep(0.84, 0.96, tileNoise(u, v, 4, 48, 3191));
      const saltBleach = smoothstep(0.52, 0.85, tileFbm(u, v, 5, 3, 3257));

      const h = (fiber - 0.5) * 0.42 + (ring - 0.5) * 0.22 - split * 0.65;
      heights[y * size + x] = h;

      // 日晒盐蚀的灰褐风化木色调
      const baseR = 0.34 + 0.16 * ring + 0.18 * saltBleach;
      const baseG = 0.27 + 0.13 * ring + 0.18 * saltBleach;
      const baseB = 0.21 + 0.10 * ring + 0.17 * saltBleach;
      const dark = 1.0 - split * 0.55;

      const idx = (y * size + x) * 4;
      albedoData[idx] = Math.round(clamp01(baseR * dark) * 255);
      albedoData[idx + 1] = Math.round(clamp01(baseG * dark) * 255);
      albedoData[idx + 2] = Math.round(clamp01(baseB * dark) * 255);
      albedoData[idx + 3] = 255;
    }
  }

  return {
    weatheredWoodAlbedoMap: makeDataTexture(albedoData, size, true),
    weatheredWoodNormalMap: buildNormalTextureFromHeight(heights, size, 4.4),
  };
}

export function createProceduralTexturePack() {
  const foamTexture = createFoamTexture(512);
  const causticsTexture = createCausticsTexture(512);
  const { sandRippleNormalMap, sandMicroAlbedoMap } = createDesertSandTextures(512);
  const { sandstoneAlbedoMap, sandstoneNormalMap } = createSandstoneTextures(512);
  const { weatheredWoodAlbedoMap, weatheredWoodNormalMap } = createWeatheredWoodTextures(512);

  return {
    foamTexture,
    causticsTexture,
    sandRippleNormalMap,
    sandMicroAlbedoMap,
    sandstoneAlbedoMap,
    sandstoneNormalMap,
    weatheredWoodAlbedoMap,
    weatheredWoodNormalMap,
    dispose() {
      foamTexture.dispose();
      causticsTexture.dispose();
      sandRippleNormalMap.dispose();
      sandMicroAlbedoMap.dispose();
      sandstoneAlbedoMap.dispose();
      sandstoneNormalMap.dispose();
      weatheredWoodAlbedoMap.dispose();
      weatheredWoodNormalMap.dispose();
    },
  };
}
