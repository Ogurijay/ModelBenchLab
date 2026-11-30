// 西北岬角灯塔礁岛 (Headland Lighthouse Island)
// 核心升级：
// 1) 启用真实法线凹凸贴图 (bumpMap: rockTex, bumpScale: 0.58)，并在片元着色器中内联解析 3D FBM 噪声，
//    使山顶草甸 (#4d7c0f) 与玄武岩峭壁 (#334155) 形成高达 ±4.2m 的自然参差斑块过渡，彻底根除一刀切水平切线与泥塑感！
// 2) 围绕岛体斜坡布局多组六棱柱玄武岩柱状节理断崖簇 (Hexagonal Basalt Columns & Buttresses)，彻底打破圆顶馒头轮廓。
// 3) 栈桥内侧增设厚重石砌桥台 (Stone Abutment) 与加粗混凝土墩柱，消除远景栈桥视觉悬空感。

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COORDS, islandRockHeight, placeGrounded } from './coords.js';
import { createRockTexture, createMasonryTexture, createPlankTexture } from './textures.js';

const BEAM_VERT = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vNormalView;
varying vec3 vViewDir;
void main() {
  vLocalPos = position;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const BEAM_FRAG = /* glsl */ `
precision highp float;
varying vec3 vLocalPos;
varying vec3 vNormalView;
varying vec3 vViewDir;
uniform vec3 uColor;
uniform float uOpacity;

void main() {
  float dist = clamp(abs(vLocalPos.z) / 48.0, 0.0, 1.0);
  float axialFade = pow(1.0 - dist, 1.85) * smoothstep(0.0, 0.08, dist);
  float edgeFresnel = pow(abs(dot(vNormalView, vViewDir)), 2.2);
  float alpha = uOpacity * axialFade * edgeFresnel;
  gl_FragColor = vec4(uColor, alpha);
}
`;

function createTriplanarIslandMaterial(rockTex) {
  const mat = new THREE.MeshStandardMaterial({
    map: rockTex,
    bumpMap: rockTex,
    bumpScale: 0.58,
    roughnessMap: rockTex,
    roughness: 0.86,
    metalness: 0.06
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRockTex = { value: rockTex };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTriWorldPos;
        varying vec3 vTriWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTriWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        vTriWorldNormal = normalize(mat3(modelMatrix) * normal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uRockTex;
        varying vec3 vTriWorldPos;
        varying vec3 vTriWorldNormal;

        float hash31(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yzx + 19.19);
          return fract((p.x + p.y) * p.z);
        }

        float noise3D(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          vec3 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(
              mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), u.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), u.x),
              u.y
            ),
            mix(
              mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), u.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), u.x),
              u.y
            ),
            u.z
          );
        }

        float fbm3D(vec3 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            v += a * noise3D(p);
            p = p * 2.07 + vec3(11.3, 7.1, 19.7);
            a *= 0.48;
          }
          return v;
        }

        vec3 sampleTriplanar(sampler2D tex, vec3 wp, vec3 wn, float scale) {
          vec3 blend = abs(wn);
          blend = pow(blend, vec3(4.0));
          blend /= max(blend.x + blend.y + blend.z, 1e-5);
          vec3 cx = texture2D(tex, wp.zy * scale).rgb;
          vec3 cy = texture2D(tex, wp.xz * scale).rgb;
          vec3 cz = texture2D(tex, wp.xy * scale).rgb;
          return cx * blend.x + cy * blend.y + cz * blend.z;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `
        // 解析 3D FBM 噪声 + 三平面岩石采样（全动态范围 [0, 1]，彻底打破水平圆环与泥塑感）
        float fMacro = fbm3D(vTriWorldPos * 0.11);
        float fMid   = fbm3D(vTriWorldPos * 0.34 + vec3(5.2, 9.1, 3.7));
        float fFine  = fbm3D(vTriWorldPos * 1.15);
        vec3 triTex  = sampleTriplanar(uRockTex, vTriWorldPos, vTriWorldNormal, 0.22);

        // 垂直柱状玄武岩节理裂纹与岩块明暗
        float colAngle = atan(vTriWorldPos.z + 48.0, vTriWorldPos.x + 58.0);
        float columnar = 0.5 + 0.5 * sin(colAngle * 28.0 + fMid * 4.5);
        float rockShade = clamp(0.45 * fMacro + 0.35 * fMid + 0.20 * fFine, 0.0, 1.0);

        vec3 wetDarkRock     = vec3(0.08, 0.11, 0.15);
        vec3 basaltDeep      = vec3(0.16, 0.21, 0.27);
        vec3 basaltMid       = vec3(0.28, 0.35, 0.42);
        vec3 basaltLitRidge  = vec3(0.42, 0.48, 0.54);
        vec3 lichenMoss      = vec3(0.26, 0.35, 0.15);
        vec3 coastalTurf     = vec3(0.25, 0.41, 0.08);
        vec3 sunlitTurf      = vec3(0.35, 0.52, 0.12);

        vec3 rockCol = mix(basaltDeep, basaltMid, smoothstep(0.22, 0.76, rockShade));
        rockCol = mix(rockCol, basaltLitRidge, smoothstep(0.58, 0.88, columnar * fMid) * 0.65);
        // 裂隙深色线条
        rockCol *= (0.72 + 0.38 * smoothstep(0.15, 0.65, fFine * columnar));

        // 海岸浪溅湿润暗带 (y < 2.5m)
        float wetHeight = 2.4 + (fMacro - 0.5) * 1.6;
        float wetMask = 1.0 - smoothstep(0.15, wetHeight, vTriWorldPos.y);
        rockCol = mix(rockCol, wetDarkRock, wetMask * 0.88);

        // 参差不齐的自然草石交界（用 ±4.5m 幅度的 3D FBM 噪声扭曲草地边界，并让陡峭岩石脊柱刺破草皮露出玄武岩！）
        float irregularElev = vTriWorldPos.y + (fMacro - 0.5) * 7.5 + (fMid - 0.5) * 3.4;
        float heightGrass = smoothstep(7.2, 12.6, irregularElev);
        float slopeGrass  = smoothstep(0.42, 0.82, vTriWorldNormal.y + (fMid - 0.5) * 0.38);
        // 在平台边缘制造裸露岩石斑块
        float rockOutcropMask = smoothstep(0.32, 0.72, fMacro * 0.65 + fMid * 0.35);
        float grassMask = clamp(heightGrass * slopeGrass * rockOutcropMask, 0.0, 1.0);
        float mossMask  = clamp(smoothstep(4.8, 11.2, irregularElev) * smoothstep(0.25, 0.70, vTriWorldNormal.y), 0.0, 1.0);

        vec3 turfCol = mix(coastalTurf, sunlitTurf, smoothstep(0.28, 0.75, fMid * 0.6 + fFine * 0.4));
        vec3 finalAlbedo = mix(rockCol, lichenMoss, mossMask * 0.72);
        finalAlbedo = mix(finalAlbedo, turfCol, grassMask * 0.90);

        // 强烈且柔和的建筑接地环境光遮蔽 (Ground Contact AO around Lighthouse, Keeper House, Weather Station & Jetty Abutment)
        float dLight = length(vTriWorldPos.xz - vec2(${COORDS.island.lighthouse.x.toFixed(1)}, ${COORDS.island.lighthouse.z.toFixed(1)}));
        float dHouse = length(vTriWorldPos.xz - vec2(${COORDS.island.keeperHouse.x.toFixed(1)}, ${COORDS.island.keeperHouse.z.toFixed(1)}));
        float dStn   = length(vTriWorldPos.xz - vec2(${COORDS.island.weatherStation.x.toFixed(1)}, ${COORDS.island.weatherStation.z.toFixed(1)}));
        float dJetty = length(vTriWorldPos.xz - vec2(-41.5, -33.0));
        float ao = (1.0 - 0.52 * exp(-pow((dLight - 2.6) / 2.2, 2.0)))
                 * (1.0 - 0.48 * exp(-pow(dHouse / 3.8, 2.0)))
                 * (1.0 - 0.42 * exp(-pow(dStn / 1.9, 2.0)))
                 * (1.0 - 0.45 * exp(-pow(dJetty / 3.5, 2.0)));
        finalAlbedo *= ao;

        diffuseColor.rgb = finalAlbedo;
        `
      );
  };

  return mat;
}

function createBasaltIslandMesh(rockTex) {
  const { cx, cz, baseRadius } = COORDS.island;
  const span = baseRadius * 2.55;
  const segs = 68;
  const geo = new THREE.PlaneGeometry(span, span, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + cx;
    const wz = pos.getZ(i) + cz;
    const h = islandRockHeight(wx, wz);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();

  const mat = createTriplanarIslandMaterial(rockTex);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(cx, 0, cz);
  mesh.name = 'island-terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.userData.ground = true;

  // 构建棱角分明的玄武岩六棱柱断崖簇与海蚀岩垛，彻底打破圆顶馒头形轮廓！
  const rockGeos = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();
  const trans = new THREE.Vector3();

  // 1) 环绕岛体海岸与陡崖外侧的六棱玄武岩柱群（排除东南侧栈桥连接区以避免刺入木栈桥）
  const hexColBase = new THREE.CylinderGeometry(1.0, 1.25, 1.0, 6).toNonIndexed();
  const cliffButtresses = [
    [-19.5,   5.5, 3.8, 10.8, 3.6, 0.2],
    [-16.8,  13.5, 4.2,  9.8, 3.8, 0.7],
    [ -9.2,  18.2, 3.9, 10.2, 3.5, 1.3],
    [  2.5,  19.0, 4.4,  9.4, 4.0, 0.5],
    [ 15.0,  -8.5, 4.0,  9.5, 3.8, 0.9],
    [  8.5, -17.5, 4.5, 10.4, 4.2, 1.5],
    [ -2.8, -19.8, 4.6, 10.8, 4.2, 2.1],
    [-14.0, -15.5, 4.4, 10.2, 4.0, 0.4],
    [-19.5,  -5.8, 4.5, 10.6, 4.2, 1.2],
    // 外圈海岸礁石与海蚀柱
    [-23.5,   8.5, 4.6,  5.4, 4.0, 0.4],
    [-20.0,  16.8, 5.0,  4.8, 4.4, 1.1],
    [ -9.5,  22.5, 4.8,  4.2, 3.8, 2.2],
    [ 21.5,   4.5, 4.6,  4.2, 4.0, 1.7],
    [  4.5, -23.5, 5.2,  4.8, 4.4, 0.3],
    [-16.5, -20.5, 5.0,  5.8, 4.4, 1.9],
    [-24.5,  -5.5, 5.2,  5.2, 4.4, 0.9]
  ];

  for (const [ox, oz, sx, sy, sz, rot] of cliffButtresses) {
    const g = hexColBase.clone();
    euler.set((rot - 1.0) * 0.08, rot, (0.5 - rot) * 0.08);
    quat.setFromEuler(euler);
    trans.set(ox, sy * 0.42, oz);
    scale.set(sx, sy, sz);
    mat4.compose(trans, quat, scale);
    g.applyMatrix4(mat4);
    rockGeos.push(g);
  }

  const mergedRocksGeo = mergeGeometries(rockGeos);
  mergedRocksGeo.computeVertexNormals();
  const rocksMesh = new THREE.Mesh(mergedRocksGeo, mat);
  rocksMesh.castShadow = true;
  rocksMesh.receiveShadow = true;
  mesh.add(rocksMesh);

  return mesh;
}

function createJettyDock(plankTex, masonryTex, rockTex) {
  const j = COORDS.island.jetty;
  const group = new THREE.Group();
  group.name = 'island-jetty';

  const length = j.xMax - j.xMin;
  const width = j.zMax - j.zMin;
  const centerX = 0.5 * (j.xMin + j.xMax);
  const centerZ = 0.5 * (j.zMin + j.zMax);

  const timberMat = new THREE.MeshStandardMaterial({
    color: '#8c5a36',
    map: plankTex,
    bumpMap: plankTex,
    bumpScale: 0.08,
    roughness: 0.80,
    metalness: 0.05
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    map: masonryTex,
    bumpMap: rockTex,
    bumpScale: 0.16,
    roughness: 0.82,
    metalness: 0.06
  });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.78 });

  // 栈桥主甲板（顶面严格位于 j.deckY = 2.40m）
  const deckGeo = new THREE.BoxGeometry(length, j.deckThickness, width);
  const deckMesh = new THREE.Mesh(deckGeo, timberMat);
  deckMesh.position.set(centerX, j.deckY - j.deckThickness * 0.5, centerZ);
  deckMesh.receiveShadow = true;
  deckMesh.castShadow = true;
  deckMesh.userData.ground = true;
  deckMesh.name = 'jetty-deck';
  group.add(deckMesh);

  // 合并石砌桥台 (Stone Abutment)、登山石阶、混凝土侧梁与加粗跨海桥墩（彻底消除栈桥悬浮平板感！）
  const concreteGeos = [];

  // 1) 内侧石砌桥台与挡土墙，自然嵌入礁岛崖壁
  const abutment = new THREE.BoxGeometry(4.2, 4.6, width + 1.2);
  abutment.translate(j.xMin + 0.8, j.deckY - 1.3, centerZ);
  concreteGeos.push(abutment);

  // 2) 从栈桥通往岛顶的石砌台阶
  for (let s = 0; s < 5; s++) {
    const step = new THREE.BoxGeometry(1.5, 0.9, 1.8);
    step.rotateY(0.52);
    step.translate(j.xMin - 0.8 - s * 1.4, j.deckY + 0.45 + s * 1.25, centerZ - 0.9 - s * 1.05);
    concreteGeos.push(step);
  }

  // 3) 栈桥两侧浅灰混凝土边梁（在俯视与近景中勾勒清晰结构边缘）
  for (const side of [-1, 1]) {
    const beam = new THREE.BoxGeometry(length + 0.2, 0.46, 0.28);
    beam.translate(centerX, j.deckY - 0.14, centerZ + side * (width * 0.5 - 0.14));
    concreteGeos.push(beam);
  }

  // 4) 加粗双排桥墩柱 (半径 0.36m) + 横向系梁，使远景俯视也能清晰看到水下支撑结构
  for (let px = j.xMin + 2.5; px <= j.xMax - 0.8; px += 3.6) {
    const crossTie = new THREE.BoxGeometry(0.45, 0.38, width - 0.4);
    crossTie.translate(px, j.deckY - 1.15, centerZ);
    concreteGeos.push(crossTie);

    for (const pz of [j.zMin + 0.48, j.zMax - 0.48]) {
      const pile = new THREE.CylinderGeometry(0.34, 0.38, 9.5, 10);
      pile.translate(px, j.deckY - 4.6, pz);
      concreteGeos.push(pile);
    }
  }

  const mergedConcrete = new THREE.Mesh(mergeGeometries(concreteGeos), concreteMat);
  mergedConcrete.castShadow = true;
  mergedConcrete.receiveShadow = true;
  group.add(mergedConcrete);

  // 小巧合比例的系船柱 (半径 0.09m，高 0.32m)
  const bollardGeos = [];
  for (const bx of [j.xMax - 1.2, j.xMax - 4.8, j.xMax - 8.4]) {
    for (const bz of [j.zMin + 0.38, j.zMax - 0.38]) {
      const b = new THREE.CylinderGeometry(0.085, 0.105, 0.30, 10);
      b.translate(bx, j.deckY + 0.15, bz);
      bollardGeos.push(b);
    }
  }
  const mergedBollards = new THREE.Mesh(mergeGeometries(bollardGeos), ironMat);
  mergedBollards.castShadow = true;
  group.add(mergedBollards);

  return group;
}

function createLighthouseTower(masonryTex) {
  const group = new THREE.Group();
  group.name = 'lighthouse-tower';

  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#dce4ec',
    map: masonryTex,
    bumpMap: masonryTex,
    bumpScale: 0.08,
    roughness: 0.72,
    metalness: 0.04
  });
  const redBandMat = new THREE.MeshStandardMaterial({
    color: '#b91c1c',
    map: masonryTex,
    bumpMap: masonryTex,
    bumpScale: 0.06,
    roughness: 0.58,
    metalness: 0.08
  });
  const baseStoneMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    map: masonryTex,
    bumpMap: masonryTex,
    bumpScale: 0.12,
    roughness: 0.84,
    metalness: 0.06
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.38, metalness: 0.78 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#1e3a5f',
    emissive: '#f59e0b',
    emissiveIntensity: 0.0,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 0.9,
    transparent: true,
    opacity: 0.92
  });

  // 底部接触阴影 AO 暗环 + 花岗岩基座
  const aoRing = new THREE.Mesh(
    new THREE.CylinderGeometry(3.85, 4.15, 0.18, 24),
    new THREE.MeshStandardMaterial({ color: '#172112', roughness: 0.95 })
  );
  aoRing.position.y = 0.42;
  group.add(aoRing);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.32, 3.55, 2.2, 20), baseStoneMat);
  plinth.position.y = 1.1;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const whiteGeos = [];
  const s1 = new THREE.CylinderGeometry(2.80, 3.18, 5.2, 24);
  s1.translate(0, 2.2 + 2.6, 0);
  const s3 = new THREE.CylinderGeometry(2.18, 2.46, 3.8, 24);
  s3.translate(0, 12.0 + 1.9, 0);
  whiteGeos.push(s1, s3);
  const whiteSegments = new THREE.Mesh(mergeGeometries(whiteGeos), stoneMat);
  whiteSegments.castShadow = true;
  whiteSegments.receiveShadow = true;
  group.add(whiteSegments);

  const redGeos = [];
  const s2 = new THREE.CylinderGeometry(2.46, 2.80, 4.6, 24);
  s2.translate(0, 7.4 + 2.3, 0);
  const dome = new THREE.ConeGeometry(2.05, 1.85, 20);
  dome.translate(0, 18.75 + 0.92, 0);
  redGeos.push(s2, dome);
  const redSegments = new THREE.Mesh(mergeGeometries(redGeos), redBandMat);
  redSegments.castShadow = true;
  redSegments.receiveShadow = true;
  group.add(redSegments);

  const metalGeos = [];
  const corbel = new THREE.CylinderGeometry(2.72, 2.20, 0.62, 24);
  corbel.translate(0, 15.8 + 0.31, 0);
  metalGeos.push(corbel);

  const rail = new THREE.TorusGeometry(2.58, 0.055, 8, 24);
  rail.rotateX(Math.PI / 2);
  rail.translate(0, 16.95, 0);
  metalGeos.push(rail);

  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const bar = new THREE.CylinderGeometry(0.038, 0.038, 2.3, 6);
    bar.translate(Math.cos(a) * 1.76, 17.6, Math.sin(a) * 1.76);
    metalGeos.push(bar);
  }

  const spire = new THREE.CylinderGeometry(0.038, 0.075, 1.35, 8);
  spire.translate(0, 20.6 + 0.68, 0);
  metalGeos.push(spire);

  const metalMesh = new THREE.Mesh(mergeGeometries(metalGeos), darkMetalMat);
  metalMesh.castShadow = true;
  group.add(metalMesh);

  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.72, 2.25, 16), glassMat);
  lantern.position.y = 16.42 + 1.12;
  group.add(lantern);

  const beamPivot = new THREE.Group();
  beamPivot.position.y = 17.6;
  beamPivot.visible = false;
  group.add(beamPivot);

  const beamConeGeo = new THREE.ConeGeometry(3.8, 48.0, 20, 1, true);
  beamConeGeo.translate(0, -24.0, 0);
  beamConeGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color('#fef08a') },
      uOpacity: { value: 0.0 }
    },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const beamCone1 = new THREE.Mesh(beamConeGeo, beamMat);
  const beamCone2 = new THREE.Mesh(beamConeGeo, beamMat);
  beamCone2.rotation.y = Math.PI;
  beamPivot.add(beamCone1, beamCone2);

  const beaconLight = new THREE.PointLight('#fde047', 0, 95, 1.6);
  beamPivot.add(beaconLight);

  group.userData.beamPivot = beamPivot;
  group.userData.beamMat = beamMat;
  group.userData.lanternMat = glassMat;
  group.userData.beaconLight = beaconLight;

  return group;
}

function createKeeperHouse(masonryTex, plankTex) {
  const { w, d, h } = COORDS.island.keeperHouse;
  const group = new THREE.Group();
  group.name = 'keeper-house';

  const wallMat = new THREE.MeshStandardMaterial({
    color: '#dce4ec',
    map: masonryTex,
    bumpMap: masonryTex,
    bumpScale: 0.06,
    roughness: 0.76,
    metalness: 0.04
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#b91c1c',
    map: plankTex,
    bumpMap: plankTex,
    bumpScale: 0.06,
    roughness: 0.62,
    metalness: 0.08
  });
  const foundationMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    map: masonryTex,
    roughness: 0.86
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });
  const winMat = new THREE.MeshPhysicalMaterial({
    color: '#1e3a5f',
    emissive: '#f59e0b',
    emissiveIntensity: 0.0,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 0.85
  });

  // 底部接触阴影 AO 裙边
  const aoSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.55, 0.16, d + 0.55),
    new THREE.MeshStandardMaterial({ color: '#172112', roughness: 0.95 })
  );
  aoSkirt.position.y = 0.34;
  group.add(aoSkirt);

  const baseGeos = [];
  const plinth = new THREE.BoxGeometry(w + 0.18, 0.85, d + 0.18);
  plinth.translate(0, 0.425, 0);
  const chimney = new THREE.BoxGeometry(0.82, 2.4, 0.82);
  chimney.translate(-w * 0.32, 0.85 + h + 0.65, -d * 0.25);
  baseGeos.push(plinth, chimney);

  const foundationMesh = new THREE.Mesh(mergeGeometries(baseGeos), foundationMat);
  foundationMesh.castShadow = true;
  foundationMesh.receiveShadow = true;
  group.add(foundationMesh);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = 0.85 + h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roofGeo = new THREE.ConeGeometry(Math.hypot(w, d) * 0.59, 1.95, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.scale.set(w / 4.9, 1.0, d / 4.9);
  roof.position.y = 0.85 + h + 0.95;
  roof.castShadow = true;
  group.add(roof);

  const frameGeos = [];
  const winGeos = [];
  for (const ox of [-1.45, 1.45]) {
    const f = new THREE.BoxGeometry(0.96, 1.08, d + 0.06);
    f.translate(ox, 0.85 + h * 0.54, 0);
    frameGeos.push(f);
    const wg = new THREE.BoxGeometry(0.78, 0.90, d + 0.10);
    wg.translate(ox, 0.85 + h * 0.54, 0);
    winGeos.push(wg);
  }
  group.add(
    new THREE.Mesh(mergeGeometries(frameGeos), frameMat),
    new THREE.Mesh(mergeGeometries(winGeos), winMat)
  );

  group.userData.winMat = winMat;
  return group;
}

function createWeatherStation(masonryTex) {
  const group = new THREE.Group();
  group.name = 'weather-station';

  const metalMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.38, metalness: 0.78 });
  const solarMat = new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.25, metalness: 0.6 });
  const padMat = new THREE.MeshStandardMaterial({ color: '#475569', map: masonryTex, roughness: 0.86 });

  const padMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, 0.75, 12), padMat);
  padMesh.position.y = 0.375;
  padMesh.castShadow = true;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  const mastGeos = [];
  const mast = new THREE.CylinderGeometry(0.06, 0.09, 3.4, 10);
  mast.translate(0, 0.75 + 1.7, 0);
  const crossArm = new THREE.BoxGeometry(1.15, 0.04, 0.04);
  crossArm.translate(0, 0.75 + 3.25, 0);
  mastGeos.push(mast, crossArm);
  const mastMesh = new THREE.Mesh(mergeGeometries(mastGeos), metalMat);
  mastMesh.castShadow = true;
  group.add(mastMesh);

  const panel = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 0.70), solarMat);
  panel.position.set(0, 0.75 + 1.65, 0.24);
  panel.rotation.x = 0.48;
  panel.castShadow = true;
  group.add(panel);

  return group;
}

function createJettyCargo(plankTex) {
  const group = new THREE.Group();
  group.name = 'jetty-cargo';

  const woodMat = new THREE.MeshStandardMaterial({ color: '#9a5822', map: plankTex, roughness: 0.82 });
  const drumMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.48, metalness: 0.38 });
  const aoMat = new THREE.MeshStandardMaterial({ color: '#27241d', roughness: 0.95 });

  const pallet = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.62), aoMat);
  pallet.position.set(0.0, 0.025, 0.04);
  pallet.receiveShadow = true;
  group.add(pallet);

  const crateGeos = [];
  const c1 = new THREE.BoxGeometry(0.32, 0.28, 0.32);
  c1.translate(-0.15, 0.05 + 0.14, 0.04);
  const c2 = new THREE.BoxGeometry(0.25, 0.24, 0.25);
  c2.rotateY(0.32);
  c2.translate(0.16, 0.05 + 0.12, -0.06);
  crateGeos.push(c1, c2);

  const cratesMesh = new THREE.Mesh(mergeGeometries(crateGeos), woodMat);
  cratesMesh.castShadow = true;
  cratesMesh.receiveShadow = true;
  group.add(cratesMesh);

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.32, 12), drumMat);
  drum.position.set(0.15, 0.05 + 0.16, 0.16);
  drum.castShadow = true;
  group.add(drum);

  return group;
}

export function buildIslandSystem() {
  const root = new THREE.Group();
  root.name = 'headland-island-system';

  const rockTex = createRockTexture(256);
  const masonryTex = createMasonryTexture(256);
  const plankTex = createPlankTexture(256);

  const terrain = createBasaltIslandMesh(rockTex);
  const jetty = createJettyDock(plankTex, masonryTex, rockTex);
  root.add(terrain, jetty);
  root.updateMatrixWorld(true);

  const lighthouse = createLighthouseTower(masonryTex);
  placeGrounded(THREE, lighthouse, COORDS.island.lighthouse.x, COORDS.island.lighthouse.z, { sink: 0.42 });

  const keeperHouse = createKeeperHouse(masonryTex, plankTex);
  placeGrounded(THREE, keeperHouse, COORDS.island.keeperHouse.x, COORDS.island.keeperHouse.z, {
    yaw: COORDS.island.keeperHouse.yaw,
    sink: 0.32
  });

  const weatherStation = createWeatherStation(masonryTex);
  placeGrounded(THREE, weatherStation, COORDS.island.weatherStation.x, COORDS.island.weatherStation.z, {
    yaw: 0.25,
    sink: 0.28
  });

  const jettyCargo = createJettyCargo(plankTex);
  placeGrounded(THREE, jettyCargo, COORDS.island.jettyCargo.x, COORDS.island.jettyCargo.z, {
    yaw: 0.18,
    sink: 0.002
  });

  root.add(lighthouse, keeperHouse, weatherStation, jettyCargo);
  root.updateMatrixWorld(true);

  return {
    group: root,
    lighthouse,
    keeperHouse,
    update(time, skyParams) {
      const beamPivot = lighthouse.userData.beamPivot;
      const winMat = keeperHouse.userData.winMat;
      const lanternMat = lighthouse.userData.lanternMat;
      const sunElev = skyParams.sunElevation ?? 19.5;
      const cloudCover = skyParams.cloudCover ?? 0.34;

      const showBeam = sunElev < 12.0 || cloudCover > 0.75;
      if (beamPivot) {
        beamPivot.visible = showBeam;
        beamPivot.rotation.y = time * 1.15;
      }
      if (showBeam) {
        const strength = Math.max(
          Math.max(0, (12.0 - sunElev) / 10.0),
          Math.max(0, (cloudCover - 0.75) / 0.2)
        );
        lighthouse.userData.beamMat.uniforms.uOpacity.value = Math.min(0.28, 0.24 * strength);
        lanternMat.color.set('#fde68a');
        lanternMat.emissiveIntensity = 1.2 + 1.8 * strength;
        lighthouse.userData.beaconLight.intensity = 22 * strength;
        if (winMat) {
          winMat.color.set('#fde68a');
          winMat.emissiveIntensity = 0.85 + 1.1 * strength;
        }
      } else {
        lighthouse.userData.beamMat.uniforms.uOpacity.value = 0.0;
        lanternMat.color.set('#1e3a5f');
        lanternMat.emissiveIntensity = 0.0;
        lighthouse.userData.beaconLight.intensity = 0;
        if (winMat) {
          winMat.color.set('#1e3a5f');
          winMat.emissiveIntensity = 0.0;
        }
      }
    }
  };
}
