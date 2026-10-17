// 呼呼列车:在三节车厢的车顶上打,车厢之间有缝。列车高速前进(景物向后飞),
// 信号横杆会从前方扫来,只覆盖车顶的左半或右半,听到汽笛就往另一侧躲。突然死亡:横杆更密,
// 最后一节车厢脱钩掉队,还有逆风把人往后推。
import * as THREE from 'three';
import { MapBase, std } from './mapkit.js';

export const def = {
  id: 'train', name: '呼呼列车', color: '#4cc9f0',
  desc: '三节飞驰车厢的车顶,车厢间有缝。信号横杆从前方扫来只盖住半边车顶,听汽笛看信号灯换边躲。',
  sudden: '横杆更密,尾车脱钩掉队,逆风推人。',
  create: (game) => new TrainMap(game, def),
};

const CAR_L = 6.5, CAR_W = 4.4, GAP = 0.7, SPEED = 14, N_CARS = 3;

class TrainMap extends MapBase {
  build() {
    this.killY = -2.4;
    this.sun = { color: 0xfff6e8, intensity: 2.4, pos: [10, 20, -14] };
    this.hemi = { sky: 0xcfe8ff, ground: 0x4f6a3a, intensity: 1.0 };
    this.sky(0x2d6fc9, 0xa9d7ff, 0x5a7f4a);
    // 地面与铁轨(向后滚动)
    this.scroll = new THREE.Group(); this.group.add(this.scroll);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 120), std(0x5f8f4a, 0.95)); ground.rotation.x = -Math.PI / 2; ground.position.y = -3.2; ground.receiveShadow = true; this.group.add(ground);
    const rail = (z) => { const r = new THREE.Mesh(new THREE.BoxGeometry(400, 0.12, 0.12), std(0x8a8f99, 0.4, 0.8)); r.position.set(0, -2.9, z); this.group.add(r); };
    rail(-0.8); rail(0.8);
    this.sleepers = [];
    for (let i = 0; i < 90; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 2.4), std(0x5a3f2a, 0.9)); s.position.set(-100 + i * 2.3, -3.0, 0); this.scroll.add(s); this.sleepers.push(s); }
    this.scenery = [];
    for (let i = 0; i < 40; i++) {
      const side = i % 2 ? 1 : -1, x = -120 + Math.random() * 240, z = side * (8 + Math.random() * 25);
      const g = new THREE.Group();
      if (Math.random() < 0.6) { const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2), std(0x6a4a2a)); trunk.position.y = -2.2; g.add(trunk); const crown = new THREE.Mesh(new THREE.ConeGeometry(1.5 + Math.random(), 3.5, 8), std(0x3f7a3a)); crown.position.y = 0.3; g.add(crown); }
      else { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 6), std(0x777)); pole.position.y = 0; g.add(pole); const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), std(0x777)); bar.position.y = 2.6; g.add(bar); }
      g.position.set(x, 0, z); this.scroll.add(g); this.scenery.push(g);
    }
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(12 + Math.random() * 10, 18 + Math.random() * 10, 6), std(0x6f7f9a, 1)); m.position.set(-100 + i * 28, -3, (i % 2 ? 1 : -1) * 70); this.group.add(m); }
    // 车厢
    this.cars = [];
    const total = N_CARS * CAR_L + (N_CARS - 1) * GAP;
    for (let i = 0; i < N_CARS; i++) {
      const x = -total / 2 + CAR_L / 2 + i * (CAR_L + GAP);
      const body = this.kinematic({ x, y: 0, z: 0 });
      const g = new THREE.Group(); this.group.add(g);
      const color = [0xd1495b, 0x30638e, 0xedae49][i];
      this.box(CAR_L, 0.4, CAR_W, { x, y: -0.2, z: 0 }, { body, bodyGroup: g, color: 0x4a4a52, rough: 0.6, tag: 'car' + i });
      this.box(CAR_L, 2.4, CAR_W - 0.3, { x, y: -1.6, z: 0 }, { body, bodyGroup: g, color, rough: 0.6, tag: 'car' + i });
      // 顶部通风口(矮掩体)
      if (i === 1) this.box(0.9, 0.4, 0.9, { x, y: 0.2, z: 0 }, { body, bodyGroup: g, color: 0x333, rough: 0.5, tag: 'vent' });
      // 车窗
      for (let w = -2; w <= 2; w++) for (const s of [-1, 1]) { const win = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.05), std(0xbfe6ff, 0.2, 0.3)); win.position.set(w * 1.2, -1.3, s * (CAR_W / 2 - 0.12)); g.add(win); }
      // 轮子
      for (const wx of [-2.2, 2.2]) for (const s of [-1, 1]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.2, 16), std(0x222, 0.5, 0.5)); wh.rotation.x = Math.PI / 2; wh.position.set(wx, -2.6, s * 0.8); g.add(wh); }
      this.cars.push({ i, body, g, x, y: 0, detached: false, vx: 0 });
    }
    // 车头(视觉)
    const loco = new THREE.Mesh(new THREE.BoxGeometry(5, 3.2, CAR_W - 0.2), std(0x222a33, 0.5, 0.4)); loco.position.set(total / 2 + 2.6 + GAP, -1.2, 0); this.group.add(loco);
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 1.6, 12), std(0x111)); chimney.position.set(total / 2 + 4 + GAP, 1.2, 0); this.group.add(chimney);
    this.chimney = chimney;
    // 信号横杆
    this.barBody = this.kinematic({ x: 60, y: 0, z: 0 });
    this.barGroup = new THREE.Group(); this.group.add(this.barGroup);
    this.box(0.3, 0.3, CAR_W / 2 + 0.6, { x: 60, y: 0.95, z: 0 }, { body: this.barBody, bodyGroup: this.barGroup, color: 0xffb703, rough: 0.5, tag: 'bar', grabbable: false });
    for (const s of [-1, 1]) { const post = this.box(0.25, 5, 0.25, { x: 60, y: -1, z: s * (CAR_W / 2 + 1.6) }, { body: this.barBody, bodyGroup: this.barGroup, color: 0x555, noCollider: true }); void post; }
    this.barTop = this.box(CAR_W + 3.6, 0.25, 0.25, { x: 60, y: 2.5, z: 0 }, { body: this.barBody, bodyGroup: this.barGroup, color: 0x555, noCollider: true });
    this.bar = { x: 60, side: 1, state: 'idle', cool: 5, t: 0 };
    this.lamps = [];
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0x000 })); l.position.set(total / 2 + 3, 2.6, s * 1.0); this.group.add(l); this.lamps.push({ m: l, s }); }
    this.spawns = [];
    for (let i = 0; i < 8; i++) { const car = this.cars[i % 3]; const side = i % 2 ? 1 : -1; this.spawns.push({ x: car.x + (Math.floor(i / 3) - 1) * 1.7, y: 0.9, z: side * 1.1, yaw: side > 0 ? Math.PI : 0 }); }
    this.weaponSpawns = this.cars.map((c) => ({ x: c.x, y: 7, z: 0 }));
    this.props = [{ type: 'crate', pos: { x: this.cars[0].x + 1.5, y: 0.6, z: 0.8 } }, { type: 'barrel', pos: { x: this.cars[2].x - 1.5, y: 0.6, z: -0.8 } }];
    this.smokeT = 0;
    this.detachT = 0;
  }

  update(dt) {
    super.update(dt);
    const sudden = this.game.sudden;
    // 景物后退
    for (const s of this.sleepers) { s.position.x -= SPEED * dt; if (s.position.x < -110) s.position.x += 207; }
    for (const g of this.scenery) { g.position.x -= SPEED * dt; if (g.position.x < -125) g.position.x += 250; }
    // 烟
    this.smokeT -= dt;
    if (this.smokeT <= 0) { this.smokeT = 0.08; this.game.fx.emit({ x: this.chimney.position.x, y: 2.1, z: 0 }, { n: 1, color: 0xdddddd, speed: 0.6, size: 0.35, life: 1.6, up: 3, gravity: 1.5, drag: 0.3 }); }
    // 车顶轻微颠簸
    for (const c of this.cars) {
      if (c.detached) { c.vx -= 2.2 * dt; c.x += c.vx * dt; c.y -= 0.25 * dt; }
      const bump = Math.sin(this.t * 9 + c.i) * 0.015 + Math.sin(this.t * 13.7 + c.i * 2) * 0.01;
      this.moveKinematic(c.body, c.g, { x: c.x, y: c.y + bump, z: 0 });
    }
    // 横杆
    const b = this.bar;
    b.t += dt;
    if (b.state === 'idle') {
      b.cool -= dt;
      for (const l of this.lamps) l.m.material.emissive.setRGB(0, 0, 0);
      if (b.cool <= 0) { b.state = 'warn'; b.t = 0; b.side = Math.random() < 0.5 ? -1 : 1; this.game.audio.play('horn'); }
    } else if (b.state === 'warn') {
      for (const l of this.lamps) { const on = l.s === b.side ? 0.5 + 0.5 * Math.sin(b.t * 18) : 0; l.m.material.emissive.setRGB(on, on * 0.1, 0); }
      if (b.t > 1.6) { b.state = 'sweep'; b.t = 0; b.x = 40; b.hit = new Set(); }
    } else if (b.state === 'sweep') {
      b.x -= SPEED * 1.6 * dt;
      for (const a of this.game.animals) {
        if (!a.alive || b.hit.has(a)) continue;
        const p = a.pos;
        if (Math.abs(p.x - b.x) < 0.6 && Math.sign(p.z) === b.side && Math.abs(p.z) > 0.1 && p.y > -0.1 && p.y < 1.5) {
          b.hit.add(a);
          const dir = new THREE.Vector3(-1, 0.55, b.side * 0.4).normalize();
          a.receiveHit('head', dir, 30, 6.5, null, { x: p.x, y: p.y + 0.3, z: p.z });
          this.game.audio.play('hit_big');
        }
      }
      if (b.x < -40) { b.state = 'idle'; b.cool = sudden ? 3 : 7; b.x = 60; }
    }
    this.moveKinematic(this.barBody, this.barGroup, { x: b.x, y: 0, z: b.side * (CAR_W / 4 + 0.3) });
    // 突然死亡:逆风 + 尾车脱钩
    if (sudden) {
      for (const a of this.game.animals) if (a.alive) a.bodies.torso.applyImpulse({ x: -0.06 * (a.grounded ? 1 : 2.5), y: 0, z: 0 }, true);
      this.detachT += dt;
      if (this.detachT > 6 && !this.cars[0].detached) { this.cars[0].detached = true; this.game.audio.play('crack'); this.game.ui.toast('尾车脱钩了!'); }
    }
  }

  aiHint(animal) {
    const p = animal.pos;
    const b = this.bar;
    if ((b.state === 'warn' || (b.state === 'sweep' && b.x > p.x)) && Math.sign(p.z) === b.side) return { to: new THREE.Vector3(p.x, p.y, -b.side * 0.9), urgent: b.state === 'sweep' };
    if (this.game.sudden && this.cars[0].detached && p.x < this.cars[0].x + CAR_L / 2 + 0.2) return { to: new THREE.Vector3(this.cars[1].x, p.y, p.z), urgent: true, jump: p.x > this.cars[0].x + CAR_L / 2 - 1.2 };
    // 站在缝边:别掉下去
    return null;
  }
}
