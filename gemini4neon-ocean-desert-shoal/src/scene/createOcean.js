// 次世代 WebGPU / TSL 3-Cascade JONSWAP FFT + 实时 GPU 2D 物理波动方程海面系统
import * as THREE from 'three/webgpu';
import { createSpectralOceanEngine } from '../ocean/spectralFFT.js';
import { createInteractiveWaveSim } from '../ocean/waveSim2D.js';
import { createOceanNodeMaterial } from '../shaders/oceanNodeMaterial.js';

function nonLinearX(u, coreHalfSpan, farHalfSpan, power = 3.1) {
  const s = Math.sign(u);
  const a = Math.abs(u);
  return s * (coreHalfSpan * a + (farHalfSpan - coreHalfSpan) * Math.pow(a, power));
}

export function createOceanSystem(scene, renderer, skyUniforms, skyLib, texPack) {
  const spectralEngine = createSpectralOceanEngine(renderer, skyUniforms.uTime);
  const waveSim = createInteractiveWaveSim(renderer);

  // 高密度自适应近岸海面网格，精确承接 3-Cascade FFT 与 256x256 交互波动方程的 3D 起伏！
  const segX = spectralEngine.isWebGPU ? 320 : 250;
  const segZ = spectralEngine.isWebGPU ? 260 : 200;
  const vertCount = (segX + 1) * (segZ + 1);

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let pIdx = 0;
  let uvIdx = 0;

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const z = -42.0 + 205.0 * vz + 2187.0 * Math.pow(vz, 3.35);

    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const nx = vx * 2.0 - 1.0;
      const x = nonLinearX(nx, 215.0, 2350.0, 3.15);

      positions[pIdx] = x;
      positions[pIdx + 1] = 0.0;
      positions[pIdx + 2] = z;
      pIdx += 3;

      uvs[uvIdx] = vx;
      uvs[uvIdx + 1] = vz;
      uvIdx += 2;
    }
  }

  const indices = new Uint32Array(segX * segZ * 6);
  let iIdx = 0;
  const row = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices[iIdx++] = a;
      indices[iIdx++] = c;
      indices[iIdx++] = b;

      indices[iIdx++] = b;
      indices[iIdx++] = c;
      indices[iIdx++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 1100), 3600);

  const material = createOceanNodeMaterial(skyUniforms, skyLib, spectralEngine, waveSim, texPack);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'WebGPUSpectralOceanMesh';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);

  function updateState(state) {
    const u = material.userData.oceanUniforms;
    u.uWaveAmp.value = state.waveAmplitude;
    u.uWindStrength.value = state.windStrength;
    u.uTideLevel.value = state.tideLevel;
    u.uClarity.value = state.clarity;
    u.uFoamAmount.value = state.foamAmount;
    u.uShowWaveDebug.value = state.showWaveHeatmap ? 1.0 : 0.0;
  }

  function updateFrame(dt, time, state) {
    spectralEngine.update(time, state);
    waveSim.update(dt, state);
  }

  // CPU 精确合成采样（3-Cascade FFT + 实时点击交互波动场！）
  function sampleOceanCPU(x, z, time, state) {
    const base = spectralEngine.sampleOceanCPU(x, z, time, state);
    const sim = waveSim.sampleCPU(x, z);
    const simY = sim.h * 0.46;
    const totalY = base.y + simY;

    const nx = base.normal.x - sim.gx * 0.85;
    const ny = base.normal.y;
    const nz = base.normal.z - sim.gz * 0.85;
    const inv = 1.0 / (Math.hypot(nx, ny, nz) || 1.0);

    return {
      ...base,
      y: totalY,
      waterDepth: totalY - base.terrainY,
      normal: { x: nx * inv, y: ny * inv, z: nz * inv },
      simHeight: simY,
    };
  }

  return {
    mesh,
    material,
    spectralEngine,
    waveSim,
    updateState,
    updateFrame,
    sampleOceanCPU,
    addWaveImpulse(wx, wz, strength, radius) {
      return waveSim.addImpulse(wx, wz, strength, radius);
    },
    clearWaveSim() {
      waveSim.clear();
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      spectralEngine.dispose();
      waveSim.dispose();
    },
  };
}
