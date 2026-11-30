import * as THREE from 'three';
import { FACE_EAST } from './cityPlan.js';
import { buildStoneStairway } from './terrainAndWater.js';

// 暴风城环城城墙（含可全程步行穿行的马道与箭塔）、正门与港口门楼、英雄谷连拱大桥及 6 尊远征军英雄巨像

const RAMPART_Y = 9.5;
const WALL_THICK = 5.2;

// 构建一段带马道、外侧垛口（雉堞）与内侧护栏的城墙
function buildWallRun(batcher, physics, axis, fixedCoord, fromC, toC, opts = {}) {
  const len = toC - fromC;
  if (len <= 0.2) return;
  const mid = (fromC + toC) * 0.5;
  const wx = axis === 'x' ? mid : fixedCoord;
  const wz = axis === 'x' ? fixedCoord : mid;
  const sx = axis === 'x' ? len : WALL_THICK;
  const sz = axis === 'x' ? WALL_THICK : len;

  const yBottom = opts.bridgeClearY ?? -0.6;
  const bodyH = RAMPART_Y - yBottom;

  // 墙体主石砌体
  batcher.addBox('ashlar', wx, yBottom + bodyH * 0.5, wz, sx, bodyH, sz, 0, 0xd8d4cb);
  // 底部加固斜坡勒脚（仅落地墙段）
  if (!opts.bridgeClearY) {
    batcher.addBox('ashlar', wx, 0.9, wz, sx + (axis === 'x' ? 0 : 0.7), 2.2, sz + (axis === 'z' ? 0 : 0.7), 0, 0xc7c3ba);
  }
  // 顶部马道铺装石板
  batcher.addBox('cobble', wx, RAMPART_Y - 0.14, wz, sx, 0.3, sz, 0, 0xbab5aa);

  // 注册马道站立面与墙体碰撞（若为拱门过街段则保留拱门下方净空通行！）
  physics.addFlatSurface(wx, RAMPART_Y, wz, sx + 0.2, sz + 0.2, 0, yBottom);
  physics.addBoxCollider(wx, yBottom + bodyH * 0.5, wz, sx, bodyH, sz, 0);

  // 外侧雉堞垛口与内侧矮护栏
  const outerSign = opts.outerSign ?? 1; // +1 表示外侧在 +Z 或 +X，-1 表示外侧在 -Z 或 -X
  const outerOffset = outerSign * (WALL_THICK * 0.5 - 0.34);
  const innerOffset = -outerSign * (WALL_THICK * 0.5 - 0.26);

  // 外侧连续胸墙 + 齿状垛口
  const ox = axis === 'x' ? wx : fixedCoord + outerOffset;
  const oz = axis === 'x' ? fixedCoord + outerOffset : wz;
  const osx = axis === 'x' ? len : 0.65;
  const osz = axis === 'x' ? 0.65 : len;
  batcher.addBox('ashlar', ox, RAMPART_Y + 0.52, oz, osx, 1.04, osz, 0, 0xdedad0);
  physics.addBoxCollider(ox, RAMPART_Y + 0.75, oz, osx, 1.5, osz, 0);

  const merlonStep = 3.2;
  for (let c = fromC + 1.2; c <= toC - 1.2; c += merlonStep) {
    const mx = axis === 'x' ? c : fixedCoord + outerOffset;
    const mz = axis === 'x' ? fixedCoord + outerOffset : c;
    batcher.addBox('ashlar', mx, RAMPART_Y + 1.38, mz, axis === 'x' ? 1.55 : 0.72, 0.72, axis === 'x' ? 0.72 : 1.55, 0, 0xe5e1d8);
  }

  // 内侧防坠石栏（自动跳过登城阶梯接口处）
  const stairGaps = opts.innerStairGaps || [];
  const segStep = 4.0;
  for (let c = fromC; c < toC - 0.05; c += segStep) {
    const c1 = Math.min(toC, c + segStep);
    const cm = (c + c1) * 0.5;
    if (stairGaps.some((g) => cm >= g[0] && cm <= g[1])) continue;
    const sl = c1 - c;
    const ix = axis === 'x' ? cm : fixedCoord + innerOffset;
    const iz = axis === 'x' ? fixedCoord + innerOffset : cm;
    const isx = axis === 'x' ? sl : 0.46;
    const isz = axis === 'x' ? 0.46 : sl;
    batcher.addBox('ashlar', ix, RAMPART_Y + 0.46, iz, isx, 0.92, isz, 0, 0xd4d0c7);
    physics.addBoxCollider(ix, RAMPART_Y + 0.55, iz, isx, 1.1, isz, 0);
  }
}

// 构建可穿行马道的暴风城蓝顶角楼/卫塔（9.5m 层四面敞开拱廊，玩家可沿马道直接穿过塔楼瞭望台）
function buildWatchTower(batcher, physics, cx, cz, opts = {}) {
  const w = opts.width ?? 8.8;
  const roofH = opts.spireH ?? 9.2;
  const pavilionH = opts.pavilionH ?? 4.8;
  const roofColor = opts.roofColor ?? 0x1e4c9a;

  // 0 ~ 9.5m 实心石塔基座
  batcher.addBox('ashlar', cx, (RAMPART_Y - 0.5) * 0.5, cz, w, RAMPART_Y + 0.5, w, 0, 0xdad6cd);
  batcher.addBox('ashlar', cx, 1.2, cz, w + 0.8, 2.8, w + 0.8, 0, 0xc8c4bb);
  batcher.addBox('cobble', cx, RAMPART_Y - 0.1, cz, w + 0.4, 0.26, w + 0.4, 0, 0xbab5aa);

  physics.addSolidPlatform(cx, -0.5, RAMPART_Y, cz, w + 0.4, w + 0.4, 0, true);

  // 9.5m ~ 14.3m 四角石柱支撑瞭望亭（四面敞开供马道互通与观景）
  const pierOff = w * 0.5 - 0.65;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = cx + sx * pierOff;
      const pz = cz + sz * pierOff;
      batcher.addBox('ashlar', px, RAMPART_Y + pavilionH * 0.5, pz, 1.25, pavilionH, 1.25, 0, 0xe2ded5);
      physics.addBoxCollider(px, RAMPART_Y + pavilionH * 0.5, pz, 1.25, pavilionH, 1.25, 0);
    }
  }

  // 塔楼上沿石挑檐与皇家蓝尖锥塔顶 + 鎏金塔尖
  const eavesY = RAMPART_Y + pavilionH;
  batcher.addBox('ashlar', cx, eavesY + 0.35, cz, w + 0.9, 0.7, w + 0.9, 0, 0xe6e2d8, { isRoof: true });
  batcher.addCone('roof', cx, eavesY + 0.7 + roofH * 0.5, cz, (w + 1.8) * 0.72, roofH, roofColor, {
    fourSided: true,
    isRoof: true,
  });
  batcher.addCylinder('metal', cx, eavesY + 0.7 + roofH + 0.9, cz, 0.08, 0.22, 2.0, 0xebc150, { isRoof: true });

  // 塔楼瞭望火盆（夜间照亮塔身）
  batcher.addBox('nightLamp', cx, RAMPART_Y + 3.9, cz, 0.45, 0.45, 0.45, 0, 0xffc662);
}

// 构建英雄谷远征军英雄巨像（高约 11.2m：雕刻花岗岩阶梯基座 + 金铭牌 + 披风战甲英雄立像 + 圣火铜盆）
function buildHeroMonument(batcher, physics, bannerMeshes, bannerMat, hero, lightAnchors) {
  const { cx, cz, side, weapon } = hero; // side = -1 西侧面向东(+X)，side = +1 东侧面向西(-X)
  const faceRot = side < 0 ? FACE_EAST : -FACE_EAST;
  const cos = Math.cos(faceRot);
  const sin = Math.sin(faceRot);
  const toW = (lx, ly, lz) => [cx + lx * cos + lz * sin, ly, cz - lx * sin + lz * cos];

  const stoneCol = 0xdad7cf;
  const lightStone = 0xe8e5dd;

  // 1. 三级宏伟花岗岩雕花基座 (总高 4.4m)
  batcher.addBox('ashlar', cx, 0.6, cz, 5.2, 1.6, 5.2, faceRot, 0xc7c3ba);
  batcher.addBox('marble', cx, 2.5, cz, 4.1, 2.4, 4.1, faceRot, lightStone);
  batcher.addBox('ashlar', cx, 4.0, cz, 4.5, 0.65, 4.5, faceRot, stoneCol);
  physics.addBoxCollider(cx, 2.2, cz, 5.0, 4.6, 5.0, faceRot);

  // 基座正面鎏金英雄铭文匾额
  const [plX, plY, plZ] = toW(0, 2.55, 2.1);
  batcher.addBox('metal', plX, plY, plZ, 2.2, 1.05, 0.14, faceRot, 0xe5ba4c);

  // 2. 英雄石像躯干、披风、肩甲与头部 (y = 4.35m ~ 10.6m)
  const baseStatueY = 4.35;
  // 双腿战靴
  for (const legS of [-0.58, 0.58]) {
    const [lx, ly, lz] = toW(legS, baseStatueY + 1.15, 0.1);
    batcher.addBox('ashlar', lx, ly, lz, 0.82, 2.3, 0.92, faceRot, stoneCol);
  }
  // 战甲胸铠与腰封
  const [tx, ty, tz] = toW(0, baseStatueY + 3.15, 0.05);
  batcher.addBox('ashlar', tx, ty, tz, 2.15, 2.2, 1.28, faceRot, lightStone);
  batcher.addBox('metal', tx, baseStatueY + 2.25, tz, 2.22, 0.34, 1.34, faceRot, 0xd4aa42);

  // 垂地英雄石雕披风
  const [capeX, capeY, capeZ] = toW(0, baseStatueY + 2.45, -0.72);
  batcher.addBox('ashlar', capeX, capeY, capeZ, 2.45, 4.4, 0.38, faceRot, 0xcbc7be, { rotX: 0.08 });

  // 夸张魔兽式重型肩甲（Pauldrons）
  for (const shS of [-1.42, 1.42]) {
    const [sx, sy, sz] = toW(shS, baseStatueY + 3.95, 0.08);
    batcher.addBox('ashlar', sx, sy, sz, 1.05, 0.95, 1.35, faceRot, lightStone, { rotZ: shS < 0 ? 0.22 : -0.22 });
  }

  // 头颅与头盔/兜帽
  const [hx, hy, hz] = toW(0, baseStatueY + 4.82, 0.12);
  batcher.addBox('ashlar', hx, hy, hz, 1.02, 1.15, 1.05, faceRot, lightStone);
  batcher.addCone('ashlar', hx, hy + 0.82, hz, 0.72, 0.75, stoneCol, { fourSided: true, rotY: faceRot });

  // 双臂与标志性传奇武器姿态
  const [laX, laY, laZ] = toW(-1.38, baseStatueY + 2.95, 0.42);
  const [raX, raY, raZ] = toW(1.38, baseStatueY + 3.35, 0.58);
  batcher.addBox('ashlar', laX, laY, laZ, 0.68, 1.95, 0.72, faceRot, stoneCol, { rotX: -0.35 });
  batcher.addBox('ashlar', raX, raY, raZ, 0.68, 2.05, 0.72, faceRot, stoneCol, { rotX: -0.75 });

  if (weapon === 'greatsword') {
    // 高举双手巨剑（图拉扬 / 洛萨）
    const [wx, wy, wz] = toW(1.38, baseStatueY + 5.75, 0.95);
    batcher.addBox('marble', wx, wy, wz, 0.28, 3.8, 0.14, faceRot, 0xeeece6);
    batcher.addBox('metal', wx, wy - 1.75, wz, 1.15, 0.22, 0.24, faceRot, 0xe2b84b);
    // 左手圣契或雄狮重盾
    const [shX, shY, shZ] = toW(-1.45, baseStatueY + 2.55, 0.95);
    batcher.addBox('ashlar', shX, shY, shZ, 0.28, 1.85, 1.35, faceRot, lightStone);
  } else if (weapon === 'staff') {
    // 埃提耶什奥术法杖（卡德加）
    const [wx, wy, wz] = toW(1.42, baseStatueY + 4.2, 0.98);
    batcher.addCylinder('ashlar', wx, wy, wz, 0.12, 0.14, 5.8, stoneCol);
    batcher.addSphere('glowAlways', wx, wy + 3.05, wz, 0.34, 0.45, 0.34, 0x7fd4ff);
  } else if (weapon === 'hammer') {
    // 蛮锤风暴战锤（库德兰）
    const [wx, wy, wz] = toW(1.42, baseStatueY + 4.9, 0.95);
    batcher.addCylinder('ashlar', wx, wy - 0.5, wz, 0.14, 0.14, 3.2, stoneCol);
    batcher.addBox('ashlar', wx, wy + 1.15, wz, 0.95, 0.85, 1.55, faceRot, lightStone);
  } else if (weapon === 'bow') {
    // 奎尔萨拉斯长弓（奥蕾莉亚）
    const [wx, wy, wz] = toW(-1.42, baseStatueY + 3.65, 1.05);
    batcher.addBox('ashlar', wx, wy, wz, 0.18, 3.4, 0.42, faceRot, lightStone, { rotX: 0.18 });
  }

  // 3. 雕像基座前方长明圣火青铜火盆 + 暴风城垂挂雄狮战旗
  const [brX, brY, brZ] = toW(0, 1.25, 2.95);
  batcher.addCylinder('metal', brX, brY - 0.35, brZ, 0.45, 0.32, 1.1, 0x5c4830);
  batcher.addCylinder('metal', brX, brY + 0.28, brZ, 0.68, 0.42, 0.36, 0x8f6b32);
  batcher.addSphere('glowAlways', brX, brY + 0.55, brZ, 0.46, 0.38, 0.46, 0xff8228);

  lightAnchors.push({
    x: brX,
    y: brY + 1.1,
    z: brZ,
    color: 0xff943b,
    dayIntensity: 1.2,
    nightIntensity: 6.5,
    distance: 20,
    flicker: true,
    indoor: false,
  });

  // 雕像基座侧挂雄狮纹章长旗
  const bGeo = new THREE.PlaneGeometry(1.65, 3.5);
  const bMesh = new THREE.Mesh(bGeo, bannerMat);
  const [flX, flY, flZ] = toW(0, 2.35, 2.18);
  bMesh.position.set(flX, flY, flZ);
  bMesh.rotation.y = faceRot;
  bannerMeshes.push(bMesh);
}

export function buildFortifications(batcher, physics, materials, scene, lightAnchors) {
  const fortGroup = new THREE.Group();
  const bannerMeshes = [];
  const disposableGeos = [];

  const addBannerPlane = (x, y, z, w, h, rotY = 0) => {
    const geo = new THREE.PlaneGeometry(w, h);
    disposableGeos.push(geo);
    const mesh = new THREE.Mesh(geo, materials.banner);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    fortGroup.add(mesh);
    return mesh;
  };

  // ── 1. 环城城墙四向墙段与过街城门天桥 ──
  // 南城墙（z = 140，中央 x ∈ [-9, +9] 为暴风城正门大拱洞，上方 9.5m 马道贯通！）
  buildWallRun(batcher, physics, 'x', 140, -140, -9, {
    outerSign: 1,
    innerStairGaps: [[-35, -21]],
  });
  buildWallRun(batcher, physics, 'x', 140, 9, 140, {
    outerSign: 1,
    innerStairGaps: [[21, 35]],
  });
  // 正门上方过街天桥马道 (y = 7.8m ~ 9.5m，门洞净高 7.8m 供玩家与狮鹫自由进出)
  buildWallRun(batcher, physics, 'x', 140, -9, 9, {
    outerSign: 1,
    bridgeClearY: 7.8,
  });

  // 北城墙（z = -180）
  buildWallRun(batcher, physics, 'x', -180, -140, 140, {
    outerSign: -1,
    innerStairGaps: [[-24, -10]],
  });

  // 西城墙（x = -140，在 z = -40 开港口大门，在 z = +64 开雄狮之眠拱门，顶部马道全部贯通！）
  buildWallRun(batcher, physics, 'z', -140, -180, -47, {
    outerSign: -1,
    innerStairGaps: [],
  });
  buildWallRun(batcher, physics, 'z', -140, -47, -33, {
    outerSign: -1,
    bridgeClearY: 7.4,
  });
  buildWallRun(batcher, physics, 'z', -140, -33, 57, {
    outerSign: -1,
    innerStairGaps: [[-26, -12]],
  });
  buildWallRun(batcher, physics, 'z', -140, 57, 71, {
    outerSign: -1,
    bridgeClearY: 7.4,
  });
  buildWallRun(batcher, physics, 'z', -140, 71, 140, {
    outerSign: -1,
  });

  // 东城墙（x = +140，在 z ∈ [-82, +6] 对接暴风要塞皇家高台）
  buildWallRun(batcher, physics, 'z', 140, 6, 140, { outerSign: 1 });
  buildWallRun(batcher, physics, 'z', 140, -180, -82, { outerSign: 1 });

  // ── 2. 四处登城马道大石阶（从城内街道 0.0m 真正走上 9.5m 城墙马道！）──
  // 南城墙西侧登城阶梯（x ∈ [-45.5, -24.5], cz = 135.1）
  buildStoneStairway(batcher, physics, {
    cx: -35, cz: 135.1, width: 3.6, length: 21.0, yBottom: 0.0, yTop: RAMPART_Y, rotY: FACE_EAST, steps: 24, color: 0xd4d0c7,
  });
  batcher.addBox('ashlar', -22.5, RAMPART_Y * 0.5, 136.0, 5.2, RAMPART_Y, 4.4, 0, 0xd4d0c7);
  physics.addFlatSurface(-22.5, RAMPART_Y, 136.2, 5.4, 4.8, 0, RAMPART_Y - 0.5);

  // 南城墙东侧登城阶梯
  buildStoneStairway(batcher, physics, {
    cx: 35, cz: 135.1, width: 3.6, length: 21.0, yBottom: 0.0, yTop: RAMPART_Y, rotY: -FACE_EAST, steps: 24, color: 0xd4d0c7,
  });
  batcher.addBox('ashlar', 22.5, RAMPART_Y * 0.5, 136.0, 5.2, RAMPART_Y, 4.4, 0, 0xd4d0c7);
  physics.addFlatSurface(22.5, RAMPART_Y, 136.2, 5.4, 4.8, 0, RAMPART_Y - 0.5);

  // 西城墙港口门旁登城阶梯
  buildStoneStairway(batcher, physics, {
    cx: -135.1, cz: -8, width: 3.6, length: 21.0, yBottom: 0.0, yTop: RAMPART_Y, rotY: Math.PI, steps: 24, color: 0xd4d0c7,
  });
  batcher.addBox('ashlar', -136.0, RAMPART_Y * 0.5, -20.5, 4.4, RAMPART_Y, 5.2, 0, 0xd4d0c7);
  physics.addFlatSurface(-136.2, RAMPART_Y, -20.5, 4.8, 5.4, 0, RAMPART_Y - 0.5);

  // 北城墙工匠区登城阶梯
  buildStoneStairway(batcher, physics, {
    cx: -5, cz: -175.1, width: 3.6, length: 21.0, yBottom: 0.0, yTop: RAMPART_Y, rotY: -FACE_EAST, steps: 24, color: 0xd4d0c7,
  });
  batcher.addBox('ashlar', -17.5, RAMPART_Y * 0.5, -176.0, 5.2, RAMPART_Y, 4.4, 0, 0xd4d0c7);
  physics.addFlatSurface(-17.5, RAMPART_Y, -176.2, 5.4, 4.8, 0, RAMPART_Y - 0.5);

  // ── 3. 全城角楼与门楼双子尖塔（12 座皇家蓝顶石塔）──
  // 暴风城正门双子巨塔
  buildWatchTower(batcher, physics, -13.2, 140.5, { width: 10.2, pavilionH: 6.2, spireH: 11.8, roofColor: 0x1b4b9c });
  buildWatchTower(batcher, physics, 13.2, 140.5, { width: 10.2, pavilionH: 6.2, spireH: 11.8, roofColor: 0x1b4b9c });
  // 正门铁艺吊闸齿（悬于 y = 6.9m ~ 8.2m）
  for (let gx = -7.5; gx <= 7.5; gx += 1.5) {
    batcher.addBox('metal', gx, 7.6, 140.0, 0.18, 1.8, 0.18, 0, 0x343840);
  }
  batcher.addBox('metal', 0, 7.2, 140.0, 16.5, 0.22, 0.24, 0, 0x343840);

  // 正门外立面巨幅皇家雄狮战旗
  addBannerPlane(-13.2, 7.2, 145.75, 2.8, 6.2, 0);
  addBannerPlane(13.2, 7.2, 145.75, 2.8, 6.2, 0);
  addBannerPlane(-5.6, 11.2, 142.8, 2.0, 4.2, 0);
  addBannerPlane(5.6, 11.2, 142.8, 2.0, 4.2, 0);

  // 港口大门双塔与雄狮战旗
  buildWatchTower(batcher, physics, -140, -50.5, { width: 9.2, pavilionH: 5.2, spireH: 9.8, roofColor: 0x1e4f9e });
  buildWatchTower(batcher, physics, -140, -29.5, { width: 9.2, pavilionH: 5.2, spireH: 9.8, roofColor: 0x1e4f9e });
  addBannerPlane(-144.8, 6.8, -50.5, 2.4, 5.2, -FACE_EAST);
  addBannerPlane(-144.8, 6.8, -29.5, 2.4, 5.2, -FACE_EAST);

  // 四角大角楼与中段箭塔
  const perimeterTowers = [
    [-140, 140], [140, 140], [-140, -180], [140, -180],
    [-76, 140], [76, 140],
    [140, 6], [140, -82],
    [-72, -180], [72, -180],
  ];
  for (const [tx, tz] of perimeterTowers) {
    buildWatchTower(batcher, physics, tx, tz, { width: 8.8, pavilionH: 4.8, spireH: 8.8, roofColor: 0x204f9c });
  }

  // ── 4. 英雄谷连拱大桥（Valley of Heroes Bridge, z ∈ [143, 196], 宽 21m）──
  const bridgeZ0 = 143;
  const bridgeZ1 = 197;
  const bridgeLen = bridgeZ1 - bridgeZ0;
  const bridgeMidZ = (bridgeZ0 + bridgeZ1) * 0.5;
  const bridgeW = 21.0;

  // 桥面花岗岩与蓝金迎宾甬道石板
  batcher.addBox('cobble', 0, -0.05, bridgeMidZ, bridgeW, 0.56, bridgeLen, 0, 0xcac5ba);
  batcher.addBox('marble', 0, 0.24, bridgeMidZ, 8.4, 0.06, bridgeLen - 2, 0, 0xe8e3d8);
  physics.addFlatSurface(0, 0.26, bridgeMidZ, bridgeW - 0.6, bridgeLen + 1.2, 0, -0.4);

  // 桥下四座宏伟花岗岩桥墩与连拱肋
  for (const pierZ of [151, 164, 177, 190]) {
    batcher.addBox('ashlar', 0, -1.9, pierZ, bridgeW + 1.2, 3.6, 3.4, 0, 0xbab6ad);
  }
  // 两侧厚重雕刻胸墙护栏
  for (const side of [-1, 1]) {
    const rx = side * (bridgeW * 0.5 - 0.45);
    batcher.addBox('ashlar', rx, 0.86, bridgeMidZ, 0.9, 1.25, bridgeLen, 0, 0xdad6cd);
    physics.addBoxCollider(rx, 0.95, bridgeMidZ, 0.95, 1.5, bridgeLen, 0);
  }

  // ── 5. 英雄谷 6 尊远征军传奇英雄巨像 ──
  const heroes = [
    { name: '图拉扬将军', cx: -12.6, cz: 156, side: -1, weapon: 'greatsword' },
    { name: '达纳斯·托尔贝恩', cx: 12.6, cz: 156, side: 1, weapon: 'greatsword' },
    { name: '奥蕾莉亚·风行者', cx: -12.6, cz: 171, side: -1, weapon: 'bow' },
    { name: '库德兰·蛮锤', cx: 12.6, cz: 171, side: 1, weapon: 'hammer' },
    { name: '大法师卡德加', cx: -12.6, cz: 186, side: -1, weapon: 'staff' },
    { name: '安度因·洛萨爵士', cx: 12.6, cz: 186, side: 1, weapon: 'greatsword' },
  ];
  for (const h of heroes) {
    buildHeroMonument(batcher, physics, bannerMeshes, materials.banner, h, lightAnchors);
  }
  for (const bm of bannerMeshes) {
    disposableGeos.push(bm.geometry);
    fortGroup.add(bm);
  }

  scene.add(fortGroup);

  return {
    fortGroup,
    dispose() {
      scene.remove(fortGroup);
      for (const g of disposableGeos) g.dispose();
    },
  };
}
