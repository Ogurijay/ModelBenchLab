// 程序化三桅海盗船：放样船壳、分层甲板、桅杆帆装、索具、火炮、船艉楼灯火；
// 帆面与旗帜逐帧 CPU 形变（随视风鼓胀/抖动/收帆），船体由多点浮力刚体驱动并自动驾驶。
import * as THREE from 'three';
import { clamp, lerp, smooth, damp, angDiff } from '../core/util.js';
import { Body } from '../physics/body.js';
import { Builder, materials, barrel, crate, dinghy } from '../objects/props.js';
import * as TX from './textures.js';

export const SHIP_L = 38, SHIP_B = 9.6;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const zOf = (t) => (t - 0.5) * SHIP_L;
export function halfBeam(t) {
  const stern = 0.66 + 0.34 * smooth(0, 0.34, t);
  const bow = t > 0.58 ? 1 - Math.pow((t - 0.58) / 0.42, 2.3) : 1;
  return 0.5 * SHIP_B * Math.min(stern, bow) + 0.04;
}
export function sheer(t) {
  return 4.0 + 1.5 * (1 - smooth(0.29, 0.35, t)) + 1.45 * (1 - smooth(0.11, 0.16, t)) + 1.25 * smooth(0.69, 0.75, t) + 0.8 * smooth(0.86, 1, t);
}
export function keelY(t) {
  return -3.3 + 3.0 * Math.pow(Math.max(0, (t - 0.86) / 0.14), 2) + 1.3 * Math.pow(Math.max(0, (0.16 - t) / 0.16), 2);
}
const DECK = { poop: 5.75, quarter: 4.35, waist: 2.95, fore: 4.15 };
const T_POOP = 0.135, T_QUARTER = 0.32, T_FORE = 0.72;
function section(t, s) {
  const ky = keelY(t), sh = sheer(t);
  const e = 0.5 + 1.0 * smooth(0.6, 1, t) + 0.9 * (1 - smooth(0, 0.3, t));
  const w = Math.pow(Math.sin((Math.min(1, s / 0.5) * Math.PI) / 2), e) * (1 - 0.13 * smooth(0.55, 1, s));
  const z = zOf(t) + 2.6 * Math.pow(s, 1.6) * smooth(0.8, 1, t) - 1.6 * s * (1 - smooth(0, 0.1, t));
  return [halfBeam(t) * w, ky + s * (sh - ky), z];
}
/** 船体在站位 t、高度 y 处的半宽与纵向位置 */
export function hullAt(t, y) {
  const ky = keelY(t), sh = sheer(t);
  const p = section(t, clamp((y - ky) / (sh - ky), 0, 1));
  return { x: p[0], z: p[2] };
}

function hullGeometry() {
  const NT = 72, NS = 18, C = 2 * NS + 1;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= NT; j++) for (let i = -NS; i <= NS; i++) {
    const p = section(j / NT, Math.abs(i) / NS);
    pos.push(Math.sign(i) * p[0], p[1], p[2]);
    uv.push(j / NT, (p[1] - TX.HULL_Y0) / (TX.HULL_Y1 - TX.HULL_Y0));
  }
  for (let j = 0; j < NT; j++) for (let c = 0; c < C - 1; c++) { const a = j * C + c; idx.push(a, a + 1, a + C, a + 1, a + C + 1, a + C); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function transomGeometry() {
  const NS = 18, pos = [], uv = [], idx = [];
  const hb = halfBeam(0), top = sheer(0);
  for (let i = 0; i <= NS; i++) {
    const p = section(0, i / NS);
    for (const sgn of [-1, 1]) { pos.push(sgn * p[0], p[1], p[2] - 0.02); uv.push(0.5 + (sgn * p[0]) / (2 * hb), clamp((p[1] - 0.2) / (top - 0.2), 0, 1)); }
  }
  for (let i = 0; i < NS; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function deckGeometry(t0, t1, y, n = 16) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= n; j++) {
    const h = hullAt(lerp(t0, t1, j / n), y), x = Math.max(h.x - 0.1, 0.02);
    pos.push(-x, y, h.z, x, y, h.z);
    uv.push(-x / 2.56, h.z / 2.56, x / 2.56, h.z / 2.56);
  }
  for (let j = 0; j < n; j++) { const a = j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function bulkheadGeometry(t, y0, y1) {
  const a = hullAt(t, y0), b = hullAt(t, y1), z = zOf(t);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-a.x, y0, z, a.x, y0, z, -b.x, y1, z, b.x, y1, z], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, a.x / 2, 0, 0, 0.7, b.x / 2, 0.7], 2));
  g.setIndex([0, 1, 2, 1, 3, 2]); g.computeVertexNormals();
  return g;
}

// ---------- 帆：四角网格，随视风鼓胀；set∈(0,1] 表示展帆比例 ----------
class Sail {
  constructor(mat, TL, TR, BL, BR, depth, tier, nu = 10, nv = 9) {
    this.c = [TL, TR, BL, BR]; this.depth = depth; this.tier = tier; this.nu = nu; this.nv = nv;
    this.n = new THREE.Vector3().subVectors(TR, TL).cross(new THREE.Vector3().subVectors(BL, TL)).normalize();
    if (this.n.lengthSq() < 0.5) this.n.subVectors(BR, TL).cross(new THREE.Vector3().subVectors(BL, TL)).normalize();
    const N = (nu + 1) * (nv + 1);
    this.pos = new Float32Array(N * 3);
    const uv = new Float32Array(N * 2), idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { uv[(j * (nu + 1) + i) * 2] = i / nu; uv[(j * (nu + 1) + i) * 2 + 1] = 1 - j / nv; }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.set = 1; this.belly = 0; this.seed = Math.random() * 10;
    this.update(0, V(0, 0, 4), 1, 0.016);
  }
  update(time, wind, targetSet, dt) {
    this.set = damp(this.set, targetSet, 2.2, dt);
    const sp = wind.length(), wn = wind.dot(this.n);
    const target = Math.tanh(wn / 3.5) * this.depth * (0.3 + 0.7 * Math.min(1, sp / 9));
    this.belly = damp(this.belly, target, 0.5, dt);
    const luff = sp > 0.5 ? 1 - Math.min(1, Math.abs(wn) / sp) : 0.5;
    const flut = (0.04 + 0.3 * luff) * Math.min(1, sp / 6) * this.depth * 0.35;
    const [TL, TR, BL, BR] = this.c, { nu, nv, pos, n } = this, set = this.set, belly = this.belly * Math.sqrt(set);
    let k = 0;
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * set;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const su = Math.pow(Math.sin(Math.PI * u), 0.75), sv = Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * (j / nv))), 0.8);
        const off = belly * su * sv + flut * Math.sin(u * 7 + (j / nv) * 5 - time * 7 + this.seed) * (j / nv) * su;
        const tx = TL.x + (TR.x - TL.x) * u, ty = TL.y + (TR.y - TL.y) * u, tz = TL.z + (TR.z - TL.z) * u;
        const bx = BL.x + (BR.x - BL.x) * u, by = BL.y + (BR.y - BL.y) * u, bz = BL.z + (BR.z - BL.z) * u;
        const roach = 0.45 * su * (j / nv) * (j / nv) * set;
        pos[k++] = tx + (bx - tx) * v + n.x * off;
        pos[k++] = ty + (by - ty) * v + n.y * off + roach;
        pos[k++] = tz + (bz - tz) * v + n.z * off;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

export class PirateShip {
  constructor() {
    const m = materials();
    this.group = new THREE.Group();
    this.sails = [];
    this.yardGroups = [];
    this._buildHull(m);
    this._buildRig(m);
    this._buildBody();
    this.heading = 0; // 目标航向（atan2(x,z)）
    this.mode = 'sail';
    this.speed = 0; this.heel = 0;
    this._wind = V(0, 0, 0); this._f = V(0, 0, 1); this._s = V(1, 0, 0); this._tmp = V(0, 0, 0); this._qi = new THREE.Quaternion();
    this.sailSet = 1;
    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  _buildHull(m) {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const hullTex = TX.hullTextures(), deckTex = TX.deckTextures(), sternTex = TX.sternTextures();
    this.mats = {
      hull: std({ map: hullTex.map, bumpMap: hullTex.bump, bumpScale: 1.2, roughness: 0.9, envMapIntensity: 0.6, side: THREE.DoubleSide }),
      wall: Object.assign(m.darkWood.clone(), { side: THREE.DoubleSide }),
      deck: std({ map: deckTex.map, bumpMap: deckTex.bump, bumpScale: 1, roughness: 0.9 }),
      stern: std({ map: sternTex.map, emissiveMap: sternTex.emissive, emissive: new THREE.Color(1, 0.72, 0.4), emissiveIntensity: 0.1, roughness: 0.7, side: THREE.DoubleSide }),
      sail: std({ map: TX.sailTexture(), roughness: 0.96, side: THREE.DoubleSide }),
      flag: std({ map: TX.flagTexture(), roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.5, transparent: false }),
      pennant: std({ color: 0x9a1c14, roughness: 0.95, side: THREE.DoubleSide }),
      redLid: std({ color: 0x6e1f17, roughness: 0.8 }),
      lamp: std({ color: 0x2a1a08, emissive: new THREE.Color(1, 0.55, 0.18), emissiveIntensity: 1, roughness: 0.4 }),
      window: std({ color: 0x1a1410, emissive: new THREE.Color(1, 0.62, 0.25), emissiveIntensity: 0.1, roughness: 0.4 }),
    };
    const M = this.mats, g = this.group;
    // 帆布透光：背光面叠加一部分穿透的日光
    const su = (this.sailU = { uSunV: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() } });
    M.sail.onBeforeCompile = (sh) => {
      sh.uniforms.uSunV = su.uSunV; sh.uniforms.uSunC = su.uSunC;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform vec3 uSunV; uniform vec3 uSunC;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
reflectedLight.directDiffuse += uSunC * diffuseColor.rgb * (max(dot(-normal, uSunV), 0.) * 0.24 * RECIPROCAL_PI);`);
    };
    g.add(new THREE.Mesh(hullGeometry(), M.hull));
    g.add(new THREE.Mesh(transomGeometry(), M.stern));
    for (const [t0, t1, y] of [[0.003, T_POOP, DECK.poop], [T_POOP, T_QUARTER, DECK.quarter], [T_QUARTER, T_FORE, DECK.waist], [T_FORE, 0.985, DECK.fore]]) g.add(new THREE.Mesh(deckGeometry(t0, t1, y), M.deck));
    const b = new Builder();
    b.add(M.wall, bulkheadGeometry(T_POOP, DECK.quarter, DECK.poop));
    b.add(M.wall, bulkheadGeometry(T_QUARTER, DECK.waist, DECK.quarter));
    b.add(M.wall, bulkheadGeometry(T_FORE, DECK.waist, DECK.fore));

    // 舷墙压条与腰线板（沿舷弧的小段方木）
    const strip = (yOf, w, h, mat, out) => {
      for (const sgn of [-1, 1]) for (let j = 0; j < 60; j++) {
        const t0 = 0.004 + (j / 60) * 0.99, t1 = 0.004 + ((j + 1) / 60) * 0.99;
        const a = hullAt(t0, yOf(t0)), c = hullAt(t1, yOf(t1));
        b.beam(mat, V(sgn * (a.x + out), yOf(t0), a.z), V(sgn * (c.x + out), yOf(t1), c.z), w, w, 4);
      }
    };
    strip((t) => sheer(t) + 0.04, 0.13, 0, m.darkWood, 0);
    strip(() => 1.18, 0.1, 0, m.darkWood, 0.03);
    strip(() => 2.48, 0.1, 0, m.darkWood, 0.03);
    // 艏柱、舵
    for (let i = 0; i < 12; i++) { const p0 = section(1, i / 12), p1 = section(1, (i + 1) / 12); b.beam(m.darkWood, V(0, p0[1], p0[2] + 0.08), V(0, p1[1], p1[2] + 0.08), 0.2, 0.2, 5); }
    b.box(m.darkWood, 0.16, 4.6, 1.3, 0, -1.2, zOf(0) - 0.75);

    // 甲板分界处的栏杆
    const rail = (t, y, sgnZ) => {
      const hw = hullAt(t, y).x - 0.3, z = zOf(t) + sgnZ * 0.12;
      b.box(m.darkWood, hw * 2, 0.1, 0.14, 0, y + 0.95, z);
      for (let x = -hw; x <= hw + 0.01; x += 0.42) if (Math.abs(Math.abs(x) - 2.6) > 0.7) b.cyl(m.wood, 0.045, 0.06, 0.92, x, y + 0.47, z, 0, 0, 0, 6);
    };
    rail(T_POOP, DECK.poop, 1); rail(T_QUARTER, DECK.quarter, 1); rail(T_FORE, DECK.fore, -1);
    // 舷梯
    const stairs = (t, yTop, yBot, dir) => {
      const n = Math.round((yTop - yBot) / 0.2);
      for (const x of [-2.6, 2.6]) {
        for (let i = 0; i < n; i++) b.box(m.paleWood, 1.0, 0.06, 0.3, x, yTop - (i + 1) * ((yTop - yBot) / (n + 1)), zOf(t) + dir * (0.2 + i * 0.27));
        for (const sx of [-0.52, 0.52]) b.beam(m.darkWood, V(x + sx, yTop, zOf(t) + dir * 0.05), V(x + sx, yBot, zOf(t) + dir * (0.2 + n * 0.27)), 0.06, 0.06, 4);
      }
    };
    stairs(T_POOP, DECK.poop, DECK.quarter, 1); stairs(T_QUARTER, DECK.quarter, DECK.waist, 1); stairs(T_FORE, DECK.fore, DECK.waist, -1);
    // 船长舱门窗
    const zq = zOf(T_QUARTER) + 0.04;
    b.box(m.darkWood, 0.95, 1.25, 0.08, 0, DECK.waist + 0.63, zq);
    for (const x of [-1.5, 1.5]) b.box(M.window, 0.6, 0.5, 0.06, x, DECK.waist + 0.85, zq);
    // 格栅舱口
    for (const t of [0.44, 0.56]) {
      const z = zOf(t);
      b.box(m.darkWood, 2.5, 0.16, 2.6, 0, DECK.waist + 0.08, z);
      for (let i = -3; i <= 3; i++) { b.box(m.paleWood, 0.07, 0.05, 2.4, i * 0.34, DECK.waist + 0.18, z); b.box(m.paleWood, 2.3, 0.05, 0.07, 0, DECK.waist + 0.18, z + i * 0.34); }
    }
    // 绞盘、舵轮、罗经柜
    const zc = zOf(0.37);
    b.cyl(m.wood, 0.36, 0.48, 0.95, 0, DECK.waist + 0.48, zc, 0, 0, 0, 12).cyl(m.darkWood, 0.6, 0.55, 0.2, 0, DECK.waist + 1.05, zc, 0, 0, 0, 12);
    for (let i = 0; i < 6; i++) b.cyl(m.paleWood, 0.035, 0.035, 2.6, 0, DECK.waist + 1.05, zc, Math.PI / 2, (i * Math.PI) / 6, 0, 5);
    const zw = zOf(0.2);
    b.box(m.darkWood, 0.3, 0.9, 0.3, 0, DECK.quarter + 0.45, zw);
    b.add(m.wood, new THREE.TorusGeometry(0.55, 0.045, 6, 20), 0, DECK.quarter + 1.0, zw + 0.24);
    for (let i = 0; i < 8; i++) b.cyl(m.wood, 0.025, 0.025, 1.4, 0, DECK.quarter + 1.0, zw + 0.24, 0, 0, (i * Math.PI) / 8, 5);
    b.box(m.darkWood, 0.5, 0.75, 0.4, 0, DECK.quarter + 0.38, zw + 1.3);
    // 炮门、炮盖、炮口
    for (let i = 0; i < 6; i++) {
      const t = 0.355 + i * 0.066, h = hullAt(t, 1.8);
      for (const sgn of [-1, 1]) {
        b.box(m.darkWood, 0.14, 0.82, 0.82, sgn * (h.x - 0.02), 1.82, h.z);
        b.box(M.redLid, 0.07, 0.78, 0.78, sgn * (h.x + 0.36), 2.52, h.z, 0, 0, sgn * 0.95);
        b.cyl(m.iron, 0.13, 0.17, 1.5, sgn * (h.x + 0.4), 1.8, h.z, 0, 0, sgn * -Math.PI / 2, 10);
        b.cyl(m.iron, 0.17, 0.17, 0.1, sgn * (h.x + 1.12), 1.8, h.z, 0, 0, Math.PI / 2, 10);
      }
    }
    this.gunPorts = Array.from({ length: 6 }, (_, i) => { const t = 0.355 + i * 0.066, h = hullAt(t, 1.8); return V(h.x + 1.2, 1.8, h.z); });
    // 艏饰像与锚
    const zb = zOf(1) + 2.3;
    b.add(m.gold, new THREE.SphereGeometry(0.42, 10, 8), 0, 5.0, zb + 0.2, 0.5, 0, 0, 0.8, 1.9, 0.9);
    b.add(m.gold, new THREE.SphereGeometry(0.26, 10, 8), 0, 5.95, zb + 0.75);
    b.add(m.gold, new THREE.ConeGeometry(0.2, 0.9, 6), 0, 6.1, zb + 0.35, -0.9, 0, 0);
    const ah = hullAt(0.9, 3.4);
    b.cyl(m.iron, 0.05, 0.05, 1.9, ah.x + 0.25, 3.4, ah.z, 0, 0, 0, 6).cyl(m.wood, 0.07, 0.07, 1.5, ah.x + 0.25, 4.25, ah.z, Math.PI / 2, 0, 0, 6);
    b.beam(m.iron, V(ah.x + 0.25, 2.45, ah.z), V(ah.x + 0.25, 2.95, ah.z + 0.62), 0.05, 0.03).beam(m.iron, V(ah.x + 0.25, 2.45, ah.z), V(ah.x + 0.25, 2.95, ah.z - 0.62), 0.05, 0.03);
    // 船艉灯
    this.lamps = [];
    const zs = hullAt(0, sheer(0)).z - 0.25, ys = sheer(0);
    for (const [x, h] of [[0, 1.5], [-2.3, 1.05], [2.3, 1.05]]) {
      b.cyl(m.iron, 0.035, 0.035, h, x, ys + h / 2, zs, 0, 0, 0, 5);
      b.cyl(m.iron, 0.05, 0.2, 0.22, x, ys + h + 0.6, zs, 0, 0, 0, 6).cyl(m.iron, 0.2, 0.14, 0.08, x, ys + h, zs, 0, 0, 0, 6);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.46, 6), M.lamp);
      lamp.position.set(x, ys + h + 0.27, zs);
      g.add(lamp); this.lamps.push(lamp);
    }
    const deckLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.3, 6), M.lamp);
    deckLamp.position.set(0.55, DECK.waist + 2.5, zOf(0.52) + 0.2);
    g.add(deckLamp);
    this.lights = [new THREE.PointLight(0xffa450, 0, 34, 2), new THREE.PointLight(0xffa450, 0, 26, 2)];
    this.lights[0].position.set(0, ys + 1.9, zs + 0.4);
    this.lights[1].position.copy(deckLamp.position).add(V(0.3, 0, 0.3));
    g.add(this.lights[0], this.lights[1]);

    // 甲板陈设
    const put = (o, x, y, z, ry = 0, s = 1, rz = 0) => { o.position.set(x, y, z); o.rotation.set(0, ry, rz); o.scale.setScalar(s); g.add(o); };
    put(barrel(), 2.9, DECK.waist + 0.5, zOf(0.47), 0.4); put(barrel(), 3.0, DECK.waist + 0.5, zOf(0.495), 1.9); put(barrel(), 2.3, DECK.waist + 0.5, zOf(0.483), 2.2);
    put(barrel(), -3.0, DECK.waist + 0.39, zOf(0.66), 0.3, 1, Math.PI / 2);
    put(crate(), -2.8, DECK.waist + 0.5, zOf(0.45), 0.2); put(crate(), -2.9, DECK.waist + 0.4, zOf(0.485), 0.9, 0.8); put(crate(), -2.75, DECK.waist + 1.35, zOf(0.452), 0.5, 0.7);
    put(crate(), 2.4, DECK.fore + 0.4, zOf(0.8), 0.3, 0.8); put(barrel(), -2.2, DECK.quarter + 0.5, zOf(0.29), 0);
    put(dinghy(), 0, DECK.waist + 0.66, zOf(0.665), 0, 0.9);
    for (const dz of [-1.1, 1.1]) b.box(m.darkWood, 1.3, 0.22, 0.16, 0, DECK.waist + 0.11, zOf(0.665) + dz);
    g.add(b.build());
  }

  _buildRig(m) {
    const M = this.mats, g = this.group, rig = new Builder();
    const masts = [
      { name: 'fore', t: 0.79, deck: DECK.fore, H: 26.5, hw: [7.2, 5.5, 3.7] },
      { name: 'main', t: 0.52, deck: DECK.waist, H: 30.5, hw: [8.3, 6.3, 4.2] },
      { name: 'mizzen', t: 0.22, deck: DECK.quarter, H: 21, hw: [5.4, 4.3, 0] },
    ];
    this.masts = masts;
    for (const ms of masts) {
      const z = zOf(ms.t), D = ms.deck, H = ms.H;
      rig.beam(m.wood, V(0, D - 2, z), V(0, D + 0.54 * H, z), 0.44, 0.34, 12);
      rig.beam(m.wood, V(0, D + 0.46 * H, z + 0.3), V(0, D + 0.84 * H, z + 0.3), 0.26, 0.19, 10);
      if (ms.hw[2]) rig.beam(m.wood, V(0, D + 0.78 * H, z), V(0, D + 1.03 * H, z), 0.16, 0.08, 8);
      else rig.beam(m.wood, V(0, D + 0.78 * H, z), V(0, D + 0.95 * H, z), 0.14, 0.08, 8);
      rig.cyl(m.darkWood, 1.3, 1.15, 0.14, 0, D + 0.5 * H, z + 0.15, 0, 0, 0, 14);
      rig.add(m.darkWood, new THREE.TorusGeometry(1.28, 0.04, 5, 18), 0, D + 0.5 * H + 0.95, z + 0.15, Math.PI / 2);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; rig.cyl(m.wood, 0.03, 0.03, 0.95, Math.cos(a) * 1.28, D + 0.5 * H + 0.5, z + 0.15 + Math.sin(a) * 1.28, 0, 0, 0, 4); }
      rig.cyl(m.darkWood, 0.5, 0.5, 0.1, 0, D + 0.8 * H, z + 0.15, 0, 0, 0, 8);
      rig.add(m.gold, new THREE.SphereGeometry(0.12, 8, 6), 0, D + (ms.hw[2] ? 1.035 : 0.955) * H, z);

      // 横桁与方帆放在可转桁的组里
      const yg = new THREE.Group(); yg.position.set(0, 0, z); g.add(yg);
      const yb = new Builder();
      const ys = ms.name === 'mizzen' ? [0.5, 0.8] : [0.42, 0.74, 0.96];
      const sails = [];
      ys.forEach((f, i) => {
        const y = D + f * H, hw = ms.hw[i];
        yb.beam(m.wood, V(-hw, y, 0.42), V(0, y, 0.42), 0.09, 0.16, 8).beam(m.wood, V(0, y, 0.42), V(hw, y, 0.42), 0.16, 0.09, 8);
        yb.beam(m.rope, V(-hw * 0.95, y + 0.05, 0.42), V(0, y + 0.13 * H * (i === 0 ? 1 : 0.6), 0.2), 0.018).beam(m.rope, V(hw * 0.95, y + 0.05, 0.42), V(0, y + 0.13 * H * (i === 0 ? 1 : 0.6), 0.2), 0.018);
      });
      const sq = (yTop, hwTop, yBot, hwBot, depth, tier) => {
        const s = new Sail(M.sail, V(-hwTop * 0.95, yTop - 0.2, 0.5), V(hwTop * 0.95, yTop - 0.2, 0.5), V(-hwBot, yBot, 0.5), V(hwBot, yBot, 0.5), depth, tier);
        yg.add(s.mesh); sails.push(s); this.sails.push(s);
        const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, hwTop * 1.8, 8), M.sail);
        roll.rotation.z = Math.PI / 2; roll.position.set(0, yTop - 0.22, 0.5); yg.add(roll); s.roll = roll;
        s.local = (w, out) => out.copy(w).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -yg.rotation.y);
      };
      if (ms.name === 'mizzen') sq(D + 0.8 * H, ms.hw[1], D + 0.5 * H + 0.35, ms.hw[0] * 0.92, 1.3, 'top');
      else {
        sq(D + 0.42 * H, ms.hw[0], D + 2.5, ms.hw[0] * 1.02, 2.4, 'course');
        sq(D + 0.74 * H, ms.hw[1], D + 0.42 * H + 0.4, ms.hw[0] * 0.92, 1.9, 'top');
        sq(D + 0.96 * H, ms.hw[2], D + 0.74 * H + 0.35, ms.hw[1] * 0.9, 1.2, 'gallant');
      }
      yg.add(yb.build());
      this.yardGroups.push(yg);
      ms.z = z;

      // 侧支索 + 绳梯
      const yTop = D + 0.5 * H - 0.1, ySh = sheer(ms.t) - 0.25;
      for (const sgn of [-1, 1]) {
        const pts = [];
        for (let k = 0; k < 5; k++) {
          const tt = ms.t - 0.012 - k * 0.019, h = hullAt(tt, ySh);
          const lo = V(sgn * (h.x + 0.42), ySh, h.z), hi = V(sgn * 0.5, yTop, z - 0.1 - k * 0.07);
          rig.beam(m.rope, lo, hi, 0.03, 0.03, 4); pts.push([lo, hi]);
        }
        const h0 = hullAt(ms.t - 0.05, ySh);
        rig.box(m.darkWood, 0.5, 0.09, 3.6, sgn * (h0.x + 0.22), ySh - 0.05, h0.z);
        for (let f = 0.06; f < 0.97; f += 0.036) for (let k = 0; k < 4; k++) rig.beam(m.rope, pts[k][0].clone().lerp(pts[k][1], f), pts[k + 1][0].clone().lerp(pts[k + 1][1], f), 0.012, 0.012, 3);
        // 后支索
        const hb = hullAt(ms.t - 0.14, ySh);
        rig.beam(m.rope, V(sgn * (hb.x + 0.1), sheer(ms.t - 0.14), hb.z), V(sgn * 0.2, D + 0.82 * H, z + 0.25), 0.022, 0.022, 4);
      }
    }
    const [fore, main, miz] = masts;
    // 艏斜桅与支索
    const bs0 = V(0, 5.3, zOf(0.94)), bs1 = V(0, 9.7, zOf(1) + 12);
    rig.beam(m.wood, bs0, bs1, 0.36, 0.17, 10);
    rig.beam(m.wood, V(-3.2, 7.3, zOf(1) + 5.6), V(3.2, 7.3, zOf(1) + 5.6), 0.1, 0.1, 6);
    const bsp = (f) => bs0.clone().lerp(bs1, f);
    const stay = (a, b2, r = 0.028) => rig.beam(m.rope, a, b2, r, r, 4);
    stay(V(0, fore.deck + 0.5 * fore.H, fore.z + 0.4), bsp(0.55)); stay(V(0, fore.deck + 0.82 * fore.H, fore.z + 0.4), bsp(0.98));
    stay(V(0, fore.deck + 1.0 * fore.H, fore.z), bsp(1.0), 0.02);
    stay(V(0, main.deck + 0.5 * main.H, main.z + 0.4), V(0, fore.deck + 2.5, fore.z - 0.5)); stay(V(0, main.deck + 0.82 * main.H, main.z + 0.4), V(0, fore.deck + 0.5 * fore.H, fore.z - 0.4));
    stay(V(0, miz.deck + 0.5 * miz.H, miz.z + 0.4), V(0, main.deck + 7, main.z - 0.45)); stay(V(0, miz.deck + 0.93 * miz.H, miz.z), V(0, main.deck + 0.5 * main.H, main.z - 0.4), 0.02);
    stay(bsp(0.6), V(0, 1.2, zOf(1) + 1.2), 0.03);
    // 后桅斜桁帆的桁与帆杆
    const throat = V(0, miz.deck + 0.56 * miz.H, miz.z - 0.45), peak = V(0, miz.deck + 0.84 * miz.H, miz.z - 6.4);
    const tack = V(0, miz.deck + 2.3, miz.z - 0.45), clew = V(0, miz.deck + 2.7, miz.z - 8.0);
    rig.beam(m.wood, throat, peak.clone().add(V(0, 0.2, -0.5)), 0.12, 0.07, 6).beam(m.wood, tack, clew.clone().add(V(0, 0.05, -0.6)), 0.14, 0.09, 6);
    stay(peak, V(0, miz.deck + 0.93 * miz.H, miz.z), 0.02);
    g.add(rig.build());

    // 纵帆：三角帆 ×2、斜桁帆
    const fa = (TL, TR, BL, BR, depth, tier) => { const s = new Sail(M.sail, TL, TR, BL, BR, depth, tier, 8, 8); s.local = (w, out) => out.copy(w); g.add(s.mesh); this.sails.push(s); };
    const head1 = V(0, fore.deck + 0.8 * fore.H, fore.z + 0.45);
    fa(head1, head1, bsp(0.95).add(V(0, -0.25, 0)), V(0, fore.deck + 3.2, fore.z + 2.2), 1.5, 'jib2');
    const head2 = V(0, fore.deck + 0.52 * fore.H, fore.z + 0.45);
    fa(head2, head2, bsp(0.56).add(V(0, -0.2, 0)), V(0, fore.deck + 2.6, fore.z + 1.2), 1.2, 'jib');
    fa(peak, throat, clew, tack, 1.5, 'spanker');

    // 主桅顶海盗旗 + 前桅长旒
    const mkFlag = (mat, w, h, nu, nv, x, y, z) => {
      const geo = new THREE.PlaneGeometry(w, h, nu, nv);
      geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
      const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
      const grp = new THREE.Group(); grp.position.set(x, y, z); grp.add(mesh); g.add(grp);
      return { grp, geo, w, h, nu, nv, base: geo.attributes.position.array.slice() };
    };
    const ty = main.deck + 1.035 * main.H;
    const pole = new Builder(); pole.cyl(m.wood, 0.03, 0.04, 2.6, 0, ty + 1.3, main.z, 0, 0, 0, 5); g.add(pole.build());
    this.flag = mkFlag(M.flag, 3.4, 2.1, 18, 10, 0, ty + 2.6, main.z);
    this.pennant = mkFlag(M.pennant, 5.5, 0.42, 22, 2, 0, fore.deck + 1.03 * fore.H + 0.2, fore.z);
    this.anchors = {
      deck: V(-1.9, DECK.quarter + 1.78, zOf(0.278)),
      mast: V(0, main.deck + 1.035 * main.H + 0.9, main.z + 0.5),
      bow: V(0, DECK.fore + 1.8, zOf(0.93)),
    };
  }

  _buildBody() {
    const mass = 4.0e5, r = 2.4, y = 0.5, restFrac = (0 - y + r) / (2 * r);
    const vTot = mass / (1000 * restFrac);
    const pts = [];
    for (const t of [0.06, 0.2, 0.35, 0.5, 0.65, 0.8, 0.93]) {
      const hb = halfBeam(t);
      for (const sx of [-0.7, 0, 0.7]) pts.push({ x: sx * hb, y, z: zOf(t), r, vol: hb });
    }
    const sum = pts.reduce((s, p) => s + p.vol, 0);
    for (const p of pts) p.vol = (p.vol / sum) * vTot;
    const kHeave = (1000 * 9.81 * vTot) / (2 * r);
    this.rollK = pts.reduce((s, p) => s + ((1000 * 9.81 * p.vol) / (2 * r)) * p.x * p.x, 0) + mass * 9.81 * y;
    this.body = new Body({
      mass, inertia: [mass * (0.25 * SHIP_L) ** 2, mass * (0.25 * SHIP_L) ** 2, mass * (0.45 * SHIP_B) ** 2],
      points: pts, dampV: 2 * 0.62 * Math.sqrt(kHeave * mass), dampH: 0.12 * Math.sqrt(kHeave * mass),
      angDamp: [0.75, 0.5, 0.55], radius: 20,
    });
    this.body.pos.set(0, 0, 0);
  }

  /** 物理步之前：帆力、舵、风倾力矩 */
  control(dt, wx, wz, wind, time) {
    const b = this.body, f = this._f.set(0, 0, 1).applyQuaternion(b.quat);
    const fl = Math.hypot(f.x, f.z) || 1, fx = f.x / fl, fz = f.z / fl;
    const sx = fz, sz = -fx; // 水平侧向（体 +x 的水平投影）
    const vf = b.vel.x * fx + b.vel.z * fz, vl = b.vel.x * sx + b.vel.z * sz;
    this.speed = vf;
    const sailing = this.mode === 'sail';
    // 自动驾驶：保持后舷受风并缓慢摆动航向
    const windHeading = Math.atan2(wx, wz);
    this.heading = windHeading + 0.75 * Math.sin(time * 0.021) + 0.25 * Math.sin(time * 0.057 + 1.3) + 0.45;
    const hd = Math.atan2(fx, fz);
    const vT = sailing ? this.sailSet * clamp(0.38 * wind, 1.6, 6.8) : 0;
    const acc = (vT - vf) * 0.6;
    b.extF.x += b.mass * (acc * fx - vl * 0.9 * sx); b.extF.z += b.mass * (acc * fz - vl * 0.9 * sz);
    const Iy = 1 / b.invI.y;
    const err = angDiff(this.heading, hd);
    b.extT.y += Iy * (clamp(err, -0.6, 0.6) * 0.16 * (sailing ? 0.35 + Math.min(1, Math.abs(vf) / 3) : 0) - 0.5 * b.ang.y);
    // 风倾：向下风一侧倾斜
    const wl = wx * sx + wz * sz;
    const heel = clamp(0.0006 * wind * wind * (0.3 + 0.7 * this.sailSet), 0, 0.2) * wl;
    b.extT.x -= fx * this.rollK * heel; b.extT.z -= fz * this.rollK * heel;
    this.heel = Math.asin(clamp(this._s.set(1, 0, 0).applyQuaternion(b.quat).y, -1, 1));
  }

  /** 物理步之后：同步外观、帆、旗、灯 */
  update(dt, time, wx, wz, wind, night, gloom = 0) {
    night = Math.max(night, gloom * 0.55);
    const b = this.body;
    this.group.position.copy(b.pos); this.group.quaternion.copy(b.quat);
    // 视风（船体坐标）
    this._qi.copy(b.quat).invert();
    const aw = this._wind.set(wx * wind - b.vel.x, 0, wz * wind - b.vel.z).applyQuaternion(this._qi);
    const U = wind, anchored = this.mode !== 'sail';
    const sets = {
      course: 1 - 0.45 * smooth(12, 14.5, U) - 0.5 * smooth(18, 20.5, U),
      top: 1 - 0.38 * smooth(16.5, 19, U) - 0.14 * smooth(23, 26, U),
      gallant: 1 - 0.95 * smooth(10.5, 13.5, U),
      jib: 1, jib2: 1 - 0.95 * smooth(17, 20, U), spanker: 1 - 0.5 * smooth(15, 18, U),
    };
    let sum = 0;
    // 转桁：让帆面法线尽量对准视风
    const wa = Math.atan2(aw.x, aw.z);
    const brace = clamp(Math.abs(wa) < Math.PI / 2 ? wa : wa - Math.sign(wa) * Math.PI, -0.62, 0.62);
    for (const yg of this.yardGroups) yg.rotation.y = damp(yg.rotation.y, anchored ? 0 : brace * 0.8, 2.5, dt);
    for (const s of this.sails) {
      const target = anchored ? 0.05 : Math.max(0.05, sets[s.tier]);
      s.update(time, s.local(aw, this._tmp), target, dt);
      sum += s.set;
      if (s.roll) { const k = 0.35 + 1.1 * (1 - s.set); s.roll.scale.set(k, 1, k); }
    }
    this.sailSet = sum / this.sails.length;
    this._flag(this.flag, time, aw, 1); this._flag(this.pennant, time * 1.3, aw, 0.5);
    const lampI = 0.35 + 5.5 * night, fl = 0.9 + 0.1 * Math.sin(time * 11.3) * Math.sin(time * 7.1);
    this.mats.lamp.emissiveIntensity = lampI * fl;
    materials().lamp.emissiveIntensity = lampI * fl;
    this.mats.stern.emissiveIntensity = 0.06 + 1.5 * night;
    this.mats.window.emissiveIntensity = 0.1 + 2.2 * night;
    this.lights[0].intensity = 3.2 * night * fl; this.lights[1].intensity = 2.4 * night * fl;
  }

  _flag(F, time, aw, amp) {
    const sp = Math.hypot(aw.x, aw.z), k = clamp(sp / 7, 0, 1);
    // 平面 +x 指向下风
    F.grp.rotation.y = Math.atan2(-aw.z, aw.x);
    const p = F.geo.attributes.position, base = F.base;
    for (let i = 0; i < p.count; i++) {
      const u = base[i * 3] / F.w + 0.5, v = base[i * 3 + 1] / F.h;
      const wave = Math.sin(u * 8.5 - time * (5 + sp * 0.6) + v * 2.2) * 0.2 + Math.sin(u * 17 - time * 13 + v * 5) * 0.06;
      p.setXYZ(i, u * F.w * (0.55 + 0.45 * k), base[i * 3 + 1] - F.h * 0.5 - u * u * F.w * 0.75 * (1 - k), wave * u * amp * (0.25 + 0.75 * k) * F.w * 0.3);
    }
    p.needsUpdate = true;
    F.geo.computeVertexNormals();
  }

  /** 给尾流图盖章：艏浪、舷侧、艉流 */
  stampWake(wake, dt) {
    const b = this.body, sp = Math.abs(this.speed), p = this._tmp;
    const put = (x, y, z, r, s) => { p.set(x, y, z).applyQuaternion(b.quat).add(b.pos); wake.stamp(p.x, p.z, r, s * dt); };
    put(0, 0, zOf(0.97), 2.6, 0.6 * sp + 4 * b.slam + 0.15);
    for (const t of [0.8, 0.6, 0.4, 0.2]) { const h = hullAt(t, 0); put(h.x + 0.6, 0, h.z, 1.5, 0.22 * sp + 0.06); put(-h.x - 0.6, 0, h.z, 1.5, 0.22 * sp + 0.06); }
    put(0, 0, zOf(0) - 1.5, 3.0, 0.3 * sp);
    put(0, 0, zOf(0) - 4.5, 2.6, 0.14 * sp);
  }
}
