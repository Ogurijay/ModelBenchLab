// 棒棒糖工厂:方形车间平台,中央两根搅拌臂匀速横扫(要跳过去),四角活塞定时弹射(灯亮预警),
// 糖球散落可推可举。突然死亡:搅拌臂加速、活塞更频繁,外圈地砖逐块脱落。
import * as THREE from 'three';
import { MapBase, std, quatY } from './mapkit.js';

export const def = {
  id: 'factory', name: '棒棒糖工厂', color: '#ff6fae',
  desc: '中央搅拌臂匀速横扫,看准时机跳过去;四角活塞灯亮后弹射;糖球可以举起来砸人。',
  sudden: '搅拌臂加速、活塞更频繁,外圈地砖逐块脱落。',
  create: (game) => new FactoryMap(game, def),
};

const SIZE = 11, TILE = 1.375; // 8×8 块地砖

class FactoryMap extends MapBase {
  build() {
    this.killY = -4;
    this.sun = { color: 0xfff0ff, intensity: 2.2, pos: [-8, 18, 10] };
    this.hemi = { sky: 0xffe0f0, ground: 0x4a3a50, intensity: 1.0 };
    this.sky(0x2a1a3a, 0xd98ab8, 0x1a1020);
    // 车间地面(远)与机器背景
    const floor = new THREE.Mesh(new THREE.BoxGeometry(80, 0.5, 80), std(0x3a3344, 0.95)); floor.position.y = -6; floor.receiveShadow = true; this.group.add(floor);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const m = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 10 + (i % 3) * 3, 16), std([0xff8fc8, 0x8fd3ff, 0xfff28f][i % 3], 0.5, 0.3)); m.position.set(Math.cos(a) * 20, -1, Math.sin(a) * 20); this.group.add(m); const top = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), std([0xff6fae, 0x6fc3ff, 0xffe66f][i % 3], 0.3)); top.position.set(Math.cos(a) * 20, 4 + (i % 3) * 1.5, Math.sin(a) * 20); this.group.add(top); }
    // 地砖:8×8,外圈 28 块可脱落
    this.tiles = [];
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const x = -SIZE / 2 + TILE / 2 + i * TILE, z = -SIZE / 2 + TILE / 2 + j * TILE;
      const outer = i === 0 || j === 0 || i === 7 || j === 7;
      const col = (i + j) % 2 ? 0xf6e7f1 : 0xe7cfe0;
      const t = this.box(TILE - 0.03, 0.4, TILE - 0.03, { x, y: -0.2, z }, { color: outer ? 0xffc2dc : col, rough: 0.6, tag: 'tile' });
      this.tiles.push({ x, z, outer, mesh: t.mesh, collider: t.collider, falling: false, vy: 0 });
    }
    // 中央搅拌轴 + 两根臂
    this.cylinder(0.45, 1.4, { x: 0, y: 0.7, z: 0 }, { color: 0x6b6f78, rough: 0.4, metal: 0.7, tag: 'axle' });
    this.armBody = this.kinematic({ x: 0, y: 0, z: 0 });
    this.armGroup = new THREE.Group(); this.group.add(this.armGroup);
    this.box(9.6, 0.32, 0.36, { x: 0, y: 0.55, z: 0 }, { body: this.armBody, bodyGroup: this.armGroup, color: 0xff6fae, rough: 0.4, tag: 'arm', grabbable: false });
    for (const s of [-1, 1]) { const pad = this.box(0.7, 0.6, 0.6, { x: s * 4.6, y: 0.55, z: 0 }, { body: this.armBody, bodyGroup: this.armGroup, color: 0xfff0a0, rough: 0.4, tag: 'arm', grabbable: false }); void pad; }
    this.armAngle = 0;
    // 四角活塞
    this.pistons = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = sx * 3.4, z = sz * 3.4;
      const body = this.kinematic({ x, y: -0.6, z });
      const g = new THREE.Group(); this.group.add(g);
      this.box(1.5, 0.5, 1.5, { x, y: -0.6, z }, { body, bodyGroup: g, color: 0x8fd3ff, rough: 0.4, metal: 0.3, tag: 'piston', grabbable: false });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshStandardMaterial({ color: 0x224433, emissive: 0x000000 }));
      lamp.position.set(x, 0.25, z); this.group.add(lamp);
      this.pistons.push({ body, g, x, z, y: -0.6, lamp, state: 'idle', t: Math.random() * 4, hit: false });
    }
    this.spawns = [
      { x: -3.6, y: 0.9, z: -3.6, yaw: Math.PI / 4 }, { x: 3.6, y: 0.9, z: -3.6, yaw: -Math.PI / 4 }, { x: -3.6, y: 0.9, z: 3.6, yaw: 3 * Math.PI / 4 }, { x: 3.6, y: 0.9, z: 3.6, yaw: -3 * Math.PI / 4 },
      { x: 0, y: 0.9, z: -3.8, yaw: 0 }, { x: 0, y: 0.9, z: 3.8, yaw: Math.PI }, { x: -3.8, y: 0.9, z: 0, yaw: Math.PI / 2 }, { x: 3.8, y: 0.9, z: 0, yaw: -Math.PI / 2 },
    ];
    this.weaponSpawns = [{ x: -2.5, y: 8, z: 2.5 }, { x: 2.5, y: 8, z: -2.5 }, { x: 2.5, y: 8, z: 2.5 }, { x: -2.5, y: 8, z: -2.5 }];
    this.props = [{ type: 'candy', pos: { x: 2, y: 1, z: 3.5 } }, { type: 'candy', pos: { x: -2, y: 1, z: -3.5 } }, { type: 'candy', pos: { x: 3.5, y: 1, z: -2 } }, { type: 'crate', pos: { x: -3.5, y: 1, z: 2 } }];
    this.fallT = 0;
  }

  update(dt) {
    super.update(dt);
    const sudden = this.game.sudden;
    // 搅拌臂
    const speed = sudden ? 1.3 : 0.75;
    this.armAngle += speed * dt;
    const q = quatY(this.armAngle);
    this.moveKinematic(this.armBody, this.armGroup, { x: 0, y: 0, z: 0 }, q);
    // 臂扫到人:额外伤害与击飞,避免只靠运动学挤压
    const c = Math.cos(this.armAngle), s = Math.sin(this.armAngle);
    for (const a of this.game.animals) {
      if (!a.alive) continue;
      const p = a.pos;
      // 臂的方向为 (c, 0, -s)(绕 Y 旋转的 X 轴)
      const along = p.x * c - p.z * s, across = p.x * s + p.z * c;
      if (Math.abs(along) < 4.9 && Math.abs(across) < 0.55 && p.y < 1.25 && p.y > -0.2) {
        if ((a.armHitT || 0) < this.game.time - 0.8) {
          a.armHitT = this.game.time;
          // 切向速度方向
          const dir = new THREE.Vector3(-s * Math.sign(along), 0.45, -c * Math.sign(along)).normalize();
          a.receiveHit('torso', dir, 12, 2.6 * (sudden ? 1.4 : 1), null, { x: p.x, y: p.y, z: p.z });
          this.game.audio.play('hit_big', { vol: 0.7 });
        }
      }
    }
    // 活塞
    for (const pi of this.pistons) {
      pi.t += dt;
      let target = -0.6, emis = 0;
      const interval = sudden ? 3.5 : 7;
      if (pi.state === 'idle' && pi.t > interval) { pi.state = 'warn'; pi.t = 0; }
      else if (pi.state === 'warn') { emis = 0.5 + 0.5 * Math.sin(pi.t * 16); if (pi.t > 1.2) { pi.state = 'fire'; pi.t = 0; pi.hit = false; this.game.audio.play('piston'); } }
      else if (pi.state === 'fire') {
        target = 1.4; emis = 1;
        if (!pi.hit) {
          pi.hit = true;
          for (const a of this.game.animals) {
            if (!a.alive) continue;
            const p = a.pos;
            if (Math.abs(p.x - pi.x) < 1.0 && Math.abs(p.z - pi.z) < 1.0 && p.y < 1.4) {
              const dir = new THREE.Vector3((p.x - pi.x) * 0.3, 1, (p.z - pi.z) * 0.3).normalize();
              a.receiveHit('torso', dir, 10, 5, null, { x: p.x, y: p.y - 0.5, z: p.z });
            }
          }
          for (const it of this.game.items.items) { const p = it.pos; if (Math.abs(p.x - pi.x) < 1.0 && Math.abs(p.z - pi.z) < 1.0 && p.y < 1.4) it.body.applyImpulse({ x: 0, y: it.mass * 9, z: 0 }, true); }
          this.game.fx.puff({ x: pi.x, y: 0.3, z: pi.z }, 12, 0xbfe9ff);
        }
        if (pi.t > 0.5) { pi.state = 'retract'; pi.t = 0; }
      } else if (pi.state === 'retract') { target = -0.6; if (pi.t > 1.5) { pi.state = 'idle'; pi.t = 0; } }
      const rate = pi.state === 'fire' ? 30 : 4;
      pi.y += (target - pi.y) * Math.min(1, dt * rate);
      this.moveKinematic(pi.body, pi.g, { x: pi.x, y: pi.y, z: pi.z });
      pi.lamp.material.emissive.setRGB(emis, emis * 0.2, emis * 0.1);
      pi.lamp.material.color.setRGB(0.1 + emis * 0.9, 0.3, 0.2);
    }
    // 突然死亡:外圈地砖脱落
    if (sudden) {
      this.fallT -= dt;
      if (this.fallT <= 0) {
        this.fallT = 2.2;
        const cand = this.tiles.filter((t) => t.outer && !t.falling);
        if (cand.length) { const t = cand[Math.floor(Math.random() * cand.length)]; t.falling = true; t.vy = 0; this.phys.removeCollider(t.collider); const i = this.colliders.indexOf(t.collider); if (i >= 0) this.colliders.splice(i, 1); t.collider = null; this.game.audio.play('crack'); }
      }
    }
    for (const t of this.tiles) {
      if (!t.falling) continue;
      t.vy -= 12 * dt; t.mesh.position.y += t.vy * dt; t.mesh.rotation.x += dt * 0.6; t.mesh.rotation.z += dt * 0.4;
      if (t.mesh.position.y < -20) t.mesh.visible = false;
    }
  }

  aiHint(animal) {
    const p = animal.pos;
    // 活塞预警:离开
    for (const pi of this.pistons) if (pi.state === 'warn' && Math.abs(p.x - pi.x) < 1.3 && Math.abs(p.z - pi.z) < 1.3) return { to: new THREE.Vector3(pi.x * 0.3, p.y, pi.z * 0.3), urgent: true };
    // 搅拌臂逼近:跳
    const c = Math.cos(this.armAngle), s = Math.sin(this.armAngle);
    const along = p.x * c - p.z * s, across = p.x * s + p.z * c;
    const speed = this.game.sudden ? 1.3 : 0.75;
    // 臂的旋转方向:across 的变化率 = -speed*along(近似)
    const approaching = Math.sign(across) === Math.sign(-along * speed) || Math.abs(across) < 0.3;
    if (Math.abs(along) > 0.8 && Math.abs(along) < 4.9 && Math.abs(across) < 1.0 && approaching) return { jump: Math.abs(across) < 0.75, to: null, urgent: false };
    // 突然死亡时远离外圈
    if (this.game.sudden && (Math.abs(p.x) > SIZE / 2 - 1.5 || Math.abs(p.z) > SIZE / 2 - 1.5)) return { to: new THREE.Vector3(p.x * 0.5, p.y, p.z * 0.5), urgent: false };
    return null;
  }
}
