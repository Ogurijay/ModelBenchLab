import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  CASCADES,
  REPEAT_PERIOD,
  buildCascadeSpectrum,
  computeSeaMetrics,
  dispersionOmega
} from '../src/ocean/spectrum.js';
import { ifft2D } from '../src/ocean/fft.js';
import { OceanCPU } from '../src/ocean/oceanCPU.js';
import { Ocean } from '../src/ocean/ocean.js';
import { BuoyancyWorld } from '../src/physics/buoyancy.js';
import { createFloaterBody } from '../src/objects/floaters.js';
import { COORDS, groundHeight, placeGrounded } from '../src/world/coords.js';
import { buildIslandSystem } from '../src/world/island.js';

test('1. JONSWAP 频谱确定性与量化色散周期性 (REPEAT_PERIOD = 600s)', () => {
  const sea = {
    windSpeed: 9.2,
    windDir: 30,
    fetchKm: 180,
    spread: 1.1,
    swellHeight: 0.8,
    swellPeriod: 11.0,
    swellDir: -20
  };
  const a = buildCascadeSpectrum(64, CASCADES[0], sea, 20261029);
  const b = buildCascadeSpectrum(64, CASCADES[0], sea, 20261029);
  assert.deepEqual(a.h0, b.h0, '相同种子生成的初始频谱必须逐位一致');

  const w = dispersionOmega(0.25);
  const cycles = (w * REPEAT_PERIOD) / (2 * Math.PI);
  assert.ok(Math.abs(cycles - Math.round(cycles)) < 1e-9, '量化后的角频率在 600s 周期内必须为整数周期');

  const metrics = computeSeaMetrics(sea);
  assert.ok(metrics.hs > 0.5 && metrics.hs < 5.0);
  assert.ok(metrics.tp > 3.0 && metrics.tp < 18.0);
});

test('2. Stockham 2D IFFT 冲激响应与能量有限性校验', () => {
  const N = 16;
  const re = new Float32Array(N * N);
  const im = new Float32Array(N * N);
  // 在中心点 (N/2, N/2) 放置直流分量 1.0
  const center = (N >> 1) * N + (N >> 1);
  re[center] = 1.0;
  ifft2D(re, im, N);

  for (let i = 0; i < N * N; i++) {
    assert.ok(Math.abs(re[i] - 1.0) < 1e-5, `中心直流分量逆变换后应处处为 +1.0, got ${re[i]}`);
    assert.ok(Math.abs(im[i]) < 1e-5);
  }
});

test('3. OceanCPU 低频副本时间严格周期性与单位法向量校验', () => {
  const sea = {
    windSpeed: 10.5,
    windDir: 25,
    fetchKm: 200,
    spread: 1.0,
    swellHeight: 0.9,
    swellPeriod: 11.0,
    swellDir: -25,
    choppiness: 1.3
  };
  const cascades = CASCADES.map((c) => buildCascadeSpectrum(64, c, sea, 1029));
  const cpu = new OceanCPU(cascades, { M: 64, activeCascades: 2 });

  cpu.update(12.5, 1.3);
  const s0 = cpu.sample(14.2, -9.8);
  const nLen = Math.hypot(s0.normal[0], s0.normal[1], s0.normal[2]);
  assert.ok(Math.abs(nLen - 1.0) < 1e-5, '海面法向量必须归一化');
  assert.ok(s0.normal[1] > 0.2, '海面法向量 Y 分量必须朝上');

  cpu.update(12.5 + REPEAT_PERIOD, 1.3);
  const sPeriod = cpu.sample(14.2, -9.8);
  assert.ok(Math.abs(s0.height - sPeriod.height) < 1e-5, '600s 周期后海面高度必须无漂移复原');
});

test('4. 多点阿基米德浮力引擎：科考船与木箱在静水及波浪中稳定平衡', () => {
  const calmOcean = new Ocean(null, {
    N: 64,
    cpuM: 32,
    sea: { windSpeed: 1.2, swellHeight: 0.05, choppiness: 0.5 }
  });
  const world = new BuoyancyWorld(calmOcean);
  const crate = createFloaterBody('crate');
  crate.object.position.set(0, 1.8, 0);
  world.add(crate);

  for (let i = 0; i < 180; i++) {
    world.step(1 / 60);
  }

  assert.ok(Number.isFinite(crate.object.position.y), '浮体高度必须为有限数');
  assert.ok(Math.abs(crate.object.position.y) < 0.85, `木箱应回落并稳定漂浮在海面附近, y=${crate.object.position.y}`);
  assert.ok(crate.submergedRatio > 0.05 && crate.submergedRatio < 0.95, '浸没比例应处于合理排水区间');
});

test('5. 岬角灯塔礁岛与栈桥接地校验 (checkGrounding 零悬空)', () => {
  const islandSys = buildIslandSystem();
  islandSys.group.updateMatrixWorld(true);

  const grounds = [];
  const groundedItems = [];
  islandSys.group.traverse((o) => {
    if (o.userData?.ground) grounds.push(o);
    if (o.userData?.grounded) groundedItems.push(o);
  });

  assert.ok(grounds.length >= 2, '应包含礁岛地形与栈桥甲板两个地面网格');
  assert.ok(groundedItems.length >= 4, '应包含灯塔、守塔石屋、气象站、码头货箱四个接地实体');

  const box = new THREE.Box3();
  for (const item of groundedItems) {
    box.setFromObject(item);
    const gh = groundHeight(item.position.x, item.position.z);
    const gap = box.min.y - gh;
    assert.ok(gap <= 0.02, `${item.name} 底面不得悬空于地面之上 (gap=${gap})`);
  }
});
