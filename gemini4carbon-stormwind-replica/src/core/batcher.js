import * as THREE from 'three';

// 高性能几何分块合批器（Spatial Chunk Merging + 世界尺度自适应 UV + 线性顶点色）
// 支撑 50+ 栋真空心建筑与全城要塞保持低 DrawCall 与 1080p 60FPS+

const _color = new THREE.Color();
const _mat4 = new THREE.Matrix4();
const _rotMat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _euler = new THREE.Euler();
const _normMat3 = new THREE.Matrix3();

const UV_SCALE_BY_MAT = {
  ashlar: 0.22,
  plaster: 0.25,
  roof: 0.34,
  wood: 0.36,
  cobble: 0.20,
  marble: 0.18,
  metal: 0.5,
  fabric: 0.5,
  foliage: 0.5,
  glowAlways: 0.5,
  nightLamp: 0.5,
};

class GeometryBucket {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.indices = [];
    this.vertexCount = 0;
  }

  pushQuad(p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1, r, g, b) {
    const base = this.vertexCount;
    this.positions.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2],
    );
    this.normals.push(
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz,
    );
    this.uvs.push(
      u0, v0,
      u1, v0,
      u1, v1,
      u0, v1,
    );
    this.colors.push(
      r, g, b,
      r, g, b,
      r, g, b,
      r, g, b,
    );
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.vertexCount += 4;
  }

  pushTri(p0, p1, p2, nx, ny, nz, uv0, uv1, uv2, r, g, b) {
    const base = this.vertexCount;
    this.positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    this.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.uvs.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
    this.colors.push(r, g, b, r, g, b, r, g, b);
    this.indices.push(base, base + 1, base + 2);
    this.vertexCount += 3;
  }

  toBufferGeometry() {
    if (this.vertexCount === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (this.vertexCount > 65535) {
      geo.setIndex(new THREE.Uint32BufferAttribute(this.indices, 1));
    } else {
      geo.setIndex(new THREE.Uint16BufferAttribute(this.indices, 1));
    }
    geo.computeBoundingSphere();
    return geo;
  }
}

function getLinearRGB(hex) {
  _color.setHex(hex);
  return [_color.r, _color.g, _color.b];
}

function appendGeometryToBucket(bucket, srcGeo, matrix, normalMatrix3, hexColor, uvScale = 0.25) {
  const [cr, cg, cb] = getLinearRGB(hexColor);
  const posAttr = srcGeo.attributes.position;
  const normAttr = srcGeo.attributes.normal;
  const uvAttr = srcGeo.attributes.uv;
  const idx = srcGeo.index;

  const base = bucket.vertexCount;
  for (let i = 0; i < posAttr.count; i++) {
    _v.fromBufferAttribute(posAttr, i).applyMatrix4(matrix);
    bucket.positions.push(_v.x, _v.y, _v.z);

    if (normAttr) {
      _n.fromBufferAttribute(normAttr, i).applyMatrix3(normalMatrix3).normalize();
      bucket.normals.push(_n.x, _n.y, _n.z);
    } else {
      bucket.normals.push(0, 1, 0);
    }

    if (uvAttr) {
      bucket.uvs.push(uvAttr.getX(i) * uvScale, uvAttr.getY(i) * uvScale);
    } else {
      bucket.uvs.push(0, 0);
    }
    bucket.colors.push(cr, cg, cb);
  }

  if (idx) {
    for (let i = 0; i < idx.count; i++) {
      bucket.indices.push(base + idx.getX(i));
    }
  } else {
    for (let i = 0; i < posAttr.count; i++) {
      bucket.indices.push(base + i);
    }
  }
  bucket.vertexCount += posAttr.count;
}

const UNIT_CYL_8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const UNIT_CYL_12 = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const UNIT_CONE_8 = new THREE.ConeGeometry(0.5, 1, 8);
const UNIT_CONE_4 = new THREE.ConeGeometry(0.7071, 1, 4);
UNIT_CONE_4.rotateY(Math.PI * 0.25);
const UNIT_SPHERE_8 = new THREE.SphereGeometry(0.5, 10, 8);

export class MeshBatchBuilder {
  constructor(chunkSize = 0) {
    this.chunkSize = chunkSize;
    this.buckets = new Map();
    this.roofBuckets = new Map();
  }

  _getBucket(matKey, wx, wz, isRoof = false) {
    const map = isRoof ? this.roofBuckets : this.buckets;
    let key = matKey;
    if (this.chunkSize > 0) {
      const cx = Math.floor(wx / this.chunkSize);
      const cz = Math.floor(wz / this.chunkSize);
      key = `${cx},${cz}|${matKey}`;
    }
    let b = map.get(key);
    if (!b) {
      b = { matKey, bucket: new GeometryBucket() };
      map.set(key, b);
    }
    return b.bucket;
  }

  addBox(matKey, cx, cy, cz, sx, sy, sz, rotY = 0, colorHex = 0xffffff, opts = {}) {
    const bucket = this._getBucket(matKey, cx, cz, Boolean(opts.isRoof));
    const [cr, cg, cb] = getLinearRGB(colorHex);
    const uvScale = opts.uvScale ?? (UV_SCALE_BY_MAT[matKey] || 0.25);
    const skipBottom = opts.skipBottom ?? false;

    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const useFullEuler = Boolean(opts.rotX || opts.rotZ);
    let cos = 1, sin = 0;
    if (useFullEuler) {
      _euler.set(opts.rotX || 0, rotY || 0, opts.rotZ || 0, 'YXZ');
      _rotMat.makeRotationFromEuler(_euler);
    } else if (rotY !== 0) {
      cos = Math.cos(rotY);
      sin = Math.sin(rotY);
    }

    const xform = (lx, ly, lz) => {
      if (useFullEuler) {
        _v.set(lx, ly, lz).applyMatrix4(_rotMat);
        return [cx + _v.x, cy + _v.y, cz + _v.z];
      }
      return [cx + lx * cos + lz * sin, cy + ly, cz - lx * sin + lz * cos];
    };

    const xformN = (nx, ny, nz) => {
      if (useFullEuler) {
        _n.set(nx, ny, nz).applyMatrix4(_rotMat).normalize();
        return [_n.x, _n.y, _n.z];
      }
      return [nx * cos + nz * sin, ny, -nx * sin + nz * cos];
    };

    // +Z front
    {
      const [nx, ny, nz] = xformN(0, 0, 1);
      bucket.pushQuad(
        xform(-hx, -hy, hz), xform(hx, -hy, hz), xform(hx, hy, hz), xform(-hx, hy, hz),
        nx, ny, nz, 0, 0, sx * uvScale, sy * uvScale, cr, cg, cb,
      );
    }
    // -Z back
    {
      const [nx, ny, nz] = xformN(0, 0, -1);
      bucket.pushQuad(
        xform(hx, -hy, -hz), xform(-hx, -hy, -hz), xform(-hx, hy, -hz), xform(hx, hy, -hz),
        nx, ny, nz, 0, 0, sx * uvScale, sy * uvScale, cr, cg, cb,
      );
    }
    // +X right
    {
      const [nx, ny, nz] = xformN(1, 0, 0);
      bucket.pushQuad(
        xform(hx, -hy, hz), xform(hx, -hy, -hz), xform(hx, hy, -hz), xform(hx, hy, hz),
        nx, ny, nz, 0, 0, sz * uvScale, sy * uvScale, cr, cg, cb,
      );
    }
    // -X left
    {
      const [nx, ny, nz] = xformN(-1, 0, 0);
      bucket.pushQuad(
        xform(-hx, -hy, -hz), xform(-hx, -hy, hz), xform(-hx, hy, hz), xform(-hx, hy, -hz),
        nx, ny, nz, 0, 0, sz * uvScale, sy * uvScale, cr, cg, cb,
      );
    }
    // +Y top
    {
      const [nx, ny, nz] = xformN(0, 1, 0);
      bucket.pushQuad(
        xform(-hx, hy, hz), xform(hx, hy, hz), xform(hx, hy, -hz), xform(-hx, hy, -hz),
        nx, ny, nz, 0, 0, sx * uvScale, sz * uvScale, cr, cg, cb,
      );
    }
    // -Y bottom
    if (!skipBottom) {
      const [nx, ny, nz] = xformN(0, -1, 0);
      bucket.pushQuad(
        xform(-hx, -hy, -hz), xform(hx, -hy, -hz), xform(hx, -hy, hz), xform(-hx, -hy, hz),
        nx, ny, nz, 0, 0, sx * uvScale, sz * uvScale, cr, cg, cb,
      );
    }
  }

  addGableRoof(roofMatKey, gableMatKey, cx, baseY, cz, width, depth, ridgeHeight, rotY = 0, roofColor = 0x26539c, gableColor = 0xf2ede2, opts = {}) {
    const overhangX = opts.overhangX ?? 0.55;
    const overhangZ = opts.overhangZ ?? 0.55;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const xform = (lx, ly, lz) => [cx + lx * cos + lz * sin, baseY + ly, cz - lx * sin + lz * cos];
    const xformN = (nx, ny, nz) => [nx * cos + nz * sin, ny, -nx * sin + nz * cos];

    const hw = width * 0.5;
    const hd = depth * 0.5;
    const rhw = hw + overhangX;
    const rhd = hd + overhangZ;
    const slopeLen = Math.hypot(rhw, ridgeHeight);
    const dropY = -(overhangX / hw) * ridgeHeight * 0.45;

    if (gableMatKey) {
      const gBucket = this._getBucket(gableMatKey, cx, cz, true);
      const [gr, gg, gb] = getLinearRGB(gableColor);
      const guv = UV_SCALE_BY_MAT[gableMatKey] || 0.25;
      const [fnx, fny, fnz] = xformN(0, 0, 1);
      gBucket.pushTri(
        xform(-hw, 0, hd), xform(hw, 0, hd), xform(0, ridgeHeight, hd),
        fnx, fny, fnz,
        [0, 0], [width * guv, 0], [width * 0.5 * guv, ridgeHeight * guv],
        gr, gg, gb,
      );
      gBucket.pushTri(
        xform(hw, 0, hd - 0.15), xform(-hw, 0, hd - 0.15), xform(0, ridgeHeight - 0.1, hd - 0.15),
        -fnx, -fny, -fnz,
        [0, 0], [width * guv, 0], [width * 0.5 * guv, ridgeHeight * guv],
        gr * 0.85, gg * 0.85, gb * 0.85,
      );
      const [bnx, bny, bnz] = xformN(0, 0, -1);
      gBucket.pushTri(
        xform(hw, 0, -hd), xform(-hw, 0, -hd), xform(0, ridgeHeight, -hd),
        bnx, bny, bnz,
        [0, 0], [width * guv, 0], [width * 0.5 * guv, ridgeHeight * guv],
        gr, gg, gb,
      );
      gBucket.pushTri(
        xform(-hw, 0, -hd + 0.15), xform(hw, 0, -hd + 0.15), xform(0, ridgeHeight - 0.1, -hd + 0.15),
        -bnx, -bny, -bnz,
        [0, 0], [width * guv, 0], [width * 0.5 * guv, ridgeHeight * guv],
        gr * 0.85, gg * 0.85, gb * 0.85,
      );
    }

    const rBucket = this._getBucket(roofMatKey, cx, cz, true);
    const [rr, rg, rb] = getLinearRGB(roofColor);
    const ruv = UV_SCALE_BY_MAT[roofMatKey] || 0.34;
    const thick = 0.22;

    {
      const nxL = -ridgeHeight / slopeLen;
      const nyL = rhw / slopeLen;
      const [nx, ny, nz] = xformN(nxL, nyL, 0);
      rBucket.pushQuad(
        xform(-rhw, dropY, rhd), xform(0, ridgeHeight + thick, rhd),
        xform(0, ridgeHeight + thick, -rhd), xform(-rhw, dropY, -rhd),
        nx, ny, nz,
        0, 0, slopeLen * ruv, (rhd * 2) * ruv,
        rr, rg, rb,
      );
      const wBucket = this._getBucket('wood', cx, cz, true);
      const [wr, wg, wb] = getLinearRGB(0x6c4c30);
      wBucket.pushQuad(
        xform(0, ridgeHeight - 0.05, rhd - 0.1), xform(-rhw, dropY - 0.12, rhd - 0.1),
        xform(-rhw, dropY - 0.12, -rhd + 0.1), xform(0, ridgeHeight - 0.05, -rhd + 0.1),
        -nx, -ny, -nz,
        0, 0, slopeLen * 0.3, rhd * 0.6,
        wr, wg, wb,
      );
    }
    {
      const nxR = ridgeHeight / slopeLen;
      const nyR = rhw / slopeLen;
      const [nx, ny, nz] = xformN(nxR, nyR, 0);
      rBucket.pushQuad(
        xform(0, ridgeHeight + thick, rhd), xform(rhw, dropY, rhd),
        xform(rhw, dropY, -rhd), xform(0, ridgeHeight + thick, -rhd),
        nx, ny, nz,
        0, 0, slopeLen * ruv, (rhd * 2) * ruv,
        rr, rg, rb,
      );
      const wBucket = this._getBucket('wood', cx, cz, true);
      const [wr, wg, wb] = getLinearRGB(0x6c4c30);
      wBucket.pushQuad(
        xform(rhw, dropY - 0.12, rhd - 0.1), xform(0, ridgeHeight - 0.05, rhd - 0.1),
        xform(0, ridgeHeight - 0.05, -rhd + 0.1), xform(rhw, dropY - 0.12, -rhd + 0.1),
        -nx, -ny, -nz,
        0, 0, slopeLen * 0.3, rhd * 0.6,
        wr, wg, wb,
      );
    }

    this.addBox(opts.ridgeMatKey || 'wood', cx, baseY + ridgeHeight + thick + 0.08, cz, 0.34, 0.24, rhd * 2 + 0.2, rotY, opts.ridgeColor ?? 0x563b24, { isRoof: true });
  }

  addCylinder(matKey, cx, cy, cz, radiusTop, radiusBottom, height, colorHex = 0xffffff, opts = {}) {
    const bucket = this._getBucket(matKey, cx, cz, Boolean(opts.isRoof));
    const segs = opts.segments === 12 ? UNIT_CYL_12 : UNIT_CYL_8;
    const avgR = Math.max(0.05, (radiusTop + radiusBottom) * 0.5);
    _euler.set(opts.rotX || 0, opts.rotY || 0, opts.rotZ || 0, 'YXZ');
    _quat.setFromEuler(_euler);
    _pos.set(cx, cy, cz);
    _scale.set(avgR * 2, height, avgR * 2);
    _mat4.compose(_pos, _quat, _scale);
    _normMat3.getNormalMatrix(_mat4);
    appendGeometryToBucket(bucket, segs, _mat4, _normMat3, colorHex, opts.uvScale ?? 1.2);
  }

  addCone(matKey, cx, cy, cz, radius, height, colorHex = 0xffffff, opts = {}) {
    const bucket = this._getBucket(matKey, cx, cz, Boolean(opts.isRoof));
    const unit = opts.fourSided ? UNIT_CONE_4 : UNIT_CONE_8;
    _euler.set(opts.rotX || 0, opts.rotY || 0, opts.rotZ || 0, 'YXZ');
    _quat.setFromEuler(_euler);
    _pos.set(cx, cy, cz);
    _scale.set(radius * 2, height, radius * 2);
    _mat4.compose(_pos, _quat, _scale);
    _normMat3.getNormalMatrix(_mat4);
    appendGeometryToBucket(bucket, unit, _mat4, _normMat3, colorHex, opts.uvScale ?? 1.8);
  }

  addSphere(matKey, cx, cy, cz, rx, ry, rz, colorHex = 0xffffff, opts = {}) {
    const bucket = this._getBucket(matKey, cx, cz, Boolean(opts.isRoof));
    _quat.identity();
    _pos.set(cx, cy, cz);
    _scale.set(rx * 2, ry * 2, rz * 2);
    _mat4.compose(_pos, _quat, _scale);
    _normMat3.getNormalMatrix(_mat4);
    appendGeometryToBucket(bucket, UNIT_SPHERE_8, _mat4, _normMat3, colorHex, 1.0);
  }

  buildGroups(materials, { castShadow = true, receiveShadow = true } = {}) {
    const solidGroup = new THREE.Group();
    const roofGroup = new THREE.Group();
    const geometries = [];

    const flushMap = (map, targetGroup, shadowCast) => {
      for (const { matKey, bucket } of map.values()) {
        const geo = bucket.toBufferGeometry();
        if (!geo) continue;
        geometries.push(geo);
        const mat = materials[matKey] || materials.ashlar;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = shadowCast && matKey !== 'glowAlways' && matKey !== 'nightLamp';
        mesh.receiveShadow = receiveShadow && matKey !== 'glowAlways';
        targetGroup.add(mesh);
      }
    };

    flushMap(this.buckets, solidGroup, castShadow);
    flushMap(this.roofBuckets, roofGroup, castShadow);

    return {
      solidGroup,
      roofGroup,
      dispose() {
        for (const g of geometries) g.dispose();
      },
    };
  }
}
