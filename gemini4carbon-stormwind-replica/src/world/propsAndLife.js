import * as THREE from 'three';
import { FACE_EAST } from './cityPlan.js';

// 暴风城中心广场雄狮喷泉、市集摊位、旧城演武场、花园区月井凉亭、全城街灯行道树、
// 以及低 DrawCall 实例化皇家巡逻卫兵、王都市民与高空盘旋狮鹫

function addStylizedTree(batcher, physics, x, baseY, z, scale = 1.0, style = 'oak', rng) {
  const trunkH = 2.6 * scale;
  batcher.addCylinder('wood', x, baseY + trunkH * 0.5, z, 0.22 * scale, 0.36 * scale, trunkH, 0x5c3c22);
  physics.addBoxCollider(x, baseY + 1.2, z, 0.65 * scale, 2.4, 0.65 * scale, 0);

  if (style === 'cypress') {
    // 大教堂/修道院修剪柏树
    batcher.addCone('foliage', x, baseY + trunkH + 2.1 * scale, z, 1.35 * scale, 5.2 * scale, 0x2d6b3f);
    batcher.addCone('foliage', x, baseY + trunkH + 4.0 * scale, z, 0.95 * scale, 3.6 * scale, 0x39804c);
  } else if (style === 'mage') {
    // 法师区紫樱/奥术树冠
    const cols = [0x7e4ca8, 0x965ec2, 0x624291];
    batcher.addSphere('foliage', x, baseY + trunkH + 1.5 * scale, z, 2.2 * scale, 1.7 * scale, 2.2 * scale, rng.pick(cols));
    batcher.addSphere('foliage', x + 0.9 * scale, baseY + trunkH + 2.1 * scale, z - 0.5 * scale, 1.5 * scale, 1.3 * scale, 1.5 * scale, rng.pick(cols));
    batcher.addSphere('foliage', x - 0.8 * scale, baseY + trunkH + 1.9 * scale, z + 0.7 * scale, 1.6 * scale, 1.3 * scale, 1.6 * scale, rng.pick(cols));
  } else {
    // 艾尔文阔叶橡树
    const greens = [0x3b7a38, 0x488c42, 0x2f6930, 0x569948];
    batcher.addSphere('foliage', x, baseY + trunkH + 1.6 * scale, z, 2.4 * scale, 1.85 * scale, 2.4 * scale, rng.pick(greens));
    batcher.addSphere('foliage', x + 1.1 * scale, baseY + trunkH + 2.2 * scale, z + 0.5 * scale, 1.65 * scale, 1.4 * scale, 1.65 * scale, rng.pick(greens));
    batcher.addSphere('foliage', x - 1.0 * scale, baseY + trunkH + 2.0 * scale, z - 0.6 * scale, 1.7 * scale, 1.4 * scale, 1.7 * scale, rng.pick(greens));
  }
}

function addStreetLamp(batcher, x, baseY, z, lightAnchors, registerLight = false) {
  batcher.addBox('ashlar', x, baseY + 0.25, z, 0.56, 0.5, 0.56, 0, 0xcac6bc);
  batcher.addCylinder('metal', x, baseY + 2.05, z, 0.08, 0.12, 3.2, 0x2a2e36);
  batcher.addBox('metal', x, baseY + 3.68, z, 0.78, 0.1, 0.12, 0, 0x2a2e36);
  batcher.addBox('nightLamp', x, baseY + 3.95, z, 0.36, 0.48, 0.36, 0, 0xffca66);
  batcher.addCone('metal', x, baseY + 4.32, z, 0.32, 0.3, 0x2a2e36, { fourSided: true });

  if (registerLight) {
    lightAnchors.push({
      x,
      y: baseY + 3.9,
      z,
      color: 0xffb852,
      dayIntensity: 0.0,
      nightIntensity: 5.0,
      distance: 20,
      flicker: false,
      indoor: false,
    });
  }
}

function addMarketStall(batcher, physics, cx, baseY, cz, rotY, awningColor1, awningColor2) {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const toW = (lx, ly, lz) => [cx + lx * cos + lz * sin, baseY + ly, cz - lx * sin + lz * cos];

  // 摊位柜台与四立柱
  const [tx, ty, tz] = toW(0, 0.52, 0);
  batcher.addBox('wood', tx, ty, tz, 3.4, 1.0, 1.5, rotY, 0x6e4729);
  physics.addBoxCollider(tx, ty, tz, 3.4, 1.1, 1.5, rotY);

  for (const sx of [-1.55, 1.55]) {
    for (const sz of [-0.65, 0.65]) {
      const [px, py, pz] = toW(sx, 1.45, sz);
      batcher.addBox('wood', px, py, pz, 0.12, 2.85, 0.12, rotY, 0x54361f);
    }
  }

  // 条纹遮阳布棚（4 幅蓝白或红金相间布幔）
  for (let i = 0; i < 4; i++) {
    const lx = -1.35 + i * 0.9;
    const [ax, ay, az] = toW(lx, 2.88, 0.08);
    batcher.addBox('fabric', ax, ay, az, 0.92, 0.14, 2.15, rotY, i % 2 === 0 ? awningColor1 : awningColor2, {
      rotX: 0.18,
    });
  }

  // 摊面货物果篮与木桶
  for (let k = -1; k <= 1; k++) {
    const [gx, gy, gz] = toW(k * 0.9, 1.14, 0.1);
    batcher.addBox('wood', gx, gy, gz, 0.62, 0.24, 0.58, rotY, 0x855936);
    batcher.addSphere('foliage', gx, gy + 0.18, gz, 0.22, 0.16, 0.22, k === 0 ? 0xe05238 : 0xe8b93c);
  }
}

export function buildPropsAndLife(batcher, physics, scene, rng, lightAnchors) {
  const lifeGroup = new THREE.Group();
  const disposableGeos = [];
  const disposableMats = [];

  // ── 1. 贸易区中心广场：雄狮喷泉 + 4 座缤纷市集摊位 + 英雄榜告示栏 ──
  {
    const fx = 0, fz = 88;
    batcher.addCylinder('ashlar', fx, 0.36, fz, 5.6, 6.1, 0.72, 0xdad6cd, { segments: 12 });
    batcher.addCylinder('glowAlways', fx, 0.71, fz, 4.9, 4.9, 0.08, 0x3ebae8, { segments: 12 });
    batcher.addCylinder('marble', fx, 1.55, fz, 2.3, 2.7, 1.65, 0xf2efe8, { segments: 12 });
    batcher.addCylinder('glowAlways', fx, 2.38, fz, 1.95, 1.95, 0.08, 0x5bd2ff, { segments: 12 });
    batcher.addCylinder('marble', fx, 3.25, fz, 0.75, 0.95, 1.8, 0xf6f3ec);
    // 顶部昂首金狮雕塑
    batcher.addBox('metal', fx, 4.45, fz, 0.95, 1.05, 1.55, 0, 0xebc150);
    batcher.addSphere('metal', fx, 5.12, fz + 0.52, 0.62, 0.68, 0.62, 0xf7cf60);
    physics.addBoxCollider(fx, 1.6, fz, 11.2, 3.2, 11.2, 0);

    lightAnchors.push({
      x: fx,
      y: 3.4,
      z: fz,
      color: 0x8ce2ff,
      dayIntensity: 1.5,
      nightIntensity: 6.2,
      distance: 24,
      flicker: false,
      indoor: false,
    });

    // 中心广场四角市集摊位
    addMarketStall(batcher, physics, -12.5, 0, 96, FACE_EAST, 0x1e52a8, 0xf5f2e9);
    addMarketStall(batcher, physics, 12.5, 0, 96, -FACE_EAST, 0xb83b2b, 0xf7dca0);
    addMarketStall(batcher, physics, -12.5, 0, 80, FACE_EAST, 0x2a7a52, 0xf5f2e9);
    addMarketStall(batcher, physics, 12.5, 0, 80, -FACE_EAST, 0x6c3c99, 0xf5ecf8);

    // 英雄使命布告栏（Hero's Call Board）
    batcher.addBox('wood', -8.5, 1.35, 112, 2.8, 2.7, 0.35, 0.3, 0x5a3a22);
    batcher.addBox('roof', -8.5, 2.82, 112, 3.3, 0.35, 0.95, 0.3, 0x1e4e9e);
    batcher.addBox('plaster', -8.5, 1.55, 112.16, 2.1, 1.2, 0.08, 0.3, 0xf6eed8);
    physics.addBoxCollider(-8.5, 1.4, 112, 2.9, 2.8, 0.6, 0.3);
  }

  // ── 2. 旧城区中心演武场：木桩训练靶与兵器架 (cx=96, cz=88) ──
  {
    const ox = 96, oz = 88;
    batcher.addCylinder('cobble', ox, 0.08, oz, 8.2, 8.5, 0.16, 0xa89c8a, { segments: 12 });
    for (const [dx, dz] of [[-4.2, -3.5], [4.2, -3.5], [-4.2, 3.5], [4.2, 3.5]]) {
      const tx = ox + dx, tz = oz + dz;
      batcher.addCylinder('wood', tx, 1.05, tz, 0.14, 0.16, 2.1, 0x593a22);
      batcher.addCylinder('fabric', tx, 1.35, tz, 0.38, 0.38, 0.95, 0xd4b67c);
      batcher.addBox('wood', tx, 1.48, tz, 1.35, 0.14, 0.14, 0.4, 0x6b4528);
      physics.addBoxCollider(tx, 1.1, tz, 0.9, 2.2, 0.9, 0);
    }
  }

  // ── 3. 花园区月井与汉白玉凉亭 (cx=-96, cz=-8) ──
  {
    const px = -96, pz = -8;
    batcher.addBox('foliage', px, 0.06, pz, 22, 0.12, 22, 0, 0x457d3b);
    batcher.addCylinder('marble', px, 0.42, pz, 4.2, 4.6, 0.84, 0xeeebe3, { segments: 12 });
    batcher.addCylinder('glowAlways', px, 0.82, pz, 3.4, 3.4, 0.1, 0x54e8d8, { segments: 12 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      batcher.addCylinder('marble', px + Math.cos(a) * 3.8, 2.4, pz + Math.sin(a) * 3.8, 0.24, 0.28, 3.4, 0xf7f4ed);
    }
    batcher.addCone('roof', px, 4.9, pz, 4.8, 2.4, 0x246672, { isRoof: true });
    physics.addBoxCollider(px, 1.2, pz, 8.4, 2.4, 8.4, 0);

    lightAnchors.push({
      x: px,
      y: 1.8,
      z: pz,
      color: 0x6ef2e6,
      dayIntensity: 1.2,
      nightIntensity: 5.6,
      distance: 20,
      flicker: false,
      indoor: false,
    });
  }

  // ── 4. 全城铁艺路灯网络与各区特色树木景观 ──
  const streetLampCoords = [
    [-9, 0, 128], [9, 0, 128], [-9, 0, 108], [9, 0, 108],
    [-9, 0, 68], [9, 0, 68], [-9, 0, 48], [9, 0, 48],
    [-82, 0, 88], [-110, 0, 88], [-96, 0, 68], [-96, 0, 108],
    [82, 0, 88], [110, 0, 88], [96, 0, 68], [96, 0, 108],
    [-16, 3.2, 12], [16, 3.2, 12], [-16, 3.2, -4], [16, 3.2, -4],
    [-75, 0, -40], [-98, 0, -40], [-122, 0, -40],
    [75, 0, -38], [98, 0, -38], [118, 0, -38],
    [80, 0, -135], [112, 0, -135], [0, 0, -118], [0, 0, -148],
    [-200, -4.2, -72], [-200, -4.2, -12], [-156, 0, -40],
    [-10, 0, 212], [10, 0, 212], [-10, 0, 238], [10, 0, 238],
  ];
  streetLampCoords.forEach(([lx, ly, lz], idx) => {
    addStreetLamp(batcher, lx, ly, lz, lightAnchors, idx % 3 === 0);
  });

  // 艾尔文森林橡树林带
  for (let i = 0; i < 34; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tx = side * rng.range(18, 145);
    const tz = rng.range(198, 266);
    addStylizedTree(batcher, physics, tx, 0, tz, rng.range(0.9, 1.45), 'oak', rng);
  }
  // 圣光大教堂广场与修道院柏树
  for (const [tx, ty, tz] of [
    [-21, 3.2, 15], [21, 3.2, 15], [-21, 3.2, -6], [21, 3.2, -6],
    [-86, 0, -135], [-106, 0, -135], [-96, 0, -125], [-96, 0, -144],
  ]) {
    addStylizedTree(batcher, physics, tx, ty, tz, 1.05, 'cypress', rng);
  }
  // 法师区与花园区树木
  for (const [tx, tz] of [
    [-83, 74], [-109, 74], [-83, 102], [-109, 102],
    [-84, -8], [-108, -8], [-96, 4], [-96, -20],
  ]) {
    addStylizedTree(batcher, physics, tx, 0, tz, 1.0, tz > 40 ? 'mage' : 'oak', rng);
  }

  // ── 5. 实例化动态角色系统（28 名皇家卫兵 + 28 名王都市民 + 6 只高空盘旋狮鹫，仅 6 次 DrawCall！）──
  const actorCount = 56;
  const bodyGeo = new THREE.BoxGeometry(0.56, 0.88, 0.34);
  const legGeo = new THREE.BoxGeometry(0.42, 0.66, 0.28);
  const shoulderGeo = new THREE.BoxGeometry(0.82, 0.22, 0.38);
  const headGeo = new THREE.SphereGeometry(0.21, 8, 8);
  const shieldGeo = new THREE.BoxGeometry(0.1, 0.68, 0.52);
  const spearGeo = new THREE.CylinderGeometry(0.03, 0.035, 2.45, 6);
  const actorMat = new THREE.MeshStandardMaterial({ roughness: 0.52, metalness: 0.28 });

  disposableGeos.push(bodyGeo, legGeo, shoulderGeo, headGeo, shieldGeo, spearGeo);
  disposableMats.push(actorMat);

  const bodyInst = new THREE.InstancedMesh(bodyGeo, actorMat, actorCount);
  const legInst = new THREE.InstancedMesh(legGeo, actorMat, actorCount);
  const shoulderInst = new THREE.InstancedMesh(shoulderGeo, actorMat, actorCount);
  const headInst = new THREE.InstancedMesh(headGeo, actorMat, actorCount);
  const shieldInst = new THREE.InstancedMesh(shieldGeo, actorMat, 28);
  const spearInst = new THREE.InstancedMesh(spearGeo, actorMat, 28);
  bodyInst.castShadow = true;
  legInst.castShadow = true;

  const patrolRoutes = [
    // 英雄谷与正门卫兵路线
    { x0: -6, z0: 192, x1: -6, z1: 146, y: 0.26, guard: true },
    { x0: 6, z0: 146, x1: 6, z1: 192, y: 0.26, guard: true },
    // 贸易区中轴巡逻与市民漫步
    { x0: -6, z0: 132, x1: -6, z1: 44, y: 0.0, guard: true },
    { x0: 6, z0: 44, x1: 6, z1: 132, y: 0.0, guard: false },
    { x0: -36, z0: 88, x1: 36, z1: 88, y: 0.0, guard: false },
    // 大教堂高台
    { x0: -12, z0: 15, x1: 12, z1: 15, y: 3.2, guard: true },
    { x0: 0, z0: 12, x1: 0, z1: -50, y: 3.72, guard: false },
    // 法师区、旧城区、王家大道、矮人区、港口与马道
    { x0: -112, z0: 88, x1: -78, z1: 88, y: 0.0, guard: false },
    { x0: 80, z0: 88, x1: 112, z1: 88, y: 0.0, guard: true },
    { x0: 62, z0: -38, x1: 120, z1: -38, y: 0.0, guard: true },
    { x0: 170, z0: -35, x1: 198, z1: -35, y: 5.36, guard: true },
    { x0: -132, z0: -40, x1: -62, z1: -40, y: 0.0, guard: false },
    { x0: 76, z0: -122, x1: 114, z1: -122, y: 0.0, guard: false },
    { x0: -206, z0: -82, x1: -206, z1: -4, y: -4.2, guard: true },
    // 城墙马道巡逻哨兵！
    { x0: -120, z0: 140, x1: -20, z1: 140, y: 9.5, guard: true },
    { x0: 20, z0: 140, x1: 120, z1: 140, y: 9.5, guard: true },
  ];

  const actors = [];
  const cTmp = new THREE.Color();
  const citizenPalette = [0x2b5da8, 0x8c3b2f, 0x34734d, 0x6d3f8c, 0x9e7132, 0x2c6b78];

  for (let i = 0; i < actorCount; i++) {
    const isGuard = i < 28;
    const matchingRoutes = patrolRoutes.filter((r) => r.guard === isGuard);
    const route = matchingRoutes[i % matchingRoutes.length];
    actors.push({
      isGuard,
      route,
      phase: rng.next(),
      speed: rng.range(0.035, 0.068),
      lateral: rng.range(-1.2, 1.2),
    });

    const clothCol = isGuard ? 0x1e52a8 : rng.pick(citizenPalette);
    bodyInst.setColorAt(i, cTmp.setHex(clothCol));
    legInst.setColorAt(i, cTmp.setHex(isGuard ? 0x8f9aa8 : 0x453528));
    shoulderInst.setColorAt(i, cTmp.setHex(isGuard ? 0xe5ba4c : clothCol));
    headInst.setColorAt(i, cTmp.setHex(isGuard ? 0xcfd7e3 : 0xf2c9a5));
    if (isGuard) {
      shieldInst.setColorAt(i, cTmp.setHex(0x1b4c9e));
      spearInst.setColorAt(i, cTmp.setHex(0xe5c158));
    }
  }
  bodyInst.instanceColor.needsUpdate = true;
  legInst.instanceColor.needsUpdate = true;
  shoulderInst.instanceColor.needsUpdate = true;
  headInst.instanceColor.needsUpdate = true;
  shieldInst.instanceColor.needsUpdate = true;
  spearInst.instanceColor.needsUpdate = true;

  lifeGroup.add(bodyInst, legInst, shoulderInst, headInst, shieldInst, spearInst);

  // 高空盘旋皇家狮鹫（Gryphons）
  const gryphons = [];
  const gryphonBodyMat = new THREE.MeshStandardMaterial({ color: 0xd9a13b, roughness: 0.65 });
  const gryphonWingMat = new THREE.MeshStandardMaterial({ color: 0xf5efe2, roughness: 0.7, side: THREE.DoubleSide });
  const gBodyGeo = new THREE.BoxGeometry(0.9, 0.75, 2.4);
  const gWingGeo = new THREE.BoxGeometry(2.8, 0.1, 1.1);
  disposableGeos.push(gBodyGeo, gWingGeo);
  disposableMats.push(gryphonBodyMat, gryphonWingMat);

  const orbits = [
    { cx: 0, cz: 60, y: 42, rx: 68, rz: 52, speed: 0.22, phase: 0.0 },
    { cx: 0, cz: -38, y: 62, rx: 54, rz: 48, speed: -0.19, phase: 1.4 },
    { cx: 165, cz: -38, y: 56, rx: 46, rz: 42, speed: 0.24, phase: 2.6 },
    { cx: -96, cz: 88, y: 50, rx: 42, rz: 38, speed: -0.25, phase: 3.8 },
    { cx: -215, cz: -42, y: 36, rx: 52, rz: 58, speed: 0.21, phase: 5.0 },
    { cx: 88, cz: -130, y: 46, rx: 45, rz: 40, speed: 0.23, phase: 0.8 },
  ];

  for (const orb of orbits) {
    const gGroup = new THREE.Group();
    const body = new THREE.Mesh(gBodyGeo, gryphonBodyMat);
    const wingL = new THREE.Mesh(gWingGeo, gryphonWingMat);
    const wingR = new THREE.Mesh(gWingGeo, gryphonWingMat);
    wingL.position.set(-1.45, 0.15, 0.1);
    wingR.position.set(1.45, 0.15, 0.1);
    gGroup.add(body, wingL, wingR);
    lifeGroup.add(gGroup);
    gryphons.push({ group: gGroup, wingL, wingR, ...orb });
  }

  scene.add(lifeGroup);

  const dummy = new THREE.Object3D();

  return {
    lifeGroup,
    update(time) {
      // 更新卫兵与市民往返巡逻与步态起伏
      for (let i = 0; i < actorCount; i++) {
        const a = actors[i];
        const raw = (a.phase + time * a.speed) % 2.0;
        const u = raw <= 1.0 ? raw : 2.0 - raw;
        const dirSign = raw <= 1.0 ? 1 : -1;

        const r = a.route;
        const dx = r.x1 - r.x0;
        const dz = r.z1 - r.z0;
        const heading = Math.atan2(dx * dirSign, dz * dirSign);
        const bob = Math.abs(Math.sin(time * 7.5 + i)) * 0.07;

        const wx = r.x0 + dx * u + Math.cos(heading) * a.lateral * 0.2;
        const wz = r.z0 + dz * u - Math.sin(heading) * a.lateral * 0.2;
        const wy = r.y + bob;

        dummy.position.set(wx, wy + 0.34, wz);
        dummy.rotation.set(0, heading, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        legInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(wx, wy + 1.02, wz);
        dummy.updateMatrix();
        bodyInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(wx, wy + 1.38, wz);
        dummy.updateMatrix();
        shoulderInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(wx, wy + 1.66, wz);
        dummy.updateMatrix();
        headInst.setMatrixAt(i, dummy.matrix);

        if (a.isGuard) {
          dummy.position.set(wx - Math.cos(heading) * 0.38, wy + 1.04, wz + Math.sin(heading) * 0.38);
          dummy.rotation.set(0, heading + Math.PI * 0.5, 0);
          dummy.updateMatrix();
          shieldInst.setMatrixAt(i, dummy.matrix);

          dummy.position.set(wx + Math.cos(heading) * 0.4, wy + 1.24, wz - Math.sin(heading) * 0.4);
          dummy.rotation.set(0.08, heading, 0);
          dummy.updateMatrix();
          spearInst.setMatrixAt(i, dummy.matrix);
        }
      }
      bodyInst.instanceMatrix.needsUpdate = true;
      legInst.instanceMatrix.needsUpdate = true;
      shoulderInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      shieldInst.instanceMatrix.needsUpdate = true;
      spearInst.instanceMatrix.needsUpdate = true;

      // 更新高空盘旋狮鹫振翅与航向
      for (let i = 0; i < gryphons.length; i++) {
        const g = gryphons[i];
        const ang = g.phase + time * g.speed;
        const x = g.cx + Math.cos(ang) * g.rx;
        const z = g.cz + Math.sin(ang) * g.rz;
        const tx = -Math.sin(ang) * g.rx * g.speed;
        const tz = Math.cos(ang) * g.rz * g.speed;
        g.group.position.set(x, g.y + Math.sin(time * 2.4 + i) * 1.2, z);
        g.group.rotation.y = Math.atan2(tx, tz);
        g.group.rotation.z = -0.22 * Math.sign(g.speed);
        const flap = Math.sin(time * 6.8 + i * 1.3) * 0.48;
        g.wingL.rotation.z = flap;
        g.wingR.rotation.z = -flap;
      }
    },
    dispose() {
      scene.remove(lifeGroup);
      bodyInst.dispose();
      legInst.dispose();
      shoulderInst.dispose();
      headInst.dispose();
      shieldInst.dispose();
      spearInst.dispose();
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
    },
  };
}
