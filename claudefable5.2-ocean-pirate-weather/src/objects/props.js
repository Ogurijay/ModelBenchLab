// 程序化道具模型：甲板陈设与海上漂浮物共用同一套几何与材质
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from '../ship/textures.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** 把若干几何按材质归并，减少绘制调用 */
export class Builder {
  constructor() { this.bins = new Map(); }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    return this.addM(mat, geo, _m);
  }
  addM(mat, geo, m) {
    geo.applyMatrix4(m);
    if (!this.bins.has(mat)) this.bins.set(mat, []);
    this.bins.get(mat).push(geo);
    return this;
  }
  box(mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz); }
  cyl(mat, r0, r1, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 10) { return this.add(mat, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, ry, rz); }
  /** 两点之间的圆台梁（a 端半径 ra，b 端半径 rb） */
  beam(mat, a, b, ra, rb = ra, seg = 6) {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    _q.setFromUnitVectors(UP, d.normalize());
    _m.compose(_p.addVectors(a, b).multiplyScalar(0.5), _q, _s.set(1, 1, 1));
    return this.addM(mat, new THREE.CylinderGeometry(rb, ra, len, seg, 1, seg < 5), _m);
  }
  build(shadow = true) {
    const g = new THREE.Group();
    for (const [mat, list] of this.bins) {
      const geo = mergeGeometries(list, false);
      for (const l of list) l.dispose();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadow; mesh.receiveShadow = shadow;
      g.add(mesh);
    }
    return g;
  }
}

let M = null;
export function materials() {
  if (M) return M;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  M = {
    barrel: std({ map: TX.barrelTexture(), roughness: 0.8 }),
    crate: std({ map: TX.crateTexture(), roughness: 0.85 }),
    wood: std({ map: TX.woodTexture('#6b4a2b', 3), roughness: 0.85 }),
    darkWood: std({ map: TX.woodTexture('#3a281a', 9), roughness: 0.8 }),
    paleWood: std({ map: TX.woodTexture('#9a8160', 12), roughness: 0.9 }),
    iron: std({ color: 0x1c1c1e, roughness: 0.55, metalness: 0.85 }),
    gold: std({ color: 0xd9a63a, roughness: 0.35, metalness: 1 }),
    rope: std({ color: 0x7d6a4a, roughness: 1 }),
    glass: std({ color: 0x1f6b46, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.6 }),
    cork: std({ color: 0xb48a58, roughness: 0.9 }),
    paper: std({ color: 0xe6dcc0, roughness: 0.9 }),
    cloth: std({ map: TX.sailTexture(), roughness: 0.95, side: THREE.DoubleSide }),
    redCloth: std({ color: 0x8a1c16, roughness: 0.95, side: THREE.DoubleSide }),
    lamp: std({ color: 0x2a1a08, emissive: new THREE.Color(1, 0.55, 0.18), emissiveIntensity: 1, roughness: 0.4 }),
  };
  return M;
}

const cache = {};
const once = (key, fn) => () => (cache[key] || (cache[key] = fn())).clone();

export const barrel = once('barrel', () => {
  const m = materials(), b = new Builder();
  const prof = [[0.0, -0.5], [0.3, -0.5], [0.355, -0.28], [0.385, 0], [0.355, 0.28], [0.3, 0.5], [0.0, 0.5]].map(([r, y]) => new THREE.Vector2(r, y));
  b.add(m.barrel, new THREE.LatheGeometry(prof, 18));
  for (const [y, r] of [[-0.42, 0.325], [-0.2, 0.372], [0.2, 0.372], [0.42, 0.325]]) b.add(m.iron, new THREE.TorusGeometry(r, 0.02, 5, 18), 0, y, 0, Math.PI / 2);
  return b.build();
});

export const crate = once('crate', () => {
  const m = materials(), b = new Builder();
  b.box(m.crate, 1, 1, 1, 0, 0, 0);
  return b.build();
});

export const plank = once('plank', () => {
  const m = materials(), b = new Builder();
  b.box(m.paleWood, 0.3, 0.09, 3.4, 0, 0, 0);
  b.box(m.paleWood, 0.28, 0.085, 1.1, 0.24, 0.0, 0.9, 0, 0.5, 0);
  return b.build();
});

export const chest = once('chest', () => {
  const m = materials(), b = new Builder();
  b.box(m.darkWood, 0.95, 0.46, 0.58, 0, -0.07, 0);
  b.add(m.darkWood, new THREE.CylinderGeometry(0.29, 0.29, 0.95, 14, 1, false, 0, Math.PI), 0, 0.16, 0, 0, 0, Math.PI / 2);
  for (const x of [-0.36, 0, 0.36]) {
    b.box(m.gold, 0.06, 0.48, 0.6, x, -0.07, 0);
    b.add(m.gold, new THREE.CylinderGeometry(0.3, 0.3, 0.06, 14, 1, false, 0, Math.PI), x, 0.16, 0, 0, 0, Math.PI / 2);
  }
  b.box(m.gold, 0.14, 0.16, 0.05, 0, 0.1, 0.3);
  return b.build();
});

export const bottle = once('bottle', () => {
  const m = materials(), b = new Builder();
  const prof = [[0, -0.16], [0.065, -0.16], [0.07, 0.02], [0.03, 0.1], [0.026, 0.19], [0.032, 0.2]].map(([r, y]) => new THREE.Vector2(r, y));
  b.add(m.glass, new THREE.LatheGeometry(prof, 12));
  b.cyl(m.cork, 0.024, 0.024, 0.05, 0, 0.215, 0);
  b.cyl(m.paper, 0.03, 0.03, 0.16, 0, -0.06, 0, 0.2, 0, 0.1);
  return b.build(false);
});

/** 小艇船壳（开口朝 +y）。甲板上正放作救生艇，海面上倒扣作漂浮物。 */
export const dinghy = once('dinghy', () => {
  const m = materials(), NT = 16, NS = 7, L = 4.2;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= NT; j++) {
    const t = j / NT, e = Math.abs(2 * t - 1);
    const hb = 0.78 * Math.pow(1 - Math.pow(e, 2.6), 0.7) + 0.02;
    for (let i = -NS; i <= NS; i++) {
      const s = Math.abs(i) / NS;
      pos.push(Math.sign(i) * hb * Math.pow(Math.sin((s * Math.PI) / 2), 0.62), -0.62 + 0.62 * Math.pow(s, 0.85) + 0.22 * e * e, (t - 0.5) * L);
      uv.push(t * 2, s);
    }
  }
  const C = 2 * NS + 1;
  for (let j = 0; j < NT; j++) for (let c = 0; c < C - 1; c++) { const a = j * C + c; idx.push(a, a + 1, a + C, a + 1, a + C + 1, a + C); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const grp = new THREE.Group();
  const hull = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: TX.woodTexture('#5a4630', 17, false), roughness: 0.85, side: THREE.DoubleSide }));
  hull.castShadow = hull.receiveShadow = true;
  grp.add(hull);
  const b = new Builder();
  for (const z of [-1.1, 0, 1.1]) b.box(m.paleWood, 1.3, 0.05, 0.26, 0, -0.16, z);
  b.box(m.darkWood, 0.07, 0.1, L * 0.96, 0, -0.63, 0);
  grp.add(b.build());
  return grp;
});

export const spar = once('spar', () => {
  const m = materials(), b = new Builder();
  b.cyl(m.wood, 0.2, 0.25, 7.5, 0, 0, 0, Math.PI / 2, 0, 0, 10);
  b.cyl(m.wood, 0.1, 0.13, 4.2, 0, 0.12, 1.6, 0, 0, Math.PI / 2, 8);
  b.add(m.rope, new THREE.TorusGeometry(0.3, 0.05, 5, 12), 0, 0.02, -2.4, 0, 0, 0);
  const cloth = new THREE.PlaneGeometry(3.6, 2.4, 6, 4);
  const p = cloth.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.1) * 0.12 + Math.cos(p.getY(i) * 3) * 0.1);
  cloth.computeVertexNormals();
  b.add(m.cloth, cloth, 0, -0.05, 2.9, -Math.PI / 2 + 0.12, 0, 0);
  return b.build();
});

export const raft = once('raft', () => {
  const m = materials(), b = new Builder();
  for (let i = -2; i <= 2; i++) b.cyl(m.wood, 0.15, 0.17, 2.7 + (i % 2) * 0.25, i * 0.33, 0, (i % 2) * 0.08, Math.PI / 2, 0, 0, 8);
  for (const z of [-0.9, 0.9]) { b.box(m.paleWood, 1.8, 0.07, 0.2, 0, 0.17, z); b.add(m.rope, new THREE.TorusGeometry(0.19, 0.03, 4, 8), 0.66, 0.02, z, 0, Math.PI / 2, 0); }
  b.cyl(m.wood, 0.04, 0.05, 2.3, 0, 1.25, -0.6, 0, 0, 0, 6);
  b.add(m.redCloth, new THREE.PlaneGeometry(0.9, 0.55, 3, 2), 0.48, 2.05, -0.6);
  b.cyl(m.iron, 0.02, 0.02, 0.5, 0.25, 1.75, -0.6, 0, 0, Math.PI / 2, 5);
  b.cyl(m.iron, 0.09, 0.11, 0.05, 0.48, 1.55, -0.6);
  const grp = b.build();
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.18, 8), m.lamp);
  lamp.position.set(0.48, 1.44, -0.6);
  grp.add(lamp);
  return grp;
});
