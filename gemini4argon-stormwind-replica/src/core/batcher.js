import * as THREE from 'three';
import { decomposeWallWithOpenings } from './wallSolver.js';

const CHUNK_SIZE = 160.0;
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _euler = new THREE.Euler();

// Scale box UVs by world dimensions so stone courses, roof tiles, and planks have uniform density
function applyBoxMeterUVs(geo, w, h, d, repeatMeters = 4.0) {
  const uv = geo.attributes.uv;
  const norm = geo.attributes.normal;
  const pos = geo.attributes.position;
  const inv = 1.0 / repeatMeters;

  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const px = pos.getX(i) * w;
    const py = pos.getY(i) * h;
    const pz = pos.getZ(i) * d;

    if (ny > 0.5) {
      uv.setXY(i, (px + w * 0.5) * inv, (pz + d * 0.5) * inv);
    } else if (nx > 0.5) {
      uv.setXY(i, (pz + d * 0.5) * inv, (py + h * 0.5) * inv);
    } else {
      uv.setXY(i, (px + w * 0.5) * inv, (py + h * 0.5) * inv);
    }
  }
}

function mergeBufferGeometries(geos) {
  if (geos.length === 0) return null;
  if (geos.length === 1) return geos[0];

  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    const posAttr = g.attributes.position;
    const normAttr = g.attributes.normal;
    const uvAttr = g.attributes.uv;
    const count = posAttr.count;

    positions.set(posAttr.array, vOffset * 3);
    if (normAttr) normals.set(normAttr.array, vOffset * 3);
    if (uvAttr) uvs.set(uvAttr.array, vOffset * 2);

    if (g.index) {
      const idxArray = g.index.array;
      for (let j = 0; j < idxArray.length; j++) {
        indices[iOffset + j] = idxArray[j] + vOffset;
      }
      iOffset += idxArray.length;
    } else {
      for (let j = 0; j < count; j++) {
        indices[iOffset + j] = vOffset + j;
      }
      iOffset += count;
    }

    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

export class GeometryBatcher {
  constructor(materials, collisionWorld, options = {}) {
    this.materials = materials;
    this.collision = collisionWorld;
    this.visual = options.visual !== false;
    this.buckets = new Map();
    this.stats = {
      rawPrimitives: 0,
      batchedMeshes: 0,
    };
  }

  _getBucket(matName, x, z, isRoof = false) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const roofTag = isRoof ? 'roof' : 'body';
    const key = `${cx}_${cz}_${matName}_${roofTag}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        matName,
        isRoof: Boolean(isRoof),
        geos: [],
      };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  _repeatMetersFor(matName) {
    const mat = this.materials?.[matName];
    return mat?.map?.userData?.repeatMeters || 3.5;
  }

  addBox(matName, x, yBottom, z, w, h, d, options = {}) {
    const ry = options.ry || 0;
    const rx = options.rx || 0;
    const rz = options.rz || 0;
    const collide = Boolean(options.collide);
    const walkable = Boolean(options.walkable);
    const isRoof = Boolean(options.isRoof);
    const tag = options.tag || '';

    if (this.collision && (collide || walkable)) {
      this.collision.addBox({
        x,
        yBottom,
        z,
        w,
        h,
        d,
        ry,
        collide,
        walkable,
        tag,
      });
    }

    if (!this.visual || !matName) return;

    const geo = new THREE.BoxGeometry(1, 1, 1);
    applyBoxMeterUVs(geo, w, h, d, this._repeatMetersFor(matName));

    _euler.set(rx, ry, rz, 'YXZ');
    _quat.setFromEuler(_euler);
    _pos.set(x, yBottom + h * 0.5, z);
    _scale.set(w, h, d);
    _mat4.compose(_pos, _quat, _scale);
    geo.applyMatrix4(_mat4);

    const bucket = this._getBucket(matName, x, z, isRoof);
    bucket.geos.push(geo);
    this.stats.rawPrimitives++;
  }

  addCylinder(matName, x, yBottom, z, rTop, rBottom, h, segments = 12, options = {}) {
    const ry = options.ry || 0;
    const rx = options.rx || 0;
    const rz = options.rz || 0;
    const collide = Boolean(options.collide);
    const walkable = Boolean(options.walkable);
    const isRoof = Boolean(options.isRoof);
    const tag = options.tag || '';

    if (this.collision && (collide || walkable)) {
      const rMax = Math.max(rTop, rBottom);
      this.collision.addBox({
        x,
        yBottom,
        z,
        w: rMax * 1.85,
        h,
        d: rMax * 1.85,
        ry,
        collide,
        walkable,
        tag,
      });
    }

    if (!this.visual || !matName) return;

    const geo = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
    _euler.set(rx, ry, rz, 'YXZ');
    _quat.setFromEuler(_euler);
    _pos.set(x, yBottom + h * 0.5, z);
    _scale.set(1, 1, 1);
    _mat4.compose(_pos, _quat, _scale);
    geo.applyMatrix4(_mat4);

    const bucket = this._getBucket(matName, x, z, isRoof);
    bucket.geos.push(geo);
    this.stats.rawPrimitives++;
  }

  addCone(matName, x, yBottom, z, radius, h, segments = 12, options = {}) {
    return this.addCylinder(matName, x, yBottom, z, 0.04, radius, h, segments, {
      ...options,
      isRoof: options.isRoof ?? true,
    });
  }

  // Decompose a wall with door & window cutouts into exact solid sub-boxes (both visual & collision)
  addWallWithOpenings(
    matName,
    xCenter,
    yBottom,
    zCenter,
    width,
    height,
    thickness,
    ry = 0,
    openings = [],
    options = {}
  ) {
    const pieces = decomposeWallWithOpenings(width, height, openings);
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const collide = options.collide ?? true;
    const tag = options.tag || 'wall';

    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      const wx = xCenter + p.uCenter * cos;
      const wz = zCenter - p.uCenter * sin;
      this.addBox(matName, wx, yBottom + p.vBottom, wz, p.w, p.h, thickness, {
        ry,
        collide,
        tag,
      });
    }
    return pieces;
  }

  // Build a pitched two-slope gable roof with triangular gable end walls (all tagged isRoof: true)
  addPitchedRoof(
    roofMatName,
    gableMatName,
    beamMatName,
    x,
    yBottom,
    z,
    w,
    roofH,
    d,
    ry = 0
  ) {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const toWorld = (lx, lz) => [
      x + lx * cos + lz * sin,
      z - lx * sin + lz * cos,
    ];

    const halfW = w * 0.5;
    const eaveW = halfW + 0.48;
    const eaveD = d + 0.85;
    const slopeLen = Math.hypot(eaveW, roofH);
    const slopeAngle = Math.atan2(roofH, eaveW);

    // Left & Right roof slopes
    const offsetX = eaveW * 0.5;
    const offsetY = roofH * 0.5;

    if (this.visual) {
      for (const side of [-1, 1]) {
        const geo = new THREE.BoxGeometry(slopeLen, 0.24, eaveD);
        applyBoxMeterUVs(geo, slopeLen, 0.24, eaveD, 3.0);
        // Rotate slope in local space then transform to world
        const localM = new THREE.Matrix4().makeRotationZ(-side * slopeAngle);
        localM.setPosition(side * offsetX, offsetY, 0);
        const worldM = new THREE.Matrix4().makeRotationY(ry);
        worldM.setPosition(x, yBottom, z);
        worldM.multiply(localM);
        geo.applyMatrix4(worldM);

        const bucket = this._getBucket(roofMatName, x, z, true);
        bucket.geos.push(geo);
        this.stats.rawPrimitives++;
      }
    }

    // Ridge beam at peak
    this.addBox(beamMatName, x, yBottom + roofH - 0.12, z, 0.36, 0.36, eaveD + 0.2, {
      ry,
      isRoof: true,
    });

    // Stepped triangular gable walls on front (+d/2) and back (-d/2)
    const steps = 4;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const sliceW = w * (1 - (t0 + t1) * 0.5);
      const sliceH = (roofH / steps) + 0.04;
      const sliceY = yBottom + t0 * roofH;
      for (const zSign of [-1, 1]) {
        const [gx, gz] = toWorld(0, zSign * (d * 0.5 - 0.16));
        this.addBox(gableMatName, gx, sliceY, gz, sliceW, sliceH, 0.32, {
          ry,
          isRoof: true,
        });
      }
    }
  }

  flush(scene, roofGroup) {
    this.stats.batchedMeshes = 0;
    for (const bucket of this.buckets.values()) {
      if (bucket.geos.length === 0) continue;
      const merged = mergeBufferGeometries(bucket.geos);
      if (!merged) continue;
      const mat = this.materials[bucket.matName] || this.materials.stoneWall;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (bucket.isRoof && roofGroup) {
        roofGroup.add(mesh);
      } else if (scene) {
        scene.add(mesh);
      }
      this.stats.batchedMeshes++;
    }
    this.buckets.clear();
    return this.stats;
  }
}
