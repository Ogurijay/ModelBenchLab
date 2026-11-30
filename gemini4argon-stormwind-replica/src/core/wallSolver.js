// Pure geometric wall opening decomposer.
// Splits a wall of size [width x height] (u in [-width/2, +width/2], v in [0, height])
// around arbitrary rectangular door and window openings into exact solid sub-rectangles.
// Zero Three.js dependencies so Node.js unit tests can verify opening clearance directly.

export function decomposeWallWithOpenings(width, height, openings = []) {
  const halfW = width * 0.5;
  const validOpenings = [];

  for (const op of openings) {
    const u0 = Math.max(-halfW + 0.15, op.u - op.w * 0.5);
    const u1 = Math.min(halfW - 0.15, op.u + op.w * 0.5);
    const v0 = Math.max(0, op.vBottom);
    const v1 = Math.min(height - 0.1, op.vBottom + op.h);
    if (u1 - u0 > 0.05 && v1 - v0 > 0.05) {
      validOpenings.push({ u0, u1, v0, v1, type: op.type || 'opening' });
    }
  }

  const xPoints = [-halfW, halfW];
  for (const op of validOpenings) {
    xPoints.push(op.u0, op.u1);
  }
  xPoints.sort((a, b) => a - b);

  // Deduplicate X breakpoints
  const xs = [];
  for (const x of xPoints) {
    if (xs.length === 0 || x - xs[xs.length - 1] > 1e-3) {
      xs.push(x);
    }
  }

  const rawRects = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const u0 = xs[i];
    const u1 = xs[i + 1];
    const uMid = (u0 + u1) * 0.5;

    // Collect openings covering this column
    const colOps = validOpenings
      .filter((op) => uMid > op.u0 && uMid < op.u1)
      .sort((a, b) => a.v0 - b.v0);

    let vCursor = 0;
    for (const op of colOps) {
      if (op.v0 > vCursor + 1e-3) {
        rawRects.push({ u0, u1, v0: vCursor, v1: op.v0 });
      }
      vCursor = Math.max(vCursor, op.v1);
    }
    if (height > vCursor + 1e-3) {
      rawRects.push({ u0, u1, v0: vCursor, v1: height });
    }
  }

  // Merge horizontally adjacent rectangles with identical [v0, v1]
  const merged = [];
  for (const r of rawRects) {
    const prev = merged.find(
      (m) =>
        Math.abs(m.u1 - r.u0) < 1e-3 &&
        Math.abs(m.v0 - r.v0) < 1e-3 &&
        Math.abs(m.v1 - r.v1) < 1e-3
    );
    if (prev) {
      prev.u1 = r.u1;
    } else {
      merged.push({ ...r });
    }
  }

  return merged.map((r) => ({
    uCenter: (r.u0 + r.u1) * 0.5,
    vBottom: r.v0,
    vCenter: (r.v0 + r.v1) * 0.5,
    w: r.u1 - r.u0,
    h: r.v1 - r.v0,
    u0: r.u0,
    u1: r.u1,
    v0: r.v0,
    v1: r.v1,
  }));
}

// Helper to verify whether a test point (u, v) hits solid wall or passes through an opening
export function isWallSolidAt(solidPieces, u, v) {
  for (const p of solidPieces) {
    if (u >= p.u0 && u <= p.u1 && v >= p.v0 && v <= p.v1) {
      return true;
    }
  }
  return false;
}
