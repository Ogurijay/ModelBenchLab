// 回转寿司:中间一条窄吧台,两侧传送带朝相反方向运转,带尽头是洗碗池。
// 寿司盘不断从带头送出,可以捡起来扔。厨师的菜刀会定时剁向某段传送带(先有阴影预警)。
// 突然死亡:传送带提速、菜刀更频繁,吧台也开始缓缓下沉到带面高度。
import * as THREE from 'three';
import { MapBase, std } from './mapkit.js';

export const def = {
  id: 'sushi', name: '回转寿司', color: '#e07a5f',
  desc: '两条反向传送带夹着一条窄吧台,带尽头是洗碗池。寿司盘可以捡起来砸人;厨师的菜刀会剁向传送带,看好阴影躲开。',
  sudden: '传送带提速,菜刀更频繁,吧台下沉。',
  create: (game) => new SushiMap(game, def),
};

const LEN = 15, BELT_W = 1.7, COUNTER_W = 1.5, BELT_Y = 0;

class SushiMap extends MapBase {
  build() {
    this.killY = -2.6;
    this.sun = { color: 0xfff4e0, intensity: 2.0, pos: [6, 16, 10] };
    this.hemi = { sky: 0xe8f0ff, ground: 0x6a4e3a, intensity: 1.0 };
    this.sky(0x1b2233, 0x5a6c8c, 0x1a1512);
    // 店内:地板、墙、灯笼
    const floor = new THREE.Mesh(new THREE.BoxGeometry(60, 0.4, 60), std(0x3a2b22, 0.95)); floor.position.y = -3.2; floor.receiveShadow = true; this.group.add(floor);
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(60, 12, 0.5), std(0x7a3b2c, 0.95)); wall.position.set(0, 3, s * 14); this.group.add(wall);
      for (let i = -3; i <= 3; i++) { const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 12), std(0xff4d3d, 0.6, 0, { emissive: 0xff2a1a, emissiveIntensity: 0.6 })); lan.position.set(i * 6, 4.5, s * 12.5); this.group.add(lan); }
    }
    // 洗碗池(带尽头)
    for (const s of [-1, 1]) {
      const sink = new THREE.Mesh(new THREE.BoxGeometry(5, 2.4, 7), std(0xb8bcc4, 0.4, 0.6)); sink.position.set(s * (LEN / 2 + 3), -1.7, 0); this.group.add(sink);
    }
    this.liquid(60, -2.3, 0x6fa8dc, 0x6fa8dc, { amp: 0.04, alpha: 0.85 });
    // 吧台(运动学,突然死亡时下沉)
    this.counterBody = this.kinematic({ x: 0, y: 0, z: 0 });
    this.counterGroup = new THREE.Group(); this.group.add(this.counterGroup);
    this.box(LEN, 1.0, COUNTER_W, { x: 0, y: 0.5, z: 0 }, { body: this.counterBody, bodyGroup: this.counterGroup, color: 0xd9b36a, rough: 0.7, tag: 'counter' });
    this.box(LEN + 0.2, 0.08, COUNTER_W + 0.2, { x: 0, y: 1.02, z: 0 }, { body: this.counterBody, bodyGroup: this.counterGroup, color: 0x2a2a30, rough: 0.3, noCollider: true });
    this.counterY = 0;
    // 传送带
    this.belts = [];
    for (const s of [-1, 1]) {
      const z = s * (COUNTER_W / 2 + BELT_W / 2 + 0.05);
      const dir = s; // 两侧反向
      const beltBox = this.box(LEN, 0.5, BELT_W, { x: 0, y: BELT_Y - 0.25, z }, { color: 0x3b3f4a, rough: 0.6, tag: 'belt' + s, belt: { x: 0, z: 0 } });
      const stripes = new THREE.Group(); this.group.add(stripes);
      for (let i = 0; i < 16; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.03, BELT_W - 0.1), std(0x5e6472, 0.5)); st.position.set(-LEN / 2 + i * (LEN / 16), BELT_Y + 0.015, z); stripes.add(st); }
      // 边沿护板(矮,挡不住布娃娃)
      this.box(LEN, 0.25, 0.08, { x: 0, y: BELT_Y + 0.12, z: z + s * (BELT_W / 2) }, { color: 0x8a8f9a, rough: 0.5, metal: 0.4 });
      this.belts.push({ s, z, dir, stripes, offset: 0, info: this.phys.info(beltBox.collider) });
    }
    // 带末端的斜坡(让物体滑进洗碗池)
    for (const s of [-1, 1]) {
      const ramp = this.box(1.6, 0.2, BELT_W * 2 + COUNTER_W + 0.2, { x: s * (LEN / 2 + 0.7), y: -0.35, z: 0 }, { color: 0x2f3340, rough: 0.6, slippery: true });
      ramp.mesh.rotation.z = s * 0.35; const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * 0.35)); ramp.collider.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    // 菜刀(运动学)
    this.knifeBody = this.kinematic({ x: 0, y: 6, z: 0 });
    this.knifeGroup = new THREE.Group(); this.group.add(this.knifeGroup);
    const blade = this.box(2.2, 1.2, 0.12, { x: 0, y: 6.6, z: 0 }, { body: this.knifeBody, bodyGroup: this.knifeGroup, color: 0xd8dde6, rough: 0.25, metal: 0.9, tag: 'knife', grabbable: false });
    void blade;
    const handle = this.box(1.2, 0.3, 0.3, { x: 1.5, y: 7.3, z: 0 }, { body: this.knifeBody, bodyGroup: this.knifeGroup, color: 0x5a3a22, noCollider: true });
    void handle;
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.0), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.0, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = BELT_Y + 0.02; this.group.add(this.shadow);
    this.knife = { state: 'idle', t: 0, x: 0, z: 0, y: 6, cool: 6 };

    this.spawns = [];
    for (let i = 0; i < 8; i++) { const side = i % 2 ? 1 : -1; const x = -5 + (Math.floor(i / 2)) * 3.3; this.spawns.push({ x, y: 0.9, z: side * 1.65, yaw: side > 0 ? Math.PI : 0 }); }
    this.weaponSpawns = [{ x: -4, y: 7, z: 0 }, { x: 4, y: 7, z: 0 }, { x: 0, y: 7, z: 0 }];
    this.props = [];
    this.sushiT = 2;
  }

  beltSpeed() { return this.game.sudden ? 3.6 : 1.7; }

  update(dt) {
    super.update(dt);
    const sp = this.beltSpeed();
    for (const b of this.belts) {
      const v = { x: b.dir * sp, z: 0 };
      b.info.belt = v;
      b.offset = (b.offset + b.dir * sp * dt) % (LEN / 16);
      b.stripes.children.forEach((st, i) => { let x = -LEN / 2 + i * (LEN / 16) + b.offset; if (x > LEN / 2) x -= LEN; if (x < -LEN / 2) x += LEN; st.position.x = x; });
      this.beltItems(this.game.items.items, { x0: -LEN / 2, x1: LEN / 2, z0: b.z - BELT_W / 2, z1: b.z + BELT_W / 2 }, v, BELT_Y + 0.2);
    }
    // 寿司盘
    this.sushiT -= dt;
    if (this.sushiT <= 0 && this.game.items.items.filter((i) => i.type === 'sushi').length < 6) {
      this.sushiT = this.game.sudden ? 2.5 : 4;
      const b = this.belts[Math.floor(Math.random() * 2)];
      this.game.items.spawn('sushi', { x: -b.dir * (LEN / 2 - 0.6), y: BELT_Y + 0.6, z: b.z });
    }
    // 菜刀
    const k = this.knife;
    k.t += dt;
    if (k.state === 'idle') {
      k.cool -= dt;
      if (k.cool <= 0) {
        // 选一段:优先有人的位置
        const alive = this.game.animals.filter((a) => a.alive);
        const tgt = alive.length && Math.random() < 0.75 ? alive[Math.floor(Math.random() * alive.length)].pos : { x: (Math.random() - 0.5) * LEN * 0.8, z: this.belts[Math.floor(Math.random() * 2)].z };
        k.x = Math.max(-LEN / 2 + 1.2, Math.min(LEN / 2 - 1.2, tgt.x)); k.z = Math.abs(tgt.z) < 0.9 ? 0 : Math.sign(tgt.z) * Math.abs(this.belts[0].z);
        k.state = 'warn'; k.t = 0;
        this.game.audio.play('alarm', { vol: 0.5 });
      }
    } else if (k.state === 'warn') {
      this.shadow.position.set(k.x, BELT_Y + 0.03 + (k.z === 0 ? this.counterY + 1.0 : 0), k.z);
      this.shadow.material.opacity = 0.25 + 0.2 * Math.sin(k.t * 14);
      k.y = 6 - k.t * 0.3;
      if (k.t > (this.game.sudden ? 1.1 : 1.6)) { k.state = 'chop'; k.t = 0; this.game.audio.play('whoosh_big'); }
    } else if (k.state === 'chop') {
      const floorY = k.z === 0 ? 1.0 + this.counterY : BELT_Y;
      k.y = Math.max(floorY + 0.6, 6 - k.t * 26);
      if (k.y <= floorY + 0.61 && !k.hit) {
        k.hit = true;
        this.game.audio.play('clang'); this.game.audio.play('hit_big');
        this.game.shake(0.5);
        this.game.fx.hit({ x: k.x, y: floorY + 0.2, z: k.z }, 3, true);
        for (const a of this.game.animals) {
          if (!a.alive) continue;
          const p = a.pos;
          if (Math.abs(p.x - k.x) < 1.3 && Math.abs(p.z - k.z) < 0.8 && p.y < floorY + 1.6) {
            const dir = new THREE.Vector3(Math.sign(p.z - k.z) || (Math.random() - 0.5), 0.5, Math.sign(p.z - k.z) || 1).normalize();
            a.receiveHit('head', dir, 38, 5.5, null, { x: p.x, y: p.y + 0.4, z: p.z });
          }
        }
      }
      if (k.t > 0.9) { k.state = 'lift'; k.t = 0; k.hit = false; this.shadow.material.opacity = 0; }
    } else if (k.state === 'lift') {
      k.y = Math.min(6, k.y + dt * 5);
      if (k.t > 1.4) { k.state = 'idle'; k.cool = this.game.sudden ? 3.5 : 6.5; }
    }
    this.moveKinematic(this.knifeBody, this.knifeGroup, { x: k.x, y: k.y - 6, z: k.z });
    // 吧台下沉
    const targetCounter = this.game.sudden ? -0.98 : 0;
    this.counterY += (targetCounter - this.counterY) * Math.min(1, dt * 0.25);
    this.moveKinematic(this.counterBody, this.counterGroup, { x: 0, y: this.counterY, z: 0 });
  }

  aiHint(animal) {
    const p = animal.pos;
    const k = this.knife;
    if ((k.state === 'warn' || k.state === 'chop') && Math.abs(p.x - k.x) < 1.8 && Math.abs(p.z - k.z) < 1.2) {
      const dx = p.x - k.x;
      return { to: new THREE.Vector3(Math.max(-LEN / 2 + 1, Math.min(LEN / 2 - 1, k.x + Math.sign(dx || 1) * 3)), p.y, p.z), urgent: true };
    }
    // 快到带尽头:往回走
    const tag = animal.groundInfo?.tag;
    if (tag?.startsWith('belt') && Math.abs(p.x) > LEN / 2 - 2.2) return { to: new THREE.Vector3(0, 1, Math.abs(p.z) < 0.9 ? p.z : 0), urgent: Math.abs(p.x) > LEN / 2 - 1.2 };
    return null;
  }

  check(animal) { const p = animal.pos; if (p.y < this.killY) return 'sink'; return null; }
}
