// 远洋科考船 R/V Argon、航道浮标、波浪遥测浮标与四类可投放浮体的程序化建模及采样点定义
// 核心校准：
// 1) 科考船桥楼采用干净明亮的科考白涂装 (#e8eef5，无砖格重复纹理)，配高饱和海事橙船壳 (#ea580c) 与船尾橙黄 A 字吊架 (#f59e0b)，严格对齐 concept-moodboard.svg
// 2) closeup 机位朝向船首 3/4 侧前方，突出流线型破浪船首、白色多层桥楼与后甲板橙黄 A 字科考吊架
// 3) 进一步缩小漂浮木箱 (0.62m) 与蓝桶 (r=0.24m)，确保与 16.8m 科考船比例高度可信

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHullPlateTexture, createPlankTexture, createMasonryTexture } from '../world/textures.js';

export const FLOATER_TYPES = ['crate', 'ring', 'barrel', 'sphere'];

export const FLOATER_LABELS = {
  crate: '科考补给木箱',
  ring: 'SOLAS 救生圈',
  barrel: '密封浮筒',
  sphere: '深海声学探测球'
};

const sharedHullTex = createHullPlateTexture(256);
const sharedPlankTex = createPlankTexture(256);
const sharedMasonryTex = createMasonryTexture(128);

function buildResearchVesselMesh() {
  const group = new THREE.Group();
  group.name = 'rv-argon-vessel';

  const hullOrangeMat = new THREE.MeshStandardMaterial({
    color: '#ea580c',
    roughnessMap: sharedHullTex,
    bumpMap: sharedHullTex,
    bumpScale: 0.015,
    roughness: 0.44,
    metalness: 0.22
  });
  const hullDarkMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.65,
    metalness: 0.30
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.45,
    metalness: 0.10
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughnessMap: sharedHullTex,
    roughness: 0.76,
    metalness: 0.24
  });
  const woodDeckMat = new THREE.MeshStandardMaterial({
    color: '#784421',
    map: sharedPlankTex,
    roughness: 0.80,
    metalness: 0.05
  });
  // 压低白色桥楼反照率至 #b8c4d0 并提升粗糙度至 0.68，杜绝特写直射光下局部死白过曝
  const cabinPaintMat = new THREE.MeshStandardMaterial({
    color: '#b8c4d0',
    roughnessMap: sharedHullTex,
    bumpMap: sharedHullTex,
    bumpScale: 0.02,
    roughness: 0.68,
    metalness: 0.10
  });
  const bridgeGlass = new THREE.MeshPhysicalMaterial({
    color: '#0a3454',
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.95,
    envMapIntensity: 1.85
  });
  const craneYellow = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    roughness: 0.42,
    metalness: 0.38
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.35,
    metalness: 0.72
  });
  const aoDarkMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.88,
    metalness: 0.15
  });

  // 1. 船体主壳
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, -8.2);
  hullShape.lineTo(2.35, -8.2);
  hullShape.bezierCurveTo(2.68, -4.5, 2.68, 2.2, 2.15, 5.2);
  hullShape.bezierCurveTo(1.55, 7.1, 0.65, 8.2, 0, 8.65);
  hullShape.bezierCurveTo(-0.65, 8.2, -1.55, 7.1, -2.15, 5.2);
  hullShape.bezierCurveTo(-2.68, 2.2, -2.68, -4.5, -2.35, -8.2);
  hullShape.closePath();

  const extrudeUpper = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.55,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.18,
    bevelThickness: 0.20
  });
  extrudeUpper.rotateX(-Math.PI / 2);
  const upperHull = new THREE.Mesh(extrudeUpper, hullOrangeMat);
  upperHull.position.y = 0.05;
  upperHull.castShadow = true;
  upperHull.receiveShadow = true;
  group.add(upperHull);

  // 合并橙色结构部件
  const orangeGeos = [];
  const bulwarkL = new THREE.BoxGeometry(0.14, 0.52, 11.8);
  bulwarkL.translate(-2.32, 1.88, -1.8);
  const bulwarkR = new THREE.BoxGeometry(0.14, 0.52, 11.8);
  bulwarkR.translate(2.32, 1.88, -1.8);
  const sternTransom = new THREE.BoxGeometry(4.65, 0.48, 0.20);
  sternTransom.translate(0, 1.86, -7.85);
  const forecastle = new THREE.BoxGeometry(3.85, 0.88, 4.5);
  forecastle.translate(0, 2.02, 5.1);
  const bridgeRoofLower = new THREE.BoxGeometry(3.86, 0.14, 3.82);
  bridgeRoofLower.translate(0, 4.62, 1.35);
  const bridgeRoofUpper = new THREE.BoxGeometry(3.68, 0.12, 3.64);
  bridgeRoofUpper.translate(0, 4.74, 1.32);
  const funnel = new THREE.BoxGeometry(0.88, 1.72, 1.05);
  funnel.translate(1.12, 4.25, -0.65);
  const labPod = new THREE.BoxGeometry(2.45, 1.44, 3.00);
  labPod.translate(0, 2.46, -3.45);

  for (const sx of [-1.85, 1.85]) {
    const ring = new THREE.TorusGeometry(0.18, 0.045, 10, 18);
    ring.rotateY(Math.PI / 2);
    ring.translate(sx, 2.58, -0.95);
    orangeGeos.push(ring);
  }
  orangeGeos.push(bulwarkL, bulwarkR, sternTransom, forecastle, bridgeRoofLower, bridgeRoofUpper, funnel, labPod);
  const mergedOrange = new THREE.Mesh(mergeGeometries(orangeGeos), hullOrangeMat);
  mergedOrange.castShadow = true;
  mergedOrange.receiveShadow = true;
  group.add(mergedOrange);

  // 水线下深色船底龙骨段
  const extrudeLower = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.35,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.08,
    bevelThickness: 0.12
  });
  extrudeLower.rotateX(-Math.PI / 2);
  const lowerHull = new THREE.Mesh(extrudeLower, hullDarkMat);
  lowerHull.scale.set(0.94, 1.0, 0.96);
  lowerHull.position.y = -1.22;
  group.add(lowerHull);

  const waterline = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.20, 15.4), stripeMat);
  waterline.position.set(0, 0.18, -0.2);
  group.add(waterline);

  // 主工作甲板与后部木质科考甲板
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(4.52, 0.20, 14.8), deckMat);
  mainDeck.position.set(0, 1.62, -0.3);
  mainDeck.receiveShadow = true;
  group.add(mainDeck);

  const aftWoodDeck = new THREE.Mesh(new THREE.BoxGeometry(4.18, 0.10, 6.4), woodDeckMat);
  aftWoodDeck.position.set(0, 1.72, -4.3);
  aftWoodDeck.receiveShadow = true;
  group.add(aftWoodDeck);

  // 合并深色 AO 底座、护舷胶条、烟囱帽、翼桥灯箱与法兰座
  const darkGeos = [];
  const rubRail = new THREE.BoxGeometry(5.28, 0.16, 15.0);
  rubRail.translate(0, 1.52, -0.3);
  const cabinAoSkirt = new THREE.BoxGeometry(3.78, 0.18, 5.12);
  cabinAoSkirt.translate(0, 1.76, 0.95);
  const wingBoxL = new THREE.BoxGeometry(0.24, 0.24, 0.38);
  wingBoxL.translate(-1.98, 4.66, 2.62);
  const wingBoxR = new THREE.BoxGeometry(0.24, 0.24, 0.38);
  wingBoxR.translate(1.98, 4.66, 2.62);
  const funnelCap = new THREE.BoxGeometry(0.94, 0.24, 1.12);
  funnelCap.translate(1.12, 5.16, -0.65);
  const mastBase = new THREE.CylinderGeometry(0.24, 0.30, 0.32, 12);
  mastBase.translate(0, 4.90, 1.15);
  const labPad = new THREE.BoxGeometry(2.62, 0.14, 3.16);
  labPad.translate(0, 1.76, -3.45);
  const winchBase = new THREE.BoxGeometry(1.40, 0.22, 1.10);
  winchBase.translate(0, 1.82, -5.65);
  for (const sx of [-1.58, 1.58]) {
    const flange = new THREE.BoxGeometry(0.58, 0.36, 0.74);
    flange.translate(sx, 1.80, -6.95);
    darkGeos.push(flange);
  }
  const pulleyBlock = new THREE.CylinderGeometry(0.20, 0.20, 0.32, 12);
  pulleyBlock.rotateZ(Math.PI / 2);
  pulleyBlock.translate(0, 5.55, -7.73);
  darkGeos.push(rubRail, cabinAoSkirt, wingBoxL, wingBoxR, funnelCap, mastBase, labPad, winchBase, pulleyBlock);
  const mergedDark = new THREE.Mesh(mergeGeometries(darkGeos), aoDarkMat);
  mergedDark.castShadow = true;
  mergedDark.receiveShadow = true;
  group.add(mergedDark);

  // 合并工业级金属栏杆、锚机、主桅杆与绞车滚筒
  const steelGeos = [];
  const windlass = new THREE.BoxGeometry(1.25, 0.50, 0.88);
  windlass.translate(0, 2.66, 6.1);
  steelGeos.push(windlass);

  for (const rx of [-1.80, 1.80]) {
    const topRail = new THREE.CylinderGeometry(0.028, 0.028, 4.2, 8);
    topRail.rotateX(Math.PI / 2);
    topRail.translate(rx, 2.98, 5.0);
    const midRail = new THREE.CylinderGeometry(0.022, 0.022, 4.2, 8);
    midRail.rotateX(Math.PI / 2);
    midRail.translate(rx, 2.74, 5.0);
    steelGeos.push(topRail, midRail);
    for (const rz of [3.1, 4.4, 5.7, 7.0]) {
      const post = new THREE.CylinderGeometry(0.028, 0.028, 0.56, 6);
      post.translate(rx, 2.70, rz);
      steelGeos.push(post);
    }
  }

  const mast = new THREE.CylinderGeometry(0.12, 0.18, 3.5, 12);
  mast.translate(0, 6.60, 1.15);
  const yardarm = new THREE.BoxGeometry(2.2, 0.07, 0.07);
  yardarm.translate(0, 7.42, 1.15);
  const winchDrum = new THREE.CylinderGeometry(0.36, 0.36, 1.05, 16);
  winchDrum.rotateZ(Math.PI / 2);
  winchDrum.translate(0, 2.20, -5.65);
  steelGeos.push(mast, yardarm, winchDrum);

  const mergedSteel = new THREE.Mesh(mergeGeometries(steelGeos), steelMat);
  mergedSteel.castShadow = true;
  group.add(mergedSteel);

  // 合并干净白色的舰桥舱体、倒角过渡层、窗框竖梃与卫通天线罩
  const cabinGeos = [];
  const cabinLowerTier = new THREE.BoxGeometry(3.64, 1.85, 4.86);
  cabinLowerTier.translate(0, 2.68, 0.95);
  const cabinUpperTier = new THREE.BoxGeometry(3.52, 1.12, 4.62);
  cabinUpperTier.translate(0, 4.06, 1.02);
  cabinGeos.push(cabinLowerTier, cabinUpperTier);

  for (const mx of [-1.16, 0.0, 1.16]) {
    const mullion = new THREE.BoxGeometry(0.08, 0.68, 2.96);
    mullion.translate(mx, 4.08, 1.62);
    cabinGeos.push(mullion);
  }
  const satcomDome = new THREE.SphereGeometry(0.36, 16, 12);
  satcomDome.translate(-1.05, 5.10, 1.95);
  cabinGeos.push(satcomDome);

  const mergedCabin = new THREE.Mesh(mergeGeometries(cabinGeos), cabinPaintMat);
  mergedCabin.castShadow = true;
  mergedCabin.receiveShadow = true;
  group.add(mergedCabin);

  // 合并舰桥深海蓝反光车窗与舷窗
  const glassGeos = [];
  const windshield = new THREE.BoxGeometry(3.58, 0.64, 2.92);
  windshield.translate(0, 4.08, 1.62);
  glassGeos.push(windshield);

  for (const pz of [-0.45, 0.85, 2.15]) {
    for (const sx of [-1.83, 1.83]) {
      const port = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12);
      port.rotateZ(Math.PI / 2);
      port.translate(sx, 2.62, pz);
      glassGeos.push(port);
    }
  }
  const mergedGlass = new THREE.Mesh(mergeGeometries(glassGeos), bridgeGlass);
  group.add(mergedGlass);

  const radarScanner = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.12, 0.20), cabinPaintMat);
  radarScanner.position.set(0, 8.02, 1.15);
  group.add(radarScanner);

  const portLightMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#ef4444' })
  );
  portLightMesh.position.set(-2.04, 4.66, 2.66);
  const stbdLightMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#22c55e' })
  );
  stbdLightMesh.position.set(2.04, 4.66, 2.66);
  const mastLightMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#fef08a' })
  );
  mastLightMesh.position.set(0, 8.58, 1.15);
  group.add(portLightMesh, stbdLightMesh, mastLightMesh);

  // 合并船尾橙黄色 A 字科考吊架 (#f59e0b)
  const craneGeos = [];
  const leftLeg = new THREE.CylinderGeometry(0.14, 0.17, 5.2, 12);
  leftLeg.rotateZ(-0.14);
  leftLeg.rotateX(-0.18);
  leftLeg.translate(-1.32, 3.67, -7.30);

  const rightLeg = new THREE.CylinderGeometry(0.14, 0.17, 5.2, 12);
  rightLeg.rotateZ(0.14);
  rightLeg.rotateX(-0.18);
  rightLeg.translate(1.32, 3.67, -7.30);

  const topBeam = new THREE.BoxGeometry(2.68, 0.26, 0.26);
  topBeam.translate(0, 5.94, -7.73);

  const midCrossBar = new THREE.BoxGeometry(2.85, 0.14, 0.14);
  midCrossBar.translate(0, 4.17, -7.40);

  craneGeos.push(leftLeg, rightLeg, topBeam, midCrossBar);
  const mergedCrane = new THREE.Mesh(mergeGeometries(craneGeos), craneYellow);
  mergedCrane.castShadow = true;
  group.add(mergedCrane);

  group.userData.radarScanner = radarScanner;
  group.userData.mastLight = mastLightMesh;
  return group;
}

function buildChannelBuoyMesh(color = 'red') {
  const group = new THREE.Group();
  group.name = `channel-buoy-${color}`;

  const hex = color === 'green' ? '#16a34a' : '#dc2626';
  const glowHex = color === 'green' ? '#4ade80' : '#f87171';

  const paintMat = new THREE.MeshStandardMaterial({
    color: hex,
    roughnessMap: sharedHullTex,
    roughness: 0.48,
    metalness: 0.32
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.65, metalness: 0.4 });
  const lampMat = new THREE.MeshBasicMaterial({ color: glowHex });

  const darkGeos = [];
  const keel = new THREE.CylinderGeometry(0.52, 0.40, 1.3, 12);
  keel.translate(0, -0.78, 0);
  const waterCollar = new THREE.CylinderGeometry(1.12, 1.02, 0.28, 16);
  waterCollar.translate(0, -0.22, 0);
  const topPlatform = new THREE.CylinderGeometry(0.48, 0.48, 0.14, 12);
  topPlatform.translate(0, 3.08, 0);
  darkGeos.push(keel, waterCollar, topPlatform);
  group.add(new THREE.Mesh(mergeGeometries(darkGeos), darkMat));

  const paintGeos = [];
  const floatDrum = new THREE.CylinderGeometry(1.08, 0.96, 1.05, 16);
  floatDrum.translate(0, 0.20, 0);
  const tower = new THREE.CylinderGeometry(0.30, 0.78, 2.3, 8, 1, true);
  tower.translate(0, 1.88, 0);
  paintGeos.push(floatDrum, tower);
  const paintMesh = new THREE.Mesh(mergeGeometries(paintGeos), paintMat);
  paintMesh.castShadow = true;
  paintMesh.receiveShadow = true;
  group.add(paintMesh);

  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.20, 10, 10), lampMat);
  lamp.position.y = 3.36;
  group.add(lamp);

  group.userData.lamp = lamp;
  group.userData.phase = color === 'green' ? 1.7 : 0.0;
  return group;
}

function buildTelemetryBuoyMesh() {
  const group = new THREE.Group();
  group.name = 'telemetry-wave-buoy';

  const yellowMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughnessMap: sharedHullTex,
    roughness: 0.42,
    metalness: 0.28
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.45, metalness: 0.2 });
  const steelMat  = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.80 });
  const lampMat   = new THREE.MeshBasicMaterial({ color: '#fde047' });

  const hull = new THREE.Mesh(new THREE.SphereGeometry(0.96, 16, 12), yellowMat);
  hull.scale.set(1.0, 0.56, 1.0);
  hull.position.y = 0.06;
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.10, 10, 20), stripeMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.10;
  group.add(ring);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.1, 10), steelMat);
  mast.position.y = 1.38;
  mast.castShadow = true;
  group.add(mast);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), lampMat);
  beacon.position.y = 2.52;
  group.add(beacon);

  group.userData.lamp = beacon;
  group.userData.phase = 0.85;
  return group;
}

// 紧凑人因尺度的海面漂浮木箱 (0.62m)
function buildCrateMesh() {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#b45309',
    map: sharedPlankTex,
    roughness: 0.82,
    metalness: 0.05
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#451a03',
    roughness: 0.85,
    metalness: 0.14
  });

  const core = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.54, 0.62), woodMat);
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  const bandGeos = [];
  const b1 = new THREE.BoxGeometry(0.65, 0.07, 0.65);
  b1.translate(0, 0.17, 0);
  const b2 = new THREE.BoxGeometry(0.65, 0.07, 0.65);
  b2.translate(0, -0.17, 0);
  bandGeos.push(b1, b2);
  group.add(new THREE.Mesh(mergeGeometries(bandGeos), frameMat));
  return group;
}

function buildLifeRingMesh() {
  const group = new THREE.Group();
  const orangeMat = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.38, metalness: 0.1 });
  const tapeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.15 });

  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.12, 12, 22), orangeMat);
  torus.rotation.x = Math.PI / 2;
  torus.castShadow = true;
  torus.receiveShadow = true;
  group.add(torus);

  const bandGeos = [];
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const band = new THREE.CylinderGeometry(0.13, 0.13, 0.11, 10);
    band.rotateZ(Math.PI / 2);
    band.rotateY(-angle);
    band.translate(Math.cos(angle) * 0.38, 0, Math.sin(angle) * 0.38);
    bandGeos.push(band);
  }
  group.add(new THREE.Mesh(mergeGeometries(bandGeos), tapeMat));
  return group;
}

function buildBarrelMesh() {
  const group = new THREE.Group();
  const blueMat = new THREE.MeshStandardMaterial({
    color: '#0369a1',
    roughnessMap: sharedHullTex,
    roughness: 0.44,
    metalness: 0.42
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.38, metalness: 0.68 });

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 16), blueMat);
  cyl.rotation.z = Math.PI / 2;
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  group.add(cyl);

  const ribGeos = [];
  for (const ox of [-0.24, 0.0, 0.24]) {
    const rib = new THREE.TorusGeometry(0.245, 0.02, 8, 16);
    rib.rotateY(Math.PI / 2);
    rib.translate(ox, 0, 0);
    ribGeos.push(rib);
  }
  group.add(new THREE.Mesh(mergeGeometries(ribGeos), rimMat));
  return group;
}

function buildAcousticSphereMesh() {
  const group = new THREE.Group();
  const yellowMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    map: sharedMasonryTex,
    roughness: 0.36,
    metalness: 0.35
  });
  const flangeMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.45, metalness: 0.5 });

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), yellowMat);
  sphere.castShadow = true;
  sphere.receiveShadow = true;
  group.add(sphere);

  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.07, 18), flangeMat);
  group.add(flange);
  return group;
}

export function createFloaterBody(type, opts = {}) {
  if (type === 'vessel') {
    const object = buildResearchVesselMesh();
    const samples = [
      { pos: new THREE.Vector3( 0.0,  -0.55,  7.4), volume: 2.2, radius: 0.85 },
      { pos: new THREE.Vector3(-1.65, -0.62,  4.5), volume: 2.8, radius: 0.90 },
      { pos: new THREE.Vector3( 1.65, -0.62,  4.5), volume: 2.8, radius: 0.90 },
      { pos: new THREE.Vector3(-2.42, -0.65,  1.2), volume: 3.5, radius: 0.95 },
      { pos: new THREE.Vector3( 2.42, -0.65,  1.2), volume: 3.5, radius: 0.95 },
      { pos: new THREE.Vector3( 0.0,  -0.72,  0.0), volume: 3.2, radius: 0.95 },
      { pos: new THREE.Vector3(-2.42, -0.65, -2.5), volume: 3.5, radius: 0.95 },
      { pos: new THREE.Vector3( 2.42, -0.65, -2.5), volume: 3.5, radius: 0.95 },
      { pos: new THREE.Vector3(-2.15, -0.62, -5.6), volume: 3.0, radius: 0.90 },
      { pos: new THREE.Vector3( 2.15, -0.62, -5.6), volume: 3.0, radius: 0.90 },
      { pos: new THREE.Vector3(-1.35, -0.58, -7.5), volume: 2.1, radius: 0.85 },
      { pos: new THREE.Vector3( 1.35, -0.58, -7.5), volume: 2.1, radius: 0.85 }
    ];
    return {
      type: 'vessel',
      label: '远洋科考船 R/V Argon',
      object,
      mass: 16800,
      inertia: new THREE.Vector3(240000, 260000, 145000),
      centerOfMassOffset: -0.95,
      rightingStiffness: 680000,
      linearDrag: 2.4,
      angularDrag: 6.2,
      collisionRadius: 7.2,
      draggable: false,
      samples
    };
  }

  if (type === 'buoy' || type === 'telemetry') {
    const object = type === 'telemetry'
      ? buildTelemetryBuoyMesh()
      : buildChannelBuoyMesh(opts.color || 'red');
    const r = type === 'telemetry' ? 0.88 : 1.0;
    const samples = [
      { pos: new THREE.Vector3( 0, -0.45,  0), volume: 0.55, radius: 0.65 },
      { pos: new THREE.Vector3( r, -0.12,  0), volume: 0.34, radius: 0.52 },
      { pos: new THREE.Vector3(-r, -0.12,  0), volume: 0.34, radius: 0.52 },
      { pos: new THREE.Vector3( 0, -0.12,  r), volume: 0.34, radius: 0.52 },
      { pos: new THREE.Vector3( 0, -0.12, -r), volume: 0.34, radius: 0.52 }
    ];
    return {
      type,
      label: opts.label || (type === 'telemetry' ? '波浪遥测浮标' : '航道浮标'),
      object,
      mass: 920,
      inertia: new THREE.Vector3(1850, 1150, 1850),
      centerOfMassOffset: -0.68,
      rightingStiffness: 22000,
      linearDrag: 2.5,
      angularDrag: 4.8,
      collisionRadius: 1.35,
      draggable: false,
      samples
    };
  }

  if (type === 'ring') {
    const object = buildLifeRingMesh();
    const r = 0.38;
    const samples = [
      { pos: new THREE.Vector3( r, 0,  0), volume: 0.048, radius: 0.22 },
      { pos: new THREE.Vector3(-r, 0,  0), volume: 0.048, radius: 0.22 },
      { pos: new THREE.Vector3( 0, 0,  r), volume: 0.048, radius: 0.22 },
      { pos: new THREE.Vector3( 0, 0, -r), volume: 0.048, radius: 0.22 }
    ];
    return {
      type: 'ring',
      label: FLOATER_LABELS.ring,
      object,
      mass: 65,
      inertia: new THREE.Vector3(55, 75, 55),
      centerOfMassOffset: -0.16,
      rightingStiffness: 1350,
      linearDrag: 2.8,
      angularDrag: 5.0,
      collisionRadius: 0.52,
      draggable: true,
      samples
    };
  }

  if (type === 'barrel') {
    const object = buildBarrelMesh();
    const samples = [
      { pos: new THREE.Vector3(-0.26, -0.08,  0.15), volume: 0.095, radius: 0.30 },
      { pos: new THREE.Vector3(-0.26, -0.08, -0.15), volume: 0.095, radius: 0.30 },
      { pos: new THREE.Vector3( 0.26, -0.08,  0.15), volume: 0.095, radius: 0.30 },
      { pos: new THREE.Vector3( 0.26, -0.08, -0.15), volume: 0.095, radius: 0.30 }
    ];
    return {
      type: 'barrel',
      label: FLOATER_LABELS.barrel,
      object,
      mass: 165,
      inertia: new THREE.Vector3(140, 160, 125),
      centerOfMassOffset: -0.22,
      rightingStiffness: 2600,
      linearDrag: 2.6,
      angularDrag: 4.8,
      collisionRadius: 0.48,
      draggable: true,
      samples
    };
  }

  if (type === 'sphere') {
    const object = buildAcousticSphereMesh();
    const r = 0.24;
    const samples = [
      { pos: new THREE.Vector3( 0, -0.18,  0), volume: 0.16, radius: 0.38 },
      { pos: new THREE.Vector3( r, -0.05,  0), volume: 0.08, radius: 0.30 },
      { pos: new THREE.Vector3(-r, -0.05,  0), volume: 0.08, radius: 0.30 },
      { pos: new THREE.Vector3( 0, -0.05,  r), volume: 0.08, radius: 0.30 },
      { pos: new THREE.Vector3( 0, -0.05, -r), volume: 0.08, radius: 0.30 }
    ];
    return {
      type: 'sphere',
      label: FLOATER_LABELS.sphere,
      object,
      mass: 210,
      inertia: new THREE.Vector3(165, 165, 165),
      centerOfMassOffset: -0.28,
      rightingStiffness: 3200,
      linearDrag: 2.4,
      angularDrag: 4.5,
      collisionRadius: 0.46,
      draggable: true,
      samples
    };
  }

  const object = buildCrateMesh();
  const s = 0.28;
  const samples = [
    { pos: new THREE.Vector3(-s, -0.12, -s), volume: 0.12, radius: 0.34 },
    { pos: new THREE.Vector3( s, -0.12, -s), volume: 0.12, radius: 0.34 },
    { pos: new THREE.Vector3(-s, -0.12,  s), volume: 0.12, radius: 0.34 },
    { pos: new THREE.Vector3( s, -0.12,  s), volume: 0.12, radius: 0.34 }
  ];
  return {
    type: 'crate',
    label: FLOATER_LABELS.crate,
    object,
    mass: 220,
    inertia: new THREE.Vector3(195, 210, 195),
    centerOfMassOffset: -0.24,
    rightingStiffness: 3200,
    linearDrag: 2.6,
    angularDrag: 4.8,
    collisionRadius: 0.48,
    draggable: true,
    samples
  };
}

export function animateFloaterBeacons(bodies, time) {
  for (const b of bodies) {
    const radar = b.object.userData.radarScanner;
    if (radar) {
      radar.rotation.y = time * 2.4;
    }
    const lamp = b.object.userData.lamp;
    if (lamp) {
      const pulse = 0.55 + 0.45 * Math.sin(time * 3.6 + (b.object.userData.phase || 0));
      lamp.scale.setScalar(0.88 + 0.24 * pulse);
    }
  }
}
