// 鸳鸯火锅:8 块扇形砧板拼成的圆台漂在红白双色汤上。灶火轮流把某块板烧红(预警 → 沸腾烫人弹跳 → 沉下去),
// 掉进汤里就"下锅"。中央一个竹蒸笼小岛是唯一不会被烧的地方。突然死亡:两块板同时烧,节奏加快。
import * as THREE from 'three';
import { MapBase, std, ring } from './mapkit.js';

export const def = {
  id: 'hotpot', name: '鸳鸯火锅', color: '#d94b3a',
  desc: '8 块扇形砧板漂在火锅汤上,灶火轮流把砧板烧红:预警、沸腾弹跳、然后沉下去。掉进汤里就出局。中央蒸笼是唯一安全岛。',
  sudden: '两块砧板同时被烧,间隔缩短。',
  create: (game) => new HotpotMap(game, def),
};

const N = 8, R_IN = 1.35, R_OUT = 5.2, SOUP_Y = -1.25;

class HotpotMap extends MapBase {
  build() {
    this.killY = SOUP_Y + 0.25;
    this.sun = { color: 0xffe2c4, intensity: 2.2, pos: [8, 18, -6] };
    this.hemi = { sky: 0xffd9c2, ground: 0x5a2a1a, intensity: 0.9 };
    this.sky(0x3a1a22, 0xc7633f, 0x2a1210);
    // 锅
    const potMat = std(0x3b2a26, 0.5, 0.6);
    const potWall = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 7.6, 3.6, 48, 1, true), potMat);
    potWall.position.y = SOUP_Y + 0.6; potWall.material.side = THREE.DoubleSide; this.group.add(potWall);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.35, 10, 48), std(0xc8a24a, 0.4, 0.8)); rim.rotation.x = Math.PI / 2; rim.position.y = SOUP_Y + 2.4; this.group.add(rim);
    const potFloor = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 0.2, 48), potMat); potFloor.position.y = SOUP_Y - 1.4; this.group.add(potFloor);
    // 远处桌面与碗碟
    const table = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 1, 48), std(0x7a4a2a, 0.9)); table.position.y = SOUP_Y - 2.4; table.receiveShadow = true; this.group.add(table);
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.9, 0.8, 20), std([0xf3efe6, 0x5a8fb0, 0xe0b25a][i % 3], 0.5)); bowl.position.set(Math.cos(a) * 16, SOUP_Y - 1.5, Math.sin(a) * 16); this.group.add(bowl); }
    // 汤
    this.liquid(15.5, SOUP_Y, 0xc92a1d, 0xf1e6cf, { split: true, amp: 0.06, foam: 0xffd27f });
    // 中央蒸笼
    this.cylinder(R_IN - 0.15, 0.7, { x: 0, y: 0.05, z: 0 }, { color: 0xc9a56a, rough: 0.9, tag: 'center', seg: 28 });
    const lid = new THREE.Mesh(new THREE.TorusGeometry(R_IN - 0.2, 0.08, 8, 32), std(0x8a6a3a)); lid.rotation.x = Math.PI / 2; lid.position.y = 0.4; this.group.add(lid);
    // 扇形砧板
    this.wedges = [];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, len = (Math.PI * 2) / N - 0.03;
      // 碰撞体:环形扇块的凸包(x = r·cos, z = r·sin)
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const a = a0 + (len * k) / 6;
        for (const y of [-0.18, 0.18]) { pts.push(Math.cos(a) * R_OUT, y, Math.sin(a) * R_OUT); pts.push(Math.cos(a) * R_IN * 0.92, y, Math.sin(a) * R_IN * 0.92); }
      }
      const geo = new Float32Array(pts);
      // 视觉:同一极角约定下挤出的环形扇块(shape 的 y 经 rotateX 后成为世界 z)
      const shape = new THREE.Shape();
      shape.absarc(0, 0, R_OUT, a0, a0 + len, false);
      shape.absarc(0, 0, R_IN, a0 + len, a0, true);
      const ext = new THREE.ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: false });
      ext.rotateX(Math.PI / 2); ext.translate(0, 0.18, 0);
      const spicy = i < N / 2;
      const mat = std(spicy ? 0xd9a36b : 0xe8d8bf, 0.9);
      mat.emissive = new THREE.Color(0x000000);
      const body = this.kinematic({ x: 0, y: 0, z: 0 });
      const g = new THREE.Group(); this.group.add(g);
      const mesh = new THREE.Mesh(ext, mat); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
      const col = this.convex(geo, { x: 0, y: 0, z: 0 }, { body, tag: 'wedge' + i, data: i });
      void col;
      this.wedges.push({ i, body, group: g, mesh, mat, y: 0, state: 'idle', t: 0, mid: a0 + len / 2 });
    }
    this.spawns = ring(8, 3.4, 0.9, Math.PI / 8);
    this.weaponSpawns = ring(4, 2.6, 6, Math.PI / 4);
    this.props = [{ type: 'crate', pos: { x: 2.8, y: 1, z: 0 } }, { type: 'crate', pos: { x: -2.8, y: 1, z: 0 } }, { type: 'ball', pos: { x: 0, y: 1.2, z: 3 } }];
    this.cycle = 0; this.interval = 7.5;
    this.steamT = 0;
  }

  pickWedge() {
    const idle = this.wedges.filter((w) => w.state === 'idle');
    if (!idle.length) return null;
    // 优先有人站的板
    const occupied = idle.filter((w) => this.game.animals.some((a) => a.alive && a.groundInfo?.tag === 'wedge' + w.i));
    const pool = occupied.length && Math.random() < 0.7 ? occupied : idle;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  update(dt) {
    super.update(dt);
    const sudden = this.game.sudden;
    this.cycle += dt;
    const interval = sudden ? 4 : this.interval;
    if (this.cycle >= interval) {
      this.cycle = 0;
      const n = sudden ? 2 : 1;
      for (let k = 0; k < n; k++) { const w = this.pickWedge(); if (w) { w.state = 'warn'; w.t = 0; } }
      this.game.audio.play('sizzle');
    }
    for (const w of this.wedges) {
      w.t += dt;
      let targetY = 0, glow = 0;
      if (w.state === 'warn') { glow = 0.4 + 0.4 * Math.sin(w.t * 12); if (w.t > 2.4) { w.state = 'boil'; w.t = 0; this.game.audio.play('sizzle', { vol: 1.5 }); } }
      else if (w.state === 'boil') {
        glow = 1;
        // 烫人:站在上面的动物受伤并被弹起
        for (const a of this.game.animals) {
          if (!a.alive || a.groundInfo?.tag !== 'wedge' + w.i) continue;
          a.burnT = (a.burnT || 0) + dt;
          if (a.burnT > 0.45) {
            a.burnT = 0;
            const p = a.pos;
            const dir = new THREE.Vector3((Math.random() - 0.5), 1, (Math.random() - 0.5)).normalize();
            a.receiveHit('torso', dir, 9, 2.6, null, { x: p.x, y: p.y - 0.6, z: p.z });
            this.game.fx.sizzle({ x: p.x, y: p.y - 0.5, z: p.z });
            this.game.audio.play('sizzle', { vol: 0.6 });
          }
        }
        if (Math.random() < dt * 12) { const a = w.mid + (Math.random() - 0.5) * 0.6, r = R_IN + Math.random() * (R_OUT - R_IN); this.game.fx.sizzle({ x: Math.cos(a) * r, y: 0.4, z: Math.sin(a) * r }); }
        if (w.t > 3) { w.state = 'sink'; w.t = 0; this.game.audio.play('splash', { vol: 0.7 }); }
      } else if (w.state === 'sink') {
        targetY = -1.9; glow = Math.max(0, 1 - w.t);
        if (w.t > 5) { w.state = 'rise'; w.t = 0; }
      } else if (w.state === 'rise') {
        targetY = 0;
        if (w.t > 2) w.state = 'idle';
      }
      w.y += (targetY - w.y) * Math.min(1, dt * 3);
      this.moveKinematic(w.body, w.group, { x: 0, y: w.y, z: 0 });
      w.mat.emissive.setRGB(glow * 0.9, glow * 0.18, glow * 0.02);
    }
    // 蒸汽
    this.steamT -= dt;
    if (this.steamT <= 0) { this.steamT = 0.25; const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 2.5; this.game.fx.emit({ x: Math.cos(a) * r, y: SOUP_Y + 0.1, z: Math.sin(a) * r }, { n: 2, color: 0xfff1e0, speed: 0.4, size: 0.25, life: 2.2, up: 2.5, gravity: 0.4, drag: 0.5 }); }
  }

  aiHint(animal) {
    const tag = animal.groundInfo?.tag;
    if (!tag || !tag.startsWith('wedge')) return null;
    const w = this.wedges[Number(tag.slice(5))];
    if (!w || w.state === 'idle' || w.state === 'rise') return null;
    // 去最近的安全板中心
    let best = null, bd = Infinity;
    const p = animal.pos;
    for (const o of this.wedges) {
      if (o.state !== 'idle' && o.state !== 'rise') continue;
      const r = (R_IN + R_OUT) / 2, x = Math.cos(o.mid) * r, z = Math.sin(o.mid) * r;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bd) { bd = d; best = new THREE.Vector3(x, 0.7, z); }
    }
    if (!best) best = new THREE.Vector3(0, 0.9, 0);
    return { to: best, urgent: w.state === 'boil' || w.state === 'sink' };
  }

  check(animal) {
    const p = animal.pos;
    if (p.y < this.killY) return 'soup';
    return null;
  }
}
