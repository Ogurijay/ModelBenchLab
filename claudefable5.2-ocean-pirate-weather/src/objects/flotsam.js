// 海上漂浮物：木桶、木箱、船板、宝箱、漂流瓶、倒扣小艇、断桅、挂灯木筏。
// 各自是一具多点浮力刚体；与船壳和彼此之间做简化碰撞；被船甩远后在航线前方重生。
import * as THREE from 'three';
import { Body } from '../physics/body.js';
import * as P from './props.js';
import { SHIP_L, hullAt, sheer, keelY } from '../ship/ship.js';
import { clamp } from '../core/util.js';

const TYPES = {
  barrel: { make: P.barrel, dim: [0.74, 1.0, 0.74], rho: 0.55, fill: 0.75, count: 9, name: '木桶' },
  crate: { make: P.crate, dim: [1, 1, 1], rho: 0.42, fill: 1, count: 7, scale: [0.7, 1.15], name: '木箱' },
  plank: { make: P.plank, dim: [0.34, 0.1, 3.4], rho: 0.66, fill: 1, count: 9, name: '船板' },
  chest: { make: P.chest, dim: [0.95, 0.72, 0.58], rho: 0.72, fill: 0.9, count: 2, name: '宝箱' },
  bottle: { make: P.bottle, dim: [0.14, 0.4, 0.14], rho: 0.45, fill: 0.7, count: 4, scale: [1.6, 1.6], name: '漂流瓶' },
  dinghy: { make: P.dinghy, dim: [1.5, 0.6, 4.2], rho: 0.3, fill: 0.6, count: 1, flip: true, name: '倒扣小艇' },
  spar: { make: P.spar, dim: [0.5, 0.42, 7.5], rho: 0.6, fill: 0.8, count: 1, name: '断桅' },
  raft: { make: P.raft, dim: [1.8, 0.34, 2.7], rho: 0.45, fill: 0.9, count: 1, upright: true, name: '木筏' },
};
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _v = new THREE.Vector3(), _qi = new THREE.Quaternion(), _r = new THREE.Vector3();

function makeBody(type, s) {
  const T = TYPES[type];
  const [w, h, d] = T.dim.map((v) => v * s);
  const vol = w * h * d * T.fill, mass = 1000 * T.rho * vol;
  const r = Math.max(0.5 * Math.min(w, h, d), 0.07);
  const pts = [];
  const zs = d > 2.5 ? [-0.42, -0.14, 0.14, 0.42] : [-0.3, 0.3];
  for (const sx of [-0.3, 0.3]) for (const sy of [-0.3, 0.3]) for (const sz of zs) pts.push({ x: sx * w, y: sy * h, z: sz * d, r, vol: vol / (4 * zs.length) });
  const k = 1000 * 9.81 * w * d;
  const body = new Body({
    mass, inertia: [(mass / 12) * (h * h + d * d) * 1.3, (mass / 12) * (w * w + d * d) * 1.3, (mass / 12) * (w * w + h * h) * 1.3],
    points: pts, dampV: 2 * 0.5 * Math.sqrt(k * mass), dampH: 0.55 * Math.sqrt(k * mass), angDamp: [1.1, 0.7, 1.1],
    radius: 0.42 * Math.max(w, h, d) + 0.15, windage: 0.03 * mass,
  });
  return body;
}

export class Flotsam {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.items = [];
    for (const type of Object.keys(TYPES)) for (let i = 0; i < TYPES[type].count; i++) this.items.push(this._create(type));
    this.dropIdx = 0;
  }
  _create(type) {
    const T = TYPES[type];
    const s = T.scale ? T.scale[0] + Math.random() * (T.scale[1] - T.scale[0]) : 1;
    const mesh = T.make();
    mesh.scale.setScalar(s);
    mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(mesh);
    return { type, mesh, body: makeBody(type, s), cool: 0 };
  }
  _place(it, x, z, y = 0.2) {
    const b = it.body, T = TYPES[it.type];
    b.pos.set(x, y, z); b.vel.set(0, 0, 0); b.ang.set(0, 0, 0);
    if (T.upright) b.quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.random() * 6.28);
    else if (T.flip) b.quat.setFromEuler(new THREE.Euler(0, Math.random() * 6.28, Math.PI));
    else b.quat.setFromEuler(new THREE.Euler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28));
  }
  /** 初始撒布在船周围 */
  scatter(cx, cz, bank) {
    for (const it of this.items) {
      const a = Math.random() * 6.283, r = 26 + Math.pow(Math.random(), 0.8) * 130;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      this._place(it, x, z, bank.height(x, z) + 0.1);
    }
  }
  /** 从高处投放一件漂浮物 */
  drop(x, z, y, type) {
    let it;
    const pool = type ? this.items.filter((i) => i.type === type) : this.items;
    it = pool[this.dropIdx++ % pool.length];
    this._place(it, x, z, y);
    it.body.ang.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
    it.cool = 0;
    return TYPES[it.type].name;
  }

  step(dt, bank, wind, ship) {
    const sb = ship.body;
    _qi.copy(sb.quat).invert();
    const items = this.items;
    for (const it of items) {
      const b = it.body;
      b.step(dt, bank, bank.nAct, 1, wind);
      // 与船壳：在船体坐标里按站位半宽把物体向舷外推开
      _p.copy(b.pos).sub(sb.pos);
      if (_p.lengthSq() < 30 * 30) {
        _p.applyQuaternion(_qi);
        const t = _p.z / SHIP_L + 0.5;
        if (t > -0.06 && t < 1.1) {
          const tt = clamp(t, 0, 1), ky = keelY(tt), sh = sheer(tt);
          if (_p.y < sh + b.radius && _p.y > ky - b.radius) {
            const hw = hullAt(tt, clamp(_p.y, ky + 0.2, sh)).x + b.radius * 0.85;
            const ax = Math.abs(_p.x);
            if (ax < hw) {
              const sgn = _p.x >= 0 ? 1 : -1;
              _n.set(sgn, 0, 0).applyQuaternion(sb.quat);
              b.pos.addScaledVector(_n, Math.min(hw - ax, 0.6));
              _r.copy(b.pos).sub(sb.pos);
              _v.copy(sb.ang).cross(_r).add(sb.vel).sub(b.vel).negate();
              const vn = _v.dot(_n);
              if (vn < 0) b.vel.addScaledVector(_n, -vn * 1.25);
            }
          }
        }
      }
    }
    // 彼此之间：球近似
    for (let i = 0; i < items.length; i++) {
      const a = items[i].body;
      for (let j = i + 1; j < items.length; j++) {
        const c = items[j].body, rr = a.radius + c.radius;
        const dx = c.pos.x - a.pos.x, dz = c.pos.z - a.pos.z;
        if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
        _n.subVectors(c.pos, a.pos);
        const d = _n.length();
        if (d >= rr || d < 1e-4) continue;
        _n.multiplyScalar(1 / d);
        const wa = c.mass / (a.mass + c.mass), pen = rr - d;
        a.pos.addScaledVector(_n, -pen * wa); c.pos.addScaledVector(_n, pen * (1 - wa));
        const vn = _v.subVectors(c.vel, a.vel).dot(_n);
        if (vn < 0) { a.vel.addScaledVector(_n, vn * wa * 1.2); c.vel.addScaledVector(_n, -vn * (1 - wa) * 1.2); }
      }
    }
  }

  /** 同步外观、落水水花与泡沫、远处回收 */
  sync(dt, ship, bank, spray, wake) {
    const sp = ship.body.pos, f = _v.set(0, 0, 1).applyQuaternion(ship.body.quat);
    for (const it of this.items) {
      const b = it.body;
      it.mesh.position.copy(b.pos); it.mesh.quaternion.copy(b.quat);
      it.cool -= dt;
      if (b.slam > 1.6 && it.cool <= 0) {
        it.cool = 0.5;
        const n = Math.min(26, 6 + b.slam * 3) | 0, r = b.radius;
        spray.burst(b.pos.x, b.pos.y, b.pos.z, n, 1.5 + r * 2.5, 2.5 + b.slam * 0.9, { size: 0.22 + r * 0.3, life: 1.0, alpha: 0.5, spread: r });
        wake.stamp(b.pos.x, b.pos.z, r * 2 + 0.6, 0.5 + b.slam * 0.1);
      }
      const dx = b.pos.x - sp.x, dz = b.pos.z - sp.z;
      if (dx * dx + dz * dz > 250 * 250) {
        const ahead = 110 + Math.random() * 110, side = (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 90);
        const x = sp.x + f.x * ahead + f.z * side, z = sp.z + f.z * ahead - f.x * side;
        this._place(it, x, z, bank.height(x, z) + 0.1);
      }
    }
  }
}
