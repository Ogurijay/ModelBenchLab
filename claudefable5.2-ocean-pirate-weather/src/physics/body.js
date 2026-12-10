// 多点浮力刚体：每个采样点是一颗"浮力球"，按浸没比例施加阿基米德力（含波面坡度的
// Froude–Krylov 水平分量）与相对水质点速度的阻尼。船与所有漂浮物共用。
import * as THREE from 'three';
import { clamp } from '../core/util.js';

const RHO = 1000, G = 9.81;
const _s = { h: 0, nx: 0, nz: 0, vx: 0, vy: 0, vz: 0 };
const _r = new THREE.Vector3(), _f = new THREE.Vector3(), _t = new THREE.Vector3(), _w = new THREE.Vector3();
const _qi = new THREE.Quaternion();

export class Body {
  /**
   * @param o.mass 质量 kg
   * @param o.inertia [Ix,Iy,Iz] 体坐标主惯量
   * @param o.points [{x,y,z,r,vol}] 体坐标浮力球（vol 为该球代表的排水体积 m³）
   * @param o.dampV / o.dampH 垂向 / 水平线性阻尼总系数 N·s/m
   * @param o.angDamp [x,y,z] 体坐标角阻尼 1/s
   */
  constructor(o) {
    this.mass = o.mass;
    this.invI = new THREE.Vector3(1 / o.inertia[0], 1 / o.inertia[1], 1 / o.inertia[2]);
    this.points = o.points;
    const vt = o.points.reduce((s, p) => s + p.vol, 0);
    for (const p of o.points) p.w = p.vol / vt;
    this.dampV = o.dampV; this.dampH = o.dampH;
    this.angDamp = new THREE.Vector3(...o.angDamp);
    this.radius = o.radius || 1;
    this.windage = o.windage || 0;
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion();
    this.vel = new THREE.Vector3(); this.ang = new THREE.Vector3();
    this.extF = new THREE.Vector3(); this.extT = new THREE.Vector3();
    this.sub = 0; // 平均浸没比例
    this.slam = 0; // 入水冲击强度（给水花/泡沫用）
  }

  step(dt, bank, nUse, iters, wind) {
    const F = _f.copy(this.extF), T = _t.copy(this.extT);
    F.y -= this.mass * G;
    let sub = 0, slam = 0;
    const { pos, vel, ang } = this;
    for (const p of this.points) {
      _r.set(p.x, p.y, p.z).applyQuaternion(this.quat);
      const px = pos.x + _r.x, py = pos.y + _r.y, pz = pos.z + _r.z;
      bank.sample(px, pz, _s, nUse, iters);
      const frac = clamp((_s.h - py + p.r) / (2 * p.r), 0, 1);
      if (frac <= 0) continue;
      sub += frac * p.w;
      const fb = RHO * G * p.vol * frac;
      // 点速度 = v + ω × r
      const vx = vel.x + ang.y * _r.z - ang.z * _r.y - _s.vx;
      const vy = vel.y + ang.z * _r.x - ang.x * _r.z - _s.vy;
      const vz = vel.z + ang.x * _r.y - ang.y * _r.x - _s.vz;
      const k = frac * p.w;
      const fx = fb * _s.nx - this.dampH * k * vx;
      const fy = fb - this.dampV * k * vy;
      const fz = fb * _s.nz - this.dampH * k * vz;
      if (vy < -1.2 && frac < 0.6) slam += -vy * p.w;
      F.x += fx; F.y += fy; F.z += fz;
      T.x += _r.y * fz - _r.z * fy; T.y += _r.z * fx - _r.x * fz; T.z += _r.x * fy - _r.y * fx;
    }
    this.sub = sub; this.slam = slam;
    if (wind && this.windage) { F.x += (wind.x - vel.x) * this.windage * (1 - sub); F.z += (wind.z - vel.z) * this.windage * (1 - sub); }

    vel.addScaledVector(F, dt / this.mass);
    // 角动量（体坐标对角惯量，忽略陀螺项）
    _qi.copy(this.quat).invert();
    _w.copy(ang).applyQuaternion(_qi);
    T.applyQuaternion(_qi);
    _w.x += (T.x * this.invI.x - this.angDamp.x * _w.x) * dt;
    _w.y += (T.y * this.invI.y - this.angDamp.y * _w.y) * dt;
    _w.z += (T.z * this.invI.z - this.angDamp.z * _w.z) * dt;
    ang.copy(_w).applyQuaternion(this.quat);

    const vm = vel.length(); if (vm > 40) vel.multiplyScalar(40 / vm);
    const wm = ang.length(); if (wm > 8) ang.multiplyScalar(8 / wm);
    pos.addScaledVector(vel, dt);
    const q = this.quat, wx = ang.x * dt * 0.5, wy = ang.y * dt * 0.5, wz = ang.z * dt * 0.5;
    const { x, y, z, w } = q;
    q.set(x + wx * w + wy * z - wz * y, y + wy * w + wz * x - wx * z, z + wz * w + wx * y - wy * x, w - wx * x - wy * y - wz * z).normalize();
    this.extF.set(0, 0, 0); this.extT.set(0, 0, 0);
    if (!(pos.x === pos.x && q.w === q.w)) { pos.set(0, 1, 0); vel.set(0, 0, 0); ang.set(0, 0, 0); q.identity(); }
  }
}
