import * as THREE from 'three';

/**
 * 相机跟随连续径向自适应海面网格 (Radial Band-Limited Horizon Mesh)
 * - 近景 (< 25m) 顶点间距低至 0.11m ~ 0.45m，完整承载全部 26 组陡峭 Gerstner 浪峰几何
 * - 中景 (25m ~ 300m) 承载主风浪与涌浪三维起伏
 * - 远景平滑延伸至 9200m 大气海平线，顶点属性 aGridSpacing 驱动 Nyquist 频带抗锯齿过渡，杜绝远海闪烁与接缝
 */
export function createOceanRadialGeometry(radialRings = 256, angularSegments = 320, maxRadius = 9200.0) {
  const ringVerts = angularSegments + 1;
  const totalVerts = (radialRings + 1) * ringVerts;

  const positions = new Float32Array(totalVerts * 3);
  const gridSpacing = new Float32Array(totalVerts);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(radialRings * angularSegments * 6);

  const radiusAt = (u) => {
    if (u <= 0) return 0.0;
    return 26.0 * u + 254.0 * Math.pow(u, 2.35) + (maxRadius - 280.0) * Math.pow(u, 6.15);
  };

  const dTheta = (Math.PI * 2.0) / angularSegments;

  let vPtr = 0;
  let uvPtr = 0;
  for (let rIdx = 0; rIdx <= radialRings; rIdx++) {
    const u = rIdx / radialRings;
    const r = radiusAt(u);
    const uNext = Math.min(1.0, (rIdx + 1) / radialRings);
    const uPrev = Math.max(0.0, (rIdx - 1) / radialRings);
    const dr = rIdx === 0 ? radiusAt(uNext) : 0.5 * (radiusAt(uNext) - radiusAt(uPrev));
    const arcStep = Math.max(0.12, r * dTheta);
    const cellSpan = Math.max(dr, arcStep);

    for (let aIdx = 0; aIdx <= angularSegments; aIdx++) {
      const theta = aIdx * dTheta;
      const x = r * Math.cos(theta);
      const z = r * Math.sin(theta);

      positions[vPtr * 3] = x;
      positions[vPtr * 3 + 1] = 0.0;
      positions[vPtr * 3 + 2] = z;

      gridSpacing[vPtr] = cellSpan;

      uvs[uvPtr++] = aIdx / angularSegments;
      uvs[uvPtr++] = u;

      vPtr++;
    }
  }

  let iPtr = 0;
  for (let rIdx = 0; rIdx < radialRings; rIdx++) {
    const row0 = rIdx * ringVerts;
    const row1 = (rIdx + 1) * ringVerts;
    for (let aIdx = 0; aIdx < angularSegments; aIdx++) {
      const i00 = row0 + aIdx;
      const i10 = row1 + aIdx;
      const i01 = row0 + aIdx + 1;
      const i11 = row1 + aIdx + 1;

      // 逆时针上表面朝向 +Y：
      // p00=(r,theta), p10=(r+dr,theta), p01=(r,theta+dTheta)
      // (p01 - p00) x (p10 - p00) 指向 +Y
      indices[iPtr++] = i00;
      indices[iPtr++] = i01;
      indices[iPtr++] = i10;

      indices[iPtr++] = i01;
      indices[iPtr++] = i11;
      indices[iPtr++] = i10;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aGridSpacing', new THREE.BufferAttribute(gridSpacing, 1));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), maxRadius * 1.2);

  return geometry;
}
