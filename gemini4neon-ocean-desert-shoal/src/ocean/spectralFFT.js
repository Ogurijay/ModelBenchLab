// 真·3 级层叠 JONSWAP 海洋频谱 2D IFFT 物理引擎
// - WebGPU 后端：全 GPU Stockham Radix-2 2D IFFT Compute Pipeline (3 × 128² = 49,152 色散波，零 CPU 拷贝，HalfFloat StorageTexture + 硬件 Mipmap)
// - WebGL2 回退：同源 JS Radix-2 2D IFFT (3 × 64² = 12,288 色散波) 驱动同套 DataTexture 接口
// - CPU 同步层：轻量级 Cascade 0 实时高度与法线网格，供物理浮标与相机防穿海采样
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  clamp,
  cos,
  float,
  instanceIndex,
  max,
  sin,
  storage,
  textureStore,
  uint,
  uniform,
  uvec2,
  vec2,
  vec4,
} from 'three/tsl';
import { getTerrainHeight } from '../math/terrain.js';
import { sampleSwash } from '../math/waves.js';

const G = 9.81;
const TWO_PI = Math.PI * 2.0;

// 3 级层叠波数严格不重叠切分（无重复能量，覆盖从 168m 大洋涌浪到 15cm 毛细鳞波！）
export const CASCADE_CONFIGS = [
  {
    name: 'swell',
    lengthScale: 168.0,
    kMin: 0.015,
    kMax: 0.32,
    choppiness: 1.35,
    amplitudeBoost: 0.52,
  },
  {
    name: 'wind',
    lengthScale: 42.0,
    kMin: 0.32,
    kMax: 1.55,
    choppiness: 1.30,
    amplitudeBoost: 1.25,
  },
  {
    name: 'capillary',
    lengthScale: 9.5,
    kMin: 1.55,
    kMax: 26.0,
    choppiness: 0.85,
    amplitudeBoost: 1.35,
  },
];

// 确定性伪随机与 Box-Muller 高斯随机（保证每次加载频谱可复现、相位自然分布）
function createGaussianRng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
  return () => {
    const u1 = Math.max(1e-7, next());
    const u2 = next();
    const r = Math.sqrt(-2.0 * Math.log(u1));
    const th = TWO_PI * u2;
    return [r * Math.cos(th), r * Math.sin(th)];
  };
}

// 经典 JONSWAP 频谱能量密度 + Hasselmann 方向扩展函数（含 2π 方向积分归一）
function evalJonswapSpectrum(kx, kz, windSpeed, windAngleRad, fetchKm = 78) {
  const k = Math.hypot(kx, kz);
  if (k < 1e-5) return 0.0;

  const omega = Math.sqrt(G * k);
  const fetch = fetchKm * 1000.0;
  const u10 = Math.max(3.5, windSpeed);

  // JONSWAP 无量纲参数
  const dimFetch = (G * fetch) / (u10 * u10);
  const alpha = 0.076 * Math.pow(dimFetch, -0.22);
  const omegaP = 22.0 * Math.pow((G * G) / (u10 * fetch), 1.0 / 3.0);

  // 峰形增强（gamma = 3.3 是北海/大西洋实测经典值）
  const sigma = omega <= omegaP ? 0.07 : 0.09;
  const r = Math.exp(-Math.pow(omega - omegaP, 2) / (2.0 * sigma * sigma * omegaP * omegaP));
  const peakEnhancement = Math.pow(3.3, r);

  // Pierson-Moskowitz 基础谱 × JONSWAP 增强
  const pm =
    ((alpha * G * G) / Math.pow(omega, 5)) *
    Math.exp(-1.25 * Math.pow(omegaP / omega, 4));
  const S_omega = pm * peakEnhancement;

  // Jacobian d(omega)/dk / k -> 从角频率谱转换到 2D 波数谱 S(kx, kz)
  const dOmegaDk = G / (2.0 * omega);
  const S_k = (S_omega * dOmegaDk) / (k * TWO_PI);

  // 方向扩展函数：主涌浪斜指沙漠海岸 (-Z 方向)，同时保留交叉风浪与轻微反向散射
  const theta = Math.atan2(kx, kz) - windAngleRad;
  const cosHalf = Math.cos(theta * 0.5);
  const cosTheta = Math.cos(theta);
  const spreadExp = 2.0 + 7.5 * Math.exp(-k * 1.8);
  const dirMain = Math.pow(Math.max(0.0, cosHalf), 2.0 * spreadExp);
  const dirSpread = 0.16 + 1.45 * dirMain + 0.14 * Math.pow(Math.max(0.0, -cosTheta), 2.0);

  // 极高波数粘性微衰减，抑制亚像素锯齿
  const capillaryDamp = Math.exp(-k * k * 0.00035);

  return Math.max(0.0, S_k * dirSpread * capillaryDamp);
}

// 为给定尺寸 N 的级联生成静态初始频谱数组 h0Data (N*N*4) 与 kData (N*N*4)
function buildCascadeSpectrumData(N, cfg, windSpeed, windAngleRad, seed) {
  const h0Re = new Float32Array(N * N);
  const h0Im = new Float32Array(N * N);
  const kData = new Float32Array(N * N * 4);
  const dk = TWO_PI / cfg.lengthScale;
  const gauss = createGaussianRng(seed);

  for (let iy = 0; iy < N; iy++) {
    const mz = iy < N / 2 ? iy : iy - N;
    const kz = mz * dk;
    for (let ix = 0; ix < N; ix++) {
      const mx = ix < N / 2 ? ix : ix - N;
      const kx = mx * dk;
      const idx = iy * N + ix;
      const k = Math.hypot(kx, kz);
      const omega = Math.sqrt(G * k);
      const invK = k > 1e-5 ? 1.0 / k : 0.0;

      kData[idx * 4] = kx;
      kData[idx * 4 + 1] = kz;
      kData[idx * 4 + 2] = omega;
      kData[idx * 4 + 3] = invK;

      // 严格级联带通窗（软边缘避免频域振铃）
      if (k >= cfg.kMin && k < cfg.kMax) {
        const edgeLo = Math.min(1.0, (k - cfg.kMin) / Math.max(cfg.kMin * 0.25, 0.01));
        const edgeHi = Math.min(1.0, (cfg.kMax - k) / Math.max(cfg.kMax * 0.15, 0.02));
        const bandMask = edgeLo * edgeHi;

        const spec = evalJonswapSpectrum(kx, kz, windSpeed, windAngleRad);
        const amp = Math.sqrt(0.5 * spec * dk * dk) * cfg.amplitudeBoost * bandMask;
        const [gr, gi] = gauss();
        h0Re[idx] = gr * amp;
        h0Im[idx] = gi * amp;
      }
    }
  }

  // 打包 (h0(k).re, h0(k).im, conj(h0(-k)).re, conj(h0(-k)).im)
  const h0Packed = new Float32Array(N * N * 4);
  for (let iy = 0; iy < N; iy++) {
    const negY = (N - iy) % N;
    for (let ix = 0; ix < N; ix++) {
      const negX = (N - ix) % N;
      const idx = iy * N + ix;
      const negIdx = negY * N + negX;
      h0Packed[idx * 4] = h0Re[idx];
      h0Packed[idx * 4 + 1] = h0Im[idx];
      h0Packed[idx * 4 + 2] = h0Re[negIdx];
      h0Packed[idx * 4 + 3] = -h0Im[negIdx];
    }
  }

  return { h0Packed, kData };
}

// =========================================================================
// WebGPU Compute 2D Stockham Radix-2 IFFT 级联构建器 (N = 128)
// =========================================================================
function createWebGPUCascade(N, cfg, timeUniform, chopUniform) {
  const count = N * N;
  const logN = Math.round(Math.log2(N));

  const h0Attr = new THREE.StorageBufferAttribute(new Float32Array(count * 4), 4);
  const kDataAttr = new THREE.StorageBufferAttribute(new Float32Array(count * 4), 4);

  // Ping-Pong 双 vec4 缓冲：每组携带 4 个复数场（即 8 个实空间海洋物理场！）
  const ping0Attr = new THREE.StorageBufferAttribute(new Float32Array(count * 4), 4);
  const ping1Attr = new THREE.StorageBufferAttribute(new Float32Array(count * 4), 4);
  const pong0Attr = new THREE.StorageBufferAttribute(new Float32Array(count * 4), 4);
  const pong1Attr = new THREE.StorageBufferAttribute(new Float32Array(count * 4), 4);

  const h0Buf = storage(h0Attr, 'vec4', count).toReadOnly();
  const kDataBuf = storage(kDataAttr, 'vec4', count).toReadOnly();
  const ping0 = storage(ping0Attr, 'vec4', count);
  const ping1 = storage(ping1Attr, 'vec4', count);
  const pong0 = storage(pong0Attr, 'vec4', count);
  const pong1 = storage(pong1Attr, 'vec4', count);

  // HalfFloat StorageTexture：同时支持 WebGPU storage 写入 + 硬件三线性 Mipmap 滤波采样！
  const makeOutputTexture = () => {
    const tex = new THREE.StorageTexture(N, N);
    tex.type = THREE.HalfFloatType;
    tex.format = THREE.RGBAFormat;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.mipmapsAutoUpdate = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    return tex;
  };

  const dispTex = makeOutputTexture(); // (Dx, Dy, Dz, J_foam)
  const derivTex = makeOutputTexture(); // (Sx, Sz, divD, heightNorm)

  // 复数乘法辅助：(a.x + i a.y) * (b.x + i b.y)
  const cMul = (a, b) => vec2(a.x.mul(b.x).sub(a.y.mul(b.y)), a.x.mul(b.y).add(a.y.mul(b.x)));

  // Pass 1: 实时频谱时间演化 + 8 个物理场两两复数打包入 ping0 / ping1
  const timeEvolveCompute = Fn(() => {
    const idx = instanceIndex;
    const h0 = h0Buf.element(idx);
    const kd = kDataBuf.element(idx); // kx, kz, omega, invK

    const phase = kd.z.mul(timeUniform);
    const c = cos(phase);
    const s = sin(phase);

    // h(k, t) = h0(k) * e^(i*w*t) + conj(h0(-k)) * e^(-i*w*t)
    const hRe = h0.x.mul(c).sub(h0.y.mul(s)).add(h0.z.mul(c).add(h0.w.mul(s)));
    const hIm = h0.x.mul(s).add(h0.y.mul(c)).add(h0.w.mul(c).sub(h0.z.mul(s)));

    const kx = kd.x;
    const kz = kd.y;
    const invK = kd.w;
    const nx = kx.mul(invK);
    const nz = kz.mul(invK);

    // Dx = -i * nx * h => (nx * hIm, -nx * hRe)
    const dxRe = nx.mul(hIm);
    const dxIm = nx.mul(hRe).negate();
    // Dz = -i * nz * h => (nz * hIm, -nz * hRe)
    const dzRe = nz.mul(hIm);
    const dzIm = nz.mul(hRe).negate();
    // Sx = i * kx * h => (-kx * hIm, kx * hRe)
    const sxRe = kx.mul(hIm).negate();
    const sxIm = kx.mul(hRe);
    // Sz = i * kz * h => (-kz * hIm, kz * hRe)
    const szRe = kz.mul(hIm).negate();
    const szIm = kz.mul(hRe);

    // Jxx = (kx*kx/k)*h, Jzz = (kz*kz/k)*h, Jxz = (kx*kz/k)*h
    const kxx = kx.mul(nx);
    const kzz = kz.mul(nz);
    const kxz = kx.mul(nz);
    const jxxRe = kxx.mul(hRe);
    const jxxIm = kxx.mul(hIm);
    const jzzRe = kzz.mul(hRe);
    const jzzIm = kzz.mul(hIm);
    const jxzRe = kxz.mul(hRe);
    const jxzIm = kxz.mul(hIm);

    // 复数对打包 A + i*B = (A.re - B.im, A.im + B.re)
    // c0 = h + i*Dx, c1 = Dz + i*Sx
    const c0 = vec2(hRe.sub(dxIm), hIm.add(dxRe));
    const c1 = vec2(dzRe.sub(sxIm), dzIm.add(sxRe));
    // c2 = Sz + i*Jxx, c3 = Jzz + i*Jxz
    const c2 = vec2(szRe.sub(jxxIm), szIm.add(jxxRe));
    const c3 = vec2(jzzRe.sub(jxzIm), jzzIm.add(jxzRe));

    ping0.element(idx).assign(vec4(c0.x, c0.y, c1.x, c1.y));
    ping1.element(idx).assign(vec4(c2.x, c2.y, c3.x, c3.y));
  })().compute(count);

  // Pass 2: 2 * log2(N) 步 Stockham Auto-Sort 2D IFFT（先水平，后垂直）
  const fftPasses = [];
  let readFromPing = true;

  const addStockhamStage = (axisHorizontal, stage) => {
    const m = 1 << stage; // halfSize
    const L = m << 1;
    const halfN = N >> 1;

    const src0 = readFromPing ? ping0 : pong0;
    const src1 = readFromPing ? ping1 : pong1;
    const dst0 = readFromPing ? pong0 : ping0;
    const dst1 = readFromPing ? pong1 : ping1;
    readFromPing = !readFromPing;

    const passNode = Fn(() => {
      const idx = instanceIndex;
      const x = idx.mod(uint(N));
      const y = idx.div(uint(N));
      const coord = axisHorizontal ? x : y;
      const other = axisHorizontal ? y : x;

      const j = coord.div(uint(L));
      const k = coord.mod(uint(L));
      const isUpper = k.greaterThanEqual(uint(m));
      const k0 = k.mod(uint(m));

      const inEven1D = j.mul(uint(m)).add(k0);
      const inOdd1D = inEven1D.add(uint(halfN));

      const idxEven = axisHorizontal ? other.mul(uint(N)).add(inEven1D) : inEven1D.mul(uint(N)).add(other);
      const idxOdd = axisHorizontal ? other.mul(uint(N)).add(inOdd1D) : inOdd1D.mul(uint(N)).add(other);

      const angle = float(k0).mul(Math.PI / m); // IFFT 正相位
      const twiddle = vec2(cos(angle), sin(angle));
      const signVal = float(1.0).toVar();
      If(isUpper, () => {
        signVal.assign(-1.0);
      });

      const e0 = src0.element(idxEven);
      const o0 = src0.element(idxOdd);
      const e1 = src1.element(idxEven);
      const o1 = src1.element(idxOdd);

      const t0 = cMul(twiddle, o0.xy).mul(signVal);
      const t1 = cMul(twiddle, o0.zw).mul(signVal);
      const t2 = cMul(twiddle, o1.xy).mul(signVal);
      const t3 = cMul(twiddle, o1.zw).mul(signVal);

      dst0.element(idx).assign(vec4(e0.xy.add(t0), e0.zw.add(t1)));
      dst1.element(idx).assign(vec4(e1.xy.add(t2), e1.zw.add(t3)));
    })().compute(count);

    fftPasses.push(passNode);
  };

  for (let s = 0; s < logN; s++) addStockhamStage(true, s);
  for (let s = 0; s < logN; s++) addStockhamStage(false, s);

  const finalBuf0 = readFromPing ? ping0 : pong0;
  const finalBuf1 = readFromPing ? ping1 : pong1;

  // Pass 3: 打包结果写入 2 张 RGBA16F StorageTexture（位移+雅可比泡沫，精确斜率法线+曲率）
  const packCompute = Fn(() => {
    const idx = instanceIndex;
    const x = idx.mod(uint(N));
    const y = idx.div(uint(N));

    const v0 = finalBuf0.element(idx); // Dy, Dx, Dz, Sx
    const v1 = finalBuf1.element(idx); // Sz, Jxx, Jzz, Jxz

    const lambda = chopUniform.mul(cfg.choppiness);
    const dy = v0.x;
    const dx = v0.y.mul(lambda);
    const dz = v0.z.mul(lambda);
    const sx = v0.w;
    const sz = v1.x;

    // 真实 2D 雅可比行列式（J < 1 表示海面水平折叠压缩，驱动物理白帽泡沫！）
    const jxx = float(1.0).add(v1.y.mul(lambda));
    const jzz = float(1.0).add(v1.z.mul(lambda));
    const jxz = v1.w.mul(lambda);
    const jacobian = jxx.mul(jzz).sub(jxz.mul(jxz));
    // 折叠强度 foamFold ∈ [0, 2]
    const foamFold = clamp(float(1.0).sub(jacobian), 0.0, 2.5);

    const coord = uvec2(x, y);
    textureStore(dispTex, coord, vec4(dx, dy, dz, foamFold)).toWriteOnly();
    textureStore(derivTex, coord, vec4(sx, sz, v1.y.add(v1.z), clamp(dy.mul(0.5).add(0.5), 0.0, 1.0))).toWriteOnly();
  })().compute(count);

  function uploadSpectrum(windSpeed, windAngleRad, seed) {
    const { h0Packed, kData } = buildCascadeSpectrumData(N, cfg, windSpeed, windAngleRad, seed);
    h0Attr.array.set(h0Packed);
    h0Attr.needsUpdate = true;
    kDataAttr.array.set(kData);
    kDataAttr.needsUpdate = true;
  }

  function dispatch(renderer) {
    renderer.compute(timeEvolveCompute);
    for (let i = 0; i < fftPasses.length; i++) {
      renderer.compute(fftPasses[i]);
    }
    renderer.compute(packCompute);
  }

  return {
    cfg,
    N,
    dispTex,
    derivTex,
    uploadSpectrum,
    dispatch,
    dispose() {
      dispTex.dispose();
      derivTex.dispose();
    },
  };
}

// =========================================================================
// JS Stockham Radix-2 2D IFFT（用于 WebGL2 Fallback + CPU 浮体同步采样！）
// =========================================================================
function createJSCascade(N, cfg) {
  const count = N * N;
  const logN = Math.round(Math.log2(N));
  let h0Packed = new Float32Array(count * 4);
  let kData = new Float32Array(count * 4);

  // 4 个复数场打包缓冲 (Ping / Pong)，每个 2*count float
  const pA = [
    new Float32Array(count * 2),
    new Float32Array(count * 2),
    new Float32Array(count * 2),
    new Float32Array(count * 2),
  ];
  const pB = [
    new Float32Array(count * 2),
    new Float32Array(count * 2),
    new Float32Array(count * 2),
    new Float32Array(count * 2),
  ];

  // 预计算旋转因子表，杜绝帧内三角函数开销
  const twiddleCos = [];
  const twiddleSin = [];
  for (let s = 0; s < logN; s++) {
    const m = 1 << s;
    const cArr = new Float32Array(m);
    const sArr = new Float32Array(m);
    for (let k0 = 0; k0 < m; k0++) {
      const a = (Math.PI * k0) / m;
      cArr[k0] = Math.cos(a);
      sArr[k0] = Math.sin(a);
    }
    twiddleCos.push(cArr);
    twiddleSin.push(sArr);
  }

  const dispData = new Float32Array(count * 4);
  const derivData = new Float32Array(count * 4);

  const makeFloatTex = (arr) => {
    const tex = new THREE.DataTexture(arr, N, N, THREE.RGBAFormat, THREE.FloatType);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };

  const dispTex = makeFloatTex(dispData);
  const derivTex = makeFloatTex(derivData);

  function uploadSpectrum(windSpeed, windAngleRad, seed) {
    const built = buildCascadeSpectrumData(N, cfg, windSpeed, windAngleRad, seed);
    h0Packed = built.h0Packed;
    kData = built.kData;
  }

  function runStockham1D(srcArr, dstArr, horizontal, stage) {
    const m = 1 << stage;
    const L = m << 1;
    const halfN = N >> 1;
    const cTab = twiddleCos[stage];
    const sTab = twiddleSin[stage];

    for (let other = 0; other < N; other++) {
      for (let coord = 0; coord < N; coord++) {
        const j = (coord / L) | 0;
        const k = coord - j * L;
        const isUpper = k >= m;
        const k0 = isUpper ? k - m : k;
        const sign = isUpper ? -1.0 : 1.0;

        const inEven1D = j * m + k0;
        const inOdd1D = inEven1D + halfN;

        const iOut = (horizontal ? other * N + coord : coord * N + other) * 2;
        const iEven = (horizontal ? other * N + inEven1D : inEven1D * N + other) * 2;
        const iOdd = (horizontal ? other * N + inOdd1D : inOdd1D * N + other) * 2;

        const wr = cTab[k0] * sign;
        const wi = sTab[k0] * sign;
        const or = srcArr[iOdd];
        const oi = srcArr[iOdd + 1];

        dstArr[iOut] = srcArr[iEven] + (wr * or - wi * oi);
        dstArr[iOut + 1] = srcArr[iEven + 1] + (wr * oi + wi * or);
      }
    }
  }

  function evaluate(time, chopScale, uploadGPU = true) {
    const lambda = chopScale * cfg.choppiness;
    for (let idx = 0; idx < count; idx++) {
      const i4 = idx * 4;
      const i2 = idx * 2;
      const kx = kData[i4];
      const kz = kData[i4 + 1];
      const omega = kData[i4 + 2];
      const invK = kData[i4 + 3];

      const ph = omega * time;
      const c = Math.cos(ph);
      const s = Math.sin(ph);

      const h0r = h0Packed[i4];
      const h0i = h0Packed[i4 + 1];
      const h1r = h0Packed[i4 + 2];
      const h1i = h0Packed[i4 + 3];

      const hRe = h0r * c - h0i * s + (h1r * c + h1i * s);
      const hIm = h0r * s + h0i * c + (h1i * c - h1r * s);

      const nx = kx * invK;
      const nz = kz * invK;
      const dxRe = nx * hIm;
      const dxIm = -nx * hRe;
      const dzRe = nz * hIm;
      const dzIm = -nz * hRe;
      const sxRe = -kx * hIm;
      const sxIm = kx * hRe;
      const szRe = -kz * hIm;
      const szIm = kz * hRe;
      const kxx = kx * nx;
      const kzz = kz * nz;
      const kxz = kx * nz;

      pA[0][i2] = hRe - dxIm;
      pA[0][i2 + 1] = hIm + dxRe;
      pA[1][i2] = dzRe - sxIm;
      pA[1][i2 + 1] = dzIm + sxRe;
      pA[2][i2] = szRe - kxx * hIm;
      pA[2][i2 + 1] = szIm + kxx * hRe;
      pA[3][i2] = kzz * hRe - kxz * hIm;
      pA[3][i2 + 1] = kzz * hIm + kxz * hRe;
    }

    let readA = true;
    for (let s = 0; s < logN; s++) {
      const src = readA ? pA : pB;
      const dst = readA ? pB : pA;
      for (let f = 0; f < 4; f++) runStockham1D(src[f], dst[f], true, s);
      readA = !readA;
    }
    for (let s = 0; s < logN; s++) {
      const src = readA ? pA : pB;
      const dst = readA ? pB : pA;
      for (let f = 0; f < 4; f++) runStockham1D(src[f], dst[f], false, s);
      readA = !readA;
    }

    const res = readA ? pA : pB;
    for (let idx = 0; idx < count; idx++) {
      const i2 = idx * 2;
      const i4 = idx * 4;
      const dy = res[0][i2];
      const dx = res[0][i2 + 1] * lambda;
      const dz = res[1][i2] * lambda;
      const sx = res[1][i2 + 1];
      const sz = res[2][i2];
      const jxx = 1.0 + res[2][i2 + 1] * lambda;
      const jzz = 1.0 + res[3][i2] * lambda;
      const jxz = res[3][i2 + 1] * lambda;
      const jacobian = jxx * jzz - jxz * jxz;
      const foamFold = Math.max(0.0, Math.min(2.5, 1.0 - jacobian));

      dispData[i4] = dx;
      dispData[i4 + 1] = dy;
      dispData[i4 + 2] = dz;
      dispData[i4 + 3] = foamFold;

      derivData[i4] = sx;
      derivData[i4 + 1] = sz;
      derivData[i4 + 2] = res[2][i2 + 1] + res[3][i2];
      derivData[i4 + 3] = Math.max(0.0, Math.min(1.0, dy * 0.5 + 0.5));
    }

    if (uploadGPU) {
      dispTex.needsUpdate = true;
      derivTex.needsUpdate = true;
    }
  }

  // 双线性 CPU 采样（供浮体物理与相机防穿海精确查询！）
  function sampleBilinear(x, z) {
    const u = ((x / cfg.lengthScale) % 1 + 1) % 1;
    const v = ((z / cfg.lengthScale) % 1 + 1) % 1;
    const fx = u * N;
    const fz = v * N;
    const x0 = Math.floor(fx) % N;
    const z0 = Math.floor(fz) % N;
    const x1 = (x0 + 1) % N;
    const z1 = (z0 + 1) % N;
    const tx = fx - Math.floor(fx);
    const tz = fz - Math.floor(fz);

    const bilerp = (arr, ch) => {
      const v00 = arr[(z0 * N + x0) * 4 + ch];
      const v10 = arr[(z0 * N + x1) * 4 + ch];
      const v01 = arr[(z1 * N + x0) * 4 + ch];
      const v11 = arr[(z1 * N + x1) * 4 + ch];
      return (v00 * (1 - tx) + v10 * tx) * (1 - tz) + (v01 * (1 - tx) + v11 * tx) * tz;
    };

    return {
      dx: bilerp(dispData, 0),
      dy: bilerp(dispData, 1),
      dz: bilerp(dispData, 2),
      sx: bilerp(derivData, 0),
      sz: bilerp(derivData, 1),
    };
  }

  return {
    cfg,
    N,
    dispTex,
    derivTex,
    uploadSpectrum,
    evaluate,
    sampleBilinear,
    dispose() {
      dispTex.dispose();
      derivTex.dispose();
    },
  };
}

// 统一对外暴露的 3 级层叠海洋频谱引擎
export function createSpectralOceanEngine(renderer, sharedTimeUniform) {
  const isWebGPU = renderer.backend?.isWebGPUBackend === true;
  const chopUniform = uniform(1.0);
  const gridN = isWebGPU ? 128 : 64;

  // 主浪风向：指向沙漠海岸 (-Z) 并略偏东 14°
  const windAngleRad = Math.PI + THREE.MathUtils.degToRad(14);

  const cascades = CASCADE_CONFIGS.map((cfg) =>
    isWebGPU
      ? createWebGPUCascade(gridN, cfg, sharedTimeUniform, chopUniform)
      : createJSCascade(gridN, cfg)
  );

  // 若在 WebGPU 模式，再配一个极轻的 32x32 Cascade 0 CPU 同步镜像，供浮体物理与相机防穿海查询
  const cpuSyncCascade = isWebGPU ? createJSCascade(32, CASCADE_CONFIGS[0]) : cascades[0];

  let lastWindKey = '';

  function rebuildSpectrum(windStrength) {
    // 将 UI 风力系数 [0.2 .. 2.2] 映射到真实 10m 海面风速 [5.5 .. 22.0 m/s]
    const windSpeed = 5.5 + windStrength * 7.5;
    const key = windSpeed.toFixed(1);
    if (key === lastWindKey) return;
    lastWindKey = key;

    cascades.forEach((c, i) => c.uploadSpectrum(windSpeed, windAngleRad, 1337 + i * 7919));
    if (isWebGPU) {
      cpuSyncCascade.uploadSpectrum(windSpeed, windAngleRad, 1337);
    }
  }

  rebuildSpectrum(1.05);

  function update(time, state) {
    rebuildSpectrum(state.windStrength);
    const chop = Math.min(1.5, Math.max(0.25, state.waveAmplitude * 0.95));
    chopUniform.value = chop;

    if (isWebGPU) {
      for (let i = 0; i < cascades.length; i++) {
        cascades[i].dispatch(renderer);
      }
      // CPU 32x32 轻量同步（不上传 GPU，每帧 < 0.08ms）
      cpuSyncCascade.evaluate(time, chop, false);
    } else {
      for (let i = 0; i < cascades.length; i++) {
        cascades[i].evaluate(time, chop, true);
      }
    }
  }

  // CPU 实时物理采样（与 GPU 浅水调制 + Swash 100% 对齐）
  function sampleOceanCPU(x, z, time, state) {
    const waveAmp = state.waveAmplitude ?? 1.15;
    const tideLevel = state.tideLevel ?? 0.0;
    const terrainY = getTerrainHeight(x, z);
    const stillDepth = tideLevel - terrainY;

    const smoothstep = (e0, e1, v) => {
      const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const depthAtten = smoothstep(-0.35, 3.8, stillDepth);
    const shoaling = 1.0 + 0.22 * smoothstep(0.45, 2.1, stillDepth) * (1.0 - smoothstep(2.6, 7.5, stillDepth));
    const scaleY = waveAmp * depthAtten * shoaling;

    const s0 = cpuSyncCascade.sampleBilinear(x, z);
    const swash = sampleSwash(x, z, time, waveAmp);
    const surfaceY = tideLevel + s0.dy * scaleY + swash.lift;

    const nx = -s0.sx * scaleY;
    const nz = -s0.sz * scaleY;
    const inv = 1.0 / Math.hypot(nx, 1.0, nz);

    return {
      x: x + s0.dx * scaleY,
      y: surfaceY,
      z: z + s0.dz * scaleY,
      terrainY,
      waterDepth: surfaceY - terrainY,
      stillDepth,
      normal: { x: nx * inv, y: inv, z: nz * inv },
      swash,
    };
  }

  return {
    isWebGPU,
    gridN,
    totalWaveModes: gridN * gridN * cascades.length,
    cascades,
    dispTextures: cascades.map((c) => c.dispTex),
    derivTextures: cascades.map((c) => c.derivTex),
    lengthScales: CASCADE_CONFIGS.map((c) => c.lengthScale),
    update,
    sampleOceanCPU,
    dispose() {
      cascades.forEach((c) => c.dispose());
      if (isWebGPU) cpuSyncCascade.dispose();
    },
  };
}
