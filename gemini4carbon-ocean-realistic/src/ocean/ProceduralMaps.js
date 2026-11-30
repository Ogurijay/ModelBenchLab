import * as THREE from 'three';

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
 * 周期性 Worley 细胞距离（保证 [0,1)^2 严格无缝平铺）
 */
function createPeriodicWorley(gridCount, seed) {
  const rng = mulberry32(seed);
  const ptsX = new Float32Array(gridCount * gridCount);
  const ptsY = new Float32Array(gridCount * gridCount);
  for (let gy = 0; gy < gridCount; gy++) {
    for (let gx = 0; gx < gridCount; gx++) {
      const idx = gy * gridCount + gx;
      ptsX[idx] = gx + 0.12 + 0.76 * rng();
      ptsY[idx] = gy + 0.12 + 0.76 * rng();
    }
  }

  return function sample(u, v) {
    const px = u * gridCount;
    const py = v * gridCount;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    let d1 = 1e9;
    let d2 = 1e9;

    for (let oy = -1; oy <= 1; oy++) {
      const wy = ((iy + oy) % gridCount + gridCount) % gridCount;
      const shiftY = iy + oy - wy;
      for (let ox = -1; ox <= 1; ox++) {
        const wx = ((ix + ox) % gridCount + gridCount) % gridCount;
        const shiftX = ix + ox - wx;
        const idx = wy * gridCount + wx;
        const dx = ptsX[idx] + shiftX - px;
        const dy = ptsY[idx] + shiftY - py;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
    }
    return { f1: d1, f2: d2, edge: d2 - d1 };
  };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 程序化生成海洋所需全部无缝平铺纹理（零外部图片依赖）：
 * 1. foamTexture (512x512): R=细密海沫气泡网, G=中等浪花团簇, B=拉伸风成泡沫条纹, A=荧光闪烁微粒点阵
 * 2. capillaryNormalTexture (256x256): 严格周期傅里叶谐波生成的无缝高频毛细波斜率贴图
 * 3. causticsTexture (256x256): 水下双层折射焦散光网贴图
 */
export function createProceduralOceanMaps(renderer) {
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

  // 1. 海沫细胞纹理 (384x384 兼顾启动极速与高精细度)
  const foamSize = 384;
  const foamData = new Uint8Array(foamSize * foamSize * 4);
  const worleyFine = createPeriodicWorley(22, 10841);
  const worleyMid = createPeriodicWorley(10, 44927);
  const worleyCoarse = createPeriodicWorley(5, 88213);
  const rngSparkle = mulberry32(99173);

  for (let y = 0; y < foamSize; y++) {
    const v = y / foamSize;
    for (let x = 0; x < foamSize; x++) {
      const u = x / foamSize;
      const wF = worleyFine(u, v);
      const wM = worleyMid(u, v);
      const wC = worleyCoarse(u, v);

      // 细密气泡网：细胞边界亮白，细胞中心留出海水孔洞
      const webFine = 1.0 - smoothstep(0.03, 0.28, wF.edge);
      const webMid = 1.0 - smoothstep(0.04, 0.34, wM.edge);
      const bubbleBody = smoothstep(0.58, 0.16, wM.f1) * (0.45 + 0.55 * webFine);

      const laceFoam = Math.min(1.0, webFine * 0.68 + webMid * 0.48);
      const clumpFoam = Math.min(1.0, bubbleBody * 0.78 + (1.0 - smoothstep(0.1, 0.72, wC.f1)) * 0.35);

      // 风向拉伸条带基底
      const streak =
        0.5 +
        0.28 * Math.sin(u * Math.PI * 6.0 + Math.sin(v * Math.PI * 4.0) * 1.3) +
        0.22 * Math.cos(u * Math.PI * 14.0 - v * Math.PI * 2.0);
      const windStreak = Math.min(1.0, Math.max(0.0, streak * (0.45 + 0.55 * webMid)));

      // 夜光藻微闪烁星点 + 湿泡沫微晶高光
      const sp = rngSparkle();
      const sparkle = sp > 0.94 ? (sp - 0.94) / 0.06 : webFine * 0.32;

      const idx = (y * foamSize + x) * 4;
      foamData[idx] = Math.round(laceFoam * 255);
      foamData[idx + 1] = Math.round(clumpFoam * 255);
      foamData[idx + 2] = Math.round(windStreak * 255);
      foamData[idx + 3] = Math.round(Math.min(1, sparkle) * 255);
    }
  }

  const foamMap = new THREE.DataTexture(foamData, foamSize, foamSize, THREE.RGBAFormat);
  foamMap.wrapS = THREE.RepeatWrapping;
  foamMap.wrapT = THREE.RepeatWrapping;
  foamMap.minFilter = THREE.LinearMipmapLinearFilter;
  foamMap.magFilter = THREE.LinearFilter;
  foamMap.anisotropy = maxAniso;
  foamMap.generateMipmaps = true;
  foamMap.needsUpdate = true;

  // 2. 严格整数波数傅里叶毛细波法线贴图 (256x256)
  const capSize = 256;
  const capData = new Uint8Array(capSize * capSize * 4);
  const rngCap = mulberry32(202611);
  const modes = [];
  for (let m = 0; m < 42; m++) {
    const freqBand = 2 + Math.floor(Math.pow(rngCap(), 0.78) * 24);
    const angle = (rngCap() - 0.5) * Math.PI * 1.45;
    const kx = Math.round(Math.cos(angle) * freqBand) || 1;
    const ky = Math.round(Math.sin(angle) * freqBand) || 1;
    const kLen = Math.hypot(kx, ky);
    const amp = 0.055 / Math.pow(kLen, 1.32);
    const phase = rngCap() * Math.PI * 2.0;
    modes.push({ kx, ky, amp, phase });
  }

  const TWO_PI = Math.PI * 2.0;
  for (let y = 0; y < capSize; y++) {
    const v = (y / capSize) * TWO_PI;
    for (let x = 0; x < capSize; x++) {
      const u = (x / capSize) * TWO_PI;
      let dhdu = 0.0;
      let dhdv = 0.0;
      let h = 0.0;
      for (let i = 0; i < modes.length; i++) {
        const md = modes[i];
        const ph = md.kx * u + md.ky * v + md.phase;
        const s = Math.sin(ph);
        const c = Math.cos(ph);
        h += md.amp * s;
        dhdu += md.amp * md.kx * c;
        dhdv += md.amp * md.ky * c;
      }
      const nx = -dhdu * 0.42;
      const ny = -dhdv * 0.42;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * capSize + x) * 4;
      capData[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      capData[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      capData[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      capData[idx + 3] = Math.round(Math.min(1, Math.max(0, h * 3.5 + 0.5)) * 255);
    }
  }

  const detailNormalMap = new THREE.DataTexture(capData, capSize, capSize, THREE.RGBAFormat);
  detailNormalMap.wrapS = THREE.RepeatWrapping;
  detailNormalMap.wrapT = THREE.RepeatWrapping;
  detailNormalMap.minFilter = THREE.LinearMipmapLinearFilter;
  detailNormalMap.magFilter = THREE.LinearFilter;
  detailNormalMap.anisotropy = maxAniso;
  detailNormalMap.generateMipmaps = true;
  detailNormalMap.needsUpdate = true;

  // 3. 海底阳光折射焦散光网贴图 (256x256)
  const causSize = 256;
  const causData = new Uint8Array(causSize * causSize * 4);
  const worleyCausA = createPeriodicWorley(7, 55109);
  const worleyCausB = createPeriodicWorley(11, 77321);

  for (let y = 0; y < causSize; y++) {
    const v = y / causSize;
    for (let x = 0; x < causSize; x++) {
      const u = x / causSize;
      const cA = worleyCausA(u, v);
      const cB = worleyCausB((u + 0.37) % 1.0, (v + 0.61) % 1.0);

      // 焦散脊线：真实水下阳光透镜汇聚亮脊（清澈青白暖金单色亮度场，杜绝紫红色偏）
      const ridgeA = Math.pow(Math.max(0, 1.0 - smoothstep(0.0, 0.23, cA.edge)), 2.6);
      const ridgeB = Math.pow(Math.max(0, 1.0 - smoothstep(0.0, 0.21, cB.edge)), 2.5);
      const focusNode = Math.pow(Math.max(0, 1.0 - smoothstep(0.0, 0.32, cA.f1)), 4.2) * 0.28;
      const lum = Math.min(1.0, ridgeA * 0.62 + ridgeB * 0.52 + focusNode);

      const idx = (y * causSize + x) * 4;
      causData[idx] = Math.round(Math.min(1, lum * 0.84) * 255);
      causData[idx + 1] = Math.round(Math.min(1, lum * 0.97) * 255);
      causData[idx + 2] = Math.round(Math.min(1, lum * 1.0) * 255);
      causData[idx + 3] = 255;
    }
  }

  const causticsMap = new THREE.DataTexture(causData, causSize, causSize, THREE.RGBAFormat);
  causticsMap.wrapS = THREE.RepeatWrapping;
  causticsMap.wrapT = THREE.RepeatWrapping;
  causticsMap.minFilter = THREE.LinearMipmapLinearFilter;
  causticsMap.magFilter = THREE.LinearFilter;
  causticsMap.anisotropy = maxAniso;
  causticsMap.generateMipmaps = true;
  causticsMap.needsUpdate = true;

  return { foamMap, detailNormalMap, causticsMap };
}
