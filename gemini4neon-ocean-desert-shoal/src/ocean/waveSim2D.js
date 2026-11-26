// 实时 GPU 2D 浅水物理波动方程求解器（9 点各向同性拉普拉斯 + 浅水波速 + 礁石/岸线反射 + 海绵吸收边界）
// - WebGPU 后端：256x256 全 GPU Compute 三缓冲零拷贝环状求解，输出 RGBA16F StorageTexture (height, gradX, gradZ, splashFoam)
// - WebGL2 回退：128x128 极速 JS TypedArray 9 点各向同性求解，输出 RGBA Float DataTexture
// - CPU 浮力同步层：64x64 极轻镜像波场，使浮标/木箱/浮球实时响应用户点击激起的水波！
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  abs,
  clamp,
  exp,
  float,
  instanceIndex,
  max,
  min,
  storage,
  textureStore,
  uint,
  uniform,
  uvec2,
  vec2,
  vec4,
} from 'three/tsl';
import { COASTAL_OBSTACLES } from '../config.js';
import { getTerrainHeight } from '../math/terrain.js';

export const WAVE_SIM_BOUNDS = {
  minX: -100.0,
  maxX: 100.0,
  minZ: -35.0,
  maxZ: 165.0,
  sizeX: 200.0,
  sizeZ: 200.0,
};

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// 为给定分辨率 N 烘焙静态地形水深波速与障碍物边界掩码 (N*N*4):
// x: c2 (浅水波速平方 CFL 系数 ∈ [0, 0.34])
// y: openMask (1 = 可传播水域, 0 = 陆地干沙/礁石/古船硬反射障碍)
// z: spongeDamp (外围海绵吸收层倍率 ∈ [0.84, 1.0])
// w: shallowFactor (0 = 深水, 1 = 极浅滩，用于适度增加浅滩底摩擦阻尼)
function buildEnvMaskArray(N, tideLevel) {
  const data = new Float32Array(N * N * 4);
  const spongeMargin = Math.max(6, Math.round(N * 0.065));

  for (let iy = 0; iy < N; iy++) {
    const v = (iy + 0.5) / N;
    const wz = WAVE_SIM_BOUNDS.minZ + v * WAVE_SIM_BOUNDS.sizeZ;
    for (let ix = 0; ix < N; ix++) {
      const u = (ix + 0.5) / N;
      const wx = WAVE_SIM_BOUNDS.minX + u * WAVE_SIM_BOUNDS.sizeX;

      const bedY = getTerrainHeight(wx, wz);
      const depth = tideLevel - bedY;

      // 是否命中风化砂岩礁石或古木船实体（产生真实水波物理反射！）
      let blocked = depth <= -0.02;
      if (!blocked) {
        for (let k = 0; k < COASTAL_OBSTACLES.length; k++) {
          const o = COASTAL_OBSTACLES[k];
          const dx = wx - o.x;
          const dz = wz - o.z;
          const rEff = o.kind === 'pilings' ? o.radius * 0.55 : o.radius * 0.82;
          if (dx * dx + dz * dz < rEff * rEff) {
            blocked = true;
            break;
          }
        }
      }

      // 物理浅水波速 c^2 ∝ g*h，水越浅波速越慢、波长自然压缩！
      const c2 = blocked ? 0.0 : 0.045 + 0.285 * smoothstep(0.02, 3.6, depth);
      const openMask = blocked ? 0.0 : 1.0;

      // 边缘海绵吸收层（PML Sponge），防止波纹传到模拟区外缘反弹回来
      const edgeDist = Math.min(ix, iy, N - 1 - ix, N - 1 - iy);
      const spongeT = smoothstep(0, spongeMargin, edgeDist);
      const spongeDamp = 0.84 + 0.16 * spongeT;

      // 浅滩极浅区略增摩擦阻尼，模拟水底沙面黏滞耗散
      const shallowFactor = 1.0 - smoothstep(0.05, 1.4, depth);

      const idx = (iy * N + ix) * 4;
      data[idx] = c2;
      data[idx + 1] = openMask;
      data[idx + 2] = spongeDamp;
      data[idx + 3] = shallowFactor;
    }
  }
  return data;
}

// 轻量级 JS 9 点各向同性波动方程核心（供 WebGL2 Fallback 与 64x64 CPU 浮体同步镜像复用！）
function createJSSolver(N, createTex = true) {
  const count = N * N;
  const h0 = new Float32Array(count);
  const h1 = new Float32Array(count);
  const h2 = new Float32Array(count);
  const foam = new Float32Array(count);
  const ring = [h0, h1, h2];
  let currSlot = 1;
  let prevSlot = 0;

  let envMask = buildEnvMaskArray(N, 0.0);
  const texData = createTex ? new Float32Array(count * 4) : null;
  let simTex = null;
  if (createTex) {
    simTex = new THREE.DataTexture(texData, N, N, THREE.RGBAFormat, THREE.FloatType);
    simTex.wrapS = THREE.ClampToEdgeWrapping;
    simTex.wrapT = THREE.ClampToEdgeWrapping;
    simTex.minFilter = THREE.LinearFilter;
    simTex.magFilter = THREE.LinearFilter;
    simTex.needsUpdate = true;
  }

  function updateTideMask(tideLevel) {
    envMask = buildEnvMaskArray(N, tideLevel);
  }

  function clear() {
    h0.fill(0);
    h1.fill(0);
    h2.fill(0);
    foam.fill(0);
    if (texData) {
      texData.fill(0);
      simTex.needsUpdate = true;
    }
  }

  function injectDrop(u, v, radiusMeters, strength) {
    const cx = u * N;
    const cz = v * N;
    const radCells = Math.max(1.5, (radiusMeters / WAVE_SIM_BOUNDS.sizeX) * N);
    const rMax = Math.ceil(radCells * 2.2);
    const ix0 = Math.max(1, Math.floor(cx - rMax));
    const ix1 = Math.min(N - 2, Math.ceil(cx + rMax));
    const iz0 = Math.max(1, Math.floor(cz - rMax));
    const iz1 = Math.min(N - 2, Math.ceil(cz + rMax));

    const curr = ring[currSlot];
    const prev = ring[prevSlot];
    const invR2 = 1.0 / (radCells * radCells);

    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const idx = iz * N + ix;
        if (envMask[idx * 4 + 1] < 0.5) continue;
        const dx = ix + 0.5 - cx;
        const dz = iz + 0.5 - cz;
        const r2 = (dx * dx + dz * dz) * invR2;
        if (r2 > 4.5) continue;
        // 墨西哥草帽状落水剖面（中心下压 + 紧邻外圈微隆，瞬间激发清晰同心扩散波！）
        const g = Math.exp(-r2 * 1.45);
        const impulse = -strength * g * (1.0 - 0.35 * r2);
        curr[idx] = Math.max(-2.2, Math.min(2.2, curr[idx] + impulse));
        prev[idx] = Math.max(-2.2, Math.min(2.2, prev[idx] + impulse * 0.45));
        foam[idx] = Math.min(0.9, foam[idx] + Math.abs(strength) * g * 0.42);
      }
    }
  }

  function stepOnce(damping) {
    const nextSlot = (currSlot + 1) % 3;
    const prev = ring[prevSlot];
    const curr = ring[currSlot];
    const next = ring[nextSlot];

    for (let iz = 1; iz < N - 1; iz++) {
      const row = iz * N;
      const rowM = row - N;
      const rowP = row + N;
      for (let ix = 1; ix < N - 1; ix++) {
        const idx = row + ix;
        const e4 = idx * 4;
        const open = envMask[e4 + 1];
        if (open < 0.5) {
          next[idx] = 0.0;
          foam[idx] *= 0.92;
          continue;
        }
        const c2 = envMask[e4];
        const sponge = envMask[e4 + 2];
        const shallow = envMask[e4 + 3];

        // 9 点各向同性拉普拉斯核：保证圆形波纹 360° 完美浑圆！
        const c = curr[idx];
        const card = curr[idx - 1] + curr[idx + 1] + curr[rowM + ix] + curr[rowP + ix];
        const diag = curr[rowM + ix - 1] + curr[rowM + ix + 1] + curr[rowP + ix - 1] + curr[rowP + ix + 1];
        const lap = (4.0 * card + diag - 20.0 * c) / 6.0;

        const dampTotal = (1.0 - damping * (1.0 + shallow * 1.6)) * sponge;
        let nh = (2.0 * c - prev[idx] + c2 * lap) * dampTotal;
        if (nh > 2.2) nh = 2.2;
        else if (nh < -2.2) nh = -2.2;
        next[idx] = nh;

        // 仅在极剧烈波峰斜率处产生极轻微的瞬时水沫，并较快消散，保持真实清澈波纹观感
        const crestEnergy = Math.max(0.0, nh - 0.24) * 0.12 + Math.abs(nh - c) * 0.08;
        foam[idx] = Math.min(0.85, foam[idx] * 0.945 + crestEnergy);
      }
    }

    prevSlot = currSlot;
    currSlot = nextSlot;
  }

  function packTexture() {
    if (!texData) return;
    const curr = ring[currSlot];
    const inv2Dx = N / (2.0 * WAVE_SIM_BOUNDS.sizeX);
    for (let iz = 1; iz < N - 1; iz++) {
      const row = iz * N;
      for (let ix = 1; ix < N - 1; ix++) {
        const idx = row + ix;
        const i4 = idx * 4;
        const h = curr[idx];
        const gx = (curr[idx + 1] - curr[idx - 1]) * inv2Dx;
        const gz = (curr[idx + N] - curr[idx - N]) * inv2Dx;
        texData[i4] = h;
        texData[i4 + 1] = gx;
        texData[i4 + 2] = gz;
        texData[i4 + 3] = foam[idx];
      }
    }
    simTex.needsUpdate = true;
  }

  function sampleCPU(wx, wz) {
    const u = (wx - WAVE_SIM_BOUNDS.minX) / WAVE_SIM_BOUNDS.sizeX;
    const v = (wz - WAVE_SIM_BOUNDS.minZ) / WAVE_SIM_BOUNDS.sizeZ;
    if (u <= 0.02 || u >= 0.98 || v <= 0.02 || v >= 0.98) {
      return { h: 0, gx: 0, gz: 0 };
    }
    const curr = ring[currSlot];
    const fx = u * N - 0.5;
    const fz = v * N - 0.5;
    const ix = Math.max(1, Math.min(N - 3, Math.floor(fx)));
    const iz = Math.max(1, Math.min(N - 3, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - ix));
    const tz = Math.max(0, Math.min(1, fz - iz));

    const h00 = curr[iz * N + ix];
    const h10 = curr[iz * N + ix + 1];
    const h01 = curr[(iz + 1) * N + ix];
    const h11 = curr[(iz + 1) * N + ix + 1];
    const h = (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;

    const invDx = N / WAVE_SIM_BOUNDS.sizeX;
    const gx = ((h10 - h00) * (1 - tz) + (h11 - h01) * tz) * invDx;
    const gz = ((h01 - h00) * (1 - tx) + (h11 - h10) * tx) * invDx;
    return { h, gx, gz };
  }

  return {
    simTex,
    updateTideMask,
    clear,
    injectDrop,
    stepOnce,
    packTexture,
    sampleCPU,
    dispose() {
      if (simTex) simTex.dispose();
    },
  };
}

// =========================================================================
// WebGPU Compute 256x256 9 点各向同性 2D 浅水波动方程求解器（零 CPU 拷贝！）
// =========================================================================
function createWebGPUSolver(N) {
  const count = N * N;

  // 3 组循环高度场 + 1 组持久化泡沫衰减缓冲 + 1 组环境地形障碍掩码
  const bufAttrs = [
    new THREE.StorageBufferAttribute(new Float32Array(count), 1),
    new THREE.StorageBufferAttribute(new Float32Array(count), 1),
    new THREE.StorageBufferAttribute(new Float32Array(count), 1),
  ];
  const foamAttr = new THREE.StorageBufferAttribute(new Float32Array(count), 1);
  const envAttr = new THREE.StorageBufferAttribute(buildEnvMaskArray(N, 0.0), 4);

  const bufs = bufAttrs.map((a) => storage(a, 'float', count));
  const foamBuf = storage(foamAttr, 'float', count);
  const envBuf = storage(envAttr, 'vec4', count).toReadOnly();

  // RGBA16F StorageTexture：支持硬件线性滤波直接被海面顶点/片元采样
  const simTex = new THREE.StorageTexture(N, N);
  simTex.type = THREE.HalfFloatType;
  simTex.format = THREE.RGBAFormat;
  simTex.wrapS = THREE.ClampToEdgeWrapping;
  simTex.wrapT = THREE.ClampToEdgeWrapping;
  simTex.minFilter = THREE.LinearFilter;
  simTex.magFilter = THREE.LinearFilter;

  const uDamping = uniform(0.011);
  // 最多支持单帧同时注入 4 个点击/划水/雨滴冲击源：vec4(u, v, radCells, strength)
  const uDrops = [
    uniform(new THREE.Vector4(0, 0, 2, 0)),
    uniform(new THREE.Vector4(0, 0, 2, 0)),
    uniform(new THREE.Vector4(0, 0, 2, 0)),
    uniform(new THREE.Vector4(0, 0, 2, 0)),
  ];

  // 预建 3 个环状槽位 stepCompute（零数据搬移）与 3 个 packCompute
  const stepPasses = [];
  const packPasses = [];
  const inv2Dx = N / (2.0 * WAVE_SIM_BOUNDS.sizeX);

  for (let slot = 0; slot < 3; slot++) {
    const prevBuf = bufs[(slot + 2) % 3];
    const currBuf = bufs[slot];
    const nextBuf = bufs[(slot + 1) % 3];

    // 1. 注入脉冲 + 9 点各向同性拉普拉斯更新
    const stepPass = Fn(() => {
      const idx = instanceIndex;
      const x = idx.mod(uint(N));
      const y = idx.div(uint(N));
      const inBounds = x.greaterThan(uint(0))
        .and(x.lessThan(uint(N - 1)))
        .and(y.greaterThan(uint(0)))
        .and(y.lessThan(uint(N - 1)));

      const env = envBuf.element(idx); // c2, openMask, spongeDamp, shallowFactor
      const open = env.y;

      const nh = float(0.0).toVar();
      const nf = foamBuf.element(idx).mul(0.948).toVar();

      If(inBounds.and(open.greaterThan(0.5)), () => {
        const c = currBuf.element(idx);
        const p = prevBuf.element(idx);

        const idxL = idx.sub(uint(1));
        const idxR = idx.add(uint(1));
        const idxD = idx.sub(uint(N));
        const idxU = idx.add(uint(N));

        const card = currBuf.element(idxL)
          .add(currBuf.element(idxR))
          .add(currBuf.element(idxD))
          .add(currBuf.element(idxU));

        const diag = currBuf.element(idxD.sub(uint(1)))
          .add(currBuf.element(idxD.add(uint(1))))
          .add(currBuf.element(idxU.sub(uint(1))))
          .add(currBuf.element(idxU.add(uint(1))));

        const lap = card.mul(4.0).add(diag).sub(c.mul(20.0)).div(6.0);
        const dampTotal = float(1.0).sub(uDamping.mul(float(1.0).add(env.w.mul(1.6)))).mul(env.z);

        nh.assign(c.mul(2.0).sub(p).add(env.x.mul(lap)).mul(dampTotal));

        // 叠加最多 4 个点击 / 划水 / 雨滴物理冲击源
        const fx = float(x).add(0.5);
        const fy = float(y).add(0.5);

        for (let k = 0; k < 4; k++) {
          const drop = uDrops[k];
          If(abs(drop.w).greaterThan(0.0001), () => {
            const dx = fx.sub(drop.x.mul(float(N)));
            const dy = fy.sub(drop.y.mul(float(N)));
            const r2 = dx.mul(dx).add(dy.mul(dy)).div(max(drop.z.mul(drop.z), 0.25));
            If(r2.lessThan(4.8), () => {
              const g = exp(r2.mul(-1.45));
              const imp = drop.w.negate().mul(g).mul(float(1.0).sub(r2.mul(0.35)));
              nh.addAssign(imp);
              nf.addAssign(abs(drop.w).mul(g).mul(0.42));
            });
          });
        }

        nh.assign(clamp(nh, -2.2, 2.2));
        const crestEnergy = max(0.0, nh.sub(0.24)).mul(0.12).add(abs(nh.sub(c)).mul(0.08));
        nf.assign(min(0.85, nf.add(crestEnergy)));
      });

      nextBuf.element(idx).assign(nh);
      foamBuf.element(idx).assign(nf);
    })().compute(count);

    stepPasses.push(stepPass);

    // 2. 打包最新槽位 (nextBuf) 到 RGBA16F StorageTexture
    const packPass = Fn(() => {
      const idx = instanceIndex;
      const x = idx.mod(uint(N));
      const y = idx.div(uint(N));
      const inBounds = x.greaterThan(uint(0))
        .and(x.lessThan(uint(N - 1)))
        .and(y.greaterThan(uint(0)))
        .and(y.lessThan(uint(N - 1)));

      const outVal = vec4(0.0, 0.0, 0.0, 0.0).toVar();
      If(inBounds, () => {
        const h = nextBuf.element(idx);
        const gx = nextBuf.element(idx.add(uint(1))).sub(nextBuf.element(idx.sub(uint(1)))).mul(inv2Dx);
        const gz = nextBuf.element(idx.add(uint(N))).sub(nextBuf.element(idx.sub(uint(N)))).mul(inv2Dx);
        const fm = foamBuf.element(idx);
        outVal.assign(vec4(h, gx, gz, fm));
      });

      textureStore(simTex, uvec2(x, y), outVal).toWriteOnly();
    })().compute(count);

    packPasses.push(packPass);
  }

  // 一键清零 Compute Pass
  const clearPass = Fn(() => {
    const idx = instanceIndex;
    const x = idx.mod(uint(N));
    const y = idx.div(uint(N));
    bufs[0].element(idx).assign(0.0);
    bufs[1].element(idx).assign(0.0);
    bufs[2].element(idx).assign(0.0);
    foamBuf.element(idx).assign(0.0);
    textureStore(simTex, uvec2(x, y), vec4(0.0, 0.0, 0.0, 0.0)).toWriteOnly();
  })().compute(count);

  let currSlot = 1;
  let pendingClear = false;
  const pendingDrops = [];

  function updateTideMask(tideLevel) {
    envAttr.array.set(buildEnvMaskArray(N, tideLevel));
    envAttr.needsUpdate = true;
  }

  function queueDrop(u, v, radiusMeters, strength) {
    if (pendingDrops.length < 4) {
      const radCells = Math.max(1.8, (radiusMeters / WAVE_SIM_BOUNDS.sizeX) * N);
      pendingDrops.push({ u, v, radCells, strength });
    }
  }

  function requestClear() {
    pendingClear = true;
    pendingDrops.length = 0;
  }

  function stepGPU(renderer, damping, substeps = 2) {
    uDamping.value = damping;

    if (pendingClear) {
      renderer.compute(clearPass);
      pendingClear = false;
      currSlot = 1;
      return;
    }

    for (let s = 0; s < substeps; s++) {
      // 仅在第一个子步注入本帧新到达的点击/划水脉冲
      for (let k = 0; k < 4; k++) {
        if (s === 0 && k < pendingDrops.length) {
          const d = pendingDrops[k];
          uDrops[k].value.set(d.u, d.v, d.radCells, d.strength);
        } else {
          uDrops[k].value.set(0, 0, 2, 0);
        }
      }
      renderer.compute(stepPasses[currSlot]);
      currSlot = (currSlot + 1) % 3;
    }
    pendingDrops.length = 0;

    // packPasses[(currSlot + 2) % 3] 对应的正是刚写入的 nextBuf (= bufs[currSlot])！
    renderer.compute(packPasses[(currSlot + 2) % 3]);
  }

  return {
    simTex,
    updateTideMask,
    queueDrop,
    requestClear,
    stepGPU,
    dispose() {
      simTex.dispose();
    },
  };
}

// 对外统一封装：WebGPU 256x256 GPU Compute + 64x64 CPU 浮体镜像 / WebGL2 128x128 JS 引擎
export function createInteractiveWaveSim(renderer) {
  const isWebGPU = renderer.backend?.isWebGPUBackend === true;
  const gridN = isWebGPU ? 256 : 128;

  const gpuSolver = isWebGPU ? createWebGPUSolver(gridN) : null;
  const cpuMirror = createJSSolver(isWebGPU ? 64 : gridN, !isWebGPU);

  let lastTideKey = '0.00';
  let activeImpulseCount = 0;
  let rainAccum = 0;

  function worldToUV(wx, wz) {
    const u = (wx - WAVE_SIM_BOUNDS.minX) / WAVE_SIM_BOUNDS.sizeX;
    const v = (wz - WAVE_SIM_BOUNDS.minZ) / WAVE_SIM_BOUNDS.sizeZ;
    return { u, v, inside: u > 0.025 && u < 0.975 && v > 0.025 && v < 0.975 };
  }

  function addImpulse(wx, wz, strength = 1.15, radiusMeters = 2.6) {
    const { u, v, inside } = worldToUV(wx, wz);
    if (!inside) return false;

    if (isWebGPU) {
      gpuSolver.queueDrop(u, v, radiusMeters, strength);
    }
    cpuMirror.injectDrop(u, v, radiusMeters, strength);
    activeImpulseCount++;
    return true;
  }

  function clear() {
    if (isWebGPU) gpuSolver.requestClear();
    cpuMirror.clear();
  }

  function update(dt, state) {
    // 潮汐变化时自动更新障碍与浅水波速场
    const tideKey = state.tideLevel.toFixed(2);
    if (tideKey !== lastTideKey) {
      lastTideKey = tideKey;
      if (isWebGPU) gpuSolver.updateTideMask(state.tideLevel);
      cpuMirror.updateTideMask(state.tideLevel);
    }

    // 实时雨滴波纹测试模式（自动随机向浅滩与近海投放雨滴波纹以直观观察实时波动干涉！）
    if (state.rainTest) {
      rainAccum += dt;
      if (rainAccum >= 0.14) {
        rainAccum = 0;
        const rx = -55 + Math.random() * 115;
        const rz = 4 + Math.random() * 78;
        const bedY = getTerrainHeight(rx, rz);
        if (state.tideLevel - bedY > 0.12) {
          addImpulse(rx, rz, (0.42 + Math.random() * 0.45) * (state.ripplePower ?? 1.0), 1.65);
        }
      }
    }

    const damping = state.rippleDamping ?? 0.011;
    if (isWebGPU) {
      gpuSolver.stepGPU(renderer, damping, 2);
      cpuMirror.stepOnce(damping * 1.15);
    } else {
      cpuMirror.stepOnce(damping);
      cpuMirror.stepOnce(damping);
      cpuMirror.packTexture();
    }
  }

  return {
    isWebGPU,
    gridN,
    simTex: isWebGPU ? gpuSolver.simTex : cpuMirror.simTex,
    bounds: WAVE_SIM_BOUNDS,
    addImpulse,
    clear,
    update,
    sampleCPU: cpuMirror.sampleCPU,
    getImpulseCount() {
      return activeImpulseCount;
    },
    dispose() {
      if (gpuSolver) gpuSolver.dispose();
      cpuMirror.dispose();
    },
  };
}
