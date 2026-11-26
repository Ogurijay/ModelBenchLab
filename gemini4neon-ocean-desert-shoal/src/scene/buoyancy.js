// 真实多点浮力与浅滩冲刷搁浅物理系统（WebGPU 兼容 + 同步采样真实 3-Cascade JONSWAP FFT 海面！）
import * as THREE from 'three/webgpu';
import { getShorelineZ, getTerrainHeight } from '../math/terrain.js';

const MAX_FLOATING_BODIES = 24;

function createNavigationBuoyMesh() {
  const group = new THREE.Group();

  const redMat = new THREE.MeshStandardNodeMaterial({ color: 0xc93a2b, roughness: 0.42, metalness: 0.18 });
  const whiteMat = new THREE.MeshStandardNodeMaterial({ color: 0xebe6dc, roughness: 0.5, metalness: 0.1 });
  const darkMetal = new THREE.MeshStandardNodeMaterial({ color: 0x2c343d, roughness: 0.5, metalness: 0.68 });

  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 0.9, 18), redMat);
  hull.position.y = 0.1;
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.96, 0.24, 18), whiteMat);
  band.position.y = 0.34;
  group.add(band);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.85, 6), redMat);
    strut.position.set(Math.cos(a) * 0.42, 1.35, Math.sin(a) * 0.42);
    strut.rotation.z = Math.cos(a) * 0.18;
    strut.rotation.x = -Math.sin(a) * 0.18;
    strut.castShadow = true;
    group.add(strut);
  }

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.16, 12), darkMetal);
  cap.position.y = 2.28;
  group.add(cap);

  const beaconMat = new THREE.MeshStandardNodeMaterial({
    color: 0xff3b2f,
    emissive: new THREE.Color(0xff2a1a),
    emissiveIntensity: 3.2,
    roughness: 0.2,
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), beaconMat);
  beacon.position.y = 2.48;
  group.add(beacon);

  return { mesh: group, beaconMat };
}

function createCrateMesh(texPack) {
  const mat = new THREE.MeshStandardNodeMaterial({
    color: 0xb68d60,
    map: texPack?.weatheredWoodAlbedoMap || null,
    normalMap: texPack?.weatheredWoodNormalMap || null,
    roughness: 0.84,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardNodeMaterial({ color: 0x6b4b2a, roughness: 0.88 });
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.78, 1.05), mat);
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 1.1), trimMat);
  frame.position.y = 0.28;
  group.add(frame);
  const frame2 = frame.clone();
  frame2.position.y = -0.28;
  group.add(frame2);
  return group;
}

function createFloatSphereMesh(colorHex = 0xe87b35) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardNodeMaterial({ color: colorHex, roughness: 0.32, metalness: 0.08 });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), mat);
  sphere.castShadow = true;
  sphere.receiveShadow = true;
  group.add(sphere);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.47, 0.045, 8, 20),
    new THREE.MeshStandardNodeMaterial({ color: 0xdfd9cc, roughness: 0.7 })
  );
  ring.rotation.x = Math.PI * 0.5;
  group.add(ring);
  return group;
}

function createDriftLogMesh(texPack) {
  const mat = new THREE.MeshStandardNodeMaterial({
    color: 0x9b8269,
    map: texPack?.weatheredWoodAlbedoMap || null,
    normalMap: texPack?.weatheredWoodNormalMap || null,
    roughness: 0.9,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.4, 10), mat);
  mesh.rotation.z = Math.PI * 0.5;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

export function createBuoyancySystem(scene, sampleOceanFn, texPack) {
  const bodies = [];
  const upAxis = new THREE.Vector3(0, 1, 0);
  const targetNormal = new THREE.Vector3();
  const targetQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();

  function addBody({ kind, x, z, tethered = false, radius = 0.55, draft = 0.16 }) {
    if (bodies.length >= MAX_FLOATING_BODIES) {
      const idx = bodies.findIndex((b) => !b.tethered);
      if (idx >= 0) {
        const old = bodies.splice(idx, 1)[0];
        scene.remove(old.mesh);
      }
    }

    let mesh;
    let beaconMat = null;
    if (kind === 'nav-buoy') {
      const built = createNavigationBuoyMesh();
      mesh = built.mesh;
      beaconMat = built.beaconMat;
    } else if (kind === 'crate') {
      mesh = createCrateMesh(texPack);
    } else if (kind === 'log') {
      mesh = createDriftLogMesh(texPack);
    } else {
      const palette = [0xe86f32, 0x2ea7a1, 0xebbc3f, 0xd94848];
      mesh = createFloatSphereMesh(palette[bodies.length % palette.length]);
    }

    const initialY = Math.max(getTerrainHeight(x, z) + radius * 0.5, 0.2);
    mesh.position.set(x, initialY, z);
    scene.add(mesh);

    const body = {
      kind,
      mesh,
      beaconMat,
      tethered,
      anchorX: x,
      anchorZ: z,
      x,
      y: initialY,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      radius,
      draft,
      smoothNormal: new THREE.Vector3(0, 1, 0),
    };
    bodies.push(body);
    return body;
  }

  addBody({ kind: 'nav-buoy', x: 18.0, z: 54.0, tethered: true, radius: 0.95, draft: 0.22 });
  addBody({ kind: 'sphere', x: -8.0, z: 26.0, tethered: false, radius: 0.46, draft: 0.1 });
  addBody({ kind: 'sphere', x: 34.0, z: 32.0, tethered: false, radius: 0.46, draft: 0.1 });
  addBody({ kind: 'log', x: -16.0, z: 18.0, tethered: false, radius: 0.22, draft: 0.05 });
  addBody({ kind: 'log', x: 8.5, z: 15.5, tethered: false, radius: 0.22, draft: 0.05 });
  addBody({ kind: 'crate', x: 4.0, z: 38.0, tethered: false, radius: 0.62, draft: 0.18 });

  let dropCounter = 0;
  function dropAt(x, z) {
    const kinds = ['sphere', 'crate', 'log'];
    const kind = kinds[dropCounter++ % kinds.length];
    const radius = kind === 'crate' ? 0.62 : kind === 'log' ? 0.22 : 0.46;
    const draft = kind === 'crate' ? 0.18 : kind === 'log' ? 0.05 : 0.1;
    const b = addBody({ kind, x, z, tethered: false, radius, draft });
    b.y += 2.2;
    b.vy = -1.2;
    return b;
  }

  function dropRandomInShoal() {
    const x = -28 + Math.random() * 68;
    const z = getShorelineZ(x) + 18 + Math.random() * 34;
    return dropAt(x, z);
  }

  function update(dt, time, state) {
    const safeDt = Math.min(dt, 0.05);

    for (const b of bodies) {
      const sample = sampleOceanFn(b.x, b.z, time, state);
      const waterY = sample.y;
      const bedY = sample.terrainY;
      const depth = waterY - bedY;

      const equilibriumY = waterY - b.draft;
      const minGroundY = bedY + b.radius * 0.48;
      const inWater = depth > 0.08 && b.y < waterY + b.radius * 0.6;

      if (inWater) {
        const submerge = equilibriumY - b.y;
        const buoyancyForce = submerge * 14.5 - b.vy * 3.8;
        b.vy += buoyancyForce * safeDt;
      } else {
        b.vy -= 9.81 * safeDt;
      }

      b.y += b.vy * safeDt;
      if (b.y < minGroundY) {
        b.y = minGroundY;
        if (b.vy < 0) b.vy *= -0.15;
      }

      const grounded = b.y <= minGroundY + 0.05 && depth < b.radius * 0.72;
      if (b.tethered) {
        const dx = b.anchorX - b.x;
        const dz = b.anchorZ - b.z;
        b.vx += (dx * 0.9 + sample.normal.x * 2.2) * safeDt;
        b.vz += (dz * 0.9 + sample.normal.z * 2.2) * safeDt;
        b.vx *= Math.exp(-1.6 * safeDt);
        b.vz *= Math.exp(-1.6 * safeDt);
      } else if (!grounded && depth > 0.12) {
        const driftTowardShore = -0.32 * state.waveAmplitude * Math.min(1.0, depth * 0.6);
        b.vx += (sample.normal.x * 2.8 + Math.sin(time * 0.5 + b.anchorX) * 0.12) * safeDt;
        b.vz += (sample.normal.z * 2.8 + driftTowardShore) * safeDt;
        b.vx *= Math.exp(-1.9 * safeDt);
        b.vz *= Math.exp(-1.9 * safeDt);
      } else {
        b.vx *= Math.exp(-6.5 * safeDt);
        b.vz *= Math.exp(-6.5 * safeDt);
        if (depth > b.radius * 0.52) {
          b.vz += sample.normal.z * 1.4 * safeDt;
        }
      }

      b.x += b.vx * safeDt;
      b.z += b.vz * safeDt;

      if (b.x < -140) { b.x = -140; b.vx = Math.abs(b.vx); }
      if (b.x > 140) { b.x = 140; b.vx = -Math.abs(b.vx); }
      if (b.z > 145) { b.z = 145; b.vz = -Math.abs(b.vz); }

      if (grounded) {
        targetNormal.set(0, 1, 0);
      } else {
        const tiltScale = b.kind === 'nav-buoy' ? 0.68 : 0.95;
        targetNormal.set(sample.normal.x * tiltScale, 1.0, sample.normal.z * tiltScale).normalize();
      }
      b.smoothNormal.lerp(targetNormal, Math.min(1.0, safeDt * 5.2)).normalize();

      if (!grounded) {
        b.yaw += (b.vx * 0.15 + 0.06 * Math.sin(time + b.anchorZ)) * safeDt;
      }
      yawQuat.setFromAxisAngle(upAxis, b.yaw);
      tiltQuat.setFromUnitVectors(upAxis, b.smoothNormal);
      targetQuat.multiplyQuaternions(tiltQuat, yawQuat);

      b.mesh.position.set(b.x, b.y, b.z);
      b.mesh.quaternion.copy(targetQuat);

      if (b.beaconMat) {
        const pulse = Math.pow(0.5 + 0.5 * Math.sin(time * 3.1), 5.0);
        b.beaconMat.emissiveIntensity = 0.4 + pulse * 5.0;
      }
    }
  }

  return {
    bodies,
    dropAt,
    dropRandomInShoal,
    update,
    getCount() {
      return bodies.length;
    },
  };
}
