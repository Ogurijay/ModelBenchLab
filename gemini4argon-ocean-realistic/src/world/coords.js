// 世界坐标约定与地形/浅滩高度函数（全模块唯一坐标事实源）
// 单位：米（1 unit = 1 m），+Y 向上，平均海平面 MSL y = 0

export const COORDS = {
  seaLevel: 0,
  horizonRadius: 18000,
  vesselHome: { x: 4.5, z: 3.5, yaw: 2.68 },
  island: {
    cx: -58.0,
    cz: -48.0,
    baseRadius: 28.0,
    reefRadius: 44.0,
    plateauRadius: 12.6,
    peakHeight: 13.8,
    lighthouse: {
      x: -58.5,
      z: -48.5,
      baseRadius: 3.2,
      topRadius: 2.15,
      towerHeight: 18.5
    },
    keeperHouse: {
      x: -53.0,
      z: -46.2,
      w: 5.8,
      d: 4.2,
      h: 3.5,
      yaw: 0.38
    },
    weatherStation: {
      x: -61.2,
      z: -45.6,
      h: 3.6
    },
    jetty: {
      xMin: -41.5,
      xMax: -25.5,
      zMin: -35.1,
      zMax: -30.9,
      deckY: 2.4,
      deckThickness: 0.36
    },
    jettyCargo: {
      x: -29.2,
      z: -33.0
    }
  },
  buoys: [
    { id: 'port-red', type: 'buoy', color: 'red', x: -24.5, z: -8.5, label: '左舷红航标 #1' },
    { id: 'starboard-green', type: 'buoy', color: 'green', x: 22.0, z: -20.0, label: '右舷绿航标 #2' },
    { id: 'telemetry-yellow', type: 'telemetry', color: 'yellow', x: -9.5, z: 12.5, label: 'ARGON-01 波浪遥测浮标' }
  ],
  initialFloaters: [
    { type: 'crate', x: 16.5, z: 4.2, yaw: 0.6 },
    { type: 'ring', x: 8.8, z: 13.5, yaw: 1.4 },
    { type: 'barrel', x: -6.8, z: 9.2, yaw: 2.1 },
    { type: 'sphere', x: 14.5, z: -6.2, yaw: 0.9 },
    { type: 'crate', x: -8.5, z: -4.8, yaw: 1.9 }
  ],
  views: {
    overview: { pos: [30, 13.5, 34], target: [-6, 1.8, -16], fov: 46 },
    closeup:  { pos: [14.5, 4.2, 11.5], target: [3.2, 1.8, 2.2], fov: 38 },
    low:      { pos: [19.0, 2.35, 21.0], target: [-10, 2.8, -18], fov: 48 },
    island:   { pos: [-16, 11.0, -4], target: [-54, 12.2, -45], fov: 43 }
  }
};

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 计算岬角灯塔礁岛在世界坐标 (x, z) 处的玄武岩表面高度（米，相对于平均海平面 y=0）
 * 采用多脊非对称海蚀崖壁轮廓，无同心圆环伪影，且顶部 12.6m 半径岩台完全承托全部岛上建筑。
 */
export function islandRockHeight(x, z) {
  const { cx, cz, baseRadius, plateauRadius, peakHeight } = COORDS.island;
  const dx = x - cx;
  const dz = z - cz;
  const angle = Math.atan2(dz, dx);

  // 多向海岬轮廓（东南侧向栈桥自然延伸，西北与西南具陡峭折角）
  const aniso = 1.0
    + 0.22 * Math.cos(angle - 0.62)
    - 0.14 * Math.sin(angle * 2.0 + 0.4)
    + 0.11 * Math.cos(angle * 3.0 - 0.9)
    + 0.07 * Math.sin(angle * 5.0 + 1.5);
  const r = Math.hypot(dx, dz) / aniso;

  if (r >= baseRadius * 1.48) return -18.0;

  // 宽阔顶部岩台（确保灯塔、守塔石屋、气象站 100% 落位在平整岩台内，无任何底座悬挑）
  if (r <= plateauRadius) {
    const innerT = r / plateauRadius;
    const micro = 0.03 * Math.sin(dx * 0.4) * Math.cos(dz * 0.4);
    return peakHeight - 0.10 * innerT * innerT + micro * (1.0 - smoothstep(0.0, 0.85, 1.0 - innerT));
  }

  // 阶梯状玄武岩陡崖剖面（两级陡峭断崖 + 中层玄武岩岩阶 + 放射状节理棱角）
  const norm = (r - plateauRadius) / (baseRadius - plateauRadius);
  if (norm <= 1.0) {
    // 将斜坡分为两段陡崖与一级中层岩台
    let cliffCurve;
    if (norm < 0.36) {
      cliffCurve = 1.0 - 0.52 * smoothstep(0.0, 0.36, norm);
    } else if (norm < 0.54) {
      cliffCurve = 0.48 - 0.08 * ((norm - 0.36) / 0.18);
    } else {
      cliffCurve = 0.40 * (1.0 - smoothstep(0.54, 1.0, norm));
    }

    const cragRibs = (
      0.95 * Math.sin(angle * 7.0 + 0.4) * Math.cos(dx * 0.22 - dz * 0.18) +
      0.65 * Math.cos(angle * 11.0 - 1.1) * Math.sin(dx * 0.28 + dz * 0.24)
    ) * Math.sin(norm * Math.PI);

    return Math.min(peakHeight - 0.05, peakHeight * cliffCurve + cragRibs);
  }

  const subNorm = Math.min(1.0, (r - baseRadius) / (baseRadius * 0.48));
  return -18.0 * smoothstep(0.0, 1.0, subNorm);
}

export function jettyHeight(x, z) {
  const j = COORDS.island.jetty;
  if (x >= j.xMin && x <= j.xMax && z >= j.zMin && z <= j.zMax) {
    return j.deckY;
  }
  return -Infinity;
}

export function groundHeight(x, z) {
  const jh = jettyHeight(x, z);
  const ih = islandRockHeight(x, z);
  return Math.max(jh, ih);
}

export function waterDepth(x, z) {
  const h = islandRockHeight(x, z);
  return Math.max(0.0, -h);
}

export function placeGrounded(THREE, object, x, z, { yaw = 0, sink = 0.002 } = {}) {
  object.position.set(x, 0, z);
  object.rotation.y = yaw;
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const gh = groundHeight(x, z);
  object.position.y += (gh - box.min.y) - sink;
  object.userData.grounded = true;
  object.updateMatrixWorld(true);
  return object;
}
