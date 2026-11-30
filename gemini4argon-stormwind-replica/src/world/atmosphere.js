import * as THREE from 'three';
import { ELEV, mulberry32 } from './coords.js';

export function createSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.75, 0.48).normalize() },
      uZenithColor: { value: new THREE.Color(0x2563eb) },
      uHorizonColor: { value: new THREE.Color(0x93c5fd) },
      uSunColor: { value: new THREE.Color(0xfffbeb) },
      uNightFactor: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform float uNightFactor;

      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p *= 2.03;
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = clamp(dir.y, 0.0, 1.0);

        vec3 col = mix(uHorizonColor, uZenithColor, pow(y, 0.55));

        // Sun disk & Mie corona
        float sunCos = max(dot(dir, uSunDir), 0.0);
        float mie = pow(sunCos, 8.0) * 0.35 + pow(sunCos, 64.0) * 0.65;
        float sunDisk = smoothstep(0.9982, 0.9994, sunCos);
        col += uSunColor * (mie + sunDisk * 2.2) * (1.0 - uNightFactor * 0.75);

        // Moon disk opposite sun at night
        vec3 moonDir = normalize(vec3(-uSunDir.x, abs(uSunDir.y) + 0.35, -uSunDir.z));
        float moonCos = max(dot(dir, moonDir), 0.0);
        float moonDisk = smoothstep(0.9985, 0.9993, moonCos);
        col += vec3(0.82, 0.88, 1.0) * (moonDisk * 1.6 + pow(moonCos, 32.0) * 0.25) * uNightFactor;

        // Procedural drifting clouds
        if (dir.y > 0.04) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.012, uTime * 0.006);
          float c = fbm(cloudUv);
          float cloudAlpha = smoothstep(0.48, 0.76, c) * smoothstep(0.04, 0.22, dir.y);
          vec3 cloudBright = mix(vec3(1.0, 0.98, 0.95), vec3(0.18, 0.24, 0.36), uNightFactor);
          vec3 cloudShadow = mix(uHorizonColor * 0.82, vec3(0.07, 0.1, 0.18), uNightFactor);
          vec3 cloudCol = mix(cloudShadow, cloudBright, smoothstep(0.45, 0.78, c));
          col = mix(col, cloudCol, cloudAlpha * 0.72);
        }

        // Twinkling night stars
        if (uNightFactor > 0.05 && dir.y > 0.08) {
          vec2 starGrid = floor(dir.xz / (dir.y + 0.2) * 190.0);
          float sh = hash(starGrid);
          if (sh > 0.993) {
            float twinkle = 0.6 + 0.4 * sin(uTime * 3.0 + sh * 100.0);
            col += vec3(0.9, 0.95, 1.0) * twinkle * uNightFactor * smoothstep(0.08, 0.3, dir.y);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const geo = new THREE.SphereGeometry(680, 32, 20);
  const mesh = new THREE.Mesh(geo, mat);
  return { skyMesh: mesh, skyMat: mat };
}

export class DynamicLightPool {
  constructor(scene, registry, poolSize = 16) {
    this.registry = registry;
    this.poolSize = poolSize;
    this.lights = [];
    this.assignments = [];
    this.lastReassignTime = -10;

    for (let i = 0; i < poolSize; i++) {
      const pl = new THREE.PointLight(0xffaa44, 0, 18, 1.6);
      pl.castShadow = false;
      scene.add(pl);
      this.lights.push(pl);
      this.assignments.push(null);
    }
  }

  update(time, cameraPos, nightFactor) {
    // Re-evaluate closest priority lights every 0.16s
    if (time - this.lastReassignTime > 0.16) {
      this.lastReassignTime = time;
      const scored = [];
      for (let i = 0; i < this.registry.length; i++) {
        const entry = this.registry[i];
        // Street lamps only need point lights at dusk/night; interior & forge lights are active day & night!
        if (entry.type === 'street' && nightFactor < 0.2) continue;

        const dx = entry.x - cameraPos.x;
        const dy = entry.y - cameraPos.y;
        const dz = entry.z - cameraPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > 75 * 75) continue;

        // Boost priority of interior lights when player is close
        const priorityBoost = entry.type === 'interior' ? 0.45 : entry.type === 'forge' ? 0.6 : 1.0;
        scored.push({ entry, score: distSq * priorityBoost });
      }

      scored.sort((a, b) => a.score - b.score);

      for (let i = 0; i < this.poolSize; i++) {
        const pl = this.lights[i];
        const picked = scored[i]?.entry || null;
        this.assignments[i] = picked;
        if (picked) {
          pl.position.set(picked.x, picked.y, picked.z);
          pl.color.setHex(picked.color);
          pl.distance = picked.distance || 18;
        } else {
          pl.intensity = 0;
        }
      }
    }

    // Apply smooth organic flicker every frame
    let activeCount = 0;
    for (let i = 0; i < this.poolSize; i++) {
      const picked = this.assignments[i];
      if (!picked) continue;
      activeCount++;
      const pl = this.lights[i];
      const phase = i * 1.9 + picked.x * 0.13;
      const flicker =
        picked.type === 'street'
          ? 0.94 + 0.06 * Math.sin(time * 4.5 + phase)
          : 0.85 + 0.15 * (Math.sin(time * 7.2 + phase) * 0.6 + Math.cos(time * 13.1 + phase) * 0.4);
      const dayScale =
        picked.type === 'street'
          ? nightFactor
          : picked.type === 'interior'
          ? 0.85 + 0.35 * nightFactor
          : 1.0;
      pl.intensity = picked.intensity * dayScale * flicker;
    }
    return activeCount;
  }
}

export function buildAtmosphereAndProps(batcher, collision, scene, lightRegistry) {
  // 1. Place Wrought-Iron Streetlamps along main streets & canals
  const streetlampCoords = [
    // Trade District Main Street & Plaza
    [-11, 0, 96], [11, 0, 96], [-11, 0, 78], [11, 0, 78],
    [-11, 0, 52], [11, 0, 52], [-11, 0, 34], [11, 0, 34],
    // Canal Quays
    [-32, 0, 25], [32, 0, 25], [-75, 0, 25], [78, 0, 25],
    [-35, 0, 52], [-35, 0, 82], [45, 0, 52], [45, 0, 82],
    // Mage Quarter
    [-78, 0, 52], [-110, 0, 52], [-78, 0, 78], [-110, 0, 78],
    // Old Town
    [86, 0, 52], [110, 0, 52], [86, 0, 78], [110, 0, 78],
    // Dwarven District
    [86, 0, -28], [116, 0, -28], [86, 0, -62], [116, 0, -62],
    // Cathedral Square & Plaza
    [-42, ELEV.CATHEDRAL_PLAZA, -34], [-6, ELEV.CATHEDRAL_PLAZA, -34],
    [-42, ELEV.CATHEDRAL_PLAZA, -56], [-6, ELEV.CATHEDRAL_PLAZA, -56],
    [18, 0, -34], [18, 0, -68], [-72, 0, -34], [-72, 0, -68],
    // Keep Courtyard
    [84, ELEV.KEEP_TERRACE, -128], [108, ELEV.KEEP_TERRACE, -128],
    [84, ELEV.KEEP_TERRACE, -142], [108, ELEV.KEEP_TERRACE, -142],
    // Harbor Quay
    [-146, ELEV.HARBOR_DOCK, -46], [-146, ELEV.HARBOR_DOCK, -82],
    [-166, ELEV.HARBOR_DOCK, -46], [-166, ELEV.HARBOR_DOCK, -82],
  ];

  for (const [lx, ly, lz] of streetlampCoords) {
    batcher.addCylinder('ironDark', lx, ly, lz, 0.12, 0.18, 3.6, 8, { collide: true });
    batcher.addBox('ironDark', lx, ly + 3.5, lz, 0.55, 0.12, 0.55);
    batcher.addBox('lanternGlow', lx, ly + 3.62, lz, 0.42, 0.55, 0.42);
    batcher.addCone('ironDark', lx, ly + 4.17, lz, 0.38, 0.35, 8);
    if (lightRegistry) {
      lightRegistry.push({
        x: lx,
        y: ly + 4.0,
        z: lz,
        color: 0xffaa44,
        intensity: 11,
        distance: 22,
        type: 'street',
      });
    }
  }

  // 2. Place Elwynn Oak Trees, Mage Quarter Trees & Cathedral/Park Cypress Trees
  const treeCoords = [
    // Valley of Heroes Forest
    [-22, 0, 124, 'oak', 1.2], [22, 0, 124, 'oak', 1.25],
    [-26, 0, 178, 'oak', 1.3], [26, 0, 178, 'oak', 1.2],
    [-38, 0, 188, 'oak', 1.4], [38, 0, 188, 'oak', 1.35],
    [-18, 0, 198, 'oak', 1.15], [18, 0, 198, 'oak', 1.25],
    [-46, 0, 122, 'oak', 1.3], [46, 0, 122, 'oak', 1.3],
    // Trade District Plaza & Canal Greens
    [-16, 0, 65, 'oak', 0.95], [16, 0, 65, 'oak', 0.95],
    [-33, 0, 65, 'oak', 0.9], [34, 0, 65, 'oak', 0.9],
    // Mage Quarter Mystical Trees
    [-78, 0, 65, 'oak', 1.0], [-110, 0, 65, 'oak', 1.0],
    [-94, 0, 48, 'oak', 0.95], [-94, 0, 82, 'oak', 0.95],
    // Cathedral Square Cypress Colonnade
    [-52, ELEV.CATHEDRAL_PLAZA, -32, 'cypress', 1.15],
    [-52, ELEV.CATHEDRAL_PLAZA, -52, 'cypress', 1.2],
    [-52, ELEV.CATHEDRAL_PLAZA, -72, 'cypress', 1.15],
    [4, ELEV.CATHEDRAL_PLAZA, -32, 'cypress', 1.15],
    [4, ELEV.CATHEDRAL_PLAZA, -52, 'cypress', 1.2],
    [4, ELEV.CATHEDRAL_PLAZA, -72, 'cypress', 1.15],
    // Lion's Rest Memorial Park
    [-96, ELEV.LIONS_REST, -32, 'cypress', 1.2],
    [-122, ELEV.LIONS_REST, -32, 'cypress', 1.2],
    [-96, ELEV.LIONS_REST, -74, 'cypress', 1.2],
    [-122, ELEV.LIONS_REST, -74, 'cypress', 1.2],
    [-102, ELEV.LIONS_REST, -53, 'oak', 1.05],
    [-120, ELEV.LIONS_REST, -53, 'oak', 1.05],
  ];

  for (const [tx, ty, tz, kind, scale] of treeCoords) {
    if (kind === 'cypress') {
      batcher.addCylinder('woodBeam', tx, ty, tz, 0.28 * scale, 0.4 * scale, 2.2 * scale, 8, {
        collide: true,
      });
      batcher.addCone('cypressLeaf', tx, ty + 1.8 * scale, tz, 1.5 * scale, 6.5 * scale, 10);
      batcher.addCone('cypressLeaf', tx, ty + 4.8 * scale, tz, 1.1 * scale, 5.2 * scale, 10);
    } else {
      batcher.addCylinder('woodBeam', tx, ty, tz, 0.38 * scale, 0.55 * scale, 3.2 * scale, 8, {
        collide: true,
      });
      batcher.addCylinder('treeLeafGreen', tx, ty + 2.8 * scale, tz, 2.4 * scale, 2.8 * scale, 3.2 * scale, 10);
      batcher.addCylinder('treeLeafGold', tx + 0.6 * scale, ty + 4.4 * scale, tz - 0.4 * scale, 1.7 * scale, 2.2 * scale, 2.5 * scale, 10);
    }
  }

  // 3. Fountain Spray & Forge Smoke Particle System
  let particleSystem = null;
  if (scene) {
    const count = 180;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const kinds = new Uint8Array(count); // 0: Trade Fountain, 1: Great Forge Smoke
    const rand = mulberry32(909);

    for (let i = 0; i < count; i++) {
      const isSmoke = i >= 110;
      kinds[i] = isSmoke ? 1 : 0;
      resetParticle(i, isSmoke, positions, velocities, rand);
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.42,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const points = new THREE.Points(pGeo, pMat);
    scene.add(points);

    particleSystem = {
      points,
      positions,
      velocities,
      kinds,
      rand,
      update(dt) {
        const pos = pGeo.attributes.position.array;
        for (let i = 0; i < count; i++) {
          const i3 = i * 3;
          pos[i3] += velocities[i3] * dt;
          pos[i3 + 1] += velocities[i3 + 1] * dt;
          pos[i3 + 2] += velocities[i3 + 2] * dt;

          if (kinds[i] === 0) {
            // Fountain droplet gravity
            velocities[i3 + 1] -= 9.5 * dt;
            if (pos[i3 + 1] < 0.8) {
              resetParticle(i, false, pos, velocities, rand);
            }
          } else {
            // Rising Great Forge smoke
            if (pos[i3 + 1] > 38) {
              resetParticle(i, true, pos, velocities, rand);
            }
          }
        }
        pGeo.attributes.position.needsUpdate = true;
      },
    };
  }

  return { particleSystem };
}

function resetParticle(i, isSmoke, pos, vel, rand) {
  const i3 = i * 3;
  const angle = rand() * Math.PI * 2;
  if (!isSmoke) {
    // Trade District Lion Fountain at (0, 6.2, 65)
    pos[i3] = Math.cos(angle) * 0.35;
    pos[i3 + 1] = 4.2 + rand() * 2.2;
    pos[i3 + 2] = 65 + Math.sin(angle) * 0.35;
    const speed = 1.6 + rand() * 1.4;
    vel[i3] = Math.cos(angle) * speed;
    vel[i3 + 1] = 3.2 + rand() * 2.5;
    vel[i3 + 2] = Math.sin(angle) * speed;
  } else {
    // Great Forge Smokestack at (102, 25, -45)
    pos[i3] = 102 + (rand() - 0.5) * 2.2;
    pos[i3 + 1] = 24 + rand() * 4.0;
    pos[i3 + 2] = -45 + (rand() - 0.5) * 2.2;
    vel[i3] = 0.6 + (rand() - 0.5) * 0.5;
    vel[i3 + 1] = 2.2 + rand() * 1.6;
    vel[i3 + 2] = (rand() - 0.5) * 0.5;
  }
}

// Compute Sun Direction, Sky Colors & Lighting Parameters for any hour in [0, 24]
export function computeEnvironmentForHour(hour, weather = 'clear') {
  const h = ((hour % 24) + 24) % 24;
  // Solar elevation angle: noon (12:30) is highest, midnight (0:30) is lowest
  const solarPhase = ((h - 6.0) / 12.0) * Math.PI;
  const sinElev = Math.sin(solarPhase);
  const cosElev = Math.cos(solarPhase);

  const sunDir = new THREE.Vector3(
    cosElev * 0.65,
    Math.max(-0.55, sinElev * 0.88),
    0.46
  ).normalize();

  // Night factor: 0 during day, 1 at night, smooth twilight transition around 5:30-7:00 and 17:30-19:30
  const dayFactor = THREE.MathUtils.smoothstep(sinElev, -0.18, 0.25);
  const nightFactor = 1.0 - dayFactor;
  const twilightFactor = Math.max(0, 1.0 - Math.abs(sinElev) * 3.2);

  const zenithDay = new THREE.Color(weather === 'mist' ? 0x64748b : 0x1d4ed8);
  const zenithTwilight = new THREE.Color(0x312e81);
  const zenithNight = new THREE.Color(0x060b19);

  const horizonDay = new THREE.Color(weather === 'mist' ? 0xcbd5e1 : 0x93c5fd);
  const horizonTwilight = new THREE.Color(0xf97316);
  const horizonNight = new THREE.Color(0x0f172a);

  const zenithColor = zenithNight
    .clone()
    .lerp(zenithDay, dayFactor)
    .lerp(zenithTwilight, twilightFactor * 0.65);

  const horizonColor = horizonNight
    .clone()
    .lerp(horizonDay, dayFactor)
    .lerp(horizonTwilight, twilightFactor * 0.82);

  const sunColor = new THREE.Color(0x1e293b)
    .lerp(new THREE.Color(0xfff7ed), dayFactor)
    .lerp(new THREE.Color(0xfb923c), twilightFactor * 0.85);

  const fogDensity = weather === 'mist' ? 0.0042 : 0.0014;

  return {
    hour: h,
    sunDir,
    zenithColor,
    horizonColor,
    sunColor,
    dayFactor,
    nightFactor,
    twilightFactor,
    fogDensity,
    sunIntensity: 0.25 + dayFactor * 2.15,
    hemiIntensity: 0.55 + dayFactor * 0.85,
  };
}
