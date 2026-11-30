import * as THREE from 'three';
import { FACE_EAST } from './cityPlan.js';
import { decomposeWallSegments } from './hollowBuilding.js';
import { buildStoneStairway } from './terrainAndWater.js';

// 暴风城六大标志性地标建筑群：
// 1. 圣光大教堂（含完整可步入中殿、大理石列柱、彩绘玫瑰窗、长椅与圣光三美德祭坛）
// 2. 暴风要塞（含前庭卫城、完整可步入至高王雄狮王座厅与战略沙盘侧厅）
// 3. 法师区巫师圣所（含动态旋转奥术浮环与可步入传送法阵内厅）
// 4. 矮人区大熔炉与矿道地铁入口（含岩浆铁砧与旋转黄铜齿轮门）
// 5. 暴风城港口两艘可登船三桅联盟战舰、巨型起重机与旋转光束灯塔
// 6. 雄狮之眠临海大理石纪念园

function buildDecomposedBoxWall(batcher, physics, matKey, color, cx, baseY, cz, axis, span, wallH, thick, openings) {
  const rects = decomposeWallSegments(span, wallH, openings);
  for (const r of rects) {
    const len = r.u1 - r.u0;
    const h = r.v1 - r.v0;
    const midU = (r.u0 + r.u1) * 0.5;
    const midY = baseY + (r.v0 + r.v1) * 0.5;
    const wx = axis === 'x' ? cx + midU : cx;
    const wz = axis === 'x' ? cz : cz + midU;
    const sx = axis === 'x' ? len : thick;
    const sz = axis === 'x' ? thick : len;
    batcher.addBox(matKey, wx, midY, wz, sx, h, sz, 0, color);
    physics.addBoxCollider(wx, midY, wz, sx, h, sz, 0);
  }
}

export function buildLandmarks(batcher, physics, materials, scene, lightAnchors) {
  const dynamicGroup = new THREE.Group();
  const disposableGeos = [];
  const disposableMats = [];
  const animatedNodes = {
    arcaneRings: [],
    arcaneCrystal: null,
    tramGears: [],
    lighthouseBeam: null,
    lighthouseHead: null,
    holyHalo: null,
  };

  const addBanner = (x, y, z, w, h, rotY = 0) => {
    const geo = new THREE.PlaneGeometry(w, h);
    disposableGeos.push(geo);
    const mesh = new THREE.Mesh(geo, materials.banner);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    dynamicGroup.add(mesh);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. 圣光大教堂 (Cathedral of Light) — 位于大教堂高台 (cx=0, cz=-39, baseY=3.2m)
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const cx = 0;
    const cz = -39;
    const baseY = 3.2;
    const w = 34.0;
    const d = 56.0;
    const wallH = 16.8;
    const thick = 0.9;
    const floorY = baseY + 0.52;

    // 三级汉白玉台基与南门宽阔迎宾台阶
    batcher.addBox('marble', cx, baseY + 0.26, cz, w + 2.4, 0.52, d + 2.4, 0, 0xf2efe8);
    physics.addFlatSurface(cx, floorY, cz, w + 2.0, d + 2.0, 0, baseY);
    buildStoneStairway(batcher, physics, {
      cx, cz: cz + d * 0.5 + 2.2, width: 14.0, length: 3.4, yBottom: baseY, yTop: floorY, rotY: Math.PI, steps: 4, color: 0xf5f2eb, cheekWalls: false,
    });

    // 南立面正墙（真实几何正门洞 6.4m x 8.4m + 上方玫瑰窗圆洞）
    const southZ = cz + d * 0.5 - thick * 0.5;
    buildDecomposedBoxWall(batcher, physics, 'marble', 0xf6f3ec, cx, floorY, southZ, 'x', w, wallH, thick, [
      { u: 0, w: 6.4, vBottom: 0, h: 8.2 },
      { u: -11.2, w: 2.2, vBottom: 3.5, h: 6.8 },
      { u: 11.2, w: 2.2, vBottom: 3.5, h: 6.8 },
    ]);

    // 正门鎏金门拱装饰与彩绘玻璃大玫瑰窗
    batcher.addBox('metal', cx - 3.45, floorY + 4.2, southZ + 0.55, 0.55, 8.4, 0.55, 0, 0xe2b84c);
    batcher.addBox('metal', cx + 3.45, floorY + 4.2, southZ + 0.55, 0.55, 8.4, 0.55, 0, 0xe2b84c);
    batcher.addBox('metal', cx, floorY + 8.55, southZ + 0.55, 7.6, 0.65, 0.65, 0, 0xe2b84c);

    const roseGeo = new THREE.CircleGeometry(3.85, 24);
    disposableGeos.push(roseGeo);
    const roseMesh = new THREE.Mesh(roseGeo, materials.stainedGlass);
    roseMesh.position.set(cx, floorY + 13.0, southZ + 0.52);
    dynamicGroup.add(roseMesh);
    const roseBack = new THREE.Mesh(roseGeo, materials.stainedGlass);
    roseBack.position.set(cx, floorY + 13.0, southZ - 0.52);
    roseBack.rotation.y = Math.PI;
    dynamicGroup.add(roseBack);

    // 北侧圣坛后墙与东/西侧廊花窗墙（每侧 5 扇高耸几何柳叶窗洞！）
    const northZ = cz - d * 0.5 + thick * 0.5;
    buildDecomposedBoxWall(batcher, physics, 'marble', 0xf4f1ea, cx, floorY, northZ, 'x', w, wallH, thick, [
      { u: -8.5, w: 2.4, vBottom: 3.8, h: 8.6 },
      { u: 0, w: 3.2, vBottom: 4.2, h: 9.2 },
      { u: 8.5, w: 2.4, vBottom: 3.8, h: 8.6 },
    ]);

    const sideLancets = [-19.5, -10.0, 0.0, 10.0, 19.5].map((u) => ({ u, w: 2.4, vBottom: 2.8, h: 8.8 }));
    buildDecomposedBoxWall(batcher, physics, 'marble', 0xf4f1ea, cx - w * 0.5 + thick * 0.5, floorY, cz, 'z', d - thick * 2, wallH, thick, sideLancets);
    buildDecomposedBoxWall(batcher, physics, 'marble', 0xf4f1ea, cx + w * 0.5 - thick * 0.5, floorY, cz, 'z', d - thick * 2, wallH, thick, sideLancets);

    // 外墙两侧哥特式飞扶壁（Flying Buttresses）
    for (const lz of [-20, -10, 0, 10, 20]) {
      for (const side of [-1, 1]) {
        const bx = cx + side * (w * 0.5 + 2.1);
        batcher.addBox('ashlar', bx, floorY + 5.8, cz + lz, 1.35, 11.6, 1.45, 0, 0xe3dfd6);
        batcher.addCone('roof', bx, floorY + 12.6, cz + lz, 1.05, 2.2, 0x1e4e9e, { fourSided: true });
        batcher.addBox('ashlar', cx + side * (w * 0.5 + 0.9), floorY + 11.2, cz + lz, 2.6, 0.7, 1.1, 0, 0xe8e4dc, {
          rotZ: side * 0.35,
        });
        physics.addBoxCollider(bx, floorY + 4.5, cz + lz, 1.4, 9.0, 1.5, 0);
      }
    }

    // 南立面双子钟塔（高至 y = 41m）+ 中央十字圣光主尖塔（高至 y = 57m！）
    for (const side of [-1, 1]) {
      const tx = cx + side * 13.6;
      const tz = cz + d * 0.5 - 3.8;
      batcher.addBox('marble', tx, floorY + wallH + 5.8, tz, 7.6, 11.6, 7.6, 0, 0xf6f3ec);
      batcher.addCone('roof', tx, floorY + wallH + 11.6 + 6.4, tz, 6.2, 12.8, 0x1c4b9c, { fourSided: true, isRoof: true });
      batcher.addCylinder('metal', tx, floorY + wallH + 25.4, tz, 0.1, 0.25, 2.8, 0xf4c958, { isRoof: true });
    }
    // 中殿皇家蓝双坡大屋顶与中央冲天圣光主塔（归入 roofGroup 支持掀顶俯瞰中殿全景！）
    batcher.addGableRoof('roof', 'marble', cx, floorY + wallH, cz, w, d, 9.2, 0, 0x1d4d9e, 0xf5f2eb, {
      ridgeMatKey: 'metal',
      ridgeColor: 0xebc150,
    });
    batcher.addBox('marble', cx, floorY + wallH + 8.5, cz - 7, 11.2, 12.5, 11.2, 0, 0xf6f3ec, { isRoof: true });
    batcher.addCone('roof', cx, floorY + wallH + 14.8 + 9.5, cz - 7, 8.6, 19.0, 0x194796, { fourSided: true, isRoof: true });
    batcher.addCylinder('metal', cx, floorY + wallH + 35.5, cz - 7, 0.14, 0.32, 4.2, 0xffd563, { isRoof: true });

    // ── 大教堂中殿宏伟内景（可自由步入参拜）──
    // 皇家蓝金中轴礼拜长毯
    batcher.addBox('fabric', cx, floorY + 0.03, cz + 2, 5.4, 0.06, 42.0, 0, 0x1c4c9c);
    batcher.addBox('metal', cx - 2.75, floorY + 0.04, cz + 2, 0.18, 0.06, 42.0, 0, 0xe5ba4c);
    batcher.addBox('metal', cx + 2.75, floorY + 0.04, cz + 2, 0.18, 0.06, 42.0, 0, 0xe5ba4c);

    // 两侧 10 根高耸汉白玉圣光列柱与肋拱梁
    for (const pz of [-56, -47, -38, -29, -20]) {
      for (const side of [-1, 1]) {
        const px = cx + side * 7.8;
        batcher.addBox('marble', px, floorY + 0.6, pz, 1.65, 1.2, 1.65, 0, 0xe8e4dc);
        batcher.addCylinder('marble', px, floorY + 8.4, pz, 0.62, 0.72, 14.8, 0xf8f6f0, { segments: 12 });
        batcher.addBox('metal', px, floorY + 15.9, pz, 1.55, 0.55, 1.55, 0, 0xe3b94c);
        physics.addBoxCollider(px, floorY + 4.0, pz, 1.5, 8.0, 1.5, 0);
      }
      // 穹顶横跨石拱肋
      batcher.addBox('marble', cx, floorY + 16.2, pz, 16.5, 0.55, 0.65, 0, 0xedeae2, { isRoof: true });
    }

    // 12 排橡木礼拜长椅（留出宽敞中轴通道与侧廊通道）
    for (let row = 0; row < 6; row++) {
      const pewZ = -21 - row * 4.6;
      for (const side of [-1, 1]) {
        const pewX = cx + side * 5.1;
        batcher.addBox('wood', pewX, floorY + 0.46, pewZ, 3.6, 0.12, 0.62, 0, 0x6b4528);
        batcher.addBox('wood', pewX, floorY + 0.78, pewZ + 0.26, 3.6, 0.68, 0.1, 0, 0x5c3a20);
        batcher.addBox('wood', pewX - 1.65, floorY + 0.45, pewZ, 0.14, 0.88, 0.66, 0, 0x52331b);
        batcher.addBox('wood', pewX + 1.65, floorY + 0.45, pewZ, 0.14, 0.88, 0.66, 0, 0x52331b);
        physics.addBoxCollider(pewX, floorY + 0.5, pewZ, 3.6, 0.95, 0.68, 0);
      }
    }

    // 北端抬升圣坛高台（Altar of the Holy Light）与动态悬浮圣光三美德金环
    const altarY = floorY + 1.05;
    batcher.addBox('marble', cx, floorY + 0.52, -59.5, 14.5, 1.05, 10.5, 0, 0xf6f3ec);
    physics.addFlatSurface(cx, altarY, -59.5, 14.5, 10.5, 0, floorY);
    buildStoneStairway(batcher, physics, {
      cx, cz: -53.2, width: 9.0, length: 2.4, yBottom: floorY, yTop: altarY, rotY: Math.PI, steps: 4, color: 0xf8f5ee, cheekWalls: false,
    });

    // 圣光祭坛案几与鎏金圣典
    batcher.addBox('marble', cx, altarY + 0.68, -60.2, 4.2, 1.35, 1.6, 0, 0xfaf8f2);
    batcher.addBox('metal', cx, altarY + 1.4, -60.2, 4.4, 0.14, 1.78, 0, 0xf0c654);
    batcher.addBox('glowAlways', cx, altarY + 1.65, -60.2, 0.9, 0.22, 0.65, 0, 0xffe694);
    physics.addBoxCollider(cx, altarY + 0.75, -60.2, 4.4, 1.5, 1.8, 0);

    // 悬浮圣光太阳徽记（动态慢速旋转）
    const haloGroup = new THREE.Group();
    haloGroup.position.set(cx, altarY + 5.2, -62.8);
    const torusGeo = new THREE.TorusGeometry(2.3, 0.16, 10, 32);
    const innerGeo = new THREE.OctahedronGeometry(0.95, 0);
    const haloMat = new THREE.MeshStandardMaterial({
      color: 0xffe484,
      emissive: 0xffc845,
      emissiveIntensity: 1.9,
      roughness: 0.2,
      metalness: 0.8,
    });
    disposableGeos.push(torusGeo, innerGeo);
    disposableMats.push(haloMat);
    haloGroup.add(new THREE.Mesh(torusGeo, haloMat));
    haloGroup.add(new THREE.Mesh(innerGeo, haloMat));
    dynamicGroup.add(haloGroup);
    animatedNodes.holyHalo = haloGroup;

    // 大教堂中殿吊灯与圣坛常驻光源锚点
    for (const lz of [-24, -40, -58]) {
      lightAnchors.push({
        x: cx,
        y: floorY + 7.2,
        z: lz,
        color: 0xffe09e,
        dayIntensity: 5.5,
        nightIntensity: 8.8,
        distance: 28,
        flicker: false,
        indoor: true,
      });
    }

    physics.addIndoorZone({
      id: 'LM-CATHEDRAL',
      name: '圣光大教堂 · 神圣中殿',
      district: '圣光大教堂广场',
      bizLabel: '王国宗教圣殿',
      cx,
      cz,
      width: w - 1.5,
      depth: d - 1.5,
      rotY: 0,
      yFloor1: floorY,
      yFloor2: null,
      yTop: floorY + 24,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. 暴风要塞与至高王雄狮王座厅 (Stormwind Keep, cx=188, cz=-38, baseY=5.0m)
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const baseY = 5.0;
    const floorY = baseY + 0.36;
    const keepX0 = 166;
    const keepX1 = 214;
    const keepCx = (keepX0 + keepX1) * 0.5; // 190
    const keepCz = -38;
    const wX = keepX1 - keepX0; // 48m 进深
    const wZ = 38.0;            // 38m 面宽
    const wallH = 15.6;
    const thick = 1.0;

    // 前庭皇家仪仗柱廊与双子狮泉 (x ∈ [145, 166])
    for (const side of [-1, 1]) {
      const fz = keepCz + side * 12.5;
      batcher.addCylinder('ashlar', 155, baseY + 0.55, fz, 3.2, 3.5, 1.1, 0xdedad0, { segments: 12 });
      batcher.addCylinder('glowAlways', 155, baseY + 1.05, fz, 2.7, 2.7, 0.14, 0x4db8e8, { segments: 12 });
      batcher.addCylinder('metal', 155, baseY + 2.2, fz, 0.45, 0.7, 2.2, 0xe5ba4c);
      physics.addBoxCollider(155, baseY + 1.2, fz, 6.2, 2.4, 6.2, 0);
    }

    // 王座堡台基与西正门台阶
    batcher.addBox('marble', keepCx, baseY + 0.18, keepCz, wX + 2.0, 0.36, wZ + 2.0, 0, 0xeeebe3);
    physics.addFlatSurface(keepCx, floorY, keepCz, wX + 1.6, wZ + 1.6, 0, baseY);

    // 四面厚重花岗岩城堡主墙（西正门 6.8m 宽 x 8.4m 高真实拱洞！）
    buildDecomposedBoxWall(batcher, physics, 'ashlar', 0xe5e1d8, keepX0 + thick * 0.5, floorY, keepCz, 'z', wZ, wallH, thick, [
      { u: 0, w: 6.8, vBottom: 0, h: 8.4 },
      { u: -11.5, w: 2.4, vBottom: 3.2, h: 7.2 },
      { u: 11.5, w: 2.4, vBottom: 3.2, h: 7.2 },
    ]);
    buildDecomposedBoxWall(batcher, physics, 'ashlar', 0xe0dcd2, keepX1 - thick * 0.5, floorY, keepCz, 'z', wZ, wallH, thick, [
      { u: -9.5, w: 2.4, vBottom: 4.5, h: 7.5 },
      { u: 9.5, w: 2.4, vBottom: 4.5, h: 7.5 },
    ]);
    const keepSideWins = [-14, -4.5, 4.5, 14].map((u) => ({ u, w: 2.6, vBottom: 3.2, h: 7.6 }));
    buildDecomposedBoxWall(batcher, physics, 'ashlar', 0xe2ded5, keepCx, floorY, keepCz - wZ * 0.5 + thick * 0.5, 'x', wX - thick * 2, wallH, thick, keepSideWins);
    buildDecomposedBoxWall(batcher, physics, 'ashlar', 0xe2ded5, keepCx, floorY, keepCz + wZ * 0.5 - thick * 0.5, 'x', wX - thick * 2, wallH, thick, keepSideWins);

    // 要塞四角皇家尖塔与中央至尊主堡蓝金穹顶（归入 roofGroup 支持掀顶剖视王座厅！）
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tx = keepCx + sx * (wX * 0.5 - 1.5);
        const tz = keepCz + sz * (wZ * 0.5 - 1.5);
        batcher.addBox('ashlar', tx, floorY + wallH + 4.5, tz, 7.2, 9.0, 7.2, 0, 0xe6e2d8, { isRoof: true });
        batcher.addCone('roof', tx, floorY + wallH + 9.0 + 5.8, tz, 5.8, 11.6, 0x1a4899, { fourSided: true, isRoof: true });
        batcher.addCylinder('metal', tx, floorY + wallH + 21.8, tz, 0.1, 0.24, 2.4, 0xf0c552, { isRoof: true });
      }
    }
    batcher.addGableRoof('roof', 'ashlar', keepCx, floorY + wallH, keepCz, wZ, wX, 8.6, FACE_EAST, 0x1b4b9c, 0xe5e1d8, {
      ridgeMatKey: 'metal',
      ridgeColor: 0xebc150,
    });
    // 王座正上方冲天主堡塔楼 (高达 y = 53m)
    batcher.addBox('ashlar', 202, floorY + wallH + 9.2, keepCz, 13.5, 13.5, 13.5, 0, 0xebe7de, { isRoof: true });
    batcher.addCone('roof', 202, floorY + wallH + 16.0 + 9.5, keepCz, 10.4, 19.0, 0x174391, { fourSided: true, isRoof: true });
    batcher.addCylinder('metal', 202, floorY + wallH + 36.8, keepCz, 0.15, 0.34, 4.0, 0xffd563, { isRoof: true });

    // 西正门巨幅联盟雄狮挂旗
    addBanner(keepX0 - 0.15, floorY + 7.2, keepCz - 6.2, 2.8, 6.8, -FACE_EAST);
    addBanner(keepX0 - 0.15, floorY + 7.2, keepCz + 6.2, 2.8, 6.8, -FACE_EAST);

    // ── 王座厅宏大内景（Royal Throne Room）──
    // 贯穿全厅的皇家蓝金纹章红毯（误：暴风城为皇家蓝镶金边地毯！）
    batcher.addBox('fabric', 186, floorY + 0.03, keepCz, 34.0, 0.06, 6.6, 0, 0x194999);
    batcher.addBox('metal', 186, floorY + 0.04, keepCz - 3.35, 34.0, 0.06, 0.24, 0, 0xebc150);
    batcher.addBox('metal', 186, floorY + 0.04, keepCz + 3.35, 34.0, 0.06, 0.24, 0, 0xebc150);

    // 两侧 8 根雄狮金箍大理石巨柱与垂挂战旗
    for (const px of [174, 182, 190, 198]) {
      for (const side of [-1, 1]) {
        const pz = keepCz + side * 8.4;
        batcher.addBox('marble', px, floorY + 0.65, pz, 1.8, 1.3, 1.8, 0, 0xe8e4dc);
        batcher.addCylinder('marble', px, floorY + 8.0, pz, 0.68, 0.78, 13.8, 0xf8f5ee, { segments: 12 });
        batcher.addBox('metal', px, floorY + 15.0, pz, 1.75, 0.6, 1.75, 0, 0xe6bc4e);
        physics.addBoxCollider(px, floorY + 4.0, pz, 1.7, 8.0, 1.7, 0);

        addBanner(px, floorY + 9.2, pz - side * 0.86, 2.0, 4.6, side > 0 ? Math.PI : 0);
      }
    }

    // 东端三级汉白玉王座高台与【至高王金色雄狮宝座】
    const daisY = floorY + 1.35;
    batcher.addBox('marble', 206.5, floorY + 0.67, keepCz, 10.5, 1.35, 14.0, 0, 0xf5f2ea);
    physics.addFlatSurface(206.5, daisY, keepCz, 10.5, 14.0, 0, floorY);
    buildStoneStairway(batcher, physics, {
      cx: 200.2, cz: keepCz, width: 8.6, length: 2.8, yBottom: floorY, yTop: daisY, rotY: FACE_EAST, steps: 5, color: 0xf8f5ee, cheekWalls: false,
    });

    // 雄狮宝座本体
    batcher.addBox('marble', 208.2, daisY + 0.65, keepCz, 2.2, 1.3, 2.8, 0, 0xf6f3ec);
    batcher.addBox('fabric', 208.0, daisY + 0.85, keepCz, 1.7, 0.25, 2.0, 0, 0x1d4ea3);
    batcher.addBox('metal', 209.1, daisY + 2.45, keepCz, 0.45, 4.4, 2.5, 0, 0xebc150);
    batcher.addSphere('metal', 208.9, daisY + 4.85, keepCz, 0.65, 0.75, 0.65, 0xffd563);
    physics.addBoxCollider(208.4, daisY + 1.5, keepCz, 2.4, 3.2, 2.8, 0);

    // 北翼王国战略沙盘长桌（War Map Table）
    batcher.addBox('wood', 186, floorY + 0.55, keepCz - 13.2, 5.4, 1.1, 2.8, 0, 0x5c3c22);
    batcher.addBox('fabric', 186, floorY + 1.14, keepCz - 13.2, 4.8, 0.08, 2.2, 0, 0x266352);
    batcher.addBox('metal', 185.2, floorY + 1.3, keepCz - 13.1, 0.4, 0.3, 0.4, 0, 0xf0c552);
    batcher.addBox('glowAlways', 186.9, floorY + 1.32, keepCz - 13.4, 0.28, 0.35, 0.28, 0, 0x5cc8ff);
    physics.addBoxCollider(186, floorY + 0.6, keepCz - 13.2, 5.5, 1.2, 2.9, 0);

    // 王座厅光源锚点（白天夜晚均金碧辉煌）
    for (const lx of [176, 192, 206]) {
      lightAnchors.push({
        x: lx,
        y: floorY + 6.8,
        z: keepCz,
        color: 0xffd991,
        dayIntensity: 5.2,
        nightIntensity: 8.5,
        distance: 28,
        flicker: false,
        indoor: true,
      });
    }

    physics.addIndoorZone({
      id: 'LM-KEEP',
      name: '暴风要塞 · 至高王雄狮王座厅',
      district: '暴风要塞',
      bizLabel: '联盟最高王庭',
      cx: keepCx,
      cz: keepCz,
      width: wZ - 1.5,
      depth: wX - 1.5,
      rotY: FACE_EAST,
      yFloor1: floorY,
      yFloor2: null,
      yTop: floorY + 24,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. 法师区 · 巫师圣所 (Wizard's Sanctum, cx=-96, cz=88)
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const cx = -96;
    const cz = 88;
    const floorY = 1.6;
    const w = 15.0;
    const wallH = 12.5;
    const thick = 0.75;

    // 浮空符文石阶基座
    batcher.addCylinder('ashlar', cx, 0.78, cz, 11.2, 12.6, 1.6, 0xbab0c8, { segments: 12 });
    batcher.addCylinder('glowAlways', cx, 1.61, cz, 9.6, 9.6, 0.06, 0x9e5cff, { segments: 12 });
    physics.addFlatSurface(cx, floorY, cz, 19.5, 19.5, 0, 0);
    buildStoneStairway(batcher, physics, {
      cx, cz: cz - 11.2, width: 5.2, length: 4.4, yBottom: 0.0, yTop: floorY, rotY: 0, steps: 6, color: 0xc8bfe0, cheekWalls: false,
    });

    // 四面奥术高塔墙体（北门 cz - w/2 敞开供步入圣殿！）
    buildDecomposedBoxWall(batcher, physics, 'plaster', 0xefe8f8, cx, floorY, cz - w * 0.5 + thick * 0.5, 'x', w, wallH, thick, [
      { u: 0, w: 3.6, vBottom: 0, h: 5.2 },
    ]);
    buildDecomposedBoxWall(batcher, physics, 'plaster', 0xefe8f8, cx, floorY, cz + w * 0.5 - thick * 0.5, 'x', w, wallH, thick, [
      { u: 0, w: 2.6, vBottom: 2.4, h: 6.2 },
    ]);
    buildDecomposedBoxWall(batcher, physics, 'plaster', 0xefe8f8, cx - w * 0.5 + thick * 0.5, floorY, cz, 'z', w - thick * 2, wallH, thick, [
      { u: 0, w: 2.6, vBottom: 2.4, h: 6.2 },
    ]);
    buildDecomposedBoxWall(batcher, physics, 'plaster', 0xefe8f8, cx + w * 0.5 - thick * 0.5, floorY, cz, 'z', w - thick * 2, wallH, thick, [
      { u: 0, w: 2.6, vBottom: 2.4, h: 6.2 },
    ]);

    // 紫罗兰冲天尖顶（高至 42m）
    batcher.addBox('plaster', cx, floorY + wallH + 4.5, cz, 10.6, 9.0, 10.6, 0, 0xeae0f6, { isRoof: true });
    batcher.addCone('roof', cx, floorY + wallH + 9.0 + 9.2, cz, 8.8, 18.4, 0x5c328a, { fourSided: true, isRoof: true });
    batcher.addSphere('glowAlways', cx, floorY + wallH + 28.2, cz, 0.65, 1.1, 0.65, 0xd18cff, { isRoof: true });

    // 动态双层旋转奥术金紫浮环
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xe6c365,
      emissive: 0x9b54ff,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.85,
    });
    disposableMats.push(ringMat);
    for (let i = 0; i < 2; i++) {
      const rGeo = new THREE.TorusGeometry(7.6 + i * 1.8, 0.22, 8, 36);
      disposableGeos.push(rGeo);
      const rMesh = new THREE.Mesh(rGeo, ringMat);
      rMesh.position.set(cx, floorY + wallH + 6.5 + i * 3.5, cz);
      rMesh.rotation.x = Math.PI * 0.5 + (i === 0 ? 0.28 : -0.32);
      dynamicGroup.add(rMesh);
      animatedNodes.arcaneRings.push(rMesh);
    }

    // 圣所内厅：悬浮奥术水晶与秘法传送阵 + 四角魔导书柜
    batcher.addCylinder('glowAlways', cx, floorY + 0.06, cz, 3.4, 3.4, 0.08, 0xb66bff, { segments: 12 });
    const crysGeo = new THREE.OctahedronGeometry(1.15, 0);
    const crysMat = new THREE.MeshStandardMaterial({
      color: 0xd8a8ff,
      emissive: 0xa248ff,
      emissiveIntensity: 2.0,
      roughness: 0.15,
      metalness: 0.3,
    });
    disposableGeos.push(crysGeo);
    disposableMats.push(crysMat);
    const crystal = new THREE.Mesh(crysGeo, crysMat);
    crystal.scale.set(0.85, 1.65, 0.85);
    crystal.position.set(cx, floorY + 3.4, cz);
    dynamicGroup.add(crystal);
    animatedNodes.arcaneCrystal = crystal;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        batcher.addBox('wood', cx + sx * 4.8, floorY + 1.3, cz + sz * 4.8, 1.8, 2.6, 0.55, sx * sz * 0.78, 0x452c54);
      }
    }

    lightAnchors.push({
      x: cx,
      y: floorY + 3.8,
      z: cz,
      color: 0xc278ff,
      dayIntensity: 5.0,
      nightIntensity: 8.6,
      distance: 24,
      flicker: true,
      indoor: true,
    });

    physics.addIndoorZone({
      id: 'LM-SANCTUM',
      name: '巫师圣所 · 奥术传送圣殿',
      district: '法师区',
      bizLabel: '肯瑞托驻暴风城法塔',
      cx,
      cz,
      width: w - 1.2,
      depth: w - 1.2,
      rotY: 0,
      yFloor1: floorY,
      yFloor2: null,
      yTop: floorY + 18,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. 矮人区 · 大熔炉与巨型铁砧 + 矿道地铁入口 (Dwarven Great Forge & Deeprun Tram)
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const fx = 95;
    const fz = -135;
    // 黑铁花岗岩熔炉圆台与熔岩沟槽
    batcher.addCylinder('ashlar', fx, 0.28, fz, 10.8, 11.8, 0.56, 0x6f6a63, { segments: 12 });
    physics.addFlatSurface(fx, 0.56, fz, 19.0, 19.0, 0, 0);

    // 中央滚烫岩浆池与巨型矮人铁砧
    batcher.addCylinder('ashlar', fx, 1.15, fz, 4.6, 5.2, 1.3, 0x4a4642, { segments: 12 });
    batcher.addCylinder('glowAlways', fx, 1.84, fz, 4.0, 4.0, 0.14, 0xff5e14, { segments: 12 });
    batcher.addBox('metal', fx, 2.65, fz, 3.4, 1.65, 1.55, 0, 0x3b4048);
    batcher.addBox('metal', fx, 3.55, fz, 4.6, 0.55, 1.75, 0, 0x525863);
    physics.addBoxCollider(fx, 2.0, fz, 8.8, 3.5, 8.8, 0);

    // 四根黑铁巨柱支撑大熔炉青铜穹顶烟罩
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = fx + sx * 6.8;
        const pz = fz + sz * 6.8;
        batcher.addBox('metal', px, 4.6, pz, 1.35, 8.4, 1.35, 0, 0x3a3d42);
        physics.addBoxCollider(px, 4.2, pz, 1.4, 8.0, 1.4, 0);
      }
    }
    batcher.addCone('metal', fx, 11.2, fz, 11.5, 5.6, 0x594433, { fourSided: true, isRoof: true });
    batcher.addCylinder('metal', fx, 15.6, fz, 2.1, 2.6, 5.2, 0x3b3d42, { isRoof: true });

    lightAnchors.push({
      x: fx,
      y: 3.8,
      z: fz,
      color: 0xff6a1a,
      dayIntensity: 5.5,
      nightIntensity: 10.5,
      distance: 30,
      flicker: true,
      indoor: false,
    });

    // 东侧崖壁：矿道地铁入口（Deeprun Tram, x=133, z=-135）
    batcher.addBox('ashlar', 134.2, 4.8, -135, 4.5, 9.8, 12.6, 0, 0x858078);
    batcher.addCylinder('glowAlways', 131.8, 3.6, -135, 3.4, 3.4, 0.35, 0x3ac8ff, {
      segments: 12,
      rotZ: Math.PI * 0.5,
    });
    // 铁轨
    batcher.addBox('metal', 127.5, 0.08, -136.2, 9.0, 0.14, 0.2, 0, 0x646c78);
    batcher.addBox('metal', 127.5, 0.08, -133.8, 9.0, 0.14, 0.2, 0, 0x646c78);

    // 旋转侏儒黄铜大齿轮
    const gearMat = new THREE.MeshStandardMaterial({ color: 0xd9a843, roughness: 0.32, metalness: 0.82 });
    disposableMats.push(gearMat);
    for (const side of [-1, 1]) {
      const gGeo = new THREE.TorusGeometry(1.65, 0.28, 6, 12);
      disposableGeos.push(gGeo);
      const gMesh = new THREE.Mesh(gGeo, gearMat);
      gMesh.position.set(131.6, 6.8, -135 + side * 4.2);
      gMesh.rotation.y = Math.PI * 0.5;
      dynamicGroup.add(gMesh);
      animatedNodes.tramGears.push({ mesh: gMesh, dir: side });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. 暴风城港口：两艘可登船三桅联盟战舰、港口灯塔与起重机
  // ═══════════════════════════════════════════════════════════════════════════
  const buildAllianceWarship = (shipX, shipZ, pierZ) => {
    const deckY = -2.15;
    const sternY = -0.15;
    const len = 42.0;
    const beam = 10.8;

    // 船体吃水龙骨与深橡木船壳 (朝西 -X 破浪出港)
    batcher.addBox('wood', shipX, -4.3, shipZ, len * 0.86, 4.3, beam * 0.88, 0, 0x4f331d);
    batcher.addBox('wood', shipX - len * 0.46, -3.4, shipZ, 6.8, 3.2, beam * 0.52, 0, 0x5c3b21);
    batcher.addBox('metal', shipX, -2.55, shipZ, len * 0.88, 0.35, beam * 0.92, 0, 0xd9af45);
    // 主甲板与船尾楼甲板（真正可登船行走！）
    batcher.addBox('wood', shipX, deckY - 0.12, shipZ, len * 0.86, 0.26, beam * 0.88, 0, 0x855c38);
    physics.addFlatSurface(shipX, deckY, shipZ, len * 0.84, beam * 0.84, 0, -4.5);

    // 船尾楼高台与舵轮
    batcher.addBox('wood', shipX + 13.5, (deckY + sternY) * 0.5, shipZ, 11.0, sternY - deckY, beam * 0.86, 0, 0x5c3b21);
    physics.addFlatSurface(shipX + 13.5, sternY, shipZ, 11.0, beam * 0.84, 0, deckY);
    buildStoneStairway(batcher, physics, {
      cx: shipX + 6.8, cz: shipZ, width: 3.4, length: 3.2, yBottom: deckY, yTop: sternY, rotY: FACE_EAST, steps: 6, color: 0x6e4728, cheekWalls: false,
    });
    // 船舵轮
    batcher.addCylinder('wood', shipX + 9.8, sternY + 1.1, shipZ, 0.65, 0.65, 0.14, 0x4a2e18, { rotZ: Math.PI * 0.5 });

    // 船首鎏金雄狮撞角像与斜桅杆
    batcher.addSphere('metal', shipX - len * 0.5 - 1.2, -1.8, shipZ, 1.1, 0.85, 0.75, 0xebc150);
    batcher.addCylinder('wood', shipX - len * 0.5 - 4.5, -0.5, shipZ, 0.18, 0.32, 9.5, 0x6b4528, { rotZ: 1.15 });

    // 两侧船舷护栏与黄铜舰炮（留出靠近栈桥侧的登船舷梯豁口！）
    const gangwaySide = pierZ > shipZ ? 1 : -1;
    for (const side of [-1, 1]) {
      const rz = shipZ + side * (beam * 0.43);
      if (side === gangwaySide) {
        batcher.addBox('wood', shipX - 9.5, deckY + 0.55, rz, 14.0, 1.05, 0.32, 0, 0x56381f);
        physics.addBoxCollider(shipX - 9.5, deckY + 0.55, rz, 14.0, 1.1, 0.35, 0);
      } else {
        batcher.addBox('wood', shipX - 3.0, deckY + 0.55, rz, 28.0, 1.05, 0.32, 0, 0x56381f);
        physics.addBoxCollider(shipX - 3.0, deckY + 0.55, rz, 28.0, 1.1, 0.35, 0);
      }
      // 舷侧黄铜火炮
      for (const cxCan of [-11, -5, 1]) {
        batcher.addCylinder('metal', shipX + cxCan, deckY + 0.45, rz + side * 0.35, 0.18, 0.24, 1.6, 0x3b3f47, {
          rotX: Math.PI * 0.5,
        });
      }
    }

    // 连接石栈桥（y = -3.88m）与战舰主甲板（y = -2.15m）的实木登船跳板！
    const gangZ = (pierZ + gangwaySide * -5.8 + (shipZ + gangwaySide * 4.4)) * 0.5;
    const gangLen = Math.abs((pierZ - gangwaySide * 5.6) - (shipZ + gangwaySide * 4.2)) + 1.6;
    const gangRot = gangwaySide > 0 ? Math.PI : 0;
    buildStoneStairway(batcher, physics, {
      cx: shipX + 1.5,
      cz: gangZ,
      width: 3.2,
      length: gangLen,
      yBottom: -3.88,
      yTop: deckY,
      rotY: gangRot,
      steps: 7,
      color: 0x7c5434,
      cheekWalls: false,
    });

    // 三根参天主桅杆、横桁与鼓风白蓝风帆 + 雄狮帅旗
    const mastXs = [shipX - 10.5, shipX, shipX + 10.8];
    const mastHs = [21.0, 25.5, 20.0];
    for (let m = 0; m < 3; m++) {
      const mx = mastXs[m];
      const mh = mastHs[m];
      batcher.addCylinder('wood', mx, deckY + mh * 0.5, shipZ, 0.24, 0.42, mh, 0x5e3d22);
      // 上下两道横帆
      batcher.addBox('wood', mx, deckY + mh * 0.46, shipZ, 0.25, 0.25, 11.2, 0, 0x52351d);
      batcher.addBox('fabric', mx - 0.45, deckY + mh * 0.35, shipZ, 0.35, mh * 0.26, 10.4, 0, 0xf4f1e8);
      batcher.addBox('wood', mx, deckY + mh * 0.78, shipZ, 0.22, 0.22, 8.8, 0, 0x52351d);
      batcher.addBox('fabric', mx - 0.35, deckY + mh * 0.67, shipZ, 0.3, mh * 0.22, 8.2, 0, 0x2256ab);
    }
    addBanner(shipX, deckY + 11.2, shipZ, 3.6, 7.2, -FACE_EAST);
  };

  buildAllianceWarship(-246, -86.5, -72);
  buildAllianceWarship(-246, 2.5, -12);

  // 港口巨型木铁起重吊机 (2 座)
  for (const czCrane of [-52, -28]) {
    const cxC = -205;
    batcher.addBox('wood', cxC, -2.1, czCrane, 3.2, 4.2, 3.2, 0, 0x52361f);
    batcher.addBox('wood', cxC - 2.6, 2.2, czCrane, 0.65, 8.8, 0.65, 0, 0x5e3e24, { rotZ: 0.48 });
    batcher.addCylinder('metal', cxC - 4.8, 1.5, czCrane, 0.05, 0.05, 6.2, 0x2f333a);
    batcher.addBox('wood', cxC - 4.8, -1.8, czCrane, 1.6, 1.4, 1.6, 0, 0x7c5434);
    physics.addBoxCollider(cxC, -2.1, czCrane, 3.3, 4.4, 3.3, 0);
  }

  // 暴风港海礁灯塔（Lighthouse, x=-256, z=32）
  {
    const lx = -256;
    const lz = 32;
    batcher.addCone('ashlar', lx, -3.2, lz, 13.5, 6.8, 0x6e737a);
    batcher.addCylinder('marble', lx, 8.2, lz, 3.2, 4.8, 18.5, 0xf5f3ec, { segments: 12 });
    batcher.addCylinder('roof', lx, 9.5, lz, 3.9, 4.1, 3.2, 0x1d4d9e, { segments: 12 });
    batcher.addCylinder('glowAlways', lx, 18.8, lz, 2.5, 2.5, 2.8, 0xffdf85, { segments: 12 });
    batcher.addCone('roof', lx, 22.4, lz, 3.6, 4.8, 0x1b4896, { segments: 12 });

    // 夜间旋转灯塔探照光锥
    const head = new THREE.Group();
    head.position.set(lx, 18.8, lz);
    const coneGeo = new THREE.ConeGeometry(8.5, 48, 16, 1, true);
    coneGeo.rotateX(Math.PI * 0.5);
    coneGeo.translate(0, 0, 24);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffe49c,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    disposableGeos.push(coneGeo);
    disposableMats.push(coneMat);
    const beamMesh = new THREE.Mesh(coneGeo, coneMat);
    head.add(beamMesh);
    dynamicGroup.add(head);
    animatedNodes.lighthouseHead = head;
    animatedNodes.lighthouseBeam = coneMat;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 6. 雄狮之眠纪念园 (Lion's Rest, cx=-169, cz=71, y=2.0m)
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const rx = -170;
    const rz = 71;
    const ry = 2.0;
    // 镜面倒影水池与汉白玉八柱纪念亭
    batcher.addBox('marble', rx + 11, ry + 0.22, rz, 12.0, 0.44, 22.0, 0, 0xf5f2eb);
    batcher.addBox('glowAlways', rx + 11, ry + 0.46, rz, 10.2, 0.05, 20.2, 0, 0x48b2e8);

    batcher.addCylinder('marble', rx - 4, ry + 0.35, rz, 8.2, 8.8, 0.7, 0xf6f3ec, { segments: 12 });
    physics.addFlatSurface(rx - 4, ry + 0.7, rz, 15.0, 15.0, 0, ry);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = rx - 4 + Math.cos(a) * 6.4;
      const pz = rz + Math.sin(a) * 6.4;
      batcher.addCylinder('marble', px, ry + 4.0, pz, 0.42, 0.48, 6.6, 0xfaf8f2);
      physics.addBoxCollider(px, ry + 3.5, pz, 0.95, 6.6, 0.95, 0);
    }
    batcher.addCone('roof', rx - 4, ry + 9.2, rz, 8.2, 4.2, 0x1e4e9e, { fourSided: false, isRoof: true });

    // 瓦里安·乌瑞恩纪念石棺与金色雄狮巨剑雕饰
    batcher.addBox('marble', rx - 4, ry + 1.35, rz, 3.8, 1.3, 2.0, 0, 0xfaf8f2);
    batcher.addBox('metal', rx - 4, ry + 2.06, rz, 3.1, 0.14, 0.45, 0, 0xebc150);
    physics.addBoxCollider(rx - 4, ry + 1.4, rz, 4.0, 1.5, 2.2, 0);

    addBanner(rx - 11.5, ry + 4.2, rz - 4.5, 1.8, 4.0, FACE_EAST);
    addBanner(rx - 11.5, ry + 4.2, rz + 4.5, 1.8, 4.0, FACE_EAST);
  }

  scene.add(dynamicGroup);

  return {
    dynamicGroup,
    update(time, nightFactor) {
      for (let i = 0; i < animatedNodes.arcaneRings.length; i++) {
        const ring = animatedNodes.arcaneRings[i];
        ring.rotation.z = time * (i === 0 ? 0.55 : -0.42);
      }
      if (animatedNodes.arcaneCrystal) {
        animatedNodes.arcaneCrystal.rotation.y = time * 0.9;
        animatedNodes.arcaneCrystal.position.y = 5.0 + Math.sin(time * 2.1) * 0.28;
      }
      for (const g of animatedNodes.tramGears) {
        g.mesh.rotation.z = time * 0.8 * g.dir;
      }
      if (animatedNodes.holyHalo) {
        animatedNodes.holyHalo.rotation.y = time * 0.45;
      }
      if (animatedNodes.lighthouseHead && animatedNodes.lighthouseBeam) {
        animatedNodes.lighthouseHead.rotation.y = time * 0.65;
        animatedNodes.lighthouseBeam.opacity = nightFactor * 0.22;
      }
    },
    dispose() {
      scene.remove(dynamicGroup);
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
    },
  };
}
