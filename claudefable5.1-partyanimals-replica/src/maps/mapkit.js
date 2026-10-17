// 地图工具:网格 + 碰撞体一起生成、天空渐变、液面波浪、地图基类。
import * as THREE from 'three';
import { RAPIER, GROUPS } from '../physics.js';

const _q = new THREE.Quaternion();
export const std = (color, rough = 0.85, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });

export class MapBase {
  constructor(game, def) {
    this.game = game; this.phys = game.phys; this.scene = game.scene;
    this.def = def; this.id = def.id;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.spawns = [];
    this.weaponSpawns = [];
    this.props = [];
    this.killY = -3;
    this.gravity = -18;
    this.bodies = [];     // 需要清理的刚体
    this.colliders = [];  // 挂在 ground 上的碰撞体
    this.t = 0;
    this.sun = { color: 0xfff1d6, intensity: 2.4, pos: [12, 20, 8] };
    this.hemi = { sky: 0xbfd9ff, ground: 0x6b5a4a, intensity: 0.9 };
    this.fog = null;
    this.cameraHint = null;
  }

  // 盒体:网格 + 碰撞体。opts: color, material, body(运动学刚体), quat, friction, tag, belt, grabbable, slippery, bouncy, noMesh, noCollider, receive
  box(w, h, d, pos, opts = {}) {
    let mesh = null;
    if (!opts.noMesh) {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), opts.material || std(opts.color ?? 0x999999, opts.rough ?? 0.85, opts.metal ?? 0));
      mesh.castShadow = opts.castShadow !== false; mesh.receiveShadow = true;
      if (opts.body) { const bp = opts.body.translation(); mesh.position.set(pos.x - bp.x, pos.y - bp.y, pos.z - bp.z); (opts.bodyGroup || this.group).add(mesh); }
      else { mesh.position.set(pos.x, pos.y, pos.z); this.group.add(mesh); }
      if (opts.quat) mesh.quaternion.copy(opts.quat);
    }
    let collider = null;
    if (!opts.noCollider) {
      let cp = pos;
      if (opts.body) { const bp = opts.body.translation(); cp = { x: pos.x - bp.x, y: pos.y - bp.y, z: pos.z - bp.z }; }
      collider = this.phys.box(w / 2, h / 2, d / 2, cp, opts.quat, { body: opts.body, friction: opts.friction, restitution: opts.restitution, tag: opts.tag, belt: opts.belt, grabbable: opts.grabbable, kind: 'env' });
      const info = this.phys.info(collider);
      info.slippery = !!opts.slippery; info.bouncy = !!opts.bouncy; info.map = this; info.data = opts.data; info.vel = opts.vel;
      if (!opts.body) this.colliders.push(collider);
    }
    return { mesh, collider };
  }

  cylinder(r, h, pos, opts = {}) {
    let mesh = null;
    if (!opts.noMesh) {
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(opts.rTop ?? r, r, h, opts.seg || 24), opts.material || std(opts.color ?? 0x999999, opts.rough ?? 0.85, opts.metal ?? 0));
      mesh.castShadow = true; mesh.receiveShadow = true;
      if (opts.body) { const bp = opts.body.translation(); mesh.position.set(pos.x - bp.x, pos.y - bp.y, pos.z - bp.z); (opts.bodyGroup || this.group).add(mesh); }
      else { mesh.position.set(pos.x, pos.y, pos.z); this.group.add(mesh); }
    }
    let collider = null;
    if (!opts.noCollider) {
      let cp = pos;
      if (opts.body) { const bp = opts.body.translation(); cp = { x: pos.x - bp.x, y: pos.y - bp.y, z: pos.z - bp.z }; }
      collider = this.phys.cylinder(h / 2, r, cp, undefined, { body: opts.body, friction: opts.friction, tag: opts.tag, grabbable: opts.grabbable });
      const info = this.phys.info(collider); info.slippery = !!opts.slippery; info.map = this; info.data = opts.data;
      if (!opts.body) this.colliders.push(collider);
    }
    return { mesh, collider };
  }

  // 凸包碰撞体(扇形等)
  convex(geometry, pos, opts = {}) {
    let verts;
    if (geometry instanceof Float32Array) verts = geometry;
    else { const g = geometry.index ? geometry.toNonIndexed() : geometry; verts = new Float32Array(g.attributes.position.array); }
    const d = RAPIER.ColliderDesc.convexHull(verts).setTranslation(pos.x, pos.y, pos.z).setFriction(opts.friction ?? 0.9).setCollisionGroups(GROUPS.env);
    const c = this.phys.world.createCollider(d, opts.body || this.phys.ground);
    this.phys.setInfo(c, { kind: 'env', tag: opts.tag, grabbable: opts.grabbable !== false, slippery: !!opts.slippery, bouncy: false, map: this, data: opts.data });
    if (!opts.body) this.colliders.push(c);
    return c;
  }

  kinematic(pos) { const b = this.phys.kinematic(pos); this.bodies.push(b); return b; }

  // 运动学刚体 + 它的网格组一起移动
  moveKinematic(body, group, pos, quat) {
    body.setNextKinematicTranslation(pos);
    if (quat) body.setNextKinematicRotation(quat);
    group.position.set(pos.x, pos.y, pos.z);
    if (quat) group.quaternion.set(quat.x, quat.y, quat.z, quat.w);
  }

  sky(top, mid, bottom) {
    const geo = new THREE.SphereGeometry(300, 24, 12);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(top) }, mid: { value: new THREE.Color(mid) }, bottom: { value: new THREE.Color(bottom) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top, mid, bottom; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.6)) : mix(mid, bottom, pow(-h, 0.5)); gl_FragColor = vec4(c, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; this.group.add(m); return m;
  }

  // 液面:顶点波浪 + 双色(用于鸳鸯锅)
  liquid(size, y, colorA, colorB = colorA, opts = {}) {
    const geo = new THREE.PlaneGeometry(size, size, 64, 64);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { uTime: { value: 0 }, cA: { value: new THREE.Color(colorA) }, cB: { value: new THREE.Color(colorB) }, uSplit: { value: opts.split ? 1 : 0 }, uAmp: { value: opts.amp ?? 0.08 }, uAlpha: { value: opts.alpha ?? 0.92 }, uFoam: { value: new THREE.Color(opts.foam ?? 0xffffff) } },
      vertexShader: `uniform float uTime; uniform float uAmp; varying vec2 vUv; varying float vH;
        void main(){ vUv = uv; vec3 p = position; float h = sin(p.x*1.3+uTime*1.7)*0.5 + sin(p.y*1.7-uTime*1.3)*0.3 + sin((p.x+p.y)*0.8+uTime*0.9)*0.2; p.z += h*uAmp; vH = h; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
      fragmentShader: `uniform vec3 cA, cB, uFoam; uniform float uSplit, uAlpha, uTime; varying vec2 vUv; varying float vH;
        void main(){ float side = uSplit > 0.5 ? smoothstep(0.48, 0.52, vUv.x + sin(vUv.y*6.283+uTime*0.3)*0.04) : 0.0; vec3 c = mix(cA, cB, side); c += uFoam * smoothstep(0.55, 0.95, vH) * 0.25; c *= 0.85 + 0.15*vH; gl_FragColor = vec4(c, uAlpha);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    });
    const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = false; this.group.add(m);
    this.liquidMat = mat;
    return m;
  }

  // 子类覆盖
  build() {}
  update(dt) { this.t += dt; if (this.liquidMat) this.liquidMat.uniforms.uTime.value = this.t; }
  aiHint() { return null; }
  check(animal) { const p = animal.pos; if (p.y < this.killY) return 'fall'; return null; }
  onSudden() {}
  // 给站在带上的道具加速(由子类调用)
  beltItems(items, bounds, vel, topY) {
    for (const it of items) {
      const p = it.pos;
      if (it.held) continue;
      if (p.x > bounds.x0 && p.x < bounds.x1 && p.z > bounds.z0 && p.z < bounds.z1 && Math.abs(p.y - topY) < 0.6) {
        const v = it.body.linvel();
        it.body.setLinvel({ x: v.x + (vel.x - v.x) * 0.2, y: v.y, z: v.z + (vel.z - v.z) * 0.2 }, true);
      }
    }
  }

  dispose() {
    for (const c of this.colliders) this.phys.removeCollider(c);
    for (const b of this.bodies) this.phys.removeBody(b);
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } });
  }
}

export const quatY = (a) => _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a).clone();
export const ring = (n, r, y = 0, offset = 0) => Array.from({ length: n }, (_, i) => { const a = offset + (i / n) * Math.PI * 2; return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) }; });
