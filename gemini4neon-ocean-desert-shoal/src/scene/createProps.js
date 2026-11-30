// 次世代 WebGPU / TSL 沙漠浅滩照片级道具与自然生态：
// 1. 层理风化海岸砂岩礁石（512x512 沉积岩 PBR 贴图 + 实时潮汐湿岩光泽 + 水下焦散投射！）
// 2. 半埋于湿沙浅滩的风化古木渔船残骸（512x512 盐蚀开裂老木板 PBR 贴图）
// 3. 浅滩旧渔港风化木桩与高潮线枯白浮木
// 4. 潮间带海蚀湿润鹅卵石群（InstancedMesh 190 颗，自然簇拥于礁石脚与冲刷带）
// 5. 优雅外弯耐盐滨海沙漠草丛（TSL 顶点微风摆动）
// 6. 海岸线上空盘旋振翅海鸥群
// 7. WebGPU 原生 SpriteNodeMaterial 广告牌大气粒子（沙丘吹沙薄烟 + 碎浪海盐水雾）
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  clamp,
  dot,
  exp,
  float,
  fract,
  length,
  max,
  mix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
import { COASTAL_OBSTACLES } from '../config.js';
import { getShorelineZ, getTerrainHeight, getTerrainNormal, valueNoise2D } from '../math/terrain.js';

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function rockNoise3D(x, y, z) {
  const n1 = valueNoise2D(x * 1.35 + z * 0.65, y * 1.75 - z * 0.9);
  const n2 = valueNoise2D(z * 1.45 - x * 0.55 + 17.3, y * 1.55 + x * 0.85 - 9.1);
  return 0.5 * (n1 + n2);
}

// 生成严丝合缝、棱角分明的水平层理风化海岸砂岩几何体（带重复 UV 与湿底顶点色）
function createSandstoneRockGeometry(radius, height, seed) {
  const geo = new THREE.SphereGeometry(1.0, 36, 26);
  const pos = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const rand = seededRandom(seed);
  const ox = rand() * 37.0;
  const oy = rand() * 29.0;
  const oz = rand() * 41.0;
  const aspectZ = 0.72 + rand() * 0.46;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    const nMacro = rockNoise3D(ux * 1.7 + ox, uy * 1.4 + oy, uz * 1.7 + oz);
    const nRidge = 1.0 - Math.abs(rockNoise3D(ux * 2.8 + ox + 5.1, uy * 2.1 + oy, uz * 2.8 + oz) * 2.0 - 1.0);
    const nCrag = rockNoise3D(ux * 5.6 + ox, uy * 6.4 + oy, uz * 5.6 + oz) - 0.5;

    const strataPhase = uy * 15.5 + nMacro * 3.8;
    const strataStep = Math.sin(strataPhase) * 0.078 + Math.sin(strataPhase * 2.0) * 0.032;

    const topShelf = uy > 0.25 ? 0.25 + (uy - 0.25) * 0.52 + nRidge * 0.14 : uy;
    const baseBulge = 1.12 - Math.max(0.0, uy) * 0.28;
    const radialScale =
      (0.68 + 0.34 * nMacro + 0.24 * nRidge * nRidge + 0.15 * nCrag + strataStep) * baseBulge;

    const x = ux * radius * radialScale;
    const y = (topShelf + 0.18) * height * (0.80 + 0.28 * nMacro + 0.10 * nCrag);
    const z = uz * radius * radialScale * aspectZ;

    pos.setXYZ(i, x, y, z);
    uvAttr.setXY(i, uvAttr.getX(i) * 3.0, uvAttr.getY(i) * 2.0);

    const crevice = 0.74 + 0.26 * nRidge;
    const strataTone = (0.84 + 0.20 * Math.sin(strataPhase) + 0.12 * nCrag) * crevice;
    colors[i * 3] = Math.min(1.0, 0.92 * strataTone);
    colors[i * 3 + 1] = Math.min(1.0, 0.88 * strataTone);
    colors[i * 3 + 2] = Math.min(1.0, 0.85 * strataTone);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// 构建带实时潮汐湿岩带 + 水下焦散投射的 TSL 层理砂岩 PBR 材质
function createSandstoneNodeMaterial(skyUniforms, tideUniform, texPack) {
  const mat = new THREE.MeshStandardNodeMaterial({
    name: 'CoastalSandstoneNodeMaterial',
    map: texPack.sandstoneAlbedoMap,
    normalMap: texPack.sandstoneNormalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.82,
    metalness: 0.03,
    vertexColors: true,
  });
  mat.fog = true;

  // 实时水位联动：浪花拍打线下方岩石湿润变深，呈现出湿漉漉的海蚀岩光泽！
  mat.colorNode = Fn(() => {
    const baseTex = texture(texPack.sandstoneAlbedoMap, uv()).rgb.mul(vertexColor().rgb);
    const wetMask = float(1.0).sub(smoothstep(-0.15, 0.78, positionWorld.y.sub(tideUniform)));
    const wetTint = baseTex.mul(vec3(0.42, 0.41, 0.39));
    return vec4(mix(baseTex, wetTint, wetMask.mul(0.88)), 1.0);
  })();

  mat.roughnessNode = Fn(() => {
    const wetMask = float(1.0).sub(smoothstep(-0.1, 0.72, positionWorld.y.sub(tideUniform)));
    return mix(0.84, 0.18, wetMask);
  })();

  // 水下礁石基座同步接收动态阳光焦散（透过海面屏幕折射极其惊艳！）
  mat.emissiveNode = Fn(() => {
    const subDepth = tideUniform.sub(positionWorld.y);
    const mask = smoothstep(0.02, 0.22, subDepth).mul(float(1.0).sub(smoothstep(1.8, 4.8, subDepth)));
    const out = vec3(0.0).toVar();
    If(mask.greaterThan(0.005), () => {
      const t = skyUniforms.uTime;
      const cUV1 = positionWorld.xz.mul(0.18).add(vec2(t.mul(0.032), t.mul(-0.048)));
      const cUV2 = positionWorld.xz.mul(0.24).add(vec2(t.mul(-0.035), t.mul(-0.022)));
      const cVal = texture(texPack.causticsTexture, cUV1).x.mul(0.65).add(texture(texPack.causticsTexture, cUV2).y.mul(0.55));
      const sunL = normalize(skyUniforms.uSunDir);
      const facing = max(dot(normalize(normalWorld), sunL), 0.15);
      out.assign(skyUniforms.uSunColor.mul(skyUniforms.uSunIntensity).mul(cVal).mul(mask).mul(facing).mul(0.24));
    });
    return out;
  })();

  return mat;
}

// 建造半埋在沙漠浅滩中的盐蚀风化古木渔船残骸（接入高分辨率风化老木 PBR 贴图）
function createBeachedWoodenWreck(x, z, texPack, disposables) {
  const group = new THREE.Group();
  group.name = 'BeachedWoodenSkiff';

  const groundY = getTerrainHeight(x, z);
  group.position.set(x, groundY - 0.16, z);
  group.rotation.set(0.07, 0.78, -0.32);

  const hullWoodMat = new THREE.MeshStandardNodeMaterial({
    color: 0xa68d74,
    map: texPack.weatheredWoodAlbedoMap,
    normalMap: texPack.weatheredWoodNormalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.84,
    metalness: 0.02,
  });
  const darkWetWoodMat = new THREE.MeshStandardNodeMaterial({
    color: 0x5d4939,
    map: texPack.weatheredWoodAlbedoMap,
    normalMap: texPack.weatheredWoodNormalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.30,
    metalness: 0.04,
  });
  const bleachedWoodMat = new THREE.MeshStandardNodeMaterial({
    color: 0xd0c0ab,
    map: texPack.weatheredWoodAlbedoMap,
    normalMap: texPack.weatheredWoodNormalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.90,
    metalness: 0.0,
  });
  const rustIronMat = new THREE.MeshStandardNodeMaterial({
    color: 0x5c3420,
    roughness: 0.74,
    metalness: 0.42,
  });
  disposables.push(hullWoodMat, darkWetWoodMat, bleachedWoodMat, rustIronMat);

  const keel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 7.2), darkWetWoodMat);
  keel.position.set(0, 0.18, 0);
  keel.castShadow = true;
  keel.receiveShadow = true;
  group.add(keel);

  const plankRows = 5;
  const segments = 10;
  for (const side of [-1, 1]) {
    for (let row = 0; row < plankRows; row++) {
      const rowT = row / (plankRows - 1);
      const y = 0.26 + rowT * 1.12;
      const mat = row < 2 ? darkWetWoodMat : row === plankRows - 1 ? bleachedWoodMat : hullWoodMat;

      for (let s = 0; s < segments; s++) {
        if (side === 1 && row >= 3 && s >= 7 && s <= 8) continue;

        const t0 = s / segments;
        const t1 = (s + 1) / segments;
        const z0 = (t0 - 0.5) * 7.4;
        const z1 = (t1 - 0.5) * 7.4;
        const zMid = 0.5 * (z0 + z1);

        const widthAt = (t) => {
          const bow = Math.sin(Math.pow(t, 0.78) * Math.PI);
          return (0.28 + 1.18 * bow) * (0.68 + 0.36 * rowT);
        };
        const x0 = side * widthAt(t0);
        const x1 = side * widthAt(t1);
        const xMid = 0.5 * (x0 + x1);
        const segLen = Math.hypot(x1 - x0, z1 - z0) + 0.07;
        const yaw = Math.atan2(x1 - x0, z1 - z0);

        const sheer = Math.pow(zMid / 3.7, 2) * 0.32;
        const plank = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, segLen), mat);
        plank.position.set(xMid, y + sheer, zMid);
        plank.rotation.y = yaw;
        plank.rotation.z = side * (0.26 - rowT * 0.14);
        plank.castShadow = true;
        plank.receiveShadow = true;
        group.add(plank);
      }
    }
  }

  for (let r = 0; r < 8; r++) {
    const t = (r + 1) / 9;
    const zPos = (t - 0.5) * 6.5;
    const halfW = 0.22 + 1.05 * Math.sin(Math.pow(t, 0.8) * Math.PI);
    const ribBottom = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.75, 0.12, 0.12), darkWetWoodMat);
    ribBottom.position.set(0, 0.38, zPos);
    ribBottom.castShadow = true;
    group.add(ribBottom);

    for (const side of [-1, 1]) {
      const ribSide = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.12, 0.11), hullWoodMat);
      ribSide.position.set(side * halfW * 0.92, 0.88, zPos);
      ribSide.rotation.z = -side * 0.24;
      ribSide.castShadow = true;
      group.add(ribSide);
    }
  }

  const transom = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.18, 0.14), hullWoodMat);
  transom.position.set(0, 0.98, -3.55);
  transom.rotation.x = -0.18;
  transom.castShadow = true;
  transom.receiveShadow = true;
  group.add(transom);

  for (const tz of [-1.2, 0.7]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.36), bleachedWoodMat);
    bench.position.set(0, 1.16, tz);
    bench.castShadow = true;
    bench.receiveShadow = true;
    group.add(bench);
  }

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.11, 3.1, 8), bleachedWoodMat);
  mast.position.set(0.05, 1.95, 0.85);
  mast.rotation.set(0.16, 0.0, -0.14);
  mast.castShadow = true;
  group.add(mast);

  const ironRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.032, 8, 16), rustIronMat);
  ironRing.position.set(0, 1.48, 3.55);
  ironRing.rotation.y = Math.PI * 0.5;
  group.add(ironRing);

  return group;
}

// 建造风化旧渔港木桩组与高潮线冲滩浮木
function createPilingsAndDriftwood(scene, texPack, disposables) {
  const group = new THREE.Group();
  group.name = 'PilingsAndDriftwood';

  const pilingMat = new THREE.MeshStandardNodeMaterial({
    color: 0xa08870,
    map: texPack.weatheredWoodAlbedoMap,
    normalMap: texPack.weatheredWoodNormalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.82,
    metalness: 0.02,
    vertexColors: true,
  });
  const beamMat = new THREE.MeshStandardNodeMaterial({
    color: 0xb29d86,
    map: texPack.weatheredWoodAlbedoMap,
    normalMap: texPack.weatheredWoodNormalMap,
    roughness: 0.88,
  });
  const driftMat = new THREE.MeshStandardNodeMaterial({
    color: 0xcab9a4,
    map: texPack.weatheredWoodAlbedoMap,
    normalMap: texPack.weatheredWoodNormalMap,
    roughness: 0.92,
  });
  disposables.push(pilingMat, beamMat, driftMat);

  const pilings = [
    { x: 23.2, z: 8.6, h: 2.75, r: 0.17, tiltX: 0.08, tiltZ: -0.06 },
    { x: 24.8, z: 9.4, h: 2.35, r: 0.16, tiltX: -0.05, tiltZ: 0.11 },
    { x: 23.9, z: 11.2, h: 1.95, r: 0.15, tiltX: 0.12, tiltZ: 0.04 },
    { x: 25.6, z: 12.6, h: 1.65, r: 0.14, tiltX: -0.09, tiltZ: -0.08 },
    { x: 22.1, z: 6.2, h: 2.55, r: 0.16, tiltX: 0.04, tiltZ: -0.10 },
  ];

  for (const p of pilings) {
    const geo = new THREE.CylinderGeometry(p.r * 0.88, p.r * 1.06, p.h, 12, 6);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = (y + p.h * 0.5) / p.h;
      const c = 0.34 + 0.66 * Math.pow(t, 0.72);
      cols[i * 3] = c;
      cols[i * 3 + 1] = c * 0.96;
      cols[i * 3 + 2] = c * 0.90;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    disposables.push(geo);

    const mesh = new THREE.Mesh(geo, pilingMat);
    const gy = getTerrainHeight(p.x, p.z);
    mesh.position.set(p.x, gy + p.h * 0.42, p.z);
    mesh.rotation.set(p.tiltX, 0, p.tiltZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 0.14), beamMat);
  const gyBeam = getTerrainHeight(24.0, 9.0);
  beam.position.set(24.0, gyBeam + 1.55, 9.0);
  beam.rotation.set(0.04, -0.45, -0.09);
  beam.castShadow = true;
  group.add(beam);

  const driftSpots = [
    { x: -7.5, offsetD: -6.2, len: 3.4, r: 0.13, rotY: 0.42 },
    { x: 16.5, offsetD: -8.5, len: 2.6, r: 0.10, rotY: -0.78 },
    { x: 46.0, offsetD: -5.4, len: 3.8, r: 0.14, rotY: 0.25 },
    { x: -40.0, offsetD: -9.8, len: 2.9, r: 0.12, rotY: 1.12 },
  ];
  for (const d of driftSpots) {
    const z = getShorelineZ(d.x) + d.offsetD;
    const y = getTerrainHeight(d.x, z);
    const n = getTerrainNormal(d.x, z);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(d.r * 0.72, d.r, d.len, 10, 4), driftMat);
    log.position.set(d.x, y + d.r * 0.42, z);
    log.rotation.set(Math.PI * 0.5 - n.z * 0.6, d.rotY, n.x * 0.6);
    log.castShadow = true;
    log.receiveShadow = true;
    group.add(log);
  }

  scene.add(group);
  return group;
}

// 潮间带湿润海蚀鹅卵石群（簇拥在砂岩脚下与冲刷湿沙带，极大增强近景实拍真实感！）
function createBeachPebbles(scene, tideUniform, disposables) {
  const geo = new THREE.SphereGeometry(0.18, 10, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, pos.getY(i) * 0.56); // 扁圆鹅卵石轮廓
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.52,
    metalness: 0.04,
  });
  mat.fog = true;
  mat.roughnessNode = Fn(() => {
    const wet = float(1.0).sub(smoothstep(-0.05, 0.55, positionWorld.y.sub(tideUniform)));
    return mix(0.72, 0.14, wet);
  })();
  disposables.push(geo, mat);

  const count = 190;
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.receiveShadow = true;
  inst.castShadow = false;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const rand = seededRandom(5519);

  // 聚焦在砂岩礁石周围、古船周围及高潮线附近自然聚簇
  const anchors = [
    { x: -30.5, z: 3.5, r: 9.0 },
    { x: -24.5, z: 6.2, r: 8.5 },
    { x: -45.0, z: 11.5, r: 10.0 },
    { x: 24.0, z: 9.0, r: 8.5 },
    { x: 55.0, z: 12.5, r: 9.5 },
    { x: -4.0, z: getShorelineZ(-4.0) - 4.0, r: 12.0 },
  ];

  for (let i = 0; i < count; i++) {
    const a = anchors[i % anchors.length];
    const ang = rand() * Math.PI * 2;
    const dist = (0.25 + Math.sqrt(rand()) * 0.95) * a.r;
    const px = a.x + Math.cos(ang) * dist;
    const pz = a.z + Math.sin(ang) * dist * 0.65;
    const py = getTerrainHeight(px, pz);

    const sx = 0.55 + rand() * 1.65;
    const sy = 0.50 + rand() * 1.0;
    const sz = 0.55 + rand() * 1.55;
    dummy.position.set(px, py + 0.025 * sy, pz);
    dummy.rotation.set((rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.35);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);

    // 真实海滩卵石自然色：玄武深灰、砂岩赭红、海磨淡米白交错
    const pick = rand();
    if (pick < 0.38) col.setHSL(0.07, 0.25, 0.28 + rand() * 0.12);
    else if (pick < 0.72) col.setHSL(0.09, 0.14, 0.42 + rand() * 0.16);
    else col.setHSL(0.06, 0.34, 0.34 + rand() * 0.12);
    inst.setColorAt(i, col);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  scene.add(inst);
  return inst;
}

// 柔和优雅的耐盐滨海沙漠灌草丛（TSL 顶点风摆动画，WebGPU / WebGL2 全兼容）
function createDesertDuneGrass(scene, skyUniforms) {
  const bladesPerClump = 14;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const rand = seededRandom(4021);

  for (let b = 0; b < bladesPerClump; b++) {
    const angle = (b / bladesPerClump) * Math.PI * 2.0 + (rand() - 0.5) * 0.42;
    const radialOffset = 0.08 + rand() * 0.28;
    const droop = 0.52 + rand() * 0.58;
    const h = 0.48 + rand() * 0.44;
    const w = 0.055 + rand() * 0.025;
    const cx = Math.cos(angle);
    const cz = Math.sin(angle);
    const px = -cz;
    const pz = cx;

    const baseVert = positions.length / 3;
    const segs = 4;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const curW = w * (1.0 - t * 0.9);
      const out = radialOffset + t * t * droop;
      const bx = cx * out;
      const bz = cz * out;
      const by = (t - 0.22 * t * t * t) * h;

      positions.push(bx - px * curW, by, bz - pz * curW);
      positions.push(bx + px * curW, by, bz + pz * curW);
      normals.push(cx * 0.35, 0.92, cz * 0.35, cx * 0.35, 0.92, cz * 0.35);
      uvs.push(0, t, 1, t);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = baseVert + s * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const windUniform = uniform(1.0);
  const mat = new THREE.MeshStandardNodeMaterial({
    color: 0xc2b074,
    roughness: 0.84,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  mat.fog = true;

  // TSL 顶点微风摇曳
  mat.positionNode = Fn(() => {
    const p = positionLocal.toVar();
    const sway = sin(
      skyUniforms.uTime.mul(float(2.2).add(windUniform.mul(0.9))).add(positionWorld.x.mul(0.25)).add(positionWorld.z.mul(0.2))
    )
      .mul(0.14)
      .mul(windUniform);
    const flex = uv().y.mul(uv().y);
    p.x.addAssign(sway.mul(flex));
    p.z.subAssign(sway.mul(0.55).mul(flex));
    return p;
  })();

  const clusterCenters = [
    { x: -58, d: -22, r: 10 },
    { x: -18, d: -20, r: 9 },
    { x: 14, d: -24, r: 11 },
    { x: 48, d: -21, r: 10 },
    { x: -38, d: -38, r: 12 },
    { x: 32, d: -42, r: 11 },
  ];

  const count = 95;
  const instanced = new THREE.InstancedMesh(geo, mat, count);
  instanced.castShadow = false;
  instanced.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const posRand = seededRandom(8891);
  let placed = 0;

  for (let attempt = 0; attempt < 400 && placed < count; attempt++) {
    const c = clusterCenters[attempt % clusterCenters.length];
    const ang = posRand() * Math.PI * 2;
    const rad = Math.sqrt(posRand()) * c.r;
    const x = c.x + Math.cos(ang) * rad;
    const d = c.d + Math.sin(ang) * rad * 0.65;
    const z = getShorelineZ(x) + d;

    const y = getTerrainHeight(x, z);
    const n = getTerrainNormal(x, z);
    if (n.y < 0.89 || y < 1.05) continue;

    const scale = 0.72 + posRand() * 0.78;
    dummy.position.set(x, y - 0.06, z);
    dummy.rotation.set(0, posRand() * Math.PI * 2, 0);
    dummy.scale.set(scale, scale * (0.78 + posRand() * 0.35), scale);
    dummy.updateMatrix();
    instanced.setMatrixAt(placed, dummy.matrix);

    color.setHSL(0.12 + posRand() * 0.07, 0.28 + posRand() * 0.12, 0.54 + posRand() * 0.14);
    instanced.setColorAt(placed, color);
    placed++;
  }

  instanced.count = placed;
  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  scene.add(instanced);

  return { mesh: instanced, windUniform, dispose: () => { geo.dispose(); mat.dispose(); } };
}

// 盘旋滑翔海鸥群
function createSeabirds(scene) {
  const birdGroup = new THREE.Group();
  birdGroup.name = 'CoastalSeabirds';

  const whiteMat = new THREE.MeshStandardNodeMaterial({ color: 0xf7f8fa, roughness: 0.6 });
  const tipMat = new THREE.MeshStandardNodeMaterial({ color: 0x2a2f36, roughness: 0.7 });

  const birds = [];
  const birdCount = 7;

  for (let i = 0; i < birdCount; i++) {
    const bird = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.68, 6), whiteMat);
    body.rotation.x = Math.PI * 0.5;
    bird.add(body);

    const makeWing = (side) => {
      const pivot = new THREE.Group();
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.025, 0.24), whiteMat);
      inner.position.set(side * 0.34, 0, -0.02);
      const outer = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.15), tipMat);
      outer.position.set(side * 0.82, -0.02, -0.08);
      outer.rotation.y = side * -0.22;
      pivot.add(inner, outer);
      return pivot;
    };

    const leftWing = makeWing(-1);
    const rightWing = makeWing(1);
    bird.add(leftWing, rightWing);
    birdGroup.add(bird);

    birds.push({
      group: bird,
      leftWing,
      rightWing,
      centerX: 8 + (i - 3) * 18,
      centerZ: 14 + (i % 3) * 16,
      radiusX: 28 + i * 7.5,
      radiusZ: 20 + (i % 4) * 8.0,
      baseY: 14.5 + i * 2.2,
      speed: 0.14 + (i % 3) * 0.032,
      phase: i * 1.18,
      flapFreq: 4.8 + (i % 3) * 0.7,
    });
  }

  scene.add(birdGroup);

  function update(time) {
    for (const b of birds) {
      const ang = time * b.speed + b.phase;
      const x = b.centerX + Math.cos(ang) * b.radiusX;
      const z = b.centerZ + Math.sin(ang) * b.radiusZ;
      const y = b.baseY + Math.sin(ang * 2.0 + b.phase) * 1.8;

      const vx = -Math.sin(ang) * b.radiusX * b.speed;
      const vz = Math.cos(ang) * b.radiusZ * b.speed;
      b.group.position.set(x, y, z);
      b.group.rotation.y = Math.atan2(vx, vz);
      b.group.rotation.z = -0.22;

      const glideCycle = Math.sin(time * 0.55 + b.phase * 2.0);
      const flapAmp = glideCycle > -0.15 ? 0.52 : 0.08;
      const flap = Math.sin(time * b.flapFreq + b.phase) * flapAmp + 0.06;
      b.leftWing.rotation.z = -flap;
      b.rightWing.rotation.z = flap;
    }
  }

  return { group: birdGroup, update };
}

// WebGPU 原生 Instanced Sprite 软广告牌大气粒子（沙丘流沙风烟 + 碎浪海盐水雾，彻底规避 WebGPU Points 1px 限制！）
function createAtmosphericBillboards(scene, skyUniforms) {
  const count = 240;
  const basePositions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4); // x: phase, y: speed, z: worldScale, w: type (0=沙尘, 1=海盐水雾)
  const rand = seededRandom(9007);

  for (let i = 0; i < count; i++) {
    const isSpray = i >= 120 ? 1.0 : 0.0;
    let x, z, y;
    if (isSpray < 0.5) {
      x = (rand() - 0.5) * 280;
      const d = -(28.0 + rand() * 140.0);
      z = getShorelineZ(x) + d;
      y = getTerrainHeight(x, z) + 1.0 + rand() * 3.5;
    } else {
      x = (rand() - 0.5) * 250;
      const d = 2.0 + rand() * 44.0;
      z = getShorelineZ(x) + d;
      y = 0.75 + rand() * 2.8;
    }

    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;

    seeds[i * 4] = rand() * 6.283;
    seeds[i * 4 + 1] = 0.65 + rand() * 0.85;
    seeds[i * 4 + 2] = isSpray > 0.5 ? 4.2 + rand() * 5.2 : 5.5 + rand() * 6.8;
    seeds[i * 4 + 3] = isSpray;
  }

  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(basePositions, 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));

  const windUniform = uniform(1.0);
  const mat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
  });
  mat.fog = false;

  const aBasePos = attribute('aBasePos', 'vec3');
  const aSeed = attribute('aSeed', 'vec4');

  const lifeNode = fract(
    skyUniforms.uTime.mul(0.042).mul(aSeed.y).mul(float(0.6).add(windUniform.mul(0.5))).add(aSeed.x.mul(0.159))
  );

  // GPU 驱动每个广告牌粒子的飘移轨迹与尺寸缩放
  mat.positionNode = Fn(() => {
    const p = aBasePos.toVar();
    const drift = lifeNode.sub(0.5).mul(26.0).mul(float(0.55).add(windUniform.mul(0.65)));
    If(aSeed.w.lessThan(0.5), () => {
      p.x.addAssign(drift.mul(0.9));
      p.z.subAssign(drift.mul(0.35));
      p.y.addAssign(sin(lifeNode.mul(6.283).add(aSeed.x)).mul(0.5));
    }).Else(() => {
      p.x.addAssign(drift.mul(0.45));
      p.z.subAssign(drift.mul(0.55));
      p.y.addAssign(lifeNode.mul(2.1));
    });
    return p;
  })();

  mat.scaleNode = aSeed.z.mul(float(0.75).add(lifeNode.mul(0.5)));

  // 柔和径向高斯淡出（零方框边界）
  mat.colorNode = Fn(() => {
    const q = uv().sub(0.5);
    const r2 = dot(q, q);
    const soft = exp(r2.mul(-14.0)).mul(smoothstep(0.25, 0.04, r2));
    const fade = sin(lifeNode.mul(3.14159265));

    const sandDust = mix(vec3(0.88, 0.65, 0.36), skyUniforms.uSunColor, 0.35).mul(float(0.42).add(skyUniforms.uSunIntensity.mul(0.45)));
    const sprayCol = mix(skyUniforms.uSkyHorizonColor, skyUniforms.uSunColor, 0.42).mul(float(0.48).add(skyUniforms.uSunIntensity.mul(0.45)));
    const col = mix(sandDust, sprayCol, aSeed.w).mul(float(1.0).sub(skyUniforms.uNightFactor.mul(0.72)));

    const alpha = soft.mul(fade).mul(mix(0.042, 0.048, aSeed.w)).mul(clamp(windUniform, 0.3, 1.8));
    return vec4(col, alpha);
  })();

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  scene.add(mesh);

  return {
    mesh,
    windUniform,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function createCoastalPropsSystem(scene, skyUniforms, texPack) {
  const disposables = [];
  const tideUniform = uniform(0.0);

  // 1. 沉积岩层理风化砂岩礁石（带实时潮汐湿岩带 + 水下焦散！）
  const rockMat = createSandstoneNodeMaterial(skyUniforms, tideUniform, texPack);
  disposables.push(rockMat);

  const rockGroup = new THREE.Group();
  rockGroup.name = 'CoastalSandstoneRocks';

  COASTAL_OBSTACLES.forEach((obs, idx) => {
    if (!obs.kind.startsWith('rock')) return;
    const baseY = getTerrainHeight(obs.x, obs.z);

    const mainGeo = createSandstoneRockGeometry(obs.radius * 0.8, obs.height, 100 + idx * 31);
    disposables.push(mainGeo);
    const mainRock = new THREE.Mesh(mainGeo, rockMat);
    mainRock.position.set(obs.x, baseY - obs.height * 0.22, obs.z);
    mainRock.rotation.y = idx * 1.37;
    mainRock.castShadow = true;
    mainRock.receiveShadow = true;
    rockGroup.add(mainRock);

    const subCount = obs.kind === 'rock-headland' || obs.kind === 'rock-cluster' ? 2 : 1;
    for (let s = 0; s < subCount; s++) {
      const ang = idx * 2.1 + s * 2.7;
      const dist = obs.radius * (0.58 + s * 0.28);
      const sx = obs.x + Math.cos(ang) * dist;
      const sz = obs.z + Math.sin(ang) * dist;
      const sy = getTerrainHeight(sx, sz);
      const subGeo = createSandstoneRockGeometry(obs.radius * 0.44, obs.height * 0.54, 400 + idx * 17 + s * 7);
      disposables.push(subGeo);
      const subRock = new THREE.Mesh(subGeo, rockMat);
      subRock.position.set(sx, sy - obs.height * 0.14, sz);
      subRock.rotation.y = ang;
      subRock.castShadow = true;
      subRock.receiveShadow = true;
      rockGroup.add(subRock);
    }
  });
  scene.add(rockGroup);

  // 2. 半埋于浅滩的盐蚀风化古木渔船
  const wreckObs = COASTAL_OBSTACLES.find((o) => o.kind === 'wreck');
  if (wreckObs) {
    const wreck = createBeachedWoodenWreck(wreckObs.x, wreckObs.z, texPack, disposables);
    scene.add(wreck);
  }

  // 3. 旧渔港木桩与冲滩浮木
  createPilingsAndDriftwood(scene, texPack, disposables);

  // 4. 潮间带湿润海蚀鹅卵石群
  createBeachPebbles(scene, tideUniform, disposables);

  // 5. 耐盐沙漠灌草
  const grass = createDesertDuneGrass(scene, skyUniforms);

  // 6. 盘旋海鸥
  const birds = createSeabirds(scene);

  // 7. WebGPU 原生广告牌吹沙/海盐水雾粒子
  const particles = createAtmosphericBillboards(scene, skyUniforms);

  return {
    update(time, state) {
      tideUniform.value = state.tideLevel;
      birds.update(time);
      grass.windUniform.value = state.windStrength;
      particles.windUniform.value = state.windStrength;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
      grass.dispose();
      particles.dispose();
    },
  };
}
