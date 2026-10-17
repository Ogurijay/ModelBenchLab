// 道具:武器(球棒、平底锅、棒棒糖、大锤、电击枪、炸弹)与可推可举的物件(木箱、油桶、沙滩球、寿司盘、糖球)。
// 全部几何程序化生成。武器用固定关节焊在右手上;投掷物以速度门限对动物造成冲击伤害。
import * as THREE from 'three';
import { RAPIER, GROUPS, DT } from './physics.js';
import { clamp } from './rules.js';

const std = (color, rough = 0.6, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export const ITEM_DEFS = {
  bat: { type: 'bat', name: '球棒', weapon: true, dmg: 20, knock: 4.0, reach: 0.22, swingT: 0.42, mul: 1, mass: 1.2, r: 0.06, tip: 0.36, grip: -0.28,
    build() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.03, 0.72, 12), std('#c99a5b', 0.7)); g.add(m); const band = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.12, 12), std('#2b2b2b')); band.position.y = -0.28; g.add(band); return g; },
    collider: () => RAPIER.ColliderDesc.capsule(0.34, 0.05) },
  pan: { type: 'pan', name: '平底锅', weapon: true, dmg: 17, knock: 3.6, reach: 0.24, swingT: 0.36, mul: 1, mass: 1.4, r: 0.06, tip: 0.3, grip: -0.22,
    build() { const g = new THREE.Group(); const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 10), std('#333', 0.5)); h.position.y = -0.08; g.add(h); const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.06, 20), std('#8c8f96', 0.35, 0.8)); pan.position.y = 0.26; g.add(pan); const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20), std('#1d1d1f', 0.3, 0.6)); inner.position.y = 0.29; g.add(inner); return g; },
    collider: () => RAPIER.ColliderDesc.capsule(0.3, 0.05) },
  lollipop: { type: 'lollipop', name: '棒棒糖', weapon: true, dmg: 13, knock: 3.0, reach: 0.22, swingT: 0.3, mul: 1, mass: 0.8, r: 0.05, tip: 0.3, grip: -0.24,
    build() { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), std('#fff')); s.position.y = -0.02; g.add(s); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 24), std('#ff5fa2', 0.4)); c.position.y = 0.3; c.rotation.x = Math.PI / 2; g.add(c); const sw = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 24), std('#fff', 0.4)); sw.position.set(0, 0.3, 0.04); g.add(sw); return g; },
    collider: () => RAPIER.ColliderDesc.capsule(0.3, 0.05) },
  hammer: { type: 'hammer', name: '大锤', weapon: true, dmg: 34, knock: 7.5, reach: 0.3, swingT: 0.78, mul: 1, mass: 3.5, r: 0.08, tip: 0.42, grip: -0.32, slow: true,
    build() { const g = new THREE.Group(); const h = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 10), std('#7a5230', 0.7)); g.add(h); const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.2), std('#6b6f78', 0.4, 0.7)); head.position.y = 0.4; g.add(head); return g; },
    collider: () => RAPIER.ColliderDesc.capsule(0.4, 0.07) },
  taser: { type: 'taser', name: '电击枪', weapon: true, dmg: 0, knock: 0, reach: 0, swingT: 0.4, mul: 1, mass: 0.7, r: 0.05, tip: 0.2, grip: -0.1, uses: 3,
    build() { const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.1), std('#ffd23f', 0.5)); body.position.y = 0.05; g.add(body); const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.09), std('#222')); grip.position.set(0, -0.12, -0.03); grip.rotation.x = 0.4; g.add(grip); for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6), std('#ddd', 0.3, 0.9)); p.position.set(s * 0.025, 0.22, 0); g.add(p); } return g; },
    collider: () => RAPIER.ColliderDesc.capsule(0.15, 0.06) },
  bomb: { type: 'bomb', name: '炸弹', weapon: true, dmg: 0, knock: 0, reach: 0, swingT: 0.3, mul: 1, mass: 1.6, r: 0.17, tip: 0, grip: 0, fuse: 3.2, radius: 2.9,
    build() { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), std('#23242b', 0.45, 0.2)); g.add(b); const f = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), std('#d9c27a')); f.position.set(0, 0.2, 0); f.rotation.z = 0.3; g.add(f); const spark = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd166' })); spark.position.set(-0.02, 0.26, 0); spark.name = 'spark'; g.add(spark); return g; },
    collider: () => RAPIER.ColliderDesc.ball(0.17) },
  // 可推物件
  crate: { type: 'crate', name: '木箱', weapon: false, mass: 6, r: 0.3, heavy: true,
    build() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), std('#b8833f', 0.8)); g.add(m); const e = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.64), std('#7a5230', 0.8)); g.add(e); return g; },
    collider: () => RAPIER.ColliderDesc.cuboid(0.3, 0.3, 0.3) },
  barrel: { type: 'barrel', name: '油桶', weapon: false, mass: 8, r: 0.3, heavy: true,
    build() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.72, 18), std('#3a6ea5', 0.5, 0.4)); g.add(m); for (const y of [-0.22, 0.22]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 6, 24), std('#dfe3ea', 0.4, 0.7)); r.position.y = y; r.rotation.x = Math.PI / 2; g.add(r); } return g; },
    collider: () => RAPIER.ColliderDesc.cylinder(0.36, 0.3) },
  ball: { type: 'ball', name: '沙滩球', weapon: false, mass: 1.2, r: 0.38, bouncy: true,
    build() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.SphereGeometry(0.38, 20, 14), std('#ff7b54', 0.5)); g.add(m); const s = new THREE.Mesh(new THREE.SphereGeometry(0.385, 20, 14, 0, Math.PI / 2), std('#fff', 0.5)); g.add(s); const s2 = s.clone(); s2.rotation.y = Math.PI; g.add(s2); return g; },
    collider: () => RAPIER.ColliderDesc.ball(0.38) },
  sushi: { type: 'sushi', name: '寿司盘', weapon: false, mass: 1.5, r: 0.25,
    build() { const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.05, 20), std('#f4f1ea', 0.4)); g.add(p); const rice = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.12, 4, 10), std('#fff', 0.9)); rice.rotation.z = Math.PI / 2; rice.position.y = 0.08; g.add(rice); const fish = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.12), std(Math.random() < 0.5 ? '#ff7a5c' : '#f2a65a', 0.5)); fish.position.y = 0.14; g.add(fish); return g; },
    collider: () => RAPIER.ColliderDesc.cylinder(0.08, 0.25) },
  candy: { type: 'candy', name: '糖球', weapon: false, mass: 2.5, r: 0.3,
    build() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), std(['#ff6fae', '#6fd3ff', '#ffe36f'][Math.floor(Math.random() * 3)], 0.3)); g.add(m); const sw = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 24), std('#fff', 0.3)); sw.rotation.x = Math.PI / 2 + 0.4; g.add(sw); return g; },
    collider: () => RAPIER.ColliderDesc.ball(0.3) },
};

export const WEAPON_TYPES = ['bat', 'pan', 'lollipop', 'hammer', 'taser', 'bomb'];

let NEXT = 1;
export class Item {
  constructor(game, type, pos, opts = {}) {
    this.game = game; this.phys = game.phys;
    this.id = NEXT++;
    this.def = ITEM_DEFS[type];
    this.type = type;
    this.mass = this.def.mass;
    this.held = null; this.joint = null;
    this.uses = this.def.uses || 0;
    this.lit = false; this.fuse = this.def.fuse || 0;
    this.thrownBy = null; this.thrownT = 0;
    this.dead = false;
    this.chute = null;
    const P = this.phys;
    const desc = RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setLinearDamping(0.2).setAngularDamping(this.def.weapon ? 1.5 : 0.6).setCcdEnabled(true).setCanSleep(false);
    if (opts.parachute) desc.setGravityScale(0.12);
    this.body = P.world.createRigidBody(desc);
    const cd = this.def.collider().setMass(this.mass).setFriction(this.def.bouncy ? 0.4 : 0.75).setRestitution(this.def.bouncy ? 0.8 : 0.15).setCollisionGroups(GROUPS.prop).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.collider = P.world.createCollider(cd, this.body);
    P.setInfo(this.collider, { kind: 'item', item: this, grabbable: true, slippery: false });
    this.mesh = this.def.build();
    this.mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    game.scene.add(this.mesh);
    if (opts.parachute) {
      const c = new THREE.Group();
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: ['#ff6b6b', '#ffd166', '#6fd3ff'][Math.floor(Math.random() * 3)], side: THREE.DoubleSide, roughness: 0.8 }));
      canopy.position.y = 1.3; c.add(canopy);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; const line = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.3, 4), std('#eee')); line.position.set(Math.cos(a) * 0.35, 0.65, Math.sin(a) * 0.35); line.rotation.z = Math.cos(a) * 0.5; line.rotation.x = -Math.sin(a) * 0.5; c.add(line); }
      this.chute = c; game.scene.add(c);
      this.groundY = opts.groundY ?? 0;
    }
    this.sync();
  }

  get pos() { return this.body.translation(); }

  setHeld(h) { this.collider.setCollisionGroups(h ? GROUPS.propHeld : GROUPS.prop); }

  tipWorld(out = _v) {
    const t = this.body.translation(), r = this.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    out.set(0, this.def.tip, 0).applyQuaternion(_q);
    out.x += t.x; out.y += t.y; out.z += t.z;
    return out;
  }

  attachTo(animal, armBody, handLocal) {
    this.held = animal;
    this.setHeld(true);
    this.dropChute();
    // 武器 +Y(梢)沿手臂 -Y(手)方向延伸:frame2 为绕 Z 转 180°
    const data = RAPIER.JointData.fixed({ x: handLocal.x, y: handLocal.y, z: handLocal.z }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: this.def.grip, z: 0 }, { x: 0, y: 0, z: 1, w: 0 });
    // 先把物体瞬移到手上,避免关节瞬间拉扯
    const t = armBody.translation(), r = armBody.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    const hand = new THREE.Vector3(handLocal.x, handLocal.y, handLocal.z).applyQuaternion(_q);
    const gripOff = new THREE.Vector3(0, this.def.grip, 0).applyQuaternion(_q); // 握点在手上,物体沿手臂 -Y 方向伸出
    const rot = _q.clone().multiply(new THREE.Quaternion(0, 0, 1, 0));
    this.body.setTranslation({ x: t.x + hand.x + gripOff.x, y: t.y + hand.y + gripOff.y, z: t.z + hand.z + gripOff.z }, true);
    this.body.setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w }, true);
    this.body.setLinvel(armBody.linvel(), true);
    this.joint = this.phys.world.createImpulseJoint(data, armBody, this.body, true);
    if (this.def.type === 'bomb' && !this.lit) { this.lit = true; this.game.onFuse?.(this); }
    this.thrownBy = null;
  }

  detach() {
    if (this.joint) { this.phys.world.removeImpulseJoint(this.joint, true); this.joint = null; }
    this.held = null;
    this.setHeld(false);
  }

  dropChute() {
    if (this.chute) { this.game.scene.remove(this.chute); this.chute = null; this.body.setGravityScale(1, true); }
  }

  onHit(by, knock) {
    if (this.def.type === 'bomb' && !this.lit) { this.lit = true; this.game.onFuse?.(this); }
  }

  update(dt) {
    if (this.dead) return;
    const p = this.pos;
    if (this.chute) {
      // 伞降:缓慢下落并轻微摇摆
      const v = this.body.linvel();
      this.body.setLinvel({ x: v.x * 0.9 + Math.sin(this.game.time * 1.3 + this.id) * 0.05, y: Math.max(v.y, -1.6), z: v.z * 0.9 }, true);
      if (p.y < this.groundY + 1.2) this.dropChute();
    }
    if (this.lit) {
      this.fuse -= dt;
      const sp = this.mesh.getObjectByName('spark');
      if (sp) sp.visible = Math.sin(this.game.time * 40) > -0.3;
      if (this.fuse <= 0) { this.game.explode(this); return; }
    }
    // 投掷物命中
    if (this.thrownBy) {
      const v = this.body.linvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (sp > 4.5 && this.game.time - this.thrownT < 3) {
        const P = this.phys;
        const thrower = this.thrownBy;
        let hitSomeone = false;
        P.overlapBall(p, this.def.r + 0.16, GROUPS.queryBody, (c) => {
          if (hitSomeone) return;
          const info = P.info(c);
          if (!info || info.kind !== 'animal') return;
          const o = info.animal;
          if (o === thrower || !o.alive) return;
          if (this.game.teamMode && o.team === thrower.team) return;
          const dir = new THREE.Vector3(v.x, v.y + 2, v.z).normalize();
          const dmg = clamp(this.mass * sp * 0.75, 6, 30);
          const knock = clamp(sp * 0.3 * Math.sqrt(this.mass), 1.5, 4.5);
          o.receiveHit(info.part, dir, dmg, knock, thrower, p);
          hitSomeone = true;
          this.body.setLinvel({ x: v.x * 0.2, y: v.y * 0.2, z: v.z * 0.2 }, true);
          this.game.onPropHit?.(thrower, this, p, true);
        });
        if (hitSomeone) this.thrownBy = null;
      } else if (this.game.time - this.thrownT > 3) this.thrownBy = null;
    }
    this.sync();
  }

  sync() {
    const t = this.body.translation(), r = this.body.rotation();
    this.mesh.position.set(t.x, t.y, t.z);
    this.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    if (this.chute) { this.chute.position.set(t.x, t.y, t.z); this.chute.rotation.z = Math.sin(this.game.time * 1.3 + this.id) * 0.15; }
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    if (this.held) { if (this.held.weapon === this) this.held.weapon = null; this.held.releaseAll?.(); }
    this.detach();
    this.dropChute();
    this.phys.colliderInfo.delete(this.collider.handle);
    this.phys.world.removeRigidBody(this.body);
    this.game.scene.remove(this.mesh);
    this.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }
}

export class ItemManager {
  constructor(game) { this.game = game; this.items = []; }
  spawn(type, pos, opts) { const it = new Item(this.game, type, pos, opts); this.items.push(it); return it; }
  remove(it) { it.destroy(); const i = this.items.indexOf(it); if (i >= 0) this.items.splice(i, 1); }
  update(dt, killY) {
    for (const it of [...this.items]) {
      it.update(dt);
      if (it.dead) { const i = this.items.indexOf(it); if (i >= 0) this.items.splice(i, 1); continue; }
      if (it.pos.y < killY - 2 || Math.abs(it.pos.x) > 60 || Math.abs(it.pos.z) > 60) this.remove(it);
    }
  }
  clear() { for (const it of [...this.items]) it.destroy(); this.items.length = 0; }
  weaponsFree() { return this.items.filter((i) => i.def.weapon && !i.held && !i.chute); }
}
