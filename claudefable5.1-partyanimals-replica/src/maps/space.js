// 太空站:低重力圆形甲板,外圈栏杆有缺口。中央气闸定时打开,把附近的一切往里吸,被吸进去就飘向太空。
// 突然死亡:气闸循环更快、开得更久,栏杆全部收回。
import * as THREE from 'three';
import { MapBase, std } from './mapkit.js';

export const def = {
  id: 'space', name: '太空站', color: '#7b61ff',
  desc: '低重力甲板,跳得又高又慢。中央气闸打开时会把附近的人和道具都吸进太空,抓住栏杆能救命。',
  sudden: '气闸循环更快、开得更久,栏杆全部收回。',
  create: (game) => new SpaceMap(game, def),
};

const R = 6.2, HATCH_R = 1.7;

class SpaceMap extends MapBase {
  build() {
    this.killY = -9;
    this.gravity = -7.5;
    this.sun = { color: 0xffffff, intensity: 2.8, pos: [-14, 10, 16] };
    this.hemi = { sky: 0x3a4a8a, ground: 0x101828, intensity: 0.6 };
    this.sky(0x02030a, 0x070a1a, 0x02030a);
    // 星空
    const sg = new THREE.BufferGeometry();
    const pts = new Float32Array(1500 * 3);
    for (let i = 0; i < 1500; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(250); pts.set([v.x, v.y, v.z], i * 3); }
    sg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: true, toneMapped: false })); this.group.add(stars);
    // 地球
    const earth = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), std(0x2f6fd6, 0.9, 0, { emissive: 0x0a2a5a, emissiveIntensity: 0.4 })); earth.position.set(40, -110, -90); this.group.add(earth);
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(61, 48, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 1 })); clouds.position.copy(earth.position); this.group.add(clouds); this.clouds = clouds;
    // 甲板(圆盘用多边形盒子拼)
    const deckMat = std(0x9aa3b5, 0.5, 0.5);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.5, 48), deckMat); deck.position.y = -0.25; deck.receiveShadow = true; deck.castShadow = true; this.group.add(deck);
    // 碰撞:环形用 12 段盒子 + 中央气闸盖
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const rMid = (HATCH_R + R) / 2, w = (R - HATCH_R) + 0.3, d = 2 * Math.PI * rMid / segs + 0.3;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
      this.box(w, 0.5, d, { x: Math.cos(a) * rMid, y: -0.25, z: Math.sin(a) * rMid }, { quat: q, noMesh: true, tag: 'deck', friction: 0.7 });
    }
    // 气闸盖(运动学,打开时移走)
    this.hatchBody = this.kinematic({ x: 0, y: 0, z: 0 });
    this.hatchGroup = new THREE.Group(); this.group.add(this.hatchGroup);
    this.cylinder(HATCH_R + 0.05, 0.5, { x: 0, y: -0.25, z: 0 }, { body: this.hatchBody, bodyGroup: this.hatchGroup, color: 0xff6b6b, rough: 0.5, metal: 0.4, tag: 'hatch', seg: 32 });
    const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(HATCH_R + 0.15, 0.1, 8, 40), std(0xffd166, 0.4, 0.6)); hatchRing.rotation.x = Math.PI / 2; hatchRing.position.y = 0.02; this.group.add(hatchRing); this.hatchRing = hatchRing;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(HATCH_R, HATCH_R, 6, 32, 1, true), std(0x151a2a, 0.9, 0, { side: THREE.BackSide })); shaft.position.y = -3.2; this.group.add(shaft);
    // 栏杆:8 段中留 3 个缺口
    this.rails = [];
    const railSegs = 8;
    for (let i = 0; i < railSegs; i++) {
      if (i === 1 || i === 4 || i === 6) continue;
      const a0 = (i / railSegs) * Math.PI * 2, a1 = ((i + 1) / railSegs) * Math.PI * 2;
      const body = this.kinematic({ x: 0, y: 0, z: 0 });
      const g = new THREE.Group(); this.group.add(g);
      for (const a of [a0 + 0.08, (a0 + a1) / 2, a1 - 0.08]) this.cylinder(0.05, 1.0, { x: Math.cos(a) * (R - 0.25), y: 0.5, z: Math.sin(a) * (R - 0.25) }, { body, bodyGroup: g, color: 0xdfe6f5, rough: 0.4, metal: 0.6, tag: 'rail', seg: 8 });
      const mid = (a0 + a1) / 2, len = (a1 - a0) * (R - 0.25);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -mid);
      this.box(0.08, 0.08, len, { x: Math.cos(mid) * (R - 0.25), y: 1.0, z: Math.sin(mid) * (R - 0.25) }, { body, bodyGroup: g, quat: q, color: 0xffd166, rough: 0.4, metal: 0.6, tag: 'rail' });
      this.box(0.06, 0.06, len, { x: Math.cos(mid) * (R - 0.25), y: 0.55, z: Math.sin(mid) * (R - 0.25) }, { body, bodyGroup: g, quat: q, color: 0xdfe6f5, rough: 0.4, metal: 0.6, tag: 'rail' });
      this.rails.push({ body, g, y: 0 });
    }
    // 太阳能板与模块(视觉)
    for (const s of [-1, 1]) { const panel = new THREE.Mesh(new THREE.BoxGeometry(14, 0.1, 3.5), std(0x1f3a8a, 0.3, 0.6, { emissive: 0x0a1a4a, emissiveIntensity: 0.3 })); panel.position.set(s * 14, -1.5, 0); this.group.add(panel); const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 8), std(0x888)); arm.rotation.z = Math.PI / 2; arm.position.set(s * 8, -1.5, 0); this.group.add(arm); }
    const module = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 10, 24), std(0xcfd6e6, 0.5, 0.5)); module.position.set(0, -6, -12); module.rotation.x = Math.PI / 2; this.group.add(module);
    // 警示灯
    this.warnLights = [];
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0 })); l.position.set(Math.cos(a) * (HATCH_R + 0.6), 0.1, Math.sin(a) * (HATCH_R + 0.6)); this.group.add(l); this.warnLights.push(l); }
    this.spawns = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + 0.2; return { x: Math.cos(a) * 4.2, y: 0.9, z: Math.sin(a) * 4.2, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) }; });
    this.weaponSpawns = Array.from({ length: 4 }, (_, i) => { const a = (i / 4) * Math.PI * 2; return { x: Math.cos(a) * 3.5, y: 7, z: Math.sin(a) * 3.5 }; });
    this.props = [{ type: 'crate', pos: { x: 3, y: 1, z: 3 } }, { type: 'barrel', pos: { x: -3, y: 1, z: -3 } }, { type: 'ball', pos: { x: -3, y: 1, z: 3 } }];
    this.hatch = { state: 'closed', t: 0, cool: 9, y: 0 };
  }

  update(dt) {
    super.update(dt);
    const sudden = this.game.sudden;
    this.clouds.rotation.y += dt * 0.01;
    const h = this.hatch;
    h.t += dt;
    let warn = 0;
    if (h.state === 'closed') { h.cool -= dt; if (h.cool <= 0) { h.state = 'warn'; h.t = 0; this.game.audio.play('alarm'); } }
    else if (h.state === 'warn') { warn = 0.5 + 0.5 * Math.sin(h.t * 16); if (h.t > 2) { h.state = 'open'; h.t = 0; this.game.audio.play('suck'); this.game.ui.toast('气闸打开!'); } }
    else if (h.state === 'open') {
      warn = 1;
      // 吸力
      const strength = sudden ? 1.35 : 1;
      for (const a of this.game.animals) {
        if (!a.alive) continue;
        const p = a.pos; const d = Math.hypot(p.x, p.z);
        if (d < 4.6) {
          const f = strength * (a.hanging ? 0.3 : 1) * 1.5 / (0.6 + d * 0.6);
          const nx = -p.x / (d + 1e-3), nz = -p.z / (d + 1e-3);
          a.bodies.torso.applyImpulse({ x: nx * f, y: d < HATCH_R ? -f * 1.5 : 0, z: nz * f }, true);
          if (d < HATCH_R + 0.3 && Math.random() < dt * 8) this.game.fx.puff({ x: p.x, y: p.y, z: p.z }, 2, 0x9bb0ff);
        }
      }
      for (const it of this.game.items.items) { const p = it.pos; const d = Math.hypot(p.x, p.z); if (d < 5 && !it.held) { const f = it.mass * 1.4 / (0.6 + d * 0.5); it.body.applyImpulse({ x: -p.x / (d + 1e-3) * f, y: d < HATCH_R ? -f : 0, z: -p.z / (d + 1e-3) * f }, true); } }
      if (Math.random() < dt * 30) { const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 3; this.game.fx.emit({ x: Math.cos(a) * r, y: 0.3 + Math.random(), z: Math.sin(a) * r }, { n: 1, color: 0x9bb0ff, speed: 0.1, size: 0.05, life: 0.6, gravity: 0, drag: 0 }); }
      if (h.t > (sudden ? 4.5 : 3)) { h.state = 'closing'; h.t = 0; }
    } else if (h.state === 'closing') { if (h.t > 1.2) { h.state = 'closed'; h.cool = sudden ? 5 : 12; } }
    const open = h.state === 'open' || h.state === 'closing' && h.t < 0.6;
    h.y += ((open ? -3.5 : 0) - h.y) * Math.min(1, dt * 4);
    this.moveKinematic(this.hatchBody, this.hatchGroup, { x: 0, y: h.y, z: 0 });
    this.hatchRing.material.emissive.setRGB(warn, warn * 0.3, 0);
    for (const l of this.warnLights) l.material.emissive.setRGB(warn, warn * 0.2, 0);
    // 栏杆收回
    const railTarget = sudden ? -1.3 : 0;
    for (const r of this.rails) { r.y += (railTarget - r.y) * Math.min(1, dt * 0.8); this.moveKinematic(r.body, r.g, { x: 0, y: r.y, z: 0 }); }
    if (sudden && !this.railsNoted) { this.railsNoted = true; this.game.ui.toast('栏杆收回!'); }
  }

  aiHint(animal) {
    const p = animal.pos; const d = Math.hypot(p.x, p.z);
    const h = this.hatch;
    if ((h.state === 'warn' || h.state === 'open') && d < 4.6) {
      const nx = p.x / (d + 1e-3), nz = p.z / (d + 1e-3);
      return { to: new THREE.Vector3(nx * 5.2, p.y, nz * 5.2), urgent: h.state === 'open' };
    }
    return null;
  }

  check(animal) {
    const p = animal.pos;
    if (p.y < -2.5 && Math.hypot(p.x, p.z) < HATCH_R + 0.5) return 'space';
    if (p.y < this.killY) return 'space';
    return null;
  }
}
