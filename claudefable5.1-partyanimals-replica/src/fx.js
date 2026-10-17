// 特效:实例化粒子池、命中冲击环、晕眩星星、名牌。
import * as THREE from 'three';

const MAXP = 600;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.parts = [];
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.inst = new THREE.InstancedMesh(geo, mat, MAXP);
    this.inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3);
    this.inst.frustumCulled = false;
    this.inst.count = 0;
    scene.add(this.inst);
    this.rings = [];
    this.ringGeo = new THREE.TorusGeometry(1, 0.08, 6, 32);
    this.starGroups = new Map();
    this.labels = [];
  }

  emit(pos, { n = 10, color = 0xffffff, speed = 3, size = 0.08, life = 0.6, up = 1, gravity = -9, spread = 1, drag = 1.5 }) {
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= MAXP) this.parts.shift();
      const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.3) * spread;
      const sp = speed * (0.5 + Math.random());
      this.parts.push({
        x: pos.x, y: pos.y, z: pos.z,
        vx: Math.cos(a) * Math.cos(e) * sp, vy: (Math.sin(e) + up * 0.5) * sp, vz: Math.sin(a) * Math.cos(e) * sp,
        life, t: life * (0.6 + Math.random() * 0.4), size: size * (0.6 + Math.random() * 0.8), color: typeof color === 'function' ? color() : color, g: gravity, drag,
      });
    }
  }

  hit(pos, power = 1, big = false) {
    this.emit(pos, { n: big ? 18 : 9, color: () => [0xffe066, 0xffffff, 0xff9f43][Math.floor(Math.random() * 3)], speed: 2.5 + power, size: 0.07 + power * 0.02, life: 0.45, gravity: -6 });
    this.ring(pos, big ? 0xffd166 : 0xffffff, 0.3 + power * 0.1, 0.25);
  }
  puff(pos, n = 8, color = 0xf5f5f5) { this.emit(pos, { n, color, speed: 1.4, size: 0.1, life: 0.7, gravity: -1, up: 0.6 }); }
  sparks(pos) { this.emit(pos, { n: 22, color: () => [0x9bf6ff, 0xffffff, 0x4cc9f0][Math.floor(Math.random() * 3)], speed: 6, size: 0.04, life: 0.35, gravity: -4, spread: 2 }); }
  splash(pos, color = 0x7fd3ff) { this.emit(pos, { n: 26, color, speed: 4, size: 0.1, life: 0.9, up: 2.2, gravity: -12 }); this.ring(pos, color, 0.6, 0.6); }
  sizzle(pos) { this.emit(pos, { n: 4, color: () => [0xff7b00, 0xffd166, 0xffffff][Math.floor(Math.random() * 3)], speed: 1, size: 0.05, life: 0.5, gravity: 4, up: 2 }); }
  explosion(pos, r = 2.8) {
    this.emit(pos, { n: 60, color: () => [0xff6b00, 0xffd166, 0xffffff, 0x333333][Math.floor(Math.random() * 4)], speed: 7, size: 0.18, life: 0.9, up: 1.2, gravity: -3, spread: 2.5 });
    this.ring(pos, 0xffaa33, r, 0.45); this.ring(pos, 0xffffff, r * 0.6, 0.3);
  }
  confetti(pos) { this.emit(pos, { n: 80, color: () => [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93][Math.floor(Math.random() * 5)], speed: 5, size: 0.08, life: 2.2, up: 2.5, gravity: -4, spread: 2, drag: 2 }); }

  ring(pos, color, radius, life) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }));
    m.position.set(pos.x, pos.y, pos.z);
    m.lookAt(pos.x, pos.y + 1, pos.z);
    m.scale.setScalar(0.1);
    this.scene.add(m);
    this.rings.push({ m, t: 0, life, radius });
  }

  // 头顶星星
  stars(animal, on) {
    let g = this.starGroups.get(animal.id);
    if (on && !g) {
      g = new THREE.Group();
      const geo = new THREE.OctahedronGeometry(0.07, 0);
      for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false })); s.scale.set(1, 1.5, 0.5); g.add(s); }
      this.scene.add(g); this.starGroups.set(animal.id, { g, animal });
    } else if (!on && g) { this.scene.remove(g.g); this.starGroups.delete(animal.id); }
  }

  label(text, color = '#fff', sub = '') {
    const c = document.createElement('canvas'); c.width = 256; c.height = 80;
    const g = c.getContext('2d');
    g.font = 'bold 40px "Segoe UI", "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeText(text, 128, 34); g.fillStyle = color; g.fillText(text, 128, 34);
    if (sub) { g.font = 'bold 22px sans-serif'; g.strokeText(sub, 128, 66); g.fillStyle = '#fff'; g.fillText(sub, 128, 66); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
    sp.scale.set(1.1, 0.34, 1);
    sp.renderOrder = 10;
    this.scene.add(sp);
    this.labels.push(sp);
    return sp;
  }
  removeLabel(sp) { this.scene.remove(sp); sp.material.map.dispose(); sp.material.dispose(); const i = this.labels.indexOf(sp); if (i >= 0) this.labels.splice(i, 1); }

  update(dt, time) {
    // 粒子
    let n = 0;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.t -= dt;
      if (p.t <= 0) { this.parts.splice(i, 1); continue; }
      p.vy += p.g * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = p.t / p.life;
      _p.set(p.x, p.y, p.z); _s.setScalar(p.size * Math.min(1, k * 3));
      _m.compose(_p, _q, _s);
      this.inst.setMatrixAt(n, _m);
      _c.set(p.color);
      this.inst.setColorAt(n, _c);
      n++;
    }
    this.inst.count = n;
    this.inst.instanceMatrix.needsUpdate = true;
    if (this.inst.instanceColor) this.inst.instanceColor.needsUpdate = true;
    // 冲击环
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) { this.scene.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); continue; }
      r.m.scale.setScalar(0.1 + r.radius * Math.sqrt(k));
      r.m.material.opacity = 0.9 * (1 - k);
    }
    // 星星
    for (const { g, animal } of this.starGroups.values()) {
      if (!animal.bodies) continue;
      const h = animal.bodies.head.translation();
      g.position.set(h.x, h.y + 0.38, h.z);
      g.children.forEach((s, i) => { const a = time * 4 + (i / g.children.length) * Math.PI * 2; s.position.set(Math.cos(a) * 0.3, Math.sin(a * 2) * 0.04, Math.sin(a) * 0.3); s.rotation.y = a; });
    }
  }

  clear() {
    this.parts.length = 0;
    for (const r of this.rings) { this.scene.remove(r.m); r.m.material.dispose(); }
    this.rings.length = 0;
    for (const { g } of this.starGroups.values()) this.scene.remove(g);
    this.starGroups.clear();
    for (const l of [...this.labels]) this.removeLabel(l);
  }
}
