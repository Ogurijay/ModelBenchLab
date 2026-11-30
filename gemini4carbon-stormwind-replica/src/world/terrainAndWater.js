import * as THREE from 'three';
import { CANAL_SEGMENTS, CANAL_BRIDGES, FACE_EAST } from './cityPlan.js';

// 暴风城地形、下沉式环城运河、11 座石拱桥、高台阶梯与自定义 GLSL 动态水体系统

export function createWaterMaterial(isOcean = false) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.75, 0.5).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d0) },
      uSkyTop: { value: new THREE.Color(0x3a7bd5) },
      uSkyHorizon: { value: new THREE.Color(0xcbdff5) },
      uDeepColor: { value: new THREE.Color(isOcean ? 0x0b2c4d : 0x103b54) },
      uShallowColor: { value: new THREE.Color(isOcean ? 0x1b6387 : 0x227585) },
      uNightFactor: { value: 0.0 },
      uWaveScale: { value: isOcean ? 0.16 : 0.42 },
      uWaveAmp: { value: isOcean ? 0.24 : 0.045 },
      uFogColor: { value: new THREE.Color(0xc8dcf0) },
      uFogDensity: { value: 0.0014 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWaveScale;
      uniform float uWaveAmp;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      float waveHeight(vec2 p, float t) {
        float w1 = sin(p.x * uWaveScale + t * 1.65 + p.y * uWaveScale * 0.45);
        float w2 = cos(p.y * uWaveScale * 1.3 - t * 1.25 - p.x * uWaveScale * 0.35);
        float w3 = sin((p.x + p.y) * uWaveScale * 1.9 + t * 2.3) * 0.5;
        return (w1 + w2 + w3) * uWaveAmp;
      }

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += waveHeight(wp.xz, uTime);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform float uNightFactor;
      uniform float uWaveScale;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vec2 p = vWorldPos.xz;
        float s = uWaveScale * 2.2;
        float nx = cos(p.x * s + uTime * 1.8) * 0.09 + cos((p.x + p.y) * s * 1.7 + uTime * 2.4) * 0.06;
        float nz = sin(p.y * s * 1.3 - uTime * 1.5) * 0.09 + cos((p.x - p.y) * s * 1.5 - uTime * 2.1) * 0.06;
        vec3 N = normalize(vec3(-nx, 1.0, -nz));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        fresnel = clamp(0.08 + fresnel * 0.86, 0.0, 1.0);

        vec3 R = reflect(-V, N);
        vec3 reflSky = mix(uSkyHorizon, uSkyTop, clamp(R.y * 0.8 + 0.2, 0.0, 1.0));

        float crest = smoothstep(-0.08, 0.12, nx + nz);
        vec3 waterBody = mix(uDeepColor, uShallowColor, crest * 0.65 + 0.2);
        waterBody *= mix(1.0, 0.34, uNightFactor);

        vec3 col = mix(waterBody, reflSky, fresnel * 0.72);

        // 太阳/月光高光波光粼粼
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 140.0);
        float glint = pow(max(dot(N, H), 0.0), 24.0) * 0.16;
        col += uSunColor * (spec * 1.35 + glint) * mix(1.0, 0.45, uNightFactor);

        // 岸边微弱泡沫纹理
        float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float foamMask = (1.0 - smoothstep(0.0, 0.06, edge)) * (0.45 + 0.55 * sin(p.x * 1.8 + p.y * 1.8 + uTime * 2.5));
        col = mix(col, vec3(0.86, 0.92, 0.96) * mix(1.0, 0.38, uNightFactor), clamp(foamMask * 0.45, 0.0, 0.5));

        // 指数平方雾效融合
        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.93);
      }
    `,
    transparent: true,
    depthWrite: true,
  });
}

// 构建台阶组（视觉石阶 + 物理平滑斜坡承载面）
export function buildStoneStairway(batcher, physics, {
  cx, cz, width, length, yBottom, yTop, rotY = 0, steps = 10, color = 0xd8d5cd, cheekWalls = true,
}) {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const toWorld = (lx, ly, lz) => [
    cx + lx * cos + lz * sin,
    ly,
    cz - lx * sin + lz * cos,
  ];

  const rise = (yTop - yBottom) / steps;
  const run = length / steps;

  for (let i = 0; i < steps; i++) {
    const stepTop = yBottom + (i + 1) * rise;
    const stepH = stepTop - yBottom + 0.2;
    const lz = -length * 0.5 + (i + 0.5) * run;
    const [wx, wy, wz] = toWorld(0, yBottom + stepH * 0.5 - 0.1, lz);
    batcher.addBox('ashlar', wx, wy, wz, width, stepH, run + 0.06, rotY, color);
  }

  physics.addRampSurface(cx, cz, width + 0.1, length + 0.3, rotY, yBottom, yTop);

  if (cheekWalls) {
    for (const side of [-1, 1]) {
      const lx = side * (width * 0.5 + 0.28);
      const midH = (yBottom + yTop) * 0.5 + 0.45;
      const wallH = (yTop - yBottom) + 0.95;
      const [wx, wy, wz] = toWorld(lx, (yBottom + midH) * 0.5, 0);
      batcher.addBox('ashlar', wx, (yBottom + yTop) * 0.5 + 0.25, wz, 0.52, wallH * 0.65, length + 0.4, rotY, 0xcfcac0);
      physics.addBoxCollider(wx, (yBottom + yTop) * 0.5 + 0.35, wz, 0.54, wallH * 0.7, length + 0.4, rotY);
    }
  }
}

// 构建单座暴风城石拱桥（抛物线拱面 + 真实桥下通水券拱 + 两侧石护栏 + 四角夜间路灯）
function buildCanalArchBridge(batcher, physics, br, lightAnchors) {
  const { cx, cz, width, span, rotY = 0, archRise = 1.08 } = br;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const toWorld = (lx, ly, lz) => [
    cx + lx * cos + lz * sin,
    ly,
    cz - lx * sin + lz * cos,
  ];

  const slices = 9;
  const segLen = span / slices;
  const yEnds = 0.05;

  for (let i = 0; i < slices; i++) {
    const u0 = -1 + (2 * i) / slices;
    const u1 = -1 + (2 * (i + 1)) / slices;
    const um = (u0 + u1) * 0.5;
    const lz = um * (span * 0.5);
    const deckY = yEnds + archRise * (1 - um * um);
    const [wx, , wz] = toWorld(0, 0, lz);

    // 桥面铺装石板
    batcher.addBox('cobble', wx, deckY - 0.18, wz, width, 0.38, segLen + 0.14, rotY, 0xbdb8ad);

    // 两侧桥券拱肋与石栏杆
    for (const side of [-1, 1]) {
      const railX = side * (width * 0.5 - 0.26);
      const [rx, , rz] = toWorld(railX, 0, lz);
      batcher.addBox('ashlar', rx, deckY + 0.46, rz, 0.48, 0.92, segLen + 0.1, rotY, 0xd8d4cb);

      // 桥墩侧翼下垂拱石（中部最高露空通水，两端落地生根）
      const archBottom = -2.2 + 2.15 * Math.max(0, 1 - um * um * 1.25);
      const spandrelH = Math.max(0.35, (deckY - 0.25) - archBottom);
      batcher.addBox('ashlar', rx, archBottom + spandrelH * 0.5, rz, 0.55, spandrelH, segLen + 0.08, rotY, 0xc7c3ba);
    }
  }

  // 注册抛物线拱桥承载面与两侧连续石护栏碰撞体
  physics.addArchBridgeSurface(cx, cz, width - 0.5, span + 0.6, rotY, yEnds, archRise);
  for (const side of [-1, 1]) {
    const [rx, , rz] = toWorld(side * (width * 0.5 - 0.25), 0, 0);
    physics.addBoxCollider(rx, yEnds + archRise * 0.5 + 0.55, rz, 0.5, 1.8, span, rotY);
  }

  // 桥头四角雕花石柱与暴风城暖光铁艺桥灯
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [px, , pz] = toWorld(sx * (width * 0.5 - 0.24), 0, sz * (span * 0.5 - 0.35));
      batcher.addBox('ashlar', px, 0.72, pz, 0.74, 1.35, 0.74, rotY, 0xe2dfd7);
      batcher.addCylinder('metal', px, 1.85, pz, 0.06, 0.08, 1.0, 0x2b2f38);
      batcher.addBox('nightLamp', px, 2.48, pz, 0.32, 0.42, 0.32, rotY, 0xffca68);
      batcher.addCone('metal', px, 2.82, pz, 0.28, 0.28, 0x2b2f38, { fourSided: true, rotY });
    }
  }

  // 桥中心柔和路灯光源锚点
  lightAnchors.push({
    x: cx,
    y: yEnds + archRise + 2.8,
    z: cz,
    color: 0xffba5c,
    dayIntensity: 0.0,
    nightIntensity: 5.2,
    distance: 22,
    flicker: false,
    indoor: false,
  });
}

const CANAL_DOCK_STAIRS = [
  { cx: -38.6, cz: 64, width: 3.6, length: 4.2, yBottom: -1.8, yTop: 0.05, rotY: FACE_EAST },
  { cx: 38.6, cz: 64, width: 3.6, length: 4.2, yBottom: -1.8, yTop: 0.05, rotY: -FACE_EAST },
  { cx: -16, cz: 41.4, width: 3.6, length: 4.2, yBottom: -1.8, yTop: 0.05, rotY: 0 },
  { cx: 16, cz: 41.4, width: 3.6, length: 4.2, yBottom: -1.8, yTop: 0.05, rotY: 0 },
];

// 检查某点是否位于任意运河桥头或亲水阶梯豁口内（用于在运河岸边护栏留出通行开口）
function isBridgeGapAt(wx, wz) {
  for (const br of CANAL_BRIDGES) {
    const dx = Math.abs(wx - br.cx);
    const dz = Math.abs(wz - br.cz);
    const halfX = br.rotY === FACE_EAST ? br.span * 0.5 + 1.2 : br.width * 0.5 + 0.8;
    const halfZ = br.rotY === FACE_EAST ? br.width * 0.5 + 0.8 : br.span * 0.5 + 1.2;
    if (dx <= halfX && dz <= halfZ) return true;
  }
  for (const st of CANAL_DOCK_STAIRS) {
    if (Math.abs(wx - st.cx) <= 3.2 && Math.abs(wz - st.cz) <= 3.2) return true;
  }
  return false;
}

// 沿着一条运河岸线布置石驳岸与分段低矮护栏（自动跳过桥头和交叉水域）
function buildCanalEdgeBank(batcher, physics, axis, fixedCoord, fromC, toC) {
  const step = 6.0;
  for (let c = fromC; c < toC - 0.1; c += step) {
    const cEnd = Math.min(toC, c + step);
    const mid = (c + cEnd) * 0.5;
    const len = cEnd - c;
    const wx = axis === 'x' ? mid : fixedCoord;
    const wz = axis === 'x' ? fixedCoord : mid;

    // 跳过十字运河交汇口
    if (axis === 'x' && ((mid > -56.2 && mid < -39.8) || (mid > 39.8 && mid < 56.2))) continue;
    if (axis === 'z' && ((mid > 23.8 && mid < 40.2) || (mid > -96.2 && mid < -79.8))) continue;

    // 水下至岸顶的花岗岩条石驳岸墙
    const sxBank = axis === 'x' ? len : 0.85;
    const szBank = axis === 'x' ? 0.85 : len;
    batcher.addBox('ashlar', wx, -1.6, wz, sxBank, 3.3, szBank, 0, 0xbab6ad);

    // 若不在桥头开口处，加装岸边防坠矮石栏（高 0.58m，既美观又可在运河亲水阶梯处上下）
    if (!isBridgeGapAt(wx, wz)) {
      const sxCurb = axis === 'x' ? len - 0.1 : 0.46;
      const szCurb = axis === 'x' ? 0.46 : len - 0.1;
      batcher.addBox('ashlar', wx, 0.32, wz, sxCurb, 0.62, szCurb, 0, 0xd4d0c7);
      physics.addBoxCollider(wx, 0.42, wz, sxCurb, 0.82, szCurb, 0);
    }
  }
}

export function buildTerrainAndWater(batcher, physics, scene, lightAnchors) {
  const waterGroup = new THREE.Group();
  const canalWaterMat = createWaterMaterial(false);
  const oceanWaterMat = createWaterMaterial(true);
  const waterMeshes = [];

  // ── 1. 九大城内街区石板地面铺装（避开运河水道，彻底杜绝 Z-Fighting）──
  const xBands = [
    { x0: -141, x1: -56, tag: 'west' },
    { x0: -40, x1: 40, tag: 'center' },
    { x0: 56, x1: 141, tag: 'east' },
  ];
  const zBands = [
    { z0: -181, z1: -96, tag: 'north' },
    { z0: -80, z1: 24, tag: 'mid' },
    { z0: 40, z1: 141, tag: 'south' },
  ];

  for (const xb of xBands) {
    for (const zb of zBands) {
      const cx = (xb.x0 + xb.x1) * 0.5;
      const cz = (zb.z0 + zb.z1) * 0.5;
      const sw = xb.x1 - xb.x0;
      const sd = zb.z1 - zb.z0;

      let groundCol = 0xbab5aa;
      if (xb.tag === 'west' && zb.tag === 'south') groundCol = 0xb8b0c2; // 法师区淡紫石板
      else if (xb.tag === 'east' && zb.tag === 'south') groundCol = 0xb5a896; // 旧城区暖褐石板
      else if (xb.tag === 'east' && zb.tag === 'north') groundCol = 0x99938b; // 矮人区深色玄武石板
      else if (xb.tag === 'west' && zb.tag !== 'south') groundCol = 0xb2b8ac; // 花园区青灰石板

      batcher.addBox('cobble', cx, -0.35, cz, sw, 0.7, sd, 0, groundCol, { skipBottom: true });
      physics.addFlatSurface(cx, 0.0, cz, sw + 0.4, sd + 0.4, 0, -0.7);
    }
  }

  // 城墙内沿与外沿连接环带（封闭运河尽头与城墙根部）
  const perimeterStrips = [
    { cx: 0, cz: 139.5, sx: 288, sz: 15, col: 0xbcb7ac },
    { cx: 0, cz: -176.5, sx: 288, sz: 9, col: 0xa8a39a },
    { cx: -137, cz: -20, sx: 8, sz: 326, col: 0xb5b1a8 },
    { cx: 137, cz: -20, sx: 8, sz: 326, col: 0xb5b1a8 },
  ];
  for (const st of perimeterStrips) {
    batcher.addBox('cobble', st.cx, -0.34, st.cz, st.sx, 0.68, st.sz, 0, st.col, { skipBottom: true });
    physics.addFlatSurface(st.cx, 0.0, st.cz, st.sx, st.sz, 0, -0.68);
  }

  // ── 2. 城外南侧：艾尔文森林绿茵草地与皇家石板大道 ──
  batcher.addBox('foliage', 0, -0.45, 236, 420, 0.9, 86, 0, 0x4d7d3a, { skipBottom: true });
  physics.addFlatSurface(0, 0.0, 236, 420, 86, 0, -0.9);
  // 艾尔文通往英雄谷的皇家花岗岩大道
  batcher.addBox('cobble', 0, -0.14, 232, 22, 0.34, 78, 0, 0xcac5ba, { skipBottom: true });
  physics.addFlatSurface(0, 0.03, 232, 22, 78, 0, -0.3);

  // 护城河北岸城墙根草坡
  batcher.addBox('foliage', -88, -0.4, 144.5, 140, 0.8, 6, 0, 0x527f3d, { skipBottom: true });
  batcher.addBox('foliage', 88, -0.4, 144.5, 140, 0.8, 6, 0, 0x527f3d, { skipBottom: true });

  // ── 3. 圣光大教堂高台（y = 3.2m 汉白玉大理石广场 + 三向登台石阶）──
  batcher.addBox('marble', 0, 1.5, -28, 76, 3.4, 98, 0, 0xedeae2, { skipBottom: true });
  physics.addSolidPlatform(0, -0.1, 3.2, -28, 76, 98, 0, false);

  // 大教堂高台四周挡土护墙（留出南/西/东三座大石阶豁口）
  // 南侧左右挡墙
  batcher.addBox('ashlar', -23.5, 2.0, 20.6, 29, 4.1, 0.9, 0, 0xdedad0);
  physics.addBoxCollider(-23.5, 2.0, 20.6, 29, 4.1, 0.9, 0);
  batcher.addBox('ashlar', 23.5, 2.0, 20.6, 29, 4.1, 0.9, 0, 0xdedad0);
  physics.addBoxCollider(23.5, 2.0, 20.6, 29, 4.1, 0.9, 0);
  // 北侧整排护栏
  batcher.addBox('ashlar', 0, 2.0, -76.6, 76, 4.1, 0.9, 0, 0xdedad0);
  physics.addBoxCollider(0, 2.0, -76.6, 76, 4.1, 0.9, 0);
  // 西侧两段护栏（跳过 z = -40 御道阶梯）
  batcher.addBox('ashlar', -37.6, 2.0, -10.5, 0.9, 4.1, 47, 0, 0xdedad0);
  physics.addBoxCollider(-37.6, 2.0, -10.5, 0.9, 4.1, 47, 0);
  batcher.addBox('ashlar', -37.6, 2.0, -61.5, 0.9, 4.1, 31, 0, 0xdedad0);
  physics.addBoxCollider(-37.6, 2.0, -61.5, 0.9, 4.1, 31, 0);
  // 东侧两段护栏（跳过 z = -38 御道阶梯）
  batcher.addBox('ashlar', 37.6, 2.0, -9.5, 0.9, 4.1, 49, 0, 0xdedad0);
  physics.addBoxCollider(37.6, 2.0, -9.5, 0.9, 4.1, 49, 0);
  batcher.addBox('ashlar', 37.6, 2.0, -60.5, 0.9, 4.1, 33, 0, 0xdedad0);
  physics.addBoxCollider(37.6, 2.0, -60.5, 0.9, 4.1, 33, 0);

  // 三座登圣光大教堂高台的大石阶
  buildStoneStairway(batcher, physics, {
    cx: 0, cz: 20.2, width: 17.5, length: 6.4, yBottom: 0.0, yTop: 3.2, rotY: Math.PI, steps: 11, color: 0xe8e4dc,
  });
  buildStoneStairway(batcher, physics, {
    cx: -36.8, cz: -40, width: 10.5, length: 6.0, yBottom: 0.0, yTop: 3.2, rotY: FACE_EAST, steps: 11, color: 0xe8e4dc,
  });
  buildStoneStairway(batcher, physics, {
    cx: 36.8, cz: -38, width: 10.5, length: 6.0, yBottom: 0.0, yTop: 3.2, rotY: -FACE_EAST, steps: 11, color: 0xe8e4dc,
  });

  // ── 4. 暴风要塞东部高台（y = 5.0m 皇家卫城基座 + 登城御道阶梯）──
  batcher.addBox('ashlar', 184, 2.1, -38, 82, 5.8, 86, 0, 0xd4d0c7, { skipBottom: true });
  physics.addSolidPlatform(184, -0.5, 5.0, -38, 82, 86, 0, true);
  // 王家广场通向暴风要塞正门的皇家阶梯大道
  buildStoneStairway(batcher, physics, {
    cx: 133.5, cz: -38, width: 15.0, length: 19.5, yBottom: 0.0, yTop: 5.0, rotY: FACE_EAST, steps: 16, color: 0xe2ded5,
  });

  // ── 5. 西侧：暴风城港口多级海岸台地 + 雄狮之眠临海高台 ──
  // 上层港口观景平台 (y = 0.0m)
  batcher.addBox('cobble', -154, -2.5, -52, 28, 5.0, 174, 0, 0xc2bdb2, { skipBottom: true });
  physics.addSolidPlatform(-154, -5.0, 0.0, -52, 28, 174, 0, false);

  // 港口大石阶（从 x=-168 的 y=0m 降至 x=-194 的 y=-4.2m）
  buildStoneStairway(batcher, physics, {
    cx: -181, cz: -40, width: 24.0, length: 26.0, yBottom: -4.2, yTop: 0.0, rotY: FACE_EAST, steps: 16, color: 0xd8d4cb,
  });
  // 海崖南北两侧护坡石壁
  batcher.addBox('ashlar', -181, -2.4, -96, 26, 5.2, 84, 0, 0xb5b1a8, { skipBottom: true });
  physics.addSolidPlatform(-181, -5.2, 0.0, -96, 26, 84, 0, true);
  batcher.addBox('ashlar', -181, -2.4, 8, 26, 5.2, 68, 0, 0xb5b1a8, { skipBottom: true });
  physics.addSolidPlatform(-181, -5.2, 0.0, 8, 26, 68, 0, true);

  // 下层港口宽阔花岗岩码头面 (y = -4.2m)
  batcher.addBox('cobble', -211, -5.4, -45, 34, 2.4, 152, 0, 0xb2aea4, { skipBottom: true });
  physics.addFlatSurface(-211, -4.2, -45, 34, 152, 0, -6.6);

  // 两座伸入大海的深水战舰栈桥码头 (z = -72 与 z = -12)
  for (const pierZ of [-72, -12]) {
    batcher.addBox('ashlar', -246, -5.0, pierZ, 40, 2.0, 12.5, 0, 0xc4c0b6);
    batcher.addBox('wood', -246, -3.96, pierZ, 39, 0.16, 11.6, 0, 0x785233);
    physics.addFlatSurface(-246, -3.88, pierZ, 40, 12.5, 0, -6.0);
  }

  // 雄狮之眠临海纪念高台 (x ∈ [-194, -142], z ∈ [40, 102], y = 2.0m)
  batcher.addBox('marble', -168, -1.8, 71, 52, 7.6, 62, 0, 0xeae6dd, { skipBottom: true });
  physics.addSolidPlatform(-168, -5.6, 2.0, 71, 52, 62, 0, true);
  buildStoneStairway(batcher, physics, {
    cx: -139, cz: 64, width: 11.0, length: 9.0, yBottom: 0.0, yTop: 2.0, rotY: -FACE_EAST, steps: 8, color: 0xe6e2d8,
  });

  // ── 6. 下沉式环城运河河床、驳岸、水面 Mesh 与落水逃生亲水石阶 ──
  for (const seg of CANAL_SEGMENTS) {
    const sw = seg.maxX - seg.minX;
    const sd = seg.maxZ - seg.minZ;
    const cx = (seg.minX + seg.maxX) * 0.5;
    const cz = (seg.minZ + seg.maxZ) * 0.5;

    // 石砌河床底面
    batcher.addBox('ashlar', cx, seg.bedY - 0.25, cz, sw + 1.2, 0.5, sd + 1.2, 0, 0x596266, { skipBottom: true });
    physics.addWaterZone(seg.minX, seg.maxX, seg.minZ, seg.maxZ, seg.waterY, seg.bedY);

    // 运河动态水面网格（高细分支持顶点涟漪）
    const segsX = Math.max(8, Math.round(sw / 3.5));
    const segsZ = Math.max(8, Math.round(sd / 3.5));
    const wGeo = new THREE.PlaneGeometry(sw, sd, segsX, segsZ);
    wGeo.rotateX(-Math.PI * 0.5);
    const wMesh = new THREE.Mesh(wGeo, canalWaterMat);
    wMesh.position.set(cx, seg.waterY, cz);
    waterGroup.add(wMesh);
    waterMeshes.push(wGeo);
  }

  // 运河岸线驳岸与防坠石栏
  buildCanalEdgeBank(batcher, physics, 'z', -56.2, -172, 132);
  buildCanalEdgeBank(batcher, physics, 'z', -39.8, -172, 132);
  buildCanalEdgeBank(batcher, physics, 'z', 39.8, -172, 132);
  buildCanalEdgeBank(batcher, physics, 'z', 56.2, -172, 132);
  buildCanalEdgeBank(batcher, physics, 'x', 23.8, -134, 134);
  buildCanalEdgeBank(batcher, physics, 'x', 40.2, -134, 134);
  buildCanalEdgeBank(batcher, physics, 'x', -96.2, -134, 134);
  buildCanalEdgeBank(batcher, physics, 'x', -79.8, -134, 134);

  // 西部无垠大海（暴风城港口外海动态波浪海面）
  {
    const oceanGeo = new THREE.PlaneGeometry(260, 480, 72, 96);
    oceanGeo.rotateX(-Math.PI * 0.5);
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanWaterMat);
    oceanMesh.position.set(-310, -5.35, -10);
    waterGroup.add(oceanMesh);
    waterMeshes.push(oceanGeo);
    physics.addWaterZone(-340, -195, -230, 230, -5.35, -9.5);
  }

  // ── 7. 11 座城内石拱桥与 4 处亲水码头登岸阶梯 ──
  for (const br of CANAL_BRIDGES) {
    buildCanalArchBridge(batcher, physics, br, lightAnchors);
  }
  for (const st of CANAL_DOCK_STAIRS) {
    buildStoneStairway(batcher, physics, { ...st, steps: 6, color: 0xc9c5bc, cheekWalls: false });
  }

  // ── 8. 暴风城外围群山天际线（北境铁炉山脉与东侧赤脊山岩壁，营造王都依山傍海的壮阔气势）──
  const mountainPeaks = [
    { x: -120, z: -218, r: 46, h: 68, col: 0x7c8087 },
    { x: -45, z: -224, r: 54, h: 84, col: 0x747982 },
    { x: 35, z: -222, r: 52, h: 78, col: 0x6f747d },
    { x: 118, z: -216, r: 50, h: 86, col: 0x6a6e77 },
    { x: 192, z: -155, r: 48, h: 76, col: 0x737780 },
    { x: 236, z: -85, r: 46, h: 88, col: 0x777b84 },
    { x: 242, z: 5, r: 44, h: 72, col: 0x7a7e86 },
    { x: 205, z: 95, r: 48, h: 64, col: 0x788078 },
    { x: 195, z: 185, r: 45, h: 52, col: 0x6c7d66 },
    { x: -205, z: 185, r: 42, h: 46, col: 0x6c7d66 },
  ];
  for (const mp of mountainPeaks) {
    batcher.addCone('rock', mp.x, mp.h * 0.45 - 3, mp.z, mp.r, mp.h, mp.col, { rotY: 0.35 });
    batcher.addCone('rock', mp.x - mp.r * 0.38, mp.h * 0.32 - 3, mp.z + 10, mp.r * 0.68, mp.h * 0.72, mp.col, { rotY: 1.1 });
    batcher.addCone('rock', mp.x + mp.r * 0.36, mp.h * 0.30 - 3, mp.z - 8, mp.r * 0.64, mp.h * 0.68, mp.col, { rotY: 2.0 });
    // 雪顶高光冠
    if (mp.h >= 75) {
      batcher.addCone('marble', mp.x, mp.h * 0.78 - 3, mp.z, mp.r * 0.35, mp.h * 0.32, 0xf2f5fa, { rotY: 0.35 });
    }
  }

  scene.add(waterGroup);

  return {
    waterGroup,
    canalWaterMat,
    oceanWaterMat,
    dispose() {
      scene.remove(waterGroup);
      for (const g of waterMeshes) g.dispose();
      canalWaterMat.dispose();
      oceanWaterMat.dispose();
    },
  };
}
