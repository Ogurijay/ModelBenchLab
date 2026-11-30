// 暴风城统一空间哈希碰撞与多层承载面物理系统
// 墙体几何切洞与碰撞体由同一套子包围盒（OBB）同源生成，确保门洞必可通行、实墙必有阻挡

export const PLAYER_RADIUS = 0.36;
export const PLAYER_HEIGHT = 1.82;
export const PLAYER_EYE_HEIGHT = 1.66;
export const STEP_HEIGHT = 0.56;
export const GRAVITY = 24.0;

export class PhysicsWorld {
  constructor(cellSize = 10) {
    this.cellSize = cellSize;
    this.colliderGrid = new Map();
    this.surfaceGrid = new Map();
    this.colliders = [];
    this.surfaces = [];
    this.indoorZones = [];
    this.waterZones = [];
    this.worldBounds = { minX: -272, maxX: 228, minZ: -215, maxZ: 258 };
  }

  _insertIntoGrid(grid, item, cx, cz, boundR) {
    const minGX = Math.floor((cx - boundR) / this.cellSize);
    const maxGX = Math.floor((cx + boundR) / this.cellSize);
    const minGZ = Math.floor((cz - boundR) / this.cellSize);
    const maxGZ = Math.floor((cz + boundR) / this.cellSize);
    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const key = `${gx},${gz}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(item);
      }
    }
  }

  // 注册水平阻挡体（OBB：局部坐标系同 MeshBatchBuilder.addBox）
  addBoxCollider(cx, cy, cz, sx, sy, sz, rotY = 0) {
    if (sx <= 0.02 || sy <= 0.02 || sz <= 0.02) return;
    const hx = sx * 0.5;
    const hz = sz * 0.5;
    const item = {
      id: this.colliders.length,
      cx,
      cz,
      hx,
      hz,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      yMin: cy - sy * 0.5,
      yMax: cy + sy * 0.5,
    };
    this.colliders.push(item);
    this._insertIntoGrid(this.colliderGrid, item, cx, cz, Math.hypot(hx, hz) + 0.8);
  }

  // 同时注册为水平阻挡（低处可迈上、高处挡人）与顶面可站立承载面
  addSolidPlatform(cx, yBottom, yTop, cz, sx, sz, rotY = 0, withSideBlock = true) {
    this.addFlatSurface(cx, yTop, cz, sx, sz, rotY, yBottom);
    if (withSideBlock && yTop - yBottom > STEP_HEIGHT * 0.85) {
      this.addBoxCollider(cx, (yBottom + yTop) * 0.5, cz, sx, yTop - yBottom, sz, rotY);
    }
  }

  // 注册平面承载面（地面、楼板、城墙马道、码头、甲板）
  addFlatSurface(cx, yTop, cz, sx, sz, rotY = 0, yBottom = yTop - 0.25) {
    const hx = sx * 0.5;
    const hz = sz * 0.5;
    const item = {
      id: this.surfaces.length,
      type: 'flat',
      cx,
      cz,
      hx,
      hz,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      yTop,
      yBottom,
    };
    this.surfaces.push(item);
    this._insertIntoGrid(this.surfaceGrid, item, cx, cz, Math.hypot(hx, hz) + 0.5);
  }

  // 注册斜坡/楼梯平滑承载面（沿局部 Z 从 -hz 的 y0 线性升至 +hz 的 y1）
  addRampSurface(cx, cz, sx, sz, rotY, y0, y1) {
    const hx = sx * 0.5;
    const hz = sz * 0.5;
    const item = {
      id: this.surfaces.length,
      type: 'ramp',
      cx,
      cz,
      hx,
      hz,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      y0,
      y1,
      yBottom: Math.min(y0, y1) - 0.35,
    };
    this.surfaces.push(item);
    this._insertIntoGrid(this.surfaceGrid, item, cx, cz, Math.hypot(hx, hz) + 0.5);
  }

  // 注册石拱桥抛物线桥面承载面（沿局部 Z 从 -hz 到 +hz 拱起 archRise）
  addArchBridgeSurface(cx, cz, sx, sz, rotY, yEnds, archRise) {
    const hx = sx * 0.5;
    const hz = sz * 0.5;
    const item = {
      id: this.surfaces.length,
      type: 'arch',
      cx,
      cz,
      hx,
      hz,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      yEnds,
      archRise,
      yBottom: yEnds - 0.4,
    };
    this.surfaces.push(item);
    this._insertIntoGrid(this.surfaceGrid, item, cx, cz, Math.hypot(hx, hz) + 0.5);
  }

  // 注册水域（运河、护城河、西部海域）用于落水浮力与水花反馈
  addWaterZone(minX, maxX, minZ, maxZ, waterY, bedY) {
    this.waterZones.push({ minX, maxX, minZ, maxZ, waterY, bedY });
  }

  // 注册室内空间区域（用于白昼室内补光判定、小地图与 HUD 显示当前建筑与楼层）
  addIndoorZone({ id, name, district, bizLabel, cx, cz, width, depth, rotY = 0, yFloor1 = 0.12, yFloor2 = null, yTop = 8.0 }) {
    this.indoorZones.push({
      id,
      name,
      district,
      bizLabel,
      cx,
      cz,
      hx: width * 0.5,
      hz: depth * 0.5,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      yFloor1,
      yFloor2,
      yTop,
    });
  }

  findIndoorZoneAt(wx, wy, wz) {
    for (let i = 0; i < this.indoorZones.length; i++) {
      const z = this.indoorZones[i];
      if (wy < z.yFloor1 - 0.5 || wy > z.yTop + 0.5) continue;
      const dx = wx - z.cx;
      const dz = wz - z.cz;
      const lx = dx * z.cos - dz * z.sin;
      const lz = dx * z.sin + dz * z.cos;
      if (Math.abs(lx) <= z.hx && Math.abs(lz) <= z.hz) {
        const floorTag = z.yFloor2 !== null && wy >= z.yFloor2 - 0.6 ? '二层' : '一层';
        return { zone: z, floorTag };
      }
    }
    return null;
  }

  getWaterAt(wx, wz) {
    for (let i = 0; i < this.waterZones.length; i++) {
      const w = this.waterZones[i];
      if (wx >= w.minX && wx <= w.maxX && wz >= w.minZ && wz <= w.maxZ) {
        return w;
      }
    }
    return null;
  }

  // 基础地形高度（考虑西部港口海崖下沉与城内运河河床）
  getBaseGroundY(wx, wz) {
    const water = this.getWaterAt(wx, wz);
    if (water) return water.bedY;
    if (wx < -196) return -6.8;
    return 0.0;
  }

  _evalSurfaceY(s, wx, wz) {
    const dx = wx - s.cx;
    const dz = wz - s.cz;
    const lx = dx * s.cos - dz * s.sin;
    const lz = dx * s.sin + dz * s.cos;
    if (Math.abs(lx) > s.hx + 0.08 || Math.abs(lz) > s.hz + 0.08) return null;

    if (s.type === 'flat') return s.yTop;
    if (s.type === 'ramp') {
      const t = Math.max(0, Math.min(1, (lz + s.hz) / (2 * s.hz)));
      return s.y0 + (s.y1 - s.y0) * t;
    }
    if (s.type === 'arch') {
      const u = Math.max(-1, Math.min(1, lz / s.hz));
      return s.yEnds + s.archRise * (1 - u * u);
    }
    return null;
  }

  // 查询角色脚下可达的最高承载面高度（自动处理一层/二层/楼梯/拱桥/城墙马道）
  querySupportY(wx, wz, currentFeetY) {
    let bestY = this.getBaseGroundY(wx, wz);
    const maxReachable = currentFeetY + STEP_HEIGHT;

    const gx = Math.floor(wx / this.cellSize);
    const gz = Math.floor(wz / this.cellSize);
    const list = this.surfaceGrid.get(`${gx},${gz}`);
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const sy = this._evalSurfaceY(s, wx, wz);
        if (sy !== null && sy <= maxReachable && sy > bestY) {
          bestY = sy;
        }
      }
    }
    return bestY;
  }

  // 查询角色头顶天花板下沿（防止在室内二层楼板下方起跳穿模）
  queryCeilingY(wx, wz, feetY) {
    let minCeiling = Infinity;
    const headBase = feetY + 0.9;
    const gx = Math.floor(wx / this.cellSize);
    const gz = Math.floor(wz / this.cellSize);
    const list = this.surfaceGrid.get(`${gx},${gz}`);
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (s.type !== 'flat') continue;
        const sy = this._evalSurfaceY(s, wx, wz);
        if (sy !== null && s.yBottom > headBase && s.yBottom < minCeiling) {
          minCeiling = s.yBottom;
        }
      }
    }
    return minCeiling;
  }

  // 水平圆形胶囊 vs OBB 推离解算（支持任意旋转墙体顺滑贴墙滑行）
  resolveHorizontal(wx, wz, feetY, radius = PLAYER_RADIUS) {
    let x = Math.max(this.worldBounds.minX, Math.min(this.worldBounds.maxX, wx));
    let z = Math.max(this.worldBounds.minZ, Math.min(this.worldBounds.maxZ, wz));

    const bodyBottom = feetY + STEP_HEIGHT;
    const bodyTop = feetY + PLAYER_HEIGHT;

    for (let iter = 0; iter < 3; iter++) {
      const gxMin = Math.floor((x - radius - 1) / this.cellSize);
      const gxMax = Math.floor((x + radius + 1) / this.cellSize);
      const gzMin = Math.floor((z - radius - 1) / this.cellSize);
      const gzMax = Math.floor((z + radius + 1) / this.cellSize);

      let moved = false;
      for (let gx = gxMin; gx <= gxMax; gx++) {
        for (let gz = gzMin; gz <= gzMax; gz++) {
          const list = this.colliderGrid.get(`${gx},${gz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const c = list[i];
            if (c.yMax <= bodyBottom || c.yMin >= bodyTop) continue;

            // 转换至 OBB 局部空间
            const dx = x - c.cx;
            const dz = z - c.cz;
            const lx = dx * c.cos - dz * c.sin;
            const lz = dx * c.sin + dz * c.cos;

            const clampedX = Math.max(-c.hx, Math.min(c.hx, lx));
            const clampedZ = Math.max(-c.hz, Math.min(c.hz, lz));
            let diffX = lx - clampedX;
            let diffZ = lz - clampedZ;
            const distSq = diffX * diffX + diffZ * diffZ;

            if (distSq >= radius * radius) continue;

            let pushLX = 0;
            let pushLZ = 0;
            if (distSq > 1e-6) {
              const dist = Math.sqrt(distSq);
              const overlap = radius - dist;
              pushLX = (diffX / dist) * overlap;
              pushLZ = (diffZ / dist) * overlap;
            } else {
              // 圆心落入盒内时沿最近面推出
              const penX = c.hx - Math.abs(lx);
              const penZ = c.hz - Math.abs(lz);
              if (penX < penZ) {
                pushLX = (lx >= 0 ? 1 : -1) * (penX + radius);
              } else {
                pushLZ = (lz >= 0 ? 1 : -1) * (penZ + radius);
              }
            }

            // 局部推向量转回世界坐标
            x += pushLX * c.cos + pushLZ * c.sin;
            z += -pushLX * c.sin + pushLZ * c.cos;
            moved = true;
          }
        }
      }
      if (!moved) break;
    }

    return { x, z };
  }

  // 单步完整第一人称物理积分（移动分步防隧穿 + 台阶自动抬腿 + 重力跳跃 + 运河游泳浮力 + 世界兜底）
  stepPlayer(state, moveX, moveZ, jumpPressed, dt) {
    const subSteps = Math.max(1, Math.ceil((Math.hypot(moveX, moveZ) * dt) / 0.22));
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      let nextX = state.x + moveX * subDt;
      let nextZ = state.z + moveZ * subDt;

      const resolved = this.resolveHorizontal(nextX, nextZ, state.y, PLAYER_RADIUS);
      state.x = resolved.x;
      state.z = resolved.z;

      const water = this.getWaterAt(state.x, state.z);
      const supportY = this.querySupportY(state.x, state.z, state.y);

      // 判断是否浸泡在运河或海水中（且不在桥面/船甲板上）
      const inWater = water && supportY < water.waterY - 0.35 && state.y < water.waterY - 0.55;
      state.inWater = Boolean(inWater);

      if (inWater) {
        const swimY = water.waterY - 1.15;
        if (jumpPressed) {
          state.vy = 6.5;
        } else {
          state.vy += (swimY - state.y) * 10.0 * subDt;
          state.vy *= Math.max(0, 1 - 5.5 * subDt);
        }
        state.y += state.vy * subDt;
        if (state.y < supportY) {
          state.y = supportY;
          state.vy = 0;
        }
        state.grounded = false;
      } else {
        if (state.grounded) {
          if (jumpPressed) {
            state.vy = 8.4;
            state.grounded = false;
          } else if (state.y - supportY <= STEP_HEIGHT + 0.12 && supportY >= state.y - 0.52) {
            // 平滑贴合台阶/楼梯/斜坡/拱桥
            state.y = supportY;
            state.vy = 0;
          } else if (supportY > state.y) {
            state.y = supportY;
            state.vy = 0;
          } else {
            state.grounded = false;
          }
        }

        if (!state.grounded) {
          state.vy -= GRAVITY * subDt;
          state.y += state.vy * subDt;

          // 头顶碰撞检测
          const ceilY = this.queryCeilingY(state.x, state.z, state.y);
          if (state.y + PLAYER_HEIGHT > ceilY && state.vy > 0) {
            state.y = ceilY - PLAYER_HEIGHT;
            state.vy = 0;
          }

          // 落地检测
          const landY = this.querySupportY(state.x, state.z, state.y + 0.15);
          if (state.y <= landY) {
            state.y = landY;
            state.vy = 0;
            state.grounded = true;
          }
        }
      }
      jumpPressed = false;
    }

    // 防掉出世界终极兜底
    if (state.y < -25 || !Number.isFinite(state.x) || !Number.isFinite(state.y) || !Number.isFinite(state.z)) {
      state.x = 0;
      state.y = 0.2;
      state.z = 112;
      state.vy = 0;
      state.grounded = true;
    }
  }
}
