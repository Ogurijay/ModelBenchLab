// 相机跟随的连续径向渐变海面网格（近景 125 环高密 0.20m 格距消除近景浪尖折线感，远景指数衰减至 18km 地平线）
import * as THREE from 'three';

export function createOceanGrid({
  halfSegments = 215,
  innerStep = 0.20,
  linearRings = 120,
  horizonRadius = 18000
} = {}) {
  const H = halfSegments;
  const side = 2 * H + 1;
  const rLinear = linearRings * innerStep;
  const expRings = Math.max(1, H - linearRings);
  const growth = Math.pow(horizonRadius / Math.max(1, rLinear), 1 / expRings);

  function mapCoord(idx) {
    const s = idx < 0 ? -1 : 1;
    const a = Math.abs(idx);
    if (a <= linearRings) return s * a * innerStep;
    return s * rLinear * Math.pow(growth, a - linearRings);
  }

  const axis = new Float32Array(side);
  for (let i = -H; i <= H; i++) {
    axis[i + H] = mapCoord(i);
  }

  const positions = new Float32Array(side * side * 3);
  let p = 0;
  for (let j = 0; j < side; j++) {
    const z = axis[j];
    for (let i = 0; i < side; i++) {
      positions[p++] = axis[i];
      positions[p++] = 0.0;
      positions[p++] = z;
    }
  }

  const numQuads = (side - 1) * (side - 1);
  const indices = new Uint32Array(numQuads * 6);
  let k = 0;
  for (let j = 0; j < side - 1; j++) {
    const row0 = j * side;
    const row1 = (j + 1) * side;
    for (let i = 0; i < side - 1; i++) {
      const a = row0 + i;
      const b = row0 + i + 1;
      const c = row1 + i;
      const d = row1 + i + 1;
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();

  const snapStep = innerStep * 2.0;

  return {
    geometry,
    snapStep,
    snapToCamera(mesh, camera) {
      mesh.position.x = Math.round(camera.position.x / snapStep) * snapStep;
      mesh.position.z = Math.round(camera.position.z / snapStep) * snapStep;
    }
  };
}
