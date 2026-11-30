import * as THREE from 'three';
import {
  ELEV,
  BRIDGES,
  HERO_BRIDGE,
} from './coords.js';

export function createWaterShaderMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.75, 0.48).normalize() },
      uSunColor: { value: new THREE.Color(0xfff4d6) },
      uSkyColor: { value: new THREE.Color(0x6fb1f0) },
      uDeepColor: { value: new THREE.Color(0x0d3b66) },
      uShallowColor: { value: new THREE.Color(0x1d7096) },
      uNightFactor: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Subtle procedural wave displacement
        float w1 = sin(wp.x * 0.22 + uTime * 1.6) * cos(wp.z * 0.18 + uTime * 1.3) * 0.06;
        float w2 = sin((wp.x - wp.z) * 0.45 - uTime * 2.2) * 0.03;
        wp.y += w1 + w2;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform float uNightFactor;

      varying vec3 vWorldPos;
      varying vec2 vUv;

      float waveNoise(vec2 p) {
        float n = sin(p.x * 1.3 + uTime * 1.8) * cos(p.y * 1.1 - uTime * 1.4);
        n += 0.5 * sin(p.x * 2.7 - p.y * 2.1 + uTime * 2.6);
        n += 0.25 * cos(p.x * 5.3 + p.y * 4.7 - uTime * 3.2);
        return n / 1.75;
      }

      void main() {
        vec2 p = vWorldPos.xz * 0.35;
        float eps = 0.18;
        float h0 = waveNoise(p);
        float hx = waveNoise(p + vec2(eps, 0.0));
        float hz = waveNoise(p + vec2(0.0, eps));
        vec3 normal = normalize(vec3((h0 - hx) * 0.55, 1.0, (h0 - hz) * 0.55));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float NoV = max(dot(normal, viewDir), 0.0);
        float fresnel = pow(1.0 - NoV, 3.6);

        // Mix canal/harbor depth tint
        float canalMask = smoothstep(-170.0, -135.0, vWorldPos.x);
        vec3 waterBase = mix(uDeepColor, uShallowColor, canalMask * 0.65 + 0.2 * (h0 * 0.5 + 0.5));
        waterBase *= mix(1.0, 0.28, uNightFactor);

        vec3 skyRefl = mix(uSkyColor, vec3(0.05, 0.09, 0.18), uNightFactor);
        vec3 col = mix(waterBase, skyRefl, clamp(fresnel * 0.72 + 0.12, 0.0, 0.85));

        // Sun / Moon specular path
        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(normal, halfVec), 0.0), 96.0);
        col += uSunColor * spec * mix(1.15, 0.35, uNightFactor);

        // Subtle ripple crest highlights
        float foam = smoothstep(0.58, 0.82, h0) * 0.16 * (1.0 - uNightFactor * 0.6);
        col += vec3(0.85, 0.94, 1.0) * foam;

        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
  });
}

export function buildTerrain(batcher, collision, scene, lightRegistry) {
  // 1. District Island Foundations (Cobblestone top at y=0, Granite Quay walls down to y=-3.2)
  const islands = [
    // Trade District Island
    { id: 'isl_trade', xMin: -38, xMax: 48, zMin: 22, zMax: 114, mat: 'cobbleStreet' },
    // Mage Quarter Island
    { id: 'isl_mage', xMin: -136, xMax: -52, zMin: 22, zMax: 114, mat: 'cobbleStreet' },
    // Old Town Island
    { id: 'isl_old', xMin: 62, xMax: 142, zMin: 22, zMax: 114, mat: 'cobbleStreet' },
    // Cathedral Square Main Island
    { id: 'isl_cath', xMin: -136, xMax: 48, zMin: -132, zMax: 8, mat: 'cobbleStreet' },
    // Dwarven District Island
    { id: 'isl_dwarf', xMin: 62, xMax: 142, zMin: -122, zMax: 8, mat: 'dwarfStone' },
  ];

  for (const isl of islands) {
    const w = isl.xMax - isl.xMin;
    const d = isl.zMax - isl.zMin;
    const cx = (isl.xMin + isl.xMax) * 0.5;
    const cz = (isl.zMin + isl.zMax) * 0.5;
    const h = 3.2; // from y = -3.2 up to y = 0.0

    batcher.addBox(isl.mat, cx, -h, cz, w, h, d, {
      collide: false,
      walkable: true,
      tag: isl.id,
    });

    // Quay granite trim border around each island (low 0.24m curb so player can step over freely)
    batcher.addBox('darkStone', cx, -0.35, isl.zMin + 0.35, w, 0.6, 0.7, { walkable: true });
    batcher.addBox('darkStone', cx, -0.35, isl.zMax - 0.35, w, 0.6, 0.7, { walkable: true });
    batcher.addBox('darkStone', isl.xMin + 0.35, -0.35, cz, 0.7, 0.6, d, { walkable: true });
    batcher.addBox('darkStone', isl.xMax - 0.35, -0.35, cz, 0.7, 0.6, d, { walkable: true });
  }

  // 2. Central Trade Plaza Decorative Octagonal Paving
  batcher.addCylinder('plazaStone', 0, -0.08, 65, 22, 22, 0.14, 16, {
    walkable: true,
    tag: 'trade_plaza',
  });

  // 3. Cathedral Raised Plaza (x in [-64, 12], z in [-118, -20], top at y = 1.6m)
  const cathPlazaW = 76;
  const cathPlazaD = 94;
  const cathPlazaX = -26;
  const cathPlazaZ = -71;
  batcher.addBox('plazaStone', cathPlazaX, 0, cathPlazaZ, cathPlazaW, ELEV.CATHEDRAL_PLAZA, cathPlazaD, {
    collide: true,
    walkable: true,
    tag: 'cathedral_plaza',
  });

  // South Cathedral Plaza Grand Steps (x in [-32, -8], z in [-24, -19.5])
  const southStepCount = 6;
  for (let i = 0; i < southStepCount; i++) {
    const t0 = i / southStepCount;
    const t1 = (i + 1) / southStepCount;
    const stepZ = -19.5 - (t0 + t1) * 0.5 * 4.5;
    const stepH = t1 * ELEV.CATHEDRAL_PLAZA;
    batcher.addBox('ivoryStone', -20, 0, stepZ, 24, stepH, 4.5 / southStepCount + 0.1, {
      walkable: true,
    });
  }
  collision.addRamp({
    x: -20,
    z: -21.75,
    w: 24,
    d: 5.0,
    yStart: ELEV.CATHEDRAL_PLAZA,
    yEnd: 0,
    ry: 0,
    tag: 'cath_plaza_south_ramp',
  });

  // East Cathedral Plaza Steps (x in [12, 16.5], z in [-64, -44])
  for (let i = 0; i < southStepCount; i++) {
    const t0 = i / southStepCount;
    const t1 = (i + 1) / southStepCount;
    const stepX = 16.5 - (t0 + t1) * 0.5 * 4.5;
    const stepH = t1 * ELEV.CATHEDRAL_PLAZA;
    batcher.addBox('ivoryStone', stepX, 0, -54, 4.5 / southStepCount + 0.1, stepH, 20, {
      walkable: true,
    });
  }
  collision.addRamp({
    x: 14.25,
    z: -54,
    w: 20,
    d: 5.0,
    yStart: ELEV.CATHEDRAL_PLAZA,
    yEnd: 0,
    ry: Math.PI / 2,
    tag: 'cath_plaza_east_ramp',
  });

  // 4. Stormwind Keep High Citadel Terrace (x in [52, 146], z in [-195, -122], top at y = 9.6m)
  batcher.addBox('ivoryStone', 99, 0, -158.5, 94, ELEV.KEEP_TERRACE, 73, {
    collide: true,
    walkable: true,
    tag: 'keep_terrace',
  });
  // Keep Terrace Parapet Walls (leaving open entrance for Royal Staircase at x in [88, 104], z = -122)
  batcher.addBox('stoneWall', 69, ELEV.KEEP_TERRACE, -122.5, 34, 1.3, 1.2, { collide: true });
  batcher.addBox('stoneWall', 125, ELEV.KEEP_TERRACE, -122.5, 42, 1.3, 1.2, { collide: true });
  batcher.addBox('stoneWall', 52.6, ELEV.KEEP_TERRACE, -158.5, 1.2, 1.3, 73, { collide: true });
  batcher.addBox('stoneWall', 145.4, ELEV.KEEP_TERRACE, -158.5, 1.2, 1.3, 73, { collide: true });

  // Royal Staircase from North Dwarven Avenue (z = -98, y = 0) up to Keep Terrace (z = -122, y = 9.6)
  const keepSteps = 20;
  const stairLen = 24;
  for (let i = 0; i < keepSteps; i++) {
    const t0 = i / keepSteps;
    const t1 = (i + 1) / keepSteps;
    const sz = -98 - (t0 + t1) * 0.5 * stairLen;
    const sh = t1 * ELEV.KEEP_TERRACE;
    batcher.addBox('ivoryStone', 96, 0, sz, 16, sh, stairLen / keepSteps + 0.15, {
      walkable: true,
      collide: false,
    });
  }
  // Royal Staircase flanking balustrades
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.5) / 8;
      const sz = -98 - t * stairLen;
      const sh = t * ELEV.KEEP_TERRACE + 1.2;
      batcher.addBox('stoneWall', 96 + side * 8.4, 0, sz, 0.9, sh, stairLen / 8 + 0.1, {
        collide: true,
      });
    }
  }
  collision.addRamp({
    x: 96,
    z: -110,
    w: 15.5,
    d: 25.0,
    yStart: ELEV.KEEP_TERRACE,
    yEnd: 0,
    ry: 0,
    tag: 'keep_royal_staircase',
  });

  // 5. Lion's Rest Park Terrace (x in [-132, -88], z in [-85, -22], top at y = 2.4m)
  batcher.addBox('plazaStone', -110, 0, -53.5, 44, ELEV.LIONS_REST, 63, {
    collide: true,
    walkable: true,
    tag: 'lions_rest_terrace',
  });
  // Steps from West Cathedral Ave (x = -84) up to Lion's Rest (x = -88)
  for (let i = 0; i < 5; i++) {
    const t1 = (i + 1) / 5;
    const sx = -84 - (i + 0.5) * 0.8;
    batcher.addBox('ivoryStone', sx, 0, -53, 0.9, t1 * ELEV.LIONS_REST, 14, {
      walkable: true,
    });
  }
  collision.addRamp({
    x: -86,
    z: -53,
    w: 14,
    d: 4.8,
    yStart: ELEV.LIONS_REST,
    yEnd: 0,
    ry: Math.PI / 2,
    tag: 'lions_rest_steps',
  });

  // 6. Stormwind Harbor Descending Avenue, Quay & 3 Deepwater Piers
  // Harbor Grand Ramp (x in [-142, -122], z in [-74, -56], y from 0 to 0.8m)
  batcher.addBox('cobbleStreet', -132, -1.5, -65, 20, 1.9, 18, {
    walkable: true,
  });
  collision.addRamp({
    x: -132,
    z: -65,
    w: 18,
    d: 20,
    yStart: ELEV.HARBOR_DOCK,
    yEnd: 0,
    ry: Math.PI / 2,
    tag: 'harbor_avenue_ramp',
  });

  // Harbor Stone Quay (x in [-170, -142], z in [-138, 4], top at y = 0.8m)
  batcher.addBox('cobbleStreet', -156, -3.2, -67, 28, 3.2 + ELEV.HARBOR_DOCK, 142, {
    walkable: true,
    tag: 'harbor_quay',
  });

  // Three Deepwater Timber & Stone Piers extending West (x in [-226, -170])
  const pierZs = [-96, -65, -34];
  for (const pz of pierZs) {
    // Stone pier pilings
    for (let px = -176; px >= -222; px -= 9) {
      batcher.addCylinder('darkStone', px, -3.5, pz - 4.2, 0.7, 0.85, 4.3, 8, { collide: true });
      batcher.addCylinder('darkStone', px, -3.5, pz + 4.2, 0.7, 0.85, 4.3, 8, { collide: true });
    }
    // Timber deck at y = 0.8m
    batcher.addBox('woodFloor', -198, ELEV.HARBOR_DOCK - 0.35, pz, 56, 0.35, 11, {
      walkable: true,
      tag: `harbor_pier_${pz}`,
    });
    // Mooring bollards
    for (let px = -180; px >= -220; px -= 14) {
      batcher.addCylinder('ironDark', px, ELEV.HARBOR_DOCK, pz - 4.8, 0.28, 0.34, 0.75, 8);
      batcher.addCylinder('ironDark', px, ELEV.HARBOR_DOCK, pz + 4.8, 0.28, 0.34, 0.75, 8);
    }
  }

  // Water-rescue steps at Harbor Quay & Canal Quays so a player in water can always climb out
  collision.addRamp({
    x: -170,
    z: -50,
    w: 6,
    d: 5,
    yStart: ELEV.WATER,
    yEnd: ELEV.HARBOR_DOCK,
    ry: Math.PI / 2,
    tag: 'harbor_water_stairs',
  });
  collision.addRamp({
    x: 8,
    z: 22,
    w: 6,
    d: 4,
    yStart: ELEV.WATER,
    yEnd: ELEV.STREET,
    ry: 0,
    tag: 'canal_water_stairs',
  });

  // 7. Eight Stone Arch Canal Bridges
  for (const br of BRIDGES) {
    const isZ = br.axis === 'z';
    const ry = isZ ? 0 : Math.PI / 2;
    const totalLen = br.span + 5.0; // includes approach ramps on both banks

    // Main arched bridge deck slab (walkable)
    batcher.addBox(
      'plazaStone',
      br.x,
      br.deckY - 0.45,
      br.z,
      isZ ? br.width : totalLen,
      0.45,
      isZ ? totalLen : br.width,
      { walkable: true, tag: br.id }
    );

    // Approach step wedges on both ends
    for (const endSign of [-1, 1]) {
      const offset = endSign * (br.span * 0.5 + 1.2);
      const ex = isZ ? br.x : br.x + offset;
      const ez = isZ ? br.z + offset : br.z;
      batcher.addBox(
        'plazaStone',
        ex,
        0,
        ez,
        isZ ? br.width : 3.2,
        br.deckY * 0.65,
        isZ ? 3.2 : br.width,
        { walkable: true }
      );

      // Register smooth walkable ramp for each half of the bridge
      const halfSpan = totalLen * 0.5;
      const rx = isZ ? br.x : br.x + endSign * (halfSpan * 0.5);
      const rz = isZ ? br.z + endSign * (halfSpan * 0.5) : br.z;
      collision.addRamp({
        x: rx,
        z: rz,
        w: br.width,
        d: halfSpan,
        yStart: endSign < 0 ? 0.0 : br.deckY,
        yEnd: endSign < 0 ? br.deckY : 0.0,
        ry,
        tag: `${br.id}_ramp_${endSign}`,
      });
    }

    // Bridge side stone parapets (collide: true so player doesn't accidentally walk off the side)
    for (const side of [-1, 1]) {
      const sideOffset = side * (br.width * 0.5 - 0.3);
      const px = isZ ? br.x + sideOffset : br.x;
      const pz = isZ ? br.z : br.z + sideOffset;
      batcher.addBox(
        'ivoryStone',
        px,
        0,
        pz,
        isZ ? 0.55 : br.span,
        br.deckY + 1.05,
        isZ ? br.span : 0.55,
        { collide: true, tag: `${br.id}_parapet` }
      );

      // Bridge corner piers & iron lanterns
      for (const endSign of [-1, 1]) {
        const endOffset = endSign * (br.span * 0.5);
        const lx = isZ ? px : px + endOffset;
        const lz = isZ ? pz + endOffset : pz;
        batcher.addBox('ivoryStone', lx, 0, lz, 0.95, br.deckY + 1.45, 0.95, { collide: true });
        batcher.addBox('lanternGlow', lx, br.deckY + 1.5, lz, 0.38, 0.48, 0.38);
        if (lightRegistry) {
          lightRegistry.push({
            x: lx,
            y: br.deckY + 2.0,
            z: lz,
            color: 0xffaa44,
            intensity: 8,
            distance: 18,
            type: 'street',
          });
        }
      }
    }
  }

  // 8. Valley of Heroes Approach Road, Moat Banks, Grand Bridge & Flanking Cliffs
  // South Gate Plaza (z in [114, 132]) & South Valley Road (z in [168, 215])
  batcher.addBox('cobbleStreet', 0, -2.5, 123, 38, 2.5, 18, { walkable: true });
  batcher.addBox('cobbleStreet', 0, -2.5, 192, 26, 2.5, 48, { walkable: true });
  batcher.addBox('grassValley', -52, -2.5, 123, 68, 2.45, 18, { walkable: true });
  batcher.addBox('grassValley', 52, -2.5, 123, 68, 2.45, 18, { walkable: true });
  batcher.addBox('grassValley', -50, -2.5, 192, 74, 2.45, 48, { walkable: true });
  batcher.addBox('grassValley', 50, -2.5, 192, 74, 2.45, 48, { walkable: true });

  // Valley of Heroes Grand Multi-Arch Bridge (x = 0, z in [126, 174], width = 16m)
  const hbSpan = HERO_BRIDGE.zMax - HERO_BRIDGE.zMin;
  const hbCenterZ = (HERO_BRIDGE.zMin + HERO_BRIDGE.zMax) * 0.5;
  batcher.addBox('plazaStone', 0, -0.4, hbCenterZ, HERO_BRIDGE.width, 0.4 + HERO_BRIDGE.deckY, hbSpan, {
    walkable: true,
    tag: 'hero_bridge_deck',
  });
  // Bridge arches / piers in the moat water
  for (const pierZ of [136, 150, 164]) {
    batcher.addBox('darkStone', 0, -3.5, pierZ, HERO_BRIDGE.width + 1.6, 3.6, 3.4);
  }
  // Smooth walkable ramps on North and South halves of Hero Bridge
  collision.addRamp({
    x: 0,
    z: 138,
    w: HERO_BRIDGE.width,
    d: 24,
    yStart: 0.0,
    yEnd: HERO_BRIDGE.deckY,
    ry: 0,
    tag: 'hero_bridge_ramp_n',
  });
  collision.addRamp({
    x: 0,
    z: 162,
    w: HERO_BRIDGE.width,
    d: 24,
    yStart: HERO_BRIDGE.deckY,
    yEnd: 0.0,
    ry: 0,
    tag: 'hero_bridge_ramp_s',
  });

  // Hero Bridge Side Balustrades
  for (const side of [-1, 1]) {
    batcher.addBox(
      'ivoryStone',
      side * (HERO_BRIDGE.width * 0.5 - 0.45),
      0,
      hbCenterZ,
      0.85,
      HERO_BRIDGE.deckY + 1.15,
      hbSpan,
      { collide: true, tag: 'hero_bridge_parapet' }
    );
  }

  // Valley Flanking Granite Cliffs & Green Foothills
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const cz = 128 + i * 15;
      const cx = side * (46 + (i % 2) * 8);
      const cw = 28 + (i % 3) * 6;
      const ch = 12 + (i % 3) * 5;
      batcher.addBox('cliffRock', cx, -2, cz, cw, ch, 18, { collide: true });
      batcher.addBox('grassValley', cx, ch - 2, cz, cw * 0.9, 1.4, 16);
    }
  }

  // 9. Canal Bed & Animated Water Surface Mesh
  batcher.addBox('darkStone', -35, ELEV.CANAL_BED - 0.5, 0, 420, 0.5, 420);

  let waterMesh = null;
  let waterMat = null;
  if (scene) {
    waterMat = createWaterShaderMaterial();
    const waterGeo = new THREE.PlaneGeometry(420, 420, 72, 72);
    waterGeo.rotateX(-Math.PI / 2);
    waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(-35, ELEV.WATER, 10);
    waterMesh.receiveShadow = true;
    scene.add(waterMesh);
  }

  return { waterMesh, waterMat };
}
