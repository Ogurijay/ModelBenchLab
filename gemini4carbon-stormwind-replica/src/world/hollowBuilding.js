import * as THREE from 'three';
import { MeshBatchBuilder } from '../core/batcher.js';
import { DISTRICT_THEMES } from './cityPlan.js';

// 真空心建筑与室内业态生成器
// 核心保证：
// 1. 墙面门窗采用几何切洞分解算法 decomposeWallSegments()，生成的实心墙段同时写入 Mesh 与 PhysicsWorld OBB，绝无假贴图门或穿墙错误；
// 2. 双层建筑二层楼板围绕楼梯井精确切洞（最多 4 块不重叠矩形），头顶净空完全敞开，可顺畅走楼梯直上二楼；
// 3. 每栋建筑内部生成独立合并的家具网格（按距离 LOD 剔除），涵盖酒馆、银行、铁匠铺、炼金房、面包房、书斋、裁缝店、兵营、宅邸九大业态。

const BIZ_LABELS = {
  tavern: '酒馆旅店',
  bank: '商会金库',
  smithy: '铁匠铸甲坊',
  alchemy: '炼金附魔店',
  bakery: '烘焙杂货铺',
  library: '典籍书斋',
  tailor: '裁缝织物坊',
  barracks: '卫队营房',
  residence: '王都民居',
};

// 将一段长 span、高 wallH（底 y0）的墙体围绕门窗洞口分解为互不重叠的实心子矩形 { u0, u1, v0, v1 }
// u ∈ [-span/2, +span/2]，v ∈ [0, wallH]
export function decomposeWallSegments(span, wallH, openings = []) {
  const half = span * 0.5;
  if (!openings || openings.length === 0) {
    return [{ u0: -half, u1: half, v0: 0, v1: wallH }];
  }

  // 按横向中心排序并裁剪安全边界
  const sorted = openings
    .map((o) => {
      const u0 = Math.max(-half + 0.35, o.u - o.w * 0.5);
      const u1 = Math.min(half - 0.35, o.u + o.w * 0.5);
      const v0 = Math.max(0, o.vBottom);
      const v1 = Math.min(wallH - 0.25, o.vBottom + o.h);
      return { u0, u1, v0, v1 };
    })
    .filter((o) => o.u1 - o.u0 > 0.25 && o.v1 - o.v0 > 0.25)
    .sort((a, b) => a.u0 - b.u0);

  const rects = [];
  let cursor = -half;

  for (let i = 0; i < sorted.length; i++) {
    const op = sorted[i];
    if (op.u0 > cursor + 0.02) {
      // 左侧完整立柱墙垛
      rects.push({ u0: cursor, u1: op.u0, v0: 0, v1: wallH });
    }
    const segU0 = Math.max(cursor, op.u0);
    if (op.u1 > segU0 + 0.02) {
      // 窗下槛墙（门洞 v0=0 时自动跳过）
      if (op.v0 > 0.02) {
        rects.push({ u0: segU0, u1: op.u1, v0: 0, v1: op.v0 });
      }
      // 门窗过梁上墙
      if (wallH - op.v1 > 0.02) {
        rects.push({ u0: segU0, u1: op.u1, v0: op.v1, v1: wallH });
      }
    }
    cursor = Math.max(cursor, op.u1);
  }

  if (half > cursor + 0.02) {
    rects.push({ u0: cursor, u1: half, v0: 0, v1: wallH });
  }
  return rects;
}

// 将矩形楼板 [-hw, hw] x [-hd, hd] 扣除矩形楼梯井洞口 [hx0, hx1] x [hz0, hz1] 后分解为实心楼板子块
function decomposeSlabWithCutout(hw, hd, hole) {
  if (!hole) return [{ x0: -hw, x1: hw, z0: -hd, z1: hd }];
  const hx0 = Math.max(-hw, hole.x0);
  const hx1 = Math.min(hw, hole.x1);
  const hz0 = Math.max(-hd, hole.z0);
  const hz1 = Math.min(hd, hole.z1);

  const pieces = [];
  if (hx0 > -hw + 0.04) pieces.push({ x0: -hw, x1: hx0, z0: -hd, z1: hd });
  if (hx1 < hw - 0.04) pieces.push({ x0: hx1, x1: hw, z0: -hd, z1: hd });
  if (hz0 > -hd + 0.04) pieces.push({ x0: hx0, x1: hx1, z0: -hd, z1: hz0 });
  if (hz1 < hd - 0.04) pieces.push({ x0: hx0, x1: hx1, z0: hz1, z1: hd });
  return pieces;
}

// 局部坐标 -> 世界坐标辅助转换器
function makeTransform(cx, baseY, cz, rotY) {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return {
    cos,
    sin,
    toWorld(lx, ly, lz) {
      return [
        cx + lx * cos + lz * sin,
        baseY + ly,
        cz - lx * sin + lz * cos,
      ];
    },
  };
}

// 在室内局部批处理器中添加各类魔兽风格家具陈设
function populateInteriorFurniture(propBatch, plot, xform, y1, y2, innerW, innerD, stairHole, rng, lightAnchors) {
  const { rotY } = plot;
  const hw = innerW * 0.5;
  const hd = innerD * 0.5;

  const box = (mat, lx, ly, lz, sx, sy, sz, localRotY, col) => {
    const [wx, wy, wz] = xform.toWorld(lx, ly, lz);
    propBatch.addBox(mat, wx, wy, wz, sx, sy, sz, rotY + (localRotY || 0), col);
  };
  const cyl = (mat, lx, ly, lz, rt, rb, h, col) => {
    const [wx, wy, wz] = xform.toWorld(lx, ly, lz);
    propBatch.addCylinder(mat, wx, wy, wz, rt, rb, h, col, { rotY });
  };

  // 辅助组件：暴风城橡木餐桌与双长凳
  const addTableSet = (lx, baseY, lz, rotLocal = 0) => {
    box('wood', lx, baseY + 0.76, lz, 2.0, 0.1, 1.05, rotLocal, 0x7c5333);
    box('wood', lx - 0.8, baseY + 0.38, lz - 0.38, 0.12, 0.74, 0.12, rotLocal, 0x5c3c22);
    box('wood', lx + 0.8, baseY + 0.38, lz - 0.38, 0.12, 0.74, 0.12, rotLocal, 0x5c3c22);
    box('wood', lx - 0.8, baseY + 0.38, lz + 0.38, 0.12, 0.74, 0.12, rotLocal, 0x5c3c22);
    box('wood', lx + 0.8, baseY + 0.38, lz + 0.38, 0.12, 0.74, 0.12, rotLocal, 0x5c3c22);
    // 长凳
    box('wood', lx, baseY + 0.44, lz - 0.76, 1.8, 0.08, 0.34, rotLocal, 0x6e482b);
    box('wood', lx, baseY + 0.44, lz + 0.76, 1.8, 0.08, 0.34, rotLocal, 0x6e482b);
    // 桌上烛台与麦酒杯
    cyl('metal', lx - 0.35, baseY + 0.92, lz, 0.07, 0.09, 0.22, 0xd8b24c);
    box('glowAlways', lx - 0.35, baseY + 1.08, lz, 0.06, 0.1, 0.06, 0, 0xffbe55);
    cyl('wood', lx + 0.42, baseY + 0.9, lz + 0.15, 0.09, 0.09, 0.2, 0x8b5e36);
  };

  // 辅助组件：壁炉（带跳跃火光锚点）
  const addHearth = (lx, baseY, lz, rotLocal = 0) => {
    box('ashlar', lx, baseY + 1.15, lz, 2.1, 2.3, 0.85, rotLocal, 0x9e9990);
    box('ashlar', lx, baseY + 2.85, lz, 1.15, 1.2, 0.65, rotLocal, 0x959088);
    // 炉膛炭火与发光火焰
    box('wood', lx, baseY + 0.22, lz + 0.12, 1.1, 0.2, 0.45, rotLocal, 0x3b2416);
    box('glowAlways', lx, baseY + 0.44, lz + 0.14, 0.85, 0.38, 0.35, rotLocal, 0xff6f22);
    box('glowAlways', lx + 0.12, baseY + 0.68, lz + 0.14, 0.42, 0.28, 0.22, rotLocal, 0xffb838);

    const [fx, fy, fz] = xform.toWorld(lx, baseY + 0.85, lz + 0.35);
    lightAnchors.push({
      x: fx,
      y: fy,
      z: fz,
      color: 0xff9238,
      dayIntensity: 3.4,
      nightIntensity: 6.2,
      distance: 15,
      flicker: true,
      indoor: true,
    });
  };

  // 辅助组件：高书架/货架
  const addShelf = (lx, baseY, lz, rotLocal = 0, itemType = 'books') => {
    box('wood', lx, baseY + 1.15, lz, 1.85, 2.3, 0.46, rotLocal, 0x5c3b22);
    const itemColors = itemType === 'potions'
      ? [0x38e8b0, 0x55aaff, 0xc864ff, 0xff6e58]
      : itemType === 'bread'
        ? [0xdba04b, 0xc98834, 0xe5b562]
        : [0x2456a8, 0x9c3228, 0x2e7548, 0xd4a63c, 0x69388c];
    const mat = itemType === 'potions' ? 'glowAlways' : 'fabric';
    for (let row = 0; row < 3; row++) {
      for (let k = -2; k <= 2; k++) {
        const col = itemColors[(row * 5 + k + 10) % itemColors.length];
        box(mat, lx + k * 0.3, baseY + 0.55 + row * 0.65, lz + 0.05, 0.18, 0.34, 0.24, rotLocal, col);
      }
    }
  };

  // 辅助组件：单人/双人木床
  const addBed = (lx, baseY, lz, rotLocal = 0, quiltCol = 0x23529c) => {
    box('wood', lx, baseY + 0.32, lz, 1.45, 0.42, 2.15, rotLocal, 0x624025);
    box('wood', lx, baseY + 0.72, lz - 1.02, 1.48, 0.85, 0.12, rotLocal, 0x52341d);
    box('fabric', lx, baseY + 0.56, lz + 0.08, 1.34, 0.22, 1.88, rotLocal, quiltCol);
    box('fabric', lx, baseY + 0.66, lz - 0.72, 1.12, 0.16, 0.42, rotLocal, 0xf5f1e6);
  };

  // 一层中心编织地毯（增强室内地面层次）
  const rugColors = {
    trade: 0x1f4d99,
    mage: 0x5f3487,
    oldtown: 0x8e3326,
    dwarven: 0x7c4828,
  };
  const rugCol = rugColors[plot.district] || 0x245299;
  box('fabric', 0.4, y1 + 0.02, 0.2, Math.min(3.8, innerW * 0.44), 0.03, Math.min(4.2, innerD * 0.46), 0, rugCol);

  // 一层吊灯锚点（确保白昼室内也温暖明亮、绝不纯黑）
  const [chX, chY, chZ] = xform.toWorld(0.2, y1 + 3.25, 0.0);
  cyl('metal', 0.2, y1 + 3.38, 0.0, 0.04, 0.04, 0.65, 0x3b352e);
  cyl('metal', 0.2, y1 + 3.05, 0.0, 0.58, 0.58, 0.1, 0xd4aa42);
  for (let c = 0; c < 4; c++) {
    const a = (c / 4) * Math.PI * 2;
    box('glowAlways', 0.2 + Math.cos(a) * 0.52, y1 + 3.18, Math.sin(a) * 0.52, 0.09, 0.16, 0.09, 0, 0xffcb6b);
  }
  lightAnchors.push({
    x: chX,
    y: chY,
    z: chZ,
    color: plot.biz === 'alchemy' ? 0xd9b8ff : 0xffc675,
    dayIntensity: 3.6,
    nightIntensity: 6.4,
    distance: 16,
    flicker: true,
    indoor: true,
  });

  // 按业态布置一层核心陈设（避开左侧 x < -hw + 1.9 的楼梯通道与正门 z > hd - 1.8）
  switch (plot.biz) {
    case 'tavern': {
      // 吧台 + 橡木酒桶阵 + 壁炉 + 餐桌
      box('wood', 1.4, y1 + 0.56, -hd + 1.65, 3.4, 1.1, 0.72, 0, 0x6b4426);
      box('marble', 1.4, y1 + 1.14, -hd + 1.65, 3.55, 0.08, 0.82, 0, 0xd8cfc0);
      for (let b = 0; b < 3; b++) {
        cyl('wood', 0.4 + b * 0.95, y1 + 0.55, -hd + 0.62, 0.36, 0.36, 0.88, 0x7c502d);
      }
      addTableSet(1.45, y1, 0.85, 0);
      addHearth(hw - 0.55, y1, -0.6, -Math.PI * 0.5);
      break;
    }
    case 'bank': {
      // 金库柜台 + 金条宝箱 + 账册书架
      box('wood', 0.8, y1 + 0.58, -hd + 1.9, 4.0, 1.15, 0.75, 0, 0x5c3c22);
      box('metal', 0.8, y1 + 1.52, -hd + 1.9, 3.8, 0.75, 0.08, 0, 0xd4af46);
      // 宝箱与金砖
      box('wood', 1.8, y1 + 0.36, -hd + 0.75, 1.1, 0.68, 0.72, 0, 0x4f321c);
      box('metal', 1.8, y1 + 0.72, -hd + 0.75, 0.75, 0.14, 0.45, 0, 0xffcf4d);
      addShelf(hw - 0.42, y1, 0.5, -Math.PI * 0.5, 'books');
      break;
    }
    case 'smithy': {
      // 锻造红炉 + 铁砧 + 淬火水桶 + 武器架
      addHearth(1.2, y1, -hd + 0.68, 0);
      // 铁砧
      box('ashlar', 1.1, y1 + 0.25, -0.2, 0.72, 0.48, 0.52, 0, 0x827f78);
      box('metal', 1.1, y1 + 0.66, -0.2, 0.92, 0.36, 0.38, 0, 0x4a5058);
      cyl('wood', 2.25, y1 + 0.42, -0.2, 0.38, 0.34, 0.82, 0x694528);
      // 武器陈列架
      box('wood', hw - 0.42, y1 + 1.0, 0.9, 0.42, 1.95, 2.1, 0, 0x5a3a22);
      for (let s = -2; s <= 2; s++) {
        box('metal', hw - 0.52, y1 + 1.05, 0.9 + s * 0.36, 0.08, 1.35, 0.12, 0, 0xc8d2de);
      }
      break;
    }
    case 'alchemy': {
      // 发光药剂架 + 奥术实验台 + 炼金坩埚
      addShelf(1.1, y1, -hd + 0.45, 0, 'potions');
      addShelf(hw - 0.42, y1, -0.3, -Math.PI * 0.5, 'potions');
      box('wood', 1.2, y1 + 0.45, 0.55, 2.1, 0.86, 1.0, 0, 0x593a28);
      cyl('metal', 0.85, y1 + 1.15, 0.55, 0.32, 0.24, 0.52, 0x3b3d4a);
      box('glowAlways', 0.85, y1 + 1.43, 0.55, 0.42, 0.08, 0.42, 0, 0x48f5b8);
      box('glowAlways', 1.65, y1 + 1.08, 0.55, 0.22, 0.36, 0.22, 0, 0xb668ff);
      break;
    }
    case 'bakery': {
      // 砖砌烤炉 + 面包货架 + 麻袋木箱
      addHearth(1.15, y1, -hd + 0.65, 0);
      addShelf(hw - 0.42, y1, 0.3, -Math.PI * 0.5, 'bread');
      addTableSet(1.15, y1, 0.75, 0);
      cyl('fabric', -0.4, y1 + 0.36, -hd + 0.8, 0.34, 0.38, 0.7, 0xd8c39e);
      break;
    }
    case 'library': {
      addShelf(1.0, y1, -hd + 0.45, 0, 'books');
      addShelf(hw - 0.42, y1, -0.5, -Math.PI * 0.5, 'books');
      addShelf(hw - 0.42, y1, 1.4, -Math.PI * 0.5, 'books');
      addTableSet(0.95, y1, 0.65, 0);
      break;
    }
    case 'tailor': {
      // 锦缎布匹架 + 裁剪长桌
      addShelf(1.05, y1, -hd + 0.45, 0, 'books');
      box('wood', 1.25, y1 + 0.45, 0.5, 2.2, 0.86, 1.1, 0, 0x6e492c);
      box('fabric', 1.1, y1 + 0.94, 0.5, 1.4, 0.12, 0.85, 0.15, 0x2358b2);
      box('fabric', 1.55, y1 + 1.02, 0.45, 0.9, 0.12, 0.65, -0.2, 0xe6b845);
      break;
    }
    case 'barracks': {
      // 军情作战沙盘桌 + 武器架 + 值班床铺
      box('wood', 1.15, y1 + 0.46, 0.1, 2.3, 0.88, 1.45, 0, 0x5c3c22);
      box('fabric', 1.15, y1 + 0.93, 0.1, 1.95, 0.05, 1.15, 0, 0x2b6e55);
      box('wood', hw - 0.42, y1 + 1.0, -0.9, 0.42, 1.95, 2.0, 0, 0x54361f);
      for (let s = -2; s <= 2; s++) {
        box('metal', hw - 0.52, y1 + 1.05, -0.9 + s * 0.36, 0.08, 1.4, 0.12, 0, 0xcbd4e0);
      }
      addBed(1.2, y1, -hd + 1.35, Math.PI * 0.5, 0x1e4a8f);
      break;
    }
    default: {
      // 王都民居：壁炉 + 餐桌 + 书柜
      addHearth(1.15, y1, -hd + 0.62, 0);
      addTableSet(1.15, y1, 0.65, 0);
      addShelf(hw - 0.42, y1, -0.3, -Math.PI * 0.5, 'books');
      break;
    }
  }

  // 二层家具陈设（卧室、书桌、储物箱与二层暖光壁灯，严格避开左侧楼梯井 stairHole）
  if (y2 !== null && stairHole) {
    const safeX = (stairHole.x1 + hw) * 0.5;
    addBed(hw - 1.15, y2, -hd + 1.45, 0, rng.pick([0x214f9a, 0x6b3884, 0x8f3629, 0x27686b]));
    box('wood', hw - 0.65, y2 + 0.36, 0.65, 1.0, 0.68, 0.65, 0, 0x5b3b22);
    addShelf(safeX, y2, hd - 0.45, Math.PI, 'books');

    // 二层照明灯台
    cyl('metal', safeX, y2 + 2.85, 0.0, 0.42, 0.42, 0.08, 0xd4aa42);
    box('glowAlways', safeX, y2 + 2.98, 0.0, 0.18, 0.2, 0.18, 0, 0xffcc70);
    const [uX, uY, uZ] = xform.toWorld(safeX, y2 + 2.6, 0.0);
    lightAnchors.push({
      x: uX,
      y: uY,
      z: uZ,
      color: 0xffc673,
      dayIntensity: 2.6,
      nightIntensity: 4.8,
      distance: 13,
      flicker: false,
      indoor: true,
    });
  }
}

export function buildHollowBuilding(plot, staticBatcher, physics, rng, lightAnchors) {
  const theme = DISTRICT_THEMES[plot.district] || DISTRICT_THEMES.trade;
  const wallColor = rng.pick(theme.wallColors);
  const roofColor = rng.pick(theme.roofColors);
  const timberColor = theme.timberColor;
  const plinthColor = theme.plinthColor;

  const { cx, cz, baseY = 0, w, d, rotY = 0, floors = 2 } = plot;
  const wallThick = 0.36;
  const floor1H = 4.0;
  const floor2H = floors >= 2 ? 3.8 : 0;
  const totalWallH = floor1H + floor2H;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const innerW = w - wallThick * 2;
  const innerD = d - wallThick * 2;
  const ihw = innerW * 0.5;
  const ihd = innerD * 0.5;

  const y1 = baseY + 0.14; // 一层室内木地板高度（14cm 门槛自动抬腿）
  const y2 = floors >= 2 ? y1 + floor1H : null;

  const xform = makeTransform(cx, baseY, cz, rotY);

  // ── 1. 石砌基座与一层实心木地板 ──
  {
    const [fx, fy, fz] = xform.toWorld(0, 0.07, 0);
    staticBatcher.addBox('ashlar', fx, fy - 0.22, fz, w + 0.24, 0.44, d + 0.24, rotY, plinthColor);
    staticBatcher.addBox('wood', fx, fy, fz, innerW + 0.1, 0.14, innerD + 0.1, rotY, 0x825a38);
    physics.addFlatSurface(fx, y1, fz, w + 0.18, d + 0.18, rotY, baseY - 0.3);
  }

  // ── 2. 四面墙体门窗真实切洞定义（几何与碰撞 100% 同源）──
  const doorW = 2.15;
  const doorH = 2.75;
  const winW = 1.45;
  const winH = 1.45;

  const frontOpenings = [
    { u: 0, w: doorW, vBottom: 0.14, h: doorH, kind: 'door' },
    { u: -w * 0.31, w: winW, vBottom: 1.25, h: winH, kind: 'window' },
    { u: w * 0.31, w: winW, vBottom: 1.25, h: winH, kind: 'window' },
  ];
  const backOpenings = [
    { u: -w * 0.24, w: winW, vBottom: 1.3, h: winH, kind: 'window' },
    { u: w * 0.24, w: winW, vBottom: 1.3, h: winH, kind: 'window' },
  ];
  // 左侧墙（楼梯所在侧）仅在避开楼梯斜坡处开窗，右侧墙正常双窗
  const leftOpenings = [
    { u: d * 0.28, w: winW, vBottom: 1.3, h: winH, kind: 'window' },
  ];
  const rightOpenings = [
    { u: -d * 0.24, w: winW, vBottom: 1.3, h: winH, kind: 'window' },
    { u: d * 0.24, w: winW, vBottom: 1.3, h: winH, kind: 'window' },
  ];

  if (floors >= 2) {
    frontOpenings.push(
      { u: -w * 0.28, w: winW, vBottom: floor1H + 1.15, h: winH, kind: 'window' },
      { u: 0, w: winW, vBottom: floor1H + 1.15, h: winH, kind: 'window' },
      { u: w * 0.28, w: winW, vBottom: floor1H + 1.15, h: winH, kind: 'window' },
    );
    backOpenings.push(
      { u: -w * 0.24, w: winW, vBottom: floor1H + 1.15, h: winH, kind: 'window' },
      { u: w * 0.24, w: winW, vBottom: floor1H + 1.15, h: winH, kind: 'window' },
    );
    leftOpenings.push({ u: -d * 0.26, w: winW, vBottom: floor1H + 1.15, h: winH, kind: 'window' });
    rightOpenings.push(
      { u: -d * 0.24, w: winW, vBottom: floor1H + 1.15, h: winH, kind: 'window' },
      { u: d * 0.24, w: winW, vBottom: floor1H + 1.15, h: winH, kind: 'window' },
    );
  }

  // 辅助：生成单面墙的切洞实体块 + 碰撞体 + 门窗木框装饰
  const buildWall = (axis, fixedCoord, span, openings, isFront = false) => {
    const solidRects = decomposeWallSegments(span, totalWallH, openings);
    for (const r of solidRects) {
      const segLen = r.u1 - r.u0;
      const segH = r.v1 - r.v0;
      const midU = (r.u0 + r.u1) * 0.5;
      const midV = (r.v0 + r.v1) * 0.5;

      const lx = axis === 'x' ? midU : fixedCoord;
      const lz = axis === 'x' ? fixedCoord : midU;
      const sx = axis === 'x' ? segLen : wallThick;
      const sz = axis === 'x' ? wallThick : segLen;
      const [wx, wy, wz] = xform.toWorld(lx, midV, lz);

      staticBatcher.addBox('plaster', wx, wy, wz, sx, segH, sz, rotY, wallColor);
      physics.addBoxCollider(wx, wy, wz, sx, segH, sz, rotY);
    }

    // 门窗木框、推开的实木门扇与窗台夜灯暖光条
    for (const op of openings) {
      const frameThick = wallThick + 0.1;
      const jambW = 0.14;
      const topY = op.vBottom + op.h;
      const lxL = axis === 'x' ? op.u - op.w * 0.5 : fixedCoord;
      const lzL = axis === 'x' ? fixedCoord : op.u - op.w * 0.5;
      const lxR = axis === 'x' ? op.u + op.w * 0.5 : fixedCoord;
      const lzR = axis === 'x' ? fixedCoord : op.u + op.w * 0.5;
      const lxC = axis === 'x' ? op.u : fixedCoord;
      const lzC = axis === 'x' ? fixedCoord : op.u;

      const sxJamb = axis === 'x' ? jambW : frameThick;
      const szJamb = axis === 'x' ? frameThick : jambW;
      const sxBar = axis === 'x' ? op.w + 0.24 : frameThick + 0.08;
      const szBar = axis === 'x' ? frameThick + 0.08 : op.w + 0.24;

      const [wxL, wyL, wzL] = xform.toWorld(lxL, op.vBottom + op.h * 0.5, lzL);
      const [wxR, wyR, wzR] = xform.toWorld(lxR, op.vBottom + op.h * 0.5, lzR);
      const [wxT, wyT, wzT] = xform.toWorld(lxC, topY + 0.08, lzC);

      staticBatcher.addBox('wood', wxL, wyL, wzL, sxJamb, op.h, szJamb, rotY, timberColor);
      staticBatcher.addBox('wood', wxR, wyR, wzR, sxJamb, op.h, szJamb, rotY, timberColor);
      staticBatcher.addBox('wood', wxT, wyT, wzT, sxBar, 0.18, szBar, rotY, timberColor);

      if (op.kind === 'window') {
        // 石质窗台、鲜花木托与夜间自动点亮的十字花格暖光灯条（保持窗洞几何镂空通透！）
        const [wxS, wyS, wzS] = xform.toWorld(lxC, op.vBottom - 0.06, lzC);
        staticBatcher.addBox('ashlar', wxS, wyS, wzS, sxBar + 0.08, 0.14, szBar + 0.12, rotY, plinthColor);
        const [wxN, wyN, wzN] = xform.toWorld(lxC, op.vBottom + op.h - 0.12, lzC);
        staticBatcher.addBox('nightLamp', wxN, wyN, wzN, axis === 'x' ? op.w * 0.86 : 0.14, 0.22, axis === 'x' ? 0.14 : op.w * 0.86, rotY, 0xffbe55);
        const [wxN2, wyN2, wzN2] = xform.toWorld(lxC, op.vBottom + 0.11, lzC);
        staticBatcher.addBox('nightLamp', wxN2, wyN2, wzN2, axis === 'x' ? op.w * 0.82 : 0.14, 0.18, axis === 'x' ? 0.14 : op.w * 0.82, rotY, 0xffb84d);
        if (isFront && op.vBottom < 2.5) {
          const [fbX, fbY, fbZ] = xform.toWorld(lxC, op.vBottom - 0.22, fixedCoord + 0.28);
          staticBatcher.addBox('wood', fbX, fbY, fbZ, op.w * 0.86, 0.22, 0.26, rotY, 0x5c3c22);
          staticBatcher.addBox('foliage', fbX, fbY + 0.16, fbZ, op.w * 0.8, 0.16, 0.22, rotY, 0x3d823b);
        }
      } else if (op.kind === 'door' && isFront) {
        // 向内侧推开 82° 的木门扇 + 门楣商铺招牌 + 门口壁挂迎宾灯
        const leafW = 1.05;
        const [dx, dy, dz] = xform.toWorld(op.u - op.w * 0.5 + 0.12, op.vBottom + (op.h - 0.1) * 0.5, fixedCoord - 0.58);
        staticBatcher.addBox('wood', dx, dy, dz, 0.09, op.h - 0.12, leafW, rotY + 0.14, 0x6b4528);

        // 商铺外挂木牌
        const signColors = {
          tavern: 0xd99b2e,
          bank: 0xf0c446,
          smithy: 0x7b8594,
          alchemy: 0x8b4fd9,
          bakery: 0xd9843b,
          library: 0x2b63b8,
          tailor: 0xc94a7c,
          barracks: 0x9c2f27,
          residence: 0x3b6e52,
        };
        const [sxArm, syArm, szArm] = xform.toWorld(op.u + op.w * 0.5 + 0.35, topY + 0.25, fixedCoord + 0.48);
        staticBatcher.addBox('metal', sxArm, syArm, szArm, 0.08, 0.08, 0.85, rotY, 0x2f3136);
        staticBatcher.addBox('wood', sxArm, syArm - 0.36, szArm, 0.1, 0.54, 0.68, rotY, signColors[plot.biz] || 0x2b5da8);

        // 门侧夜间迎宾风灯
        const [lxLamp, lyLamp, lzLamp] = xform.toWorld(op.u - op.w * 0.5 - 0.38, op.vBottom + 2.05, fixedCoord + 0.34);
        staticBatcher.addBox('metal', lxLamp, lyLamp + 0.16, lzLamp, 0.24, 0.08, 0.24, rotY, 0x2c2f36);
        staticBatcher.addBox('nightLamp', lxLamp, lyLamp, lzLamp, 0.18, 0.26, 0.18, rotY, 0xffc864);
      }
    }
  };

  buildWall('x', hd - wallThick * 0.5, w, frontOpenings, true);
  buildWall('x', -hd + wallThick * 0.5, w, backOpenings, false);
  buildWall('z', -hw + wallThick * 0.5, d - wallThick * 2, leftOpenings, false);
  buildWall('z', hw - wallThick * 0.5, d - wallThick * 2, rightOpenings, false);

  // ── 3. 暴风城标志性半木结构外框（四角橡木立柱 + 立面中柱斜撑 + 腰线横梁 + 室内横梁屋架）──
  for (const sxSign of [-1, 1]) {
    for (const szSign of [-1, 1]) {
      const [px, py, pz] = xform.toWorld(sxSign * (hw - 0.08), totalWallH * 0.5, szSign * (hd - 0.08));
      staticBatcher.addBox('wood', px, py, pz, 0.32, totalWallH + 0.1, 0.32, rotY, timberColor);
    }
  }
  // 正背立面中段竖向木筋柱与山墙人字斜撑（避开门窗洞口位置）
  for (const zFace of [hd + 0.02, -hd - 0.02]) {
    for (const xOff of [-hw * 0.38, hw * 0.38]) {
      const [vx, vy, vz] = xform.toWorld(xOff, totalWallH * 0.5, zFace);
      staticBatcher.addBox('wood', vx, vy, vz, 0.16, totalWallH, 0.12, rotY, timberColor);
    }
    if (floors >= 2) {
      for (const side of [-1, 1]) {
        const [bx, by, bz] = xform.toWorld(side * (hw - 0.85), floor1H + 1.85, zFace);
        staticBatcher.addBox('wood', bx, by, bz, 0.14, 2.2, 0.12, rotY, timberColor, { rotZ: side * 0.46 });
      }
    }
  }
  // 层间外露木腰线与顶檐木圈梁
  const beltHeights = floors >= 2 ? [floor1H, totalWallH] : [totalWallH];
  for (const bh of beltHeights) {
    const [fX, fY, fZ] = xform.toWorld(0, bh, hd + 0.02);
    const [bX, bY, bZ] = xform.toWorld(0, bh, -hd - 0.02);
    const [lX, lY, lZ] = xform.toWorld(-hw - 0.02, bh, 0);
    const [rX, rY, rZ] = xform.toWorld(hw + 0.02, bh, 0);
    staticBatcher.addBox('wood', fX, fY, fZ, w + 0.22, 0.24, 0.2, rotY, timberColor);
    staticBatcher.addBox('wood', bX, bY, bZ, w + 0.22, 0.24, 0.2, rotY, timberColor);
    staticBatcher.addBox('wood', lX, lY, lZ, 0.2, 0.24, d + 0.22, rotY, timberColor);
    staticBatcher.addBox('wood', rX, rY, rZ, 0.2, 0.24, d + 0.22, rotY, timberColor);
  }
  // 室内天花横梁屋架
  for (let bz = -ihd + 1.8; bz <= ihd - 1.5; bz += 2.6) {
    const [rx, ry, rz] = xform.toWorld(0, totalWallH - 0.12, bz);
    staticBatcher.addBox('wood', rx, ry, rz, innerW, 0.22, 0.22, rotY, timberColor, { isRoof: true });
  }

  // ── 4. 双层建筑：带真实开井的二层楼板 + 实心木阶梯 + 斜坡平滑承载面 + 护栏 ──
  let stairHole = null;
  if (floors >= 2) {
    const stairW = 1.48;
    const stairX0 = -ihw + 0.05;
    const stairX1 = stairX0 + stairW;
    const stairZ0 = -ihd + 1.55; // 一层起步端（前方留足 1.55m 助跑空间）
    const stairZ1 = stairZ0 + 4.85; // 二层到达端（后方留足 >=2.2m 二层平台）

    stairHole = {
      x0: stairX0 - 0.04,
      x1: stairX1 + 0.08,
      z0: stairZ0 - 0.25,
      z1: stairZ1 + 0.02,
    };

    const slabPieces = decomposeSlabWithCutout(ihw + 0.05, ihd + 0.05, stairHole);
    const slabThick = 0.22;
    const localY2 = y2 - baseY;

    for (const sp of slabPieces) {
      const sw = sp.x1 - sp.x0;
      const sd = sp.z1 - sp.z0;
      const scx = (sp.x0 + sp.x1) * 0.5;
      const scz = (sp.z0 + sp.z1) * 0.5;
      const [wx, wy, wz] = xform.toWorld(scx, localY2 - slabThick * 0.5, scz);
      staticBatcher.addBox('wood', wx, wy, wz, sw, slabThick, sd, rotY, 0x7a5232);
      physics.addFlatSurface(wx, y2, wz, sw, sd, rotY, y2 - slabThick);
    }

    // 14 级实木台阶几何 + 同源平滑斜坡承载面（从 stairZ1 走回 stairZ0 还是从 stairZ0 走向 stairZ1？
    // 注意：建筑正门在 +hd，玩家从 +Z 进门后转向内侧，从 +Z 往 -Z 走或从 -Z 往 +Z 走：
    // 令楼梯在 z = stairZ1（靠近进门侧）为底层 y1，向 z = stairZ0（纵深侧 -Z）攀升至 y2？
    // 检查：若底层在 stairZ1、顶层在 stairZ0，顶层后面只剩 [-ihd, stairZ0] = 1.55m；
    // 反之底层在 stairZ0（-ihd + 1.55）、顶层在 stairZ1（+1.9m），顶层出口直接通向宽敞二层空间！两边都留足 >=1.55m 平台，完全顺畅！）
    const numSteps = 14;
    const runLen = stairZ1 - stairZ0;
    const stepD = runLen / numSteps;
    const stepH = floor1H / numSteps;
    const stairMidX = (stairX0 + stairX1) * 0.5;

    for (let s = 0; s < numSteps; s++) {
      const treadTopLocal = (y1 - baseY) + (s + 1) * stepH;
      const treadZ = stairZ0 + (s + 0.5) * stepD;
      const [sxW, syW, szW] = xform.toWorld(stairMidX, treadTopLocal - 0.06, treadZ);
      staticBatcher.addBox('wood', sxW, syW, szW, stairW, 0.12, stepD + 0.05, rotY, 0x6b4528);
    }
    // 斜梁龙骨
    const [strX, strY, strZ] = xform.toWorld(stairX1 - 0.06, (y1 - baseY) + floor1H * 0.48, (stairZ0 + stairZ1) * 0.5);
    staticBatcher.addBox('wood', strX, strY, strZ, 0.12, 0.24, Math.hypot(runLen, floor1H), rotY, timberColor, {
      rotX: -Math.atan2(floor1H, runLen),
    });

    // 注册楼梯平滑物理斜坡（局部 +Z 从 stairZ0 的 y1 升至 stairZ1 的 y2）
    const [rcx, , rcz] = xform.toWorld(stairMidX, 0, (stairZ0 + stairZ1) * 0.5);
    physics.addRampSurface(rcx, rcz, stairW + 0.08, runLen + 0.24, rotY, y1, y2);

    // 二层楼梯井防坠木护栏（仅在二层高度阻挡，不影响一层通行）
    const railLen = stairHole.z1 - stairHole.z0;
    const [rlX, rlY, rlZ] = xform.toWorld(stairHole.x1 + 0.06, localY2 + 0.52, (stairHole.z0 + stairHole.z1) * 0.5);
    staticBatcher.addBox('wood', rlX, rlY, rlZ, 0.1, 0.1, railLen, rotY, timberColor);
    staticBatcher.addBox('wood', rlX, rlY - 0.22, rlZ, 0.06, 0.88, 0.12, rotY, timberColor);
    physics.addBoxCollider(rlX, y2 + 0.5, rlZ, 0.14, 1.0, railLen, rotY);

    // 楼梯井前端横护栏（封闭 stairHole.z0 一侧）
    const [rfX, rfY, rfZ] = xform.toWorld(stairMidX, localY2 + 0.52, stairHole.z0 - 0.05);
    staticBatcher.addBox('wood', rfX, rfY, rfZ, stairW + 0.16, 0.96, 0.1, rotY, timberColor);
    physics.addBoxCollider(rfX, y2 + 0.5, rfZ, stairW + 0.16, 1.0, 0.14, rotY);
  }

  // ── 5. 双坡蓝瓦/紫瓦/红瓦屋顶与壁炉石烟囱（归入 roofGroup 支持一键掀顶剖视）──
  const ridgeH = Math.max(3.1, w * 0.34);
  staticBatcher.addGableRoof(
    'roof',
    'plaster',
    cx,
    baseY + totalWallH,
    cz,
    w,
    d,
    ridgeH,
    rotY,
    roofColor,
    wallColor,
    { ridgeMatKey: 'metal', ridgeColor: plot.district === 'mage' ? 0xc8a4ff : 0xd8b24c },
  );

  // 石砌烟囱
  const [chimX, chimY, chimZ] = xform.toWorld(hw * 0.58, totalWallH + ridgeH * 0.65, -hd * 0.45);
  staticBatcher.addBox('ashlar', chimX, chimY, chimZ, 0.85, ridgeH * 0.95, 0.85, rotY, plinthColor, { isRoof: true });

  // ── 6. 登记室内空间区域（HUD 与光源池使用）──
  physics.addIndoorZone({
    id: plot.id,
    name: plot.name,
    district: theme.name,
    bizLabel: BIZ_LABELS[plot.biz] || '王都建筑',
    cx,
    cz,
    width: innerW + 0.2,
    depth: innerD + 0.2,
    rotY,
    yFloor1: y1,
    yFloor2: y2,
    yTop: baseY + totalWallH + ridgeH,
  });

  // ── 7. 构建本栋建筑专属室内家具合批组（用于按距离快速 LOD 剔除）──
  const propBatch = new MeshBatchBuilder(0);
  populateInteriorFurniture(propBatch, plot, xform, y1 - baseY, y2 !== null ? y2 - baseY : null, innerW, innerD, stairHole, rng, lightAnchors);

  return {
    id: plot.id,
    name: plot.name,
    bizLabel: BIZ_LABELS[plot.biz] || '王都建筑',
    cx,
    cy: baseY + totalWallH * 0.5,
    cz,
    floors,
    propBatch,
  };
}
