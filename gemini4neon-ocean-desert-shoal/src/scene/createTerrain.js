// 次世代高精度非均匀自适应沙漠浅滩与水下沙洲地形网格（WebGPU / TSL）
import * as THREE from 'three/webgpu';
import { getTerrainHeight, getTerrainNormal } from '../math/terrain.js';
import { createDesertNodeMaterial } from '../shaders/desertNodeMaterial.js';

function nonLinearMap(u, coreHalfSpan, farHalfSpan, power = 2.6) {
  const s = Math.sign(u);
  const a = Math.abs(u);
  return s * (coreHalfSpan * a + (farHalfSpan - coreHalfSpan) * Math.pow(a, power));
}

export function createTerrainSystem(scene, skyUniforms, skyLib, texPack) {
  const segX = 310;
  const segZ = 270;
  const vertCount = (segX + 1) * (segZ + 1);

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let pIdx = 0;
  let uvIdx = 0;

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const nz = vz * 2.0 - 1.0;
    let z;
    if (nz < 0) {
      const t = -nz;
      z = -(165.0 * t + 920.0 * Math.pow(t, 2.75));
    } else {
      const t = nz;
      z = 115.0 * t + 345.0 * Math.pow(t, 2.25);
    }

    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const nx = vx * 2.0 - 1.0;
      const x = nonLinearMap(nx, 190.0, 1280.0, 2.85);

      const y = getTerrainHeight(x, z);
      const n = getTerrainNormal(x, z, 0.45);

      positions[pIdx] = x;
      positions[pIdx + 1] = y;
      positions[pIdx + 2] = z;

      normals[pIdx] = n.x;
      normals[pIdx + 1] = n.y;
      normals[pIdx + 2] = n.z;
      pIdx += 3;

      uvs[uvIdx] = vx;
      uvs[uvIdx + 1] = vz;
      uvIdx += 2;
    }
  }

  const indices = new Uint32Array(segX * segZ * 6);
  let iIdx = 0;
  const row = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices[iIdx++] = a;
      indices[iIdx++] = c;
      indices[iIdx++] = b;

      indices[iIdx++] = b;
      indices[iIdx++] = c;
      indices[iIdx++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();

  const material = createDesertNodeMaterial(skyUniforms, skyLib, texPack);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'DesertShoalTerrain';
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  scene.add(mesh);

  function updateState(state) {
    const u = material.userData.oceanUniforms;
    u.uWaveAmp.value = state.waveAmplitude;
    u.uWindStrength.value = state.windStrength;
    u.uTideLevel.value = state.tideLevel;
    u.uClarity.value = state.clarity;
    u.uFoamAmount.value = state.foamAmount;
  }

  return {
    mesh,
    material,
    updateState,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
