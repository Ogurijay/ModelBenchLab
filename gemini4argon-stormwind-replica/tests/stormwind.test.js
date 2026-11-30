import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DISTRICTS,
  BRIDGES,
  HERO_STATUES,
  BUILDING_LOTS,
  LANDMARKS,
  ELEV,
  findBuildingContaining,
} from '../src/world/coords.js';
import {
  decomposeWallWithOpenings,
  isWallSolidAt,
} from '../src/core/wallSolver.js';
import { assembleStormwindWorld } from '../src/world/assemble.js';
import {
  createSkyDome,
  DynamicLightPool,
  computeEnvironmentForHour,
} from '../src/world/atmosphere.js';

test('1. 城市总体结构：9大区域、8座运河桥、8尊英雄雕像、4座地标与54栋真空心建筑无重叠', () => {
  assert.equal(DISTRICTS.length, 9, '应包含9大标志性区域');
  assert.equal(BRIDGES.length, 8, '应包含8座运河石拱桥');
  assert.equal(HERO_STATUES.length, 8, '英雄谷应包含8尊远征军英雄巨像');
  assert.ok(BUILDING_LOTS.length >= 50, '真空心普通建筑应不少于50栋');
  assert.ok(LANDMARKS.cathedral && LANDMARKS.keep && LANDMARKS.sanctum && LANDMARKS.forge);

  // Verify zero footprint overlap among all 54 building lots
  for (let i = 0; i < BUILDING_LOTS.length; i++) {
    for (let j = i + 1; j < BUILDING_LOTS.length; j++) {
      const a = BUILDING_LOTS[i];
      const b = BUILDING_LOTS[j];
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      const minSep = Math.min(a.w, a.d) * 0.45 + Math.min(b.w, b.d) * 0.45;
      assert.ok(
        dist >= minSep,
        `建筑 ${a.id} 与 ${b.id} 间距过近 (${dist.toFixed(2)}m < ${minSep.toFixed(2)}m)`
      );
    }
  }
});

test('2. 墙体几何洞口切分器：门洞与窗洞处零实心块，实体墙面严密覆盖', () => {
  const openings = [
    { u: 0, vBottom: 0, w: 2.1, h: 2.95, type: 'door' },
    { u: -3.4, vBottom: 1.15, w: 1.45, h: 1.45, type: 'window' },
    { u: 3.4, vBottom: 1.15, w: 1.45, h: 1.45, type: 'window' },
  ];
  const pieces = decomposeWallWithOpenings(11.0, 8.0, openings);
  assert.ok(pieces.length >= 5);

  // Center of door must be empty
  assert.equal(isWallSolidAt(pieces, 0, 1.2), false, '门洞中心必须为空洞');
  // Center of left & right windows must be empty
  assert.equal(isWallSolidAt(pieces, -3.4, 1.8), false, '左窗中心必须为空洞');
  assert.equal(isWallSolidAt(pieces, 3.4, 1.8), false, '右窗中心必须为空洞');
  // Lintel above door must be solid
  assert.equal(isWallSolidAt(pieces, 0, 3.5), true, '门楣上方必须为实体墙');
  // Pier between door and left window must be solid
  assert.equal(isWallSolidAt(pieces, -1.8, 1.2), true, '门窗之间墙垛必须为实体墙');
});

test('3. 全城 54 栋真空心建筑：全部可从街道穿过真实门洞走进室内一层，且实体墙有效阻挡', () => {
  const { collision } = assembleStormwindWorld({ visual: false });

  for (const lot of BUILDING_LOTS) {
    const cos = Math.cos(lot.ry);
    const sin = Math.sin(lot.ry);
    // Start outside front doorway
    const state = {
      x: lot.outsideEntryX,
      y: lot.y + 0.16,
      z: lot.outsideEntryZ,
      vy: 0,
      onGround: true,
    };

    // Walk inward along -localZ (world vector: -sin, -cos) into the center of the building
    const stepX = -sin * 0.2;
    const stepZ = -cos * 0.2;
    for (let i = 0; i < 36; i++) {
      collision.movePlayer(state, stepX, stepZ, 0.03);
    }

    const inside = findBuildingContaining(state.x, state.y, state.z);
    assert.ok(
      inside && inside.lot.id === lot.id && inside.floor === 1,
      `应能从街道推门走进建筑 ${lot.id} (${lot.name}) 一层，实际位置 (${state.x.toFixed(2)}, ${state.y.toFixed(2)}, ${state.z.toFixed(2)})`
    );

    // Also verify solid front wall beside the door (at local lx = -w*0.2, where there is no door) blocks entry
    const wallTestX = lot.x + (-lot.w * 0.18) * cos + (lot.d * 0.5 + 1.2) * sin;
    const wallTestZ = lot.z - (-lot.w * 0.18) * sin + (lot.d * 0.5 + 1.2) * cos;
    const blockedState = {
      x: wallTestX,
      y: lot.y + 0.16,
      z: wallTestZ,
      vy: 0,
      onGround: true,
    };
    for (let i = 0; i < 20; i++) {
      collision.movePlayer(blockedState, stepX, stepZ, 0.03);
    }
    const distToCenter = Math.hypot(blockedState.x - lot.x, blockedState.z - lot.z);
    assert.ok(
      distToCenter > lot.d * 0.42,
      `建筑 ${lot.id} 门洞旁的实体外墙必须阻挡穿墙`
    );
  }
});

test('4. 多层建筑楼梯与二楼开井：全部双层建筑均可沿室内楼梯走上二楼楼板', () => {
  const { collision } = assembleStormwindWorld({ visual: false });
  const twoStoryLots = BUILDING_LOTS.filter((l) => l.stories === 2);
  assert.ok(twoStoryLots.length >= 38, '双层可上楼建筑应不少于38栋');

  for (const lot of twoStoryLots) {
    const cos = Math.cos(lot.ry);
    const sin = Math.sin(lot.ry);
    const toWorld = (lx, lz) => [
      lot.x + lx * cos + lz * sin,
      lot.z - lx * sin + lz * cos,
    ];

    const wt = 0.34;
    const stairW = 1.85;
    const innerW = lot.w - wt * 2;
    const stairLocalX = innerW * 0.5 - stairW * 0.5;

    // Place player at bottom of the interior staircase (lz = +1.9, y = lot.y + 0.16)
    const [startX, startZ] = toWorld(stairLocalX, 1.9);
    const state = {
      x: startX,
      y: lot.y + 0.16,
      z: startZ,
      vy: 0,
      onGround: true,
    };

    // Walk up the stairs toward local lz = -2.8 (world direction: -sin, -cos)
    const stepX = -sin * 0.18;
    const stepZ = -cos * 0.18;
    for (let i = 0; i < 28; i++) {
      collision.movePlayer(state, stepX, stepZ, 0.03);
    }

    // Then step left onto the main 2nd floor room (-cos, +sin)
    for (let i = 0; i < 12; i++) {
      collision.movePlayer(state, -cos * 0.2, sin * 0.2, 0.03);
    }

    const inside = findBuildingContaining(state.x, state.y, state.z);
    assert.ok(
      inside && inside.lot.id === lot.id && inside.floor === 2,
      `建筑 ${lot.id} (${lot.name}) 应能沿楼梯走上二楼，当前高度 y=${state.y.toFixed(2)} (目标 ${
        lot.y + lot.h1
      })`
    );
  }
});

test('5. 圣光大教堂中殿、暴风要塞王座厅与环城城墙马道均可连续步行进入与攀登', () => {
  const { collision } = assembleStormwindWorld({ visual: false });

  // A) Walk into Cathedral of Light Grand Nave from Cathedral Plaza
  const cathState = {
    x: LANDMARKS.cathedral.x,
    y: ELEV.CATHEDRAL_PLAZA,
    z: -46,
    vy: 0,
    onGround: true,
  };
  for (let i = 0; i < 60; i++) {
    collision.movePlayer(cathState, 0, -0.25, 0.03);
  }
  assert.ok(
    cathState.z < -58 && cathState.y >= ELEV.CATHEDRAL_NAVE - 0.05,
    `应能步入圣光大教堂中殿，实际 z=${cathState.z.toFixed(2)}, y=${cathState.y.toFixed(2)}`
  );

  // B) Climb Stormwind Keep Royal Staircase (z=-97 -> z=-124) and enter Royal Throne Room (z < -150)
  const keepState = {
    x: LANDMARKS.keep.x,
    y: 0,
    z: -97,
    vy: 0,
    onGround: true,
  };
  for (let i = 0; i < 120; i++) {
    collision.movePlayer(keepState, 0, -0.5, 0.03);
  }
  assert.ok(
    keepState.z < -150 && keepState.y >= ELEV.KEEP_THRONE - 0.1,
    `应能登上暴风要塞皇家大台阶并走入王座厅，实际 z=${keepState.z.toFixed(2)}, y=${keepState.y.toFixed(2)}`
  );

  // C) Climb West Gate Wall Staircase (x=-24, z=93 -> z=114) onto the Walkable Wall Rampart (y=11.2m)
  const wallState = {
    x: -24,
    y: 0,
    z: 93,
    vy: 0,
    onGround: true,
  };
  for (let i = 0; i < 60; i++) {
    collision.movePlayer(wallState, 0, 0.35, 0.03);
  }
  assert.ok(
    wallState.y >= ELEV.WALL_WALK - 0.15,
    `应能沿登城石阶走上11.2m高的城墙马道，实际 y=${wallState.y.toFixed(2)}`
  );
});

test('6. Three.js 完整视觉场景装配：静态批次合并、屋顶分层、54套室内家具组、动态光源池与昼夜着色器参数正常', () => {
  const scene = new THREE.Scene();
  const roofGroup = new THREE.Group();
  scene.add(roofGroup);

  const world = assembleStormwindWorld({
    visual: true,
    scene,
    roofGroup,
  });

  assert.ok(world.batchStats.rawPrimitives > 2500, '原始几何图元数应大于2500');
  assert.ok(
    world.batchStats.batchedMeshes > 20 && world.batchStats.batchedMeshes < 280,
    `分区合批后网格数应远低于原始图元数 (实际 ${world.batchStats.batchedMeshes} vs 原始 ${world.batchStats.rawPrimitives})`
  );
  assert.equal(world.interiorGroups.length, BUILDING_LOTS.length, '应生成54套独立室内家具Group');
  assert.ok(roofGroup.children.length > 5, 'roofGroup 应包含可一键掀开的屋顶合批网格');
  assert.equal(world.animatedObjects.ships.length, 2, '暴风城港口应包含2艘联盟三桅战舰');

  const { skyMesh } = createSkyDome();
  assert.ok(skyMesh instanceof THREE.Mesh);

  const pool = new DynamicLightPool(scene, world.lightRegistry, 16);
  const noonEnv = computeEnvironmentForHour(13.0, 'clear');
  const nightEnv = computeEnvironmentForHour(22.0, 'clear');
  assert.ok(noonEnv.dayFactor > 0.9 && nightEnv.nightFactor > 0.9);

  const activeDay = pool.update(1.0, new THREE.Vector3(0, 2, 65), noonEnv.nightFactor);
  const activeNight = pool.update(2.0, new THREE.Vector3(0, 2, 65), nightEnv.nightFactor);
  assert.ok(activeDay > 0 && activeNight === 16, '动态光源池在白昼与夜晚均应正确指派光源');
});
