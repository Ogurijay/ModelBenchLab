// Spatial-hashed OBB Collision & Walkable Surface Engine for Stormwind City.
// Zero Three.js dependencies so Node.js unit tests can run full navigation & interior walk tests.

import { ELEV, groundHeight, isWaterAt } from '../world/coords.js';

const CELL_SIZE = 8.0;

export class CollisionWorld {
  constructor() {
    this.boxes = [];
    this.ramps = [];
    this.grid = new Map();
    this.rampGrid = new Map();
  }

  clear() {
    this.boxes.length = 0;
    this.ramps.length = 0;
    this.grid.clear();
    this.rampGrid.clear();
  }

  _cellKey(cx, cz) {
    return `${cx},${cz}`;
  }

  _insertIntoGrid(map, item, xMin, xMax, zMin, zMax) {
    const cx0 = Math.floor(xMin / CELL_SIZE);
    const cx1 = Math.floor(xMax / CELL_SIZE);
    const cz0 = Math.floor(zMin / CELL_SIZE);
    const cz1 = Math.floor(zMax / CELL_SIZE);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = this._cellKey(cx, cz);
        let bucket = map.get(key);
        if (!bucket) {
          bucket = [];
          map.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  // Register an oriented bounding box (yBottom is the bottom face Y)
  addBox({
    x,
    yBottom,
    z,
    w,
    h,
    d,
    ry = 0,
    collide = true,
    walkable = false,
    tag = '',
  }) {
    if (!collide && !walkable) return null;
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const hx = w * 0.5;
    const hz = d * 0.5;
    const aabbHx = Math.abs(hx * cos) + Math.abs(hz * sin);
    const aabbHz = Math.abs(hx * sin) + Math.abs(hz * cos);

    const box = {
      id: this.boxes.length,
      x,
      z,
      yMin: yBottom,
      yMax: yBottom + h,
      hx,
      hz,
      ry,
      cos,
      sin,
      collide: Boolean(collide),
      walkable: Boolean(walkable),
      tag,
    };
    this.boxes.push(box);
    this._insertIntoGrid(
      this.grid,
      box,
      x - aabbHx,
      x + aabbHx,
      z - aabbHz,
      z + aabbHz
    );
    return box;
  }

  // Register a sloped walkable ramp / staircase surface:
  // In local coords, lz = -d/2 is at elevation yStart, lz = +d/2 is at elevation yEnd.
  addRamp({ x, z, w, d, yStart, yEnd, ry = 0, tag = '' }) {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const hx = w * 0.5;
    const hz = d * 0.5;
    const aabbHx = Math.abs(hx * cos) + Math.abs(hz * sin);
    const aabbHz = Math.abs(hx * sin) + Math.abs(hz * cos);
    const ramp = {
      id: this.ramps.length,
      x,
      z,
      hx,
      hz,
      d,
      yStart,
      yEnd,
      yMin: Math.min(yStart, yEnd),
      yMax: Math.max(yStart, yEnd),
      ry,
      cos,
      sin,
      tag,
    };
    this.ramps.push(ramp);
    this._insertIntoGrid(
      this.rampGrid,
      ramp,
      x - aabbHx,
      x + aabbHx,
      z - aabbHz,
      z + aabbHz
    );
    return ramp;
  }

  queryBoxesNear(x, z, radius = 1.0) {
    const cx0 = Math.floor((x - radius) / CELL_SIZE);
    const cx1 = Math.floor((x + radius) / CELL_SIZE);
    const cz0 = Math.floor((z - radius) / CELL_SIZE);
    const cz1 = Math.floor((z + radius) / CELL_SIZE);
    const result = [];
    const seen = new Set();
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const bucket = this.grid.get(this._cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const b = bucket[i];
          if (!seen.has(b.id)) {
            seen.add(b.id);
            result.push(b);
          }
        }
      }
    }
    return result;
  }

  queryRampsNear(x, z, radius = 1.0) {
    const cx0 = Math.floor((x - radius) / CELL_SIZE);
    const cx1 = Math.floor((x + radius) / CELL_SIZE);
    const cz0 = Math.floor((z - radius) / CELL_SIZE);
    const cz1 = Math.floor((z + radius) / CELL_SIZE);
    const result = [];
    const seen = new Set();
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const bucket = this.rampGrid.get(this._cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const r = bucket[i];
          if (!seen.has(r.id)) {
            seen.add(r.id);
            result.push(r);
          }
        }
      }
    }
    return result;
  }

  // Compute the highest valid walkable surface supporting a player at (x, z) with feet at feetY
  getSupportHeight(x, z, feetY = 0, stepHeight = 0.6) {
    let bestY = groundHeight(x, z);
    const maxReachY = feetY + stepHeight + 0.22;

    // Check ramps first (stairs, wall stairs, bridge ramps)
    const ramps = this.queryRampsNear(x, z, 0.5);
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      const dx = x - r.x;
      const dz = z - r.z;
      const lx = dx * r.cos - dz * r.sin;
      const lz = dx * r.sin + dz * r.cos;
      if (Math.abs(lx) <= r.hx + 0.18 && Math.abs(lz) <= r.hz + 0.25) {
        const t = Math.max(0, Math.min(1, (lz + r.hz) / r.d));
        const ry = r.yStart + t * (r.yEnd - r.yStart);
        if (ry <= maxReachY + 0.35 && ry > bestY) {
          bestY = ry;
        }
      }
    }

    // Check walkable boxes and steppable box tops
    const boxes = this.queryBoxesNear(x, z, 0.45);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (!b.walkable && !b.collide) continue;
      if (b.yMax > maxReachY) continue;
      const dx = x - b.x;
      const dz = z - b.z;
      const lx = dx * b.cos - dz * b.sin;
      const lz = dx * b.sin + dz * b.cos;
      const pad = b.walkable ? 0.16 : 0.05;
      if (Math.abs(lx) <= b.hx + pad && Math.abs(lz) <= b.hz + pad) {
        if (b.yMax > bestY) {
          bestY = b.yMax;
        }
      }
    }

    return bestY;
  }

  // Resolve horizontal cylinder collision at (x, feetY, z) against all nearby solid OBBs
  resolveHorizontal(x, feetY, z, radius = 0.38, playerHeight = 1.7, stepHeight = 0.58) {
    let curX = x;
    let curZ = z;
    let hitCount = 0;

    // check if player is currently on a ramp — if so, allow slightly higher step clearance
    const onRamp = this.queryRampsNear(curX, curZ, 0.5).some((r) => {
      const dx = curX - r.x;
      const dz = curZ - r.z;
      const lx = dx * r.cos - dz * r.sin;
      const lz = dx * r.sin + dz * r.cos;
      return (
        Math.abs(lx) <= r.hx + 0.15 &&
        Math.abs(lz) <= r.hz + 0.25 &&
        feetY >= r.yMin - 0.5 &&
        feetY <= r.yMax + 0.8
      );
    });
    const effectiveStep = onRamp ? Math.max(stepHeight, 0.85) : stepHeight;

    const candidates = this.queryBoxesNear(curX, curZ, radius + 1.0);
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < candidates.length; i++) {
        const b = candidates[i];
        if (!b.collide) continue;
        // Skip obstacles completely below step-up threshold or above player head
        if (b.yMax <= feetY + effectiveStep) continue;
        if (b.yMin >= feetY + playerHeight - 0.05) continue;

        const dx = curX - b.x;
        const dz = curZ - b.z;
        const lx = dx * b.cos - dz * b.sin;
        const lz = dx * b.sin + dz * b.cos;

        const clx = Math.max(-b.hx, Math.min(b.hx, lx));
        const clz = Math.max(-b.hz, Math.min(b.hz, lz));
        const dlx = lx - clx;
        const dlz = lz - clz;
        const distSq = dlx * dlx + dlz * dlz;

        if (distSq < radius * radius) {
          hitCount++;
          let pushLx = 0;
          let pushLz = 0;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const pen = radius - dist;
            pushLx = (dlx / dist) * pen;
            pushLz = (dlz / dist) * pen;
          } else {
            // Center inside OBB: push out along nearest face
            const px = b.hx - Math.abs(lx) + radius;
            const pz = b.hz - Math.abs(lz) + radius;
            if (px < pz) {
              pushLx = lx >= 0 ? px : -px;
            } else {
              pushLz = lz >= 0 ? pz : -pz;
            }
          }
          curX += pushLx * b.cos + pushLz * b.sin;
          curZ += -pushLx * b.sin + pushLz * b.cos;
        }
      }
    }

    return { x: curX, z: curZ, hit: hitCount > 0, hitCount };
  }

  // Advance player state { x, y, z, vy, onGround } by dt with movement displacement (moveX, moveZ)
  movePlayer(state, moveX, moveZ, dt, options = {}) {
    const radius = options.radius ?? 0.38;
    const playerHeight = options.height ?? 1.7;
    const stepHeight = options.stepHeight ?? 0.58;
    const gravity = options.gravity ?? 24.0;

    const totalDist = Math.hypot(moveX, moveZ);
    const steps = Math.max(1, Math.ceil(totalDist / 0.25));
    const sx = moveX / steps;
    const sz = moveZ / steps;

    for (let s = 0; s < steps; s++) {
      const nextX = state.x + sx;
      const nextZ = state.z + sz;
      const res = this.resolveHorizontal(
        nextX,
        state.y,
        nextZ,
        radius,
        playerHeight,
        stepHeight
      );
      state.x = res.x;
      state.z = res.z;

      const supportY = this.getSupportHeight(state.x, state.z, state.y, stepHeight);
      if (state.onGround && supportY >= state.y - stepHeight && supportY <= state.y + stepHeight + 0.2) {
        state.y = supportY;
      }
    }

    // Apply vertical velocity & gravity
    state.vy = (state.vy || 0) - gravity * dt;
    state.y += state.vy * dt;

    const floorY = this.getSupportHeight(state.x, state.z, state.y, stepHeight);
    if (state.y <= floorY + 0.02) {
      state.y = floorY;
      state.vy = 0;
      state.onGround = true;
    } else {
      state.onGround = false;
    }

    // Water swim/wade safety net so player never falls below water surface
    if (isWaterAt(state.x, state.z) && state.y < ELEV.WATER + 0.2) {
      state.y = ELEV.WATER + 0.2;
      state.vy = 0;
      state.onGround = true;
      state.inWater = true;
    } else {
      state.inWater = false;
    }

    // World boundary clamp
    state.x = Math.max(-232, Math.min(155, state.x));
    state.z = Math.max(-195, Math.min(212, state.z));

    return state;
  }

  // Raycast against all solid OBBs (useful for testing window/door line-of-sight)
  raycast(ox, oy, oz, dx, dy, dz, maxDist = 50) {
    const len = Math.hypot(dx, dy, dz) || 1;
    const rdx = dx / len;
    const rdy = dy / len;
    const rdz = dz / len;

    let closestT = maxDist;
    let hitBox = null;

    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (!b.collide) continue;
      // Transform ray into OBB local frame
      const relX = ox - b.x;
      const relZ = oz - b.z;
      const lox = relX * b.cos - relZ * b.sin;
      const loz = relX * b.sin + relZ * b.cos;
      const ldx = rdx * b.cos - rdz * b.sin;
      const ldz = rdx * b.sin + rdz * b.cos;

      let tMin = 0;
      let tMax = closestT;

      // X slab
      if (Math.abs(ldx) < 1e-8) {
        if (Math.abs(lox) > b.hx) continue;
      } else {
        let t1 = (-b.hx - lox) / ldx;
        let t2 = (b.hx - lox) / ldx;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      // Z slab
      if (Math.abs(ldz) < 1e-8) {
        if (Math.abs(loz) > b.hz) continue;
      } else {
        let t1 = (-b.hz - loz) / ldz;
        let t2 = (b.hz - loz) / ldz;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      // Y slab
      if (Math.abs(rdy) < 1e-8) {
        if (oy < b.yMin || oy > b.yMax) continue;
      } else {
        let t1 = (b.yMin - oy) / rdy;
        let t2 = (b.yMax - oy) / rdy;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (tMin < closestT) {
        closestT = tMin;
        hitBox = b;
      }
    }

    return hitBox ? { hit: true, dist: closestT, box: hitBox } : { hit: false, dist: maxDist, box: null };
  }
}
