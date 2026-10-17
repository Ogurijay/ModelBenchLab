// 主动布娃娃动物:6 个刚体(躯干、头、双臂、双腿)+ 球关节。
// 站立靠向下射线 + 悬浮弹簧托住躯干,姿态用角速度伺服,手脚末端用速度伺服追目标点。
// 走路摆臂、出拳、踢、抓、举都只是在改末端目标点,所以挨打、被拽、撞墙时都会自然晃动。
import * as THREE from 'three';
import { RAPIER, GROUPS, DT, V } from './physics.js';
import { DIM, buildAnimalMeshes } from './species.js';
import * as R from './rules.js';

let NEXT_ID = 1;
const UP = { x: 0, y: 1, z: 0 };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();

const HOVER_H = 0.66;            // 躯干中心到地面的目标高度
const MASS = { torso: 8, head: 3, arm: 0.8, leg: 1.0 };
const HAND_LOCAL = new THREE.Vector3(0, -(DIM.armH + DIM.armR), 0);
const FOOT_LOCAL = new THREE.Vector3(0, -0.18, 0);
const WALK = 4.0, SPRINT = 6.3;

const toV3 = (o, out = _v) => out.set(o.x, o.y, o.z);
const toQ = (o, out = _q) => out.set(o.x, o.y, o.z, o.w);

export class Animal {
  constructor(game, cfg) {
    this.game = game;
    this.phys = game.phys;
    this.id = NEXT_ID++;
    this.name = cfg.name || '动物';
    this.species = cfg.species || 'cat';
    this.paletteIdx = cfg.palette || 0;
    this.team = cfg.team ?? this.id;
    this.isPlayer = !!cfg.isPlayer;
    this.isDummy = !!cfg.dummy;
    this.brain = null;

    this.intent = { moveX: 0, moveZ: 0, sprint: false, jump: false, punch: false, kick: false, grab: false, headbutt: false, drop: false, struggle: 0, camYaw: 0, aimPitch: 0, faceYaw: null, grabOnly: null };

    this.alive = true;
    this.consc = R.CONSC_MAX;
    this.ko = false; this.koT = 0; this.koCount = 0;
    this.stunned = 0;              // 电击
    this.lastHit = -99;
    this.grip = R.GRIP_MAX;
    this.yaw = cfg.yaw || 0;
    this.lean = 0;
    this.charge = 0; this.charging = false;
    this.act = null;               // {type, t, dur, hand, hits:Set}
    this.knockT = 0;               // 受击软瘫
    this.staggerT = 0;
    this.airT = 0;
    this.grounded = false; this.groundDist = 0; this.groundInfo = null; this.groundBody = null; this.groundVel = { x: 0, z: 0 };
    this.hands = { L: null, R: null }; // 抓握:{joint, kind, animal, item, body, collider, part}
    this.lifted = false; this.liftT = 0;
    this.hanging = false; this.hangPoint = null; this.climbing = null;
    this.grabbedBy = null;
    this.weapon = null;
    this.gait = 0;
    this.speed = 0;
    this.eliminatedAt = -1;
    this.stats = { kos: 0, throws: 0, hits: 0, elims: 0, falls: 0 };
    this.hitFlash = 0;
    this.scale = 1;
    this.bodies = null;
    this.prev = {}; this.cur = {};
    this.lastGround = { x: 0, y: 0, z: 0 };
  }

  get pos() { return this.bodies.torso.translation(); }
  get vel() { return this.bodies.torso.linvel(); }
  get totalMass() { return MASS.torso + MASS.head + 2 * MASS.arm + 2 * MASS.leg; }
  get awake() { return this.alive && !this.ko && this.stunned <= 0; }
  get busy() { return !!this.act; }
  get ragdoll() { return !this.alive || this.ko || this.stunned > 0 || this.knockT > 0; }
  holding() { return this.hands.L || this.hands.R; }
  heldAnimal() { const h = this.hands.L?.animal ? this.hands.L : this.hands.R?.animal ? this.hands.R : null; return h ? h.animal : null; }
  heldItem() { const h = this.hands.L?.item ? this.hands.L : this.hands.R?.item ? this.hands.R : null; return h ? h.item : null; }

  // ---- 生成 ----
  spawn(pos, yaw = 0, teamColor = null) {
    const P = this.phys, W = P.world;
    this.yaw = yaw;
    const mk = (desc, collider, part, mass, groups) => {
      const b = W.createRigidBody(desc);
      collider.setMass(mass).setFriction(part === 'torso' ? 0.5 : 0.8).setRestitution(0.05).setCollisionGroups(groups)
        .setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      const c = W.createCollider(collider, b);
      P.owner.set(b.handle, this.id);
      P.setInfo(c, { kind: 'animal', animal: this, part, grabbable: true });
      return b;
    };
    const dyn = (x, y, z, ld, ad) => RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x + x, pos.y + y, pos.z + z).setLinearDamping(ld).setAngularDamping(ad).setCanSleep(false).setCcdEnabled(true);
    const B = this.bodies = {};
    B.torso = mk(dyn(0, 0, 0, 0.15, 1.0), RAPIER.ColliderDesc.capsule(DIM.torsoH, DIM.torsoR), 'torso', MASS.torso, GROUPS.body);
    B.head = mk(dyn(0, 0.58, 0, 0.3, 1.5), RAPIER.ColliderDesc.ball(DIM.headR), 'head', MASS.head, GROUPS.body);
    B.armL = mk(dyn(0.27, -0.04, 0, 0.6, 2.5), RAPIER.ColliderDesc.capsule(DIM.armH, DIM.armR), 'armL', MASS.arm, GROUPS.body);
    B.armR = mk(dyn(-0.27, -0.04, 0, 0.6, 2.5), RAPIER.ColliderDesc.capsule(DIM.armH, DIM.armR), 'armR', MASS.arm, GROUPS.body);
    B.legL = mk(dyn(0.11, -0.44, 0, 0.6, 2.5), RAPIER.ColliderDesc.capsule(DIM.legH, DIM.legR), 'legL', MASS.leg, GROUPS.legStand);
    B.legR = mk(dyn(-0.11, -0.44, 0, 0.6, 2.5), RAPIER.ColliderDesc.capsule(DIM.legH, DIM.legR), 'legR', MASS.leg, GROUPS.legStand);
    this.colliders = {};
    for (const k of Object.keys(B)) this.colliders[k] = B[k].collider(0);
    const J = this.joints = [];
    const sph = (a, al, b, bl) => J.push(W.createImpulseJoint(RAPIER.JointData.spherical(al, bl), a, b, true));
    sph(B.torso, { x: 0, y: 0.36, z: 0 }, B.head, { x: 0, y: -0.22, z: 0 });
    sph(B.torso, { x: 0.23, y: 0.2, z: 0 }, B.armL, { x: 0, y: 0.24, z: 0 });
    sph(B.torso, { x: -0.23, y: 0.2, z: 0 }, B.armR, { x: 0, y: 0.24, z: 0 });
    sph(B.torso, { x: 0.11, y: -0.26, z: 0 }, B.legL, { x: 0, y: 0.18, z: 0 });
    sph(B.torso, { x: -0.11, y: -0.26, z: 0 }, B.legR, { x: 0, y: 0.18, z: 0 });
    _q.setFromEuler(_e.set(0, yaw, 0));
    for (const b of Object.values(B)) b.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);

    // 视觉
    const vis = buildAnimalMeshes(this.species, this.paletteIdx, this.game.quality, teamColor);
    this.parts = vis.parts; this.face = vis.face; this.furMats = vis.furMats; this.palette = vis.palette; this.speciesDef = vis.species;
    this.root = new THREE.Group();
    for (const p of Object.values(this.parts)) this.root.add(p);
    this.game.scene.add(this.root);
    // 名牌与星星由 game/fx 管理
    for (const k of Object.keys(B)) { this.prev[k] = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; this.cur[k] = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; }
    this.snapshot(); this.snapshot();
    return this;
  }

  destroy() {
    this.releaseAll();
    if (this.weapon) this.dropWeapon(true);
    const P = this.phys;
    if (this.bodies) {
      for (const j of this.joints) P.world.removeImpulseJoint(j, true);
      for (const b of Object.values(this.bodies)) { P.owner.delete(b.handle); P.colliderInfo.delete(b.collider(0).handle); P.world.removeRigidBody(b); }
      this.bodies = null;
    }
    if (this.root) { this.game.scene.remove(this.root); this.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } }); this.root = null; }
  }

  // ---- 工具 ----
  localToWorld(body, local, out = _v) {
    toQ(body.rotation(), _q2);
    out.copy(local).applyQuaternion(_q2);
    const t = body.translation();
    return out.add(_v3.set(t.x, t.y, t.z));
  }
  worldToLocal(body, world) {
    toQ(body.rotation(), _q2).invert();
    const t = body.translation();
    return _v3.set(world.x - t.x, world.y - t.y, world.z - t.z).applyQuaternion(_q2).clone();
  }
  pointVel(body, worldPoint, out = _v2) {
    const v = body.linvel(), w = body.angvel(), t = body.translation();
    const rx = worldPoint.x - t.x, ry = worldPoint.y - t.y, rz = worldPoint.z - t.z;
    return out.set(v.x + w.y * rz - w.z * ry, v.y + w.z * rx - w.x * rz, v.z + w.x * ry - w.y * rx);
  }
  facing(out = _v) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  right(out = _v2) { return out.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); }
  // 躯干局部点(以朝向 yaw 为基准,不随躯干倾斜)→ 世界
  torsoPoint(x, y, z, out = _v) {
    const t = this.pos;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return out.set(t.x + (-c) * x + s * z, t.y + y, t.z + s * x + c * z);
  }

  // ---- 每物理步 ----
  update(dt) {
    if (!this.bodies) return;
    const I = this.intent;
    const t = this.game.time;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
    if (!this.alive) { this.updateRagdoll(dt); return; }

    // 计时
    if (this.stunned > 0) this.stunned -= dt;
    if (this.knockT > 0) this.knockT -= dt;
    if (this.staggerT > 0) this.staggerT -= dt;
    if (this.airT > 0) this.airT -= dt;
    if (this.ko) {
      this.koT -= dt;
      if (I.struggle) this.koT -= R.STRUGGLE_KO_REDUCE * Math.min(3, I.struggle);
      if (this.koT <= 0) this.wake();
    } else if (t - this.lastHit > R.REGEN_DELAY && this.consc < R.CONSC_MAX) {
      this.consc = Math.min(R.CONSC_MAX, this.consc + R.REGEN_RATE * dt);
    }
    // 被抓着挣扎
    if (this.grabbedBy && I.struggle) {
      this.grabbedBy.grip -= R.STRUGGLE_GRIP_REDUCE * Math.min(3, I.struggle);
      this.game.onStruggle?.(this);
    }

    this.probeGround();
    if (this.ragdoll) {
      this.releaseAll();
      this.charging = false; this.charge = 0; this.act = null; this.climbing = null; this.hanging = false;
      this.setLegMode(true);
      this.updateRagdoll(dt);
      return;
    }
    this.setLegMode(false);

    // 朝向
    const mv = this.moveDir();
    const moving = mv.lengthSq() > 0.01;
    let targetYaw = this.yaw;
    if (I.faceYaw !== null && I.faceYaw !== undefined) targetYaw = I.faceYaw;
    else if (this.holding() || I.grab || this.charging || (this.isPlayer && (I.headbutt || I.punch || I.kick || this.act))) targetYaw = this.isPlayer ? I.camYaw : (moving ? Math.atan2(mv.x, mv.z) : this.yaw);
    else if (moving) targetYaw = Math.atan2(mv.x, mv.z);
    let dy = targetYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const turnRate = this.hanging ? 2 : 12;
    this.yaw += Math.max(-turnRate * dt, Math.min(turnRate * dt, dy * 0.6 + Math.sign(dy) * 0.5 * dt * turnRate));

    // 速度
    let speed = I.sprint ? SPRINT : WALK;
    if (this.heldAnimal()?.awake) speed *= 0.55;
    if (this.grabbedBy?.awake) speed *= 0.45;
    if (this.charging) speed *= 0.4;
    if (this.weapon?.def.slow) speed *= 0.85;
    if (this.act?.type === 'heavy') speed *= 0.3;
    this.speed = speed;

    this.controlTorso(dt, mv, moving, speed);
    this.updateActions(dt);
    this.updateGrab(dt);
    this.updateLimbs(dt, mv, moving);
    this.updateHead(dt);
    this.hitFlash = Math.max(this.hitFlash, 0);
  }

  moveDir(out = new THREE.Vector3()) {
    const I = this.intent;
    if (this.hanging || this.climbing) return out.set(0, 0, 0);
    const s = Math.sin(I.camYaw), c = Math.cos(I.camYaw);
    out.set(s * I.moveZ - c * I.moveX, 0, c * I.moveZ + s * I.moveX);
    if (out.lengthSq() > 1) out.normalize();
    return out;
  }

  probeGround() {
    const P = this.phys;
    const p = this.pos;
    const hit = P.castRay(p, { x: 0, y: -1, z: 0 }, 1.6, GROUPS.queryGround, this.id);
    let dist = Infinity, col = null, normal = UP;
    if (hit) { dist = hit.toi; col = hit.collider; normal = hit.normal; }
    else {
      const h2 = P.castBallDown({ x: p.x, y: p.y - 0.1, z: p.z }, 0.16, 1.2, GROUPS.queryGround, this.id);
      if (h2) { dist = h2.dist + 0.1; col = h2.collider; }
    }
    this.groundDist = dist;
    this.groundInfo = col ? P.info(col) : null;
    this.groundBody = col ? col.parent() : null;
    const wasGrounded = this.grounded;
    this.grounded = dist < HOVER_H + 0.14 && this.airT <= 0 && normal.y > 0.45;
    if (this.grounded) {
      this.lastGround = { x: p.x, y: p.y - dist, z: p.z };
      const gi = this.groundInfo;
      this.groundVel = { x: 0, z: 0 };
      if (gi?.belt) { this.groundVel.x += gi.belt.x; this.groundVel.z += gi.belt.z; }
      if (this.groundBody && !this.groundBody.isFixed()) { const bv = this.groundBody.linvel(); this.groundVel.x += bv.x; this.groundVel.z += bv.z; }
      if (gi?.vel) { this.groundVel.x += gi.vel.x; this.groundVel.z += gi.vel.z; }
      if (!wasGrounded && this.vel.y < -4) this.game.onLand?.(this, -this.vel.y);
    }
  }

  setLegMode(rag) {
    if (this._legRag === rag) return;
    this._legRag = rag;
    const g = rag ? GROUPS.legRag : GROUPS.legStand;
    this.colliders.legL.setCollisionGroups(g); this.colliders.legR.setCollisionGroups(g);
  }

  controlTorso(dt, mv, moving, speed) {
    const B = this.bodies, torso = B.torso;
    const v = torso.linvel();
    const I = this.intent;
    const m = MASS.torso;

    if (this.hanging) {
      // 挂着:只做阻尼,握力消耗
      torso.applyImpulse({ x: -v.x * m * 0.15, y: -v.y * m * 0.1, z: -v.z * m * 0.15 }, true);
      this.grip -= R.GRIP_DRAIN_HANG * dt;
      if (this.grip <= 0) this.releaseAll();
      if (I.jump && !this.climbing) this.startClimb();
    } else if (this.climbing) {
      this.updateClimb(dt);
    } else {
      // 悬浮弹簧
      if (this.grounded) {
        const err = HOVER_H - this.groundDist;
        const vyT = Math.max(-5, Math.min(6, err * 16));
        let imp = m * (vyT - v.y) * 0.45 + m * (-this.phys.world.gravity.y) * DT * 0.9;
        if (this.groundInfo?.bouncy) imp += m * 0.6;
        torso.applyImpulse({ x: 0, y: imp, z: 0 }, true);
        // 反作用给动态地面(浮木、木箱)
        if (this.groundBody && this.groundBody.isDynamic()) {
          const p = this.pos;
          this.groundBody.applyImpulseAtPoint({ x: 0, y: -imp * 0.9, z: 0 }, { x: p.x, y: p.y - this.groundDist, z: p.z }, true);
        }
      }
      // 水平速度伺服
      const slip = this.groundInfo?.slippery ? 0.12 : 1;
      const gain = (this.grounded ? (this.staggerT > 0 ? 0.2 : 0.32) : 0.05) * slip;
      let dx = mv.x * speed + this.groundVel.x, dz = mv.z * speed + this.groundVel.z;
      if (this.act?.type === 'dropkick' || this.act?.type === 'headbutt') { dx = v.x; dz = v.z; }
      torso.applyImpulse({ x: m * (dx - v.x) * gain, y: 0, z: m * (dz - v.z) * gain }, true);
      // 跳
      if (I.jump && this.grounded && !this.act && !this.grabbedBy?.awake) {
        const jv = 7.2;
        for (const [k, b] of Object.entries(B)) { const bv = b.linvel(); b.applyImpulse({ x: 0, y: MASS[k.replace(/[LR]$/, '')] * Math.max(0, jv - bv.y), z: 0 }, true); }
        this.airT = 0.28; this.grounded = false;
        this.game.onJump?.(this);
      }
    }

    // 姿态伺服:期望朝向 + 前倾
    let lean = moving ? 0.12 * (speed / SPRINT) : 0;
    if (this.charging) lean = -0.5 * this.charge;
    if (this.act) {
      const a = this.act, k = a.t / a.dur;
      if (a.type === 'headbutt') lean = 0.7 * Math.sin(Math.min(1, k * 1.6) * Math.PI);
      if (a.type === 'dropkick') lean = -1.1 * Math.sin(Math.min(1, k * 1.3) * Math.PI * 0.5);
      if (a.type === 'heavy') lean = k < 0.4 ? -0.3 : 0.35;
      if (a.type === 'kick') lean = -0.2 * Math.sin(k * Math.PI);
    }
    if (this.hanging) lean = 0.1;
    this.lean = R.damp(this.lean, lean, 14, dt);
    const kp = this.staggerT > 0 ? 5 : 14;
    this.servoBody(torso, this.yaw, this.lean, kp, 0.7);
  }

  // 角速度伺服:让刚体朝向 (yaw, lean)
  servoBody(body, yaw, lean, kp, blend) {
    _q.setFromEuler(_e.set(lean, yaw, 0, 'YXZ'));
    toQ(body.rotation(), _q2).invert();
    _q.multiply(_q2); // q_err = target * inv(cur)
    if (_q.w < 0) { _q.x = -_q.x; _q.y = -_q.y; _q.z = -_q.z; _q.w = -_q.w; }
    const angle = 2 * Math.acos(Math.min(1, _q.w));
    const s = Math.sqrt(Math.max(1e-9, 1 - _q.w * _q.w));
    const ax = _q.x / s, ay = _q.y / s, az = _q.z / s;
    const w = body.angvel();
    const tx = ax * angle * kp, ty = ay * angle * kp, tz = az * angle * kp;
    body.setAngvel({ x: w.x + (tx - w.x) * blend, y: w.y + (ty - w.y) * blend, z: w.z + (tz - w.z) * blend }, true);
  }

  updateHead(dt) {
    const B = this.bodies;
    // 颈部刚度:头被拉向躯干上方
    this.torsoPoint(0, 0.58, 0, _v);
    toQ(B.torso.rotation(), _q2);
    _v2.set(0, 0.58, 0).applyQuaternion(_q2);
    const tp = B.torso.translation();
    _v.set(tp.x + _v2.x, tp.y + _v2.y, tp.z + _v2.z);
    const hp = B.head.translation(), hv = B.head.linvel(), tv = B.torso.linvel();
    const k = 0.25;
    const ix = MASS.head * ((_v.x - hp.x) * 12 + tv.x - hv.x) * k, iy = MASS.head * ((_v.y - hp.y) * 12 + tv.y - hv.y) * k, iz = MASS.head * ((_v.z - hp.z) * 12 + tv.z - hv.z) * k;
    B.head.applyImpulse({ x: ix, y: iy, z: iz }, true);
    B.torso.applyImpulse({ x: -ix * 0.5, y: -iy * 0.5, z: -iz * 0.5 }, true);
    const headLean = this.lean * 0.6 + (this.charging ? -0.3 * this.charge : 0) + (this.act?.type === 'headbutt' ? 0.5 : 0);
    this.servoBody(B.head, this.yaw, headLean, 10, 0.35);
  }

  // ---- 手脚 ----
  updateLimbs(dt, mv, moving) {
    const B = this.bodies;
    const spd = Math.min(1, Math.hypot(this.vel.x - this.groundVel.x, this.vel.z - this.groundVel.z) / WALK);
    if (this.grounded && moving) this.gait += dt * (6 + 6 * spd); else this.gait = R.damp(this.gait, Math.round(this.gait / Math.PI) * Math.PI, 8, dt);
    const g = this.gait;
    const air = !this.grounded;
    const targets = {};
    // 腿
    for (const [side, sgn, ph] of [['L', 1, 0], ['R', -1, Math.PI]]) {
      let x = sgn * 0.13, y = -0.66, z = 0;
      if (moving && this.grounded) { z = Math.sin(g + ph) * 0.24 * spd; y += Math.max(0, Math.cos(g + ph)) * 0.14 * spd; }
      if (air) { y = -0.6; z = 0.16; }
      if (this.hanging) { y = -0.58; z = 0.18; }
      targets['leg' + side] = this.torsoPoint(x, y, z, new THREE.Vector3());
    }
    // 手臂:自然下垂略前,随步伐摆动
    for (const [side, sgn, ph] of [['L', 1, Math.PI], ['R', -1, 0]]) {
      let x = sgn * 0.31, y = -0.18, z = 0.08;
      if (moving && this.grounded) { z += Math.sin(g + ph) * 0.2 * spd; }
      if (air) { x = sgn * 0.5; y = 0.05; z = 0.12; }
      targets['arm' + side] = this.torsoPoint(x, y, z, new THREE.Vector3());
    }
    this.poseOverrides(targets);
    const gainArm = this.staggerT > 0 ? 0.25 : 0.55, gainLeg = this.staggerT > 0 ? 0.25 : 0.5;
    const tv = B.torso.linvel(); // 目标点随躯干一起运动:速度前馈,否则四肢会像锚一样拖住跳跃和奔跑
    for (const [k, target] of Object.entries(targets)) {
      if (!target) continue;
      const isArm = k.startsWith('arm');
      if (isArm && this.hands[k.slice(-1)]) continue; // 抓着东西的手由关节决定
      const body = B[k];
      const local = isArm ? HAND_LOCAL : FOOT_LOCAL;
      const wp = this.localToWorld(body, local, _v);
      const pv = this.pointVel(body, wp, _v2);
      const kp = isArm ? (this.act ? 26 : 16) : 18;
      let tx = (target.x - wp.x) * kp, ty = (target.y - wp.y) * kp, tz = (target.z - wp.z) * kp;
      const tl = Math.hypot(tx, ty, tz), maxV = isArm ? 16 : 12;
      if (tl > maxV) { tx *= maxV / tl; ty *= maxV / tl; tz *= maxV / tl; }
      tx += tv.x; ty += tv.y; tz += tv.z;
      const mass = isArm ? MASS.arm : MASS.leg;
      const gain = isArm ? gainArm : gainLeg;
      let ix = mass * (tx - pv.x) * gain, iy = mass * (ty - pv.y) * gain, iz = mass * (tz - pv.z) * gain;
      // 限制单步冲量(末端速度变化 ≤ 3 m/s),再把反作用原样还给躯干:内力不产生净动量,跳跃与下落才符合弹道
      const L = Math.hypot(ix, iy, iz), cap = mass * 3; if (L > cap) { const s = cap / L; ix *= s; iy *= s; iz *= s; }
      body.applyImpulseAtPoint({ x: ix, y: iy, z: iz }, { x: wp.x, y: wp.y, z: wp.z }, true);
      B.torso.applyImpulse({ x: -ix, y: -iy, z: -iz }, true);
    }
  }

  poseOverrides(T) {
    const a = this.act, I = this.intent;
    const pitchY = Math.max(-0.35, Math.min(0.45, -I.aimPitch * 0.5));
    if (this.charging) {
      T.armL = this.torsoPoint(0.33, 0.05, -0.2, new THREE.Vector3()); T.armR = this.torsoPoint(-0.33, 0.05, -0.2, new THREE.Vector3());
    }
    if (a) {
      const k = a.t / a.dur;
      const side = a.hand === 'L' ? 1 : -1;
      switch (a.type) {
        case 'punch': {
          const z = k < 0.2 ? -0.1 : k < 0.55 ? 0.66 : 0.2;
          const y = k < 0.55 ? 0.12 + pitchY : -0.1;
          T['arm' + a.hand] = this.torsoPoint(side * 0.16, y, z, new THREE.Vector3());
          break;
        }
        case 'heavy': {
          const z = k < 0.4 ? -0.35 : k < 0.7 ? 0.72 : 0.3;
          const y = k < 0.4 ? 0.3 : 0.1 + pitchY;
          T['arm' + a.hand] = this.torsoPoint(side * 0.2, y, z, new THREE.Vector3());
          T['arm' + (a.hand === 'L' ? 'R' : 'L')] = this.torsoPoint(-side * 0.3, 0.1, -0.1, new THREE.Vector3());
          break;
        }
        case 'kick': {
          const z = k < 0.2 ? -0.2 : k < 0.6 ? 0.7 : 0.1;
          const y = k < 0.6 ? -0.2 : -0.6;
          T['leg' + a.hand] = this.torsoPoint(side * 0.1, y, z, new THREE.Vector3());
          T.armL = this.torsoPoint(0.35, 0.2, -0.2, new THREE.Vector3()); T.armR = this.torsoPoint(-0.35, 0.2, -0.2, new THREE.Vector3());
          break;
        }
        case 'dropkick': {
          T.legL = this.torsoPoint(0.12, -0.15, 0.75, new THREE.Vector3()); T.legR = this.torsoPoint(-0.12, -0.15, 0.75, new THREE.Vector3());
          T.armL = this.torsoPoint(0.35, 0.3, -0.3, new THREE.Vector3()); T.armR = this.torsoPoint(-0.35, 0.3, -0.3, new THREE.Vector3());
          break;
        }
        case 'headbutt': {
          T.armL = this.torsoPoint(0.33, -0.1, -0.35, new THREE.Vector3()); T.armR = this.torsoPoint(-0.33, -0.1, -0.35, new THREE.Vector3());
          break;
        }
        case 'swing': {
          // 武器挥舞:从右后方抡到左前方
          const ang = -1.4 + k * 2.8;
          const r = 0.55;
          T.armR = this.torsoPoint(-Math.sin(ang) * r - 0.1, 0.25 + pitchY - k * 0.2, Math.cos(ang) * r, new THREE.Vector3());
          T.armL = this.torsoPoint(0.3, 0.1, 0.1, new THREE.Vector3());
          break;
        }
        case 'shoot': {
          T.armR = this.torsoPoint(-0.12, 0.25 + pitchY, 0.6, new THREE.Vector3());
          break;
        }
        case 'throw': {
          T.armL = this.torsoPoint(0.25, k < 0.5 ? 0.7 : 0.2, k < 0.5 ? -0.1 : 0.7, new THREE.Vector3());
          T.armR = this.torsoPoint(-0.25, k < 0.5 ? 0.7 : 0.2, k < 0.5 ? -0.1 : 0.7, new THREE.Vector3());
          break;
        }
      }
    }
    // 抓取:空手伸向前方
    if (I.grab && !a && !this.ko) {
      const reach = 0.5;
      for (const [side, sgn] of [['L', 1], ['R', -1]]) {
        if (this.hands[side]) continue;
        T['arm' + side] = this.torsoPoint(sgn * 0.17, 0.12 + pitchY * 1.2, reach, new THREE.Vector3());
      }
    }
    if (this.lifted) {
      // 举过头顶
      for (const [side, sgn] of [['L', 1], ['R', -1]]) if (!this.hands[side]) T['arm' + side] = this.torsoPoint(sgn * 0.2, 0.8, 0.1, new THREE.Vector3());
    }
    if (this.weapon && !a) T.armR = this.torsoPoint(-0.3, 0.05 + pitchY * 0.5, 0.35, new THREE.Vector3());
  }

  // ---- 动作 ----
  updateActions(dt) {
    const I = this.intent;
    if (this.charging) {
      this.charge = Math.min(1, this.charge + dt / 0.9);
      if (!I.headbutt) { this.charging = false; this.startAct('headbutt', 0.5); this.game.onHeadbutt?.(this, this.charge); }
    }
    if (!this.act && !this.hanging && !this.climbing && this.grabbedBy?.awake !== true) {
      const held = this.heldAnimal() || this.heldItem();
      if (held && (I.punch || I.kick)) this.throwHeld();
      else if (I.punch && !this.holding()) {
        if (this.weapon) this.useWeapon();
        else { this.startAct(I.sprint && this.grounded && this.speedNow() > 3 ? 'heavy' : 'punch', I.sprint ? 0.5 : 0.34); this.game.onSwing?.(this); }
      } else if (I.kick && !this.holding()) {
        if (this.grounded) { this.startAct('kick', 0.4); this.game.onSwing?.(this); }
        else { this.startAct('dropkick', 0.62); this.facing(_v); const B = this.bodies; const m = this.totalMass; B.torso.applyImpulse({ x: _v.x * m * 4.5, y: m * 1.0, z: _v.z * m * 4.5 }, true); this.game.onSwing?.(this, true); }
      } else if (I.headbutt && !this.charging && !this.holding() && this.grounded && !this.weapon) { this.charging = true; this.charge = 0; }
    }
    if (I.drop && this.weapon) this.dropWeapon();

    const a = this.act;
    if (!a) return;
    a.t += dt;
    const k = a.t / a.dur;
    const B = this.bodies;
    switch (a.type) {
      case 'punch':
        if (k > 0.15 && !a.lunged) { a.lunged = true; this.facing(_v); B.torso.applyImpulse({ x: _v.x * MASS.torso * 1.3, y: 0, z: _v.z * MASS.torso * 1.3 }, true); }
        if (k > 0.18 && k < 0.62) this.hitCheck(this.localToWorld(B['arm' + a.hand], HAND_LOCAL, _v), 0.27, 9, 1.5, 'arm' + a.hand);
        break;
      case 'heavy':
        if (k > 0.4 && k < 0.72) this.hitCheck(this.localToWorld(B['arm' + a.hand], HAND_LOCAL, _v), 0.3, 20, 3.6, 'arm' + a.hand);
        if (k > 0.35 && k < 0.5) { this.facing(_v); B.torso.applyImpulse({ x: _v.x * 3.5, y: 0, z: _v.z * 3.5 }, true); }
        break;
      case 'kick':
        if (k > 0.15 && !a.lunged) { a.lunged = true; this.facing(_v); B.torso.applyImpulse({ x: _v.x * MASS.torso * 1.4, y: 0, z: _v.z * MASS.torso * 1.4 }, true); }
        if (k > 0.2 && k < 0.62) this.hitCheck(this.localToWorld(B['leg' + a.hand], FOOT_LOCAL, _v), 0.27, 14, 2.8, 'leg' + a.hand);
        break;
      case 'dropkick':
        if (k < 0.7) { this.hitCheck(this.localToWorld(B.legL, FOOT_LOCAL, _v), 0.22, 22, 4.2, 'legL'); this.hitCheck(this.localToWorld(B.legR, FOOT_LOCAL, _v), 0.22, 22, 4.2, 'legR'); }
        break;
      case 'headbutt': {
        if (k < 0.3) { this.facing(_v); const m = MASS.torso; B.torso.applyImpulse({ x: _v.x * m * (1.2 + 1.6 * a.power), y: 0, z: _v.z * m * (1.2 + 1.6 * a.power) }, true); }
        if (k < 0.65) { const hp = B.head.translation(); const hit = this.hitCheck(_v.set(hp.x, hp.y, hp.z), 0.34, 8 + 16 * a.power, 2.5 + 3.5 * a.power, 'head'); if (hit) { this.knockT = Math.max(this.knockT, 0.25); } }
        break;
      }
      case 'swing': {
        const w = this.weapon;
        if (w && k > 0.25 && k < 0.85) {
          // 沿武器梢部与中段各采样一次,保证贴身和伸直都能打到
          const tip = w.tipWorld(_v).clone(); const hand = this.localToWorld(B.armR, HAND_LOCAL, _v).clone();
          const mid = hand.clone().lerp(tip, 0.55);
          this.hitCheck(tip, w.def.reach + 0.06, w.def.dmg, w.def.knock, 'weapon', w.def.mul);
          this.hitCheck(mid, w.def.reach, w.def.dmg, w.def.knock, 'weapon', w.def.mul);
        }
        break;
      }
      case 'shoot': break;
      case 'throw': break;
    }
    if (a.t >= a.dur) {
      if (a.type === 'dropkick') this.knockT = Math.max(this.knockT, 0.55);
      this.act = null;
    }
  }

  speedNow() { const v = this.vel; return Math.hypot(v.x - this.groundVel.x, v.z - this.groundVel.z); }

  startAct(type, dur, hand) {
    this.act = { type, t: 0, dur, hand: hand || (type.startsWith('kick') ? (Math.random() < 0.5 ? 'L' : 'R') : (this._lastHand = this._lastHand === 'L' ? 'R' : 'L')), hits: new Set(), power: this.charge };
    if (type === 'kick' || type === 'dropkick') this.act.hand = this._lastFoot = this._lastFoot === 'L' ? 'R' : 'L';
    this.charge = 0;
  }

  // 命中判定:末端球形重叠 + 相对速度门限
  hitCheck(point, r, baseDmg, knock, part, mul = 1) {
    const a = this.act;
    let hitAny = false;
    const P = this.phys;
    const px = point.x, py = point.y, pz = point.z;
    const dirW = this.facing(new THREE.Vector3());
    P.overlapBall({ x: px, y: py, z: pz }, r, GROUPS.queryGrab, (c) => {
      const info = P.info(c);
      if (!info) return;
      if (info.kind === 'animal') {
        const o = info.animal;
        if (o === this || !o.alive || a.hits.has(o)) return;
        if (o.team === this.team && this.game.teamMode && o !== this) return;
        a.hits.add(o);
        const ov = o.vel;
        const rel = Math.hypot(dirW.x * 2.5 + this.vel.x - ov.x, this.vel.y - ov.y, dirW.z * 2.5 + this.vel.z - ov.z);
        const dmg = R.hitDamage(baseDmg, rel, info.part, mul);
        const op = o.pos;
        const d = _v3.set(op.x - this.pos.x, 0.25, op.z - this.pos.z).normalize();
        d.lerp(dirW.clone().setY(0.3).normalize(), 0.5).normalize();
        o.receiveHit(info.part, d, dmg, knock, this, { x: px, y: py, z: pz });
        this.stats.hits++;
        hitAny = true;
      } else if (info.kind === 'item' && !a.hits.has(info.item)) {
        a.hits.add(info.item);
        if (info.item.held === this) return;
        info.item.body.applyImpulseAtPoint({ x: dirW.x * knock * 1.2, y: knock * 0.6, z: dirW.z * knock * 1.2 }, { x: px, y: py, z: pz }, true);
        info.item.onHit?.(this, knock);
        this.game.onPropHit?.(this, info.item, { x: px, y: py, z: pz });
        hitAny = true;
      }
    });
    return hitAny;
  }

  receiveHit(part, dir, dmg, knock, attacker, point) {
    if (!this.alive) return;
    const B = this.bodies;
    const m = this.totalMass;
    const partMass = MASS[part.replace(/[LR]$/, '')] || MASS.torso;
    // 低重力地图上同样的冲量会飞得更远,按重力比例收一收
    knock *= Math.max(0.55, Math.min(1, -this.phys.world.gravity.y / 18));
    // 整身击退 + 部位额外冲量
    B.torso.applyImpulse({ x: dir.x * knock * m * 0.45, y: Math.max(0, dir.y) * knock * m * 0.3, z: dir.z * knock * m * 0.45 }, true);
    const pb = B[part] || B.torso;
    pb.applyImpulseAtPoint({ x: dir.x * knock * partMass * 1.6, y: dir.y * knock * partMass * 1.6, z: dir.z * knock * partMass * 1.6 }, point || pb.translation(), true);
    this.consc -= dmg;
    this.lastHit = this.game.time;
    if (attacker && attacker !== this) this.lastAttacker = attacker;
    this.hitFlash = 1;
    // 轻击只踉跄(伺服变软、会被推开但不失控);重击/踢/武器才短暂软瘫
    if (knock >= 3) this.knockT = Math.max(this.knockT, 0.08 + knock * 0.035);
    this.staggerT = knock >= 3 ? 0.5 : 0.3;
    this.face.set('hurt', 0.6);
    if (this.charging) { this.charging = false; this.charge = 0; }
    if (this.act && this.act.type !== 'dropkick') this.act = null;
    // 被打松手
    if (this.holding() && Math.random() < 0.35 + knock * 0.08) this.releaseAll();
    if (this.consc <= 0 && !this.ko) this.knockOut(attacker);
    this.game.onHit?.(this, attacker, dmg, knock, point, part);
  }

  knockOut(attacker, dur) {
    this.ko = true;
    this.koT = dur ?? R.koDuration(this.koCount);
    this.koCount++;
    this.consc = 0;
    this.releaseAll();
    this.charging = false; this.act = null;
    if (this.weapon && Math.random() < 0.6) this.dropWeapon();
    if (attacker && attacker !== this) attacker.stats.kos++;
    this.game.onKO?.(this, attacker);
  }

  wake() {
    this.ko = false; this.stunned = 0;
    this.consc = 55;
    this.koT = 0;
    this.lastHit = this.game.time - R.REGEN_DELAY;
    this.face.set('angry', 0.8);
    this.game.onWake?.(this);
  }

  stun(dur, attacker) {
    if (!this.alive) return;
    this.stunned = Math.max(this.stunned, dur);
    this.releaseAll(); this.act = null; this.charging = false;
    this.face.set('hurt', dur);
    this.lastHit = this.game.time;
    this.game.onStun?.(this, attacker);
  }

  updateRagdoll(dt) {
    // 软瘫:腿与场景碰撞,仅给一点点"想站起来"的扶正,避免永远倒着
    const B = this.bodies;
    if (this.alive && this.grounded && this.knockT <= 0.05 && !this.ko && this.stunned <= 0) {
      // 即将恢复:先把躯干拉起
      this.servoBody(B.torso, this.yaw, 0, 6, 0.3);
    }
    // 轻微阻尼
    const v = B.torso.linvel();
    B.torso.applyImpulse({ x: -v.x * 0.02 * MASS.torso, y: 0, z: -v.z * 0.02 * MASS.torso }, true);
  }

  // ---- 抓握 ----
  updateGrab(dt) {
    const I = this.intent;
    const B = this.bodies;
    const P = this.phys;
    if (!I.grab) {
      if (this.holding()) this.releaseAll();
      return;
    }
    if (this.act && this.act.type !== 'throw') return;
    // 武器宽松拾取:脚前 0.7 m 球内的空闲武器直接捡起
    if (!this.weapon && !this.holding()) {
      const fp = this.torsoPoint(0, -0.35, 0.45, _v);
      let pick = null, pd = 0.7;
      for (const it of this.game.items.items) { if (!it.def.weapon || it.held || it.chute) continue; const p = it.pos; const d = Math.hypot(p.x - fp.x, p.y - fp.y, p.z - fp.z); if (d < pd) { pd = d; pick = it; } }
      if (pick) { this.pickWeapon(pick); return; }
    }
    // 尝试抓
    for (const side of ['L', 'R']) {
      if (this.hands[side]) continue;
      const hp = this.localToWorld(B['arm' + side], HAND_LOCAL, _v).clone();
      let best = null;
      P.overlapBall({ x: hp.x, y: hp.y, z: hp.z }, 0.15, GROUPS.queryGrab, (c) => {
        if (best) return;
        const info = P.info(c);
        if (!info || info.grabbable === false) return;
        if (info.kind === 'animal') {
          const o = info.animal;
          if (o === this || !o.alive) return;
          if (I.grabOnly && o !== I.grabOnly) return;
          if (this.game.teamMode && o.team === this.team) return;
          best = { kind: 'animal', animal: o, body: c.parent(), collider: c, part: info.part };
        } else if (info.kind === 'item') {
          const it = info.item;
          if (it.held && it.held !== this) return;
          if (I.grabOnly) return;
          best = { kind: 'item', item: it, body: c.parent(), collider: c };
        } else if (info.kind === 'env') {
          // 场景:只有伸手高于躯干(够边沿)或腾空时才抓
          if (I.grabOnly) return;
          const tp = this.pos;
          if (hp.y > tp.y + 0.12 || (!this.grounded && this.groundDist > HOVER_H + 0.4)) best = { kind: 'env', body: c.parent(), collider: c };
        }
      });
      if (best) this.attachHand(side, best, hp);
    }
    // 维持抓握
    const held = this.heldAnimal();
    if (held) {
      if (held.grabbedBy !== this) held.grabbedBy = this;
      if (!held.awake) {
        this.liftT += dt;
        if (this.liftT > 0.35 && !this.lifted) { this.lifted = true; this.game.onLift?.(this, held); }
      } else {
        this.grip -= R.GRIP_DRAIN_AWAKE * dt;
        this.lifted = false; this.liftT = 0;
      }
      if (this.lifted) {
        // 把目标托到头顶
        const tgt = this.torsoPoint(0, 1.05, 0.12, _v);
        const tb = held.bodies.torso, tp = tb.translation(), tv = tb.linvel();
        const mm = held.totalMass;
        const g = -this.phys.world.gravity.y;
        const ix = mm * ((tgt.x - tp.x) * 9 - tv.x) * 0.3, iy = mm * ((tgt.y - tp.y) * 9 - tv.y) * 0.3 + mm * g * DT, iz = mm * ((tgt.z - tp.z) * 9 - tv.z) * 0.3;
        tb.applyImpulse({ x: ix, y: iy, z: iz }, true);
        B.torso.applyImpulse({ x: -ix * 0.4, y: -iy * 0.25, z: -iz * 0.4 }, true);
        // 把目标的其它部件也略微托住
        for (const k of ['head', 'legL', 'legR']) { const b = held.bodies[k]; b.applyImpulse({ x: 0, y: MASS[k.replace(/[LR]$/, '')] * g * DT * 0.8, z: 0 }, true); }
      } else {
        // 拖拽:给一点向我方向的拉力,避免卡住
        const tp = held.pos, mp = this.pos;
        held.bodies.torso.applyImpulse({ x: (mp.x - tp.x) * 0.3, y: 0, z: (mp.z - tp.z) * 0.3 }, true);
      }
      if (this.grip <= 0) { this.releaseAll(); this.grip = 20; this.game.onGripFail?.(this); }
    }
    const item = this.heldItem();
    if (item && !item.def.weapon) {
      // 举起道具
      const tgt = this.torsoPoint(0, item.def.heavy ? 0.5 : 0.9, item.def.heavy ? 0.5 : 0.15, _v);
      const tb = item.body, tp = tb.translation(), tv = tb.linvel();
      const mm = item.mass;
      const g = -this.phys.world.gravity.y;
      const s = item.def.heavy ? 0.12 : 0.3;
      tb.applyImpulse({ x: mm * ((tgt.x - tp.x) * 8 - tv.x) * s, y: mm * ((tgt.y - tp.y) * 8 - tv.y) * s + mm * g * DT * (item.def.heavy ? 0.6 : 1), z: mm * ((tgt.z - tp.z) * 8 - tv.z) * s }, true);
      const w = tb.angvel();
      tb.setAngvel({ x: w.x * 0.9, y: w.y * 0.9, z: w.z * 0.9 }, true);
      this.lifted = true;
    }
    if (this.hanging) {
      // 挂边时如果脚下有地面就站起来
      if (this.grounded) this.hanging = false;
    }
    if (!this.holding()) this.lifted = false;
    // 恢复握力
    if (!held && !this.hanging) this.grip = Math.min(R.GRIP_MAX, this.grip + 14 * dt);
  }

  attachHand(side, target, handPos) {
    const P = this.phys;
    const arm = this.bodies['arm' + side];
    if (target.kind === 'item' && target.item.def.weapon) {
      if (!this.weapon && !this.holding()) this.pickWeapon(target.item);
      return;
    }
    const a2 = this.worldToLocal(target.body, handPos);
    const data = RAPIER.JointData.spherical({ x: HAND_LOCAL.x, y: HAND_LOCAL.y, z: HAND_LOCAL.z }, a2);
    const joint = P.world.createImpulseJoint(data, arm, target.body, true);
    this.hands[side] = { ...target, joint };
    if (target.kind === 'animal') { target.animal.grabbedBy = this; this.game.onGrab?.(this, target.animal); }
    else if (target.kind === 'item') { target.item.held = this; target.item.setHeld(true); this.game.onGrab?.(this, null, target.item); }
    else if (target.kind === 'env') {
      if (!this.grounded) { this.hanging = true; this.hangPoint = handPos.clone(); this.game.onHang?.(this); }
    }
    this.liftT = 0;
  }

  releaseHand(side) {
    const h = this.hands[side];
    if (!h) return;
    this.phys.world.removeImpulseJoint(h.joint, true);
    this.hands[side] = null;
    const other = this.hands[side === 'L' ? 'R' : 'L'];
    if (h.animal && !(other && other.animal === h.animal)) { if (h.animal.grabbedBy === this) h.animal.grabbedBy = null; }
    if (h.item && !(other && other.item === h.item)) { h.item.held = null; h.item.setHeld(false); }
    if (h.kind === 'env' && !(other && other.kind === 'env')) { this.hanging = false; }
  }

  releaseAll() {
    this.releaseHand('L'); this.releaseHand('R');
    this.lifted = false; this.liftT = 0; this.hanging = false;
  }

  throwHeld() {
    const held = this.heldAnimal(), item = this.heldItem();
    const target = held || item;
    if (!target) return;
    const lifted = this.lifted;
    const awake = held ? held.awake : false;
    const sp = R.throwSpeed(lifted, awake) * (item ? 1.15 : 1);
    this.releaseAll();
    const dir = this.facing(new THREE.Vector3());
    dir.y = 0.42 + Math.max(-0.2, Math.min(0.5, -this.intent.aimPitch * 0.6)); dir.normalize();
    if (held) {
      for (const [k, b] of Object.entries(held.bodies)) { const m = MASS[k.replace(/[LR]$/, '')]; b.setLinvel({ x: dir.x * sp, y: dir.y * sp, z: dir.z * sp }, true); void m; }
      held.knockT = Math.max(held.knockT, awake ? 0.22 : 0.7);
      held.thrownBy = this; held.thrownT = this.game.time;
      this.stats.throws++;
    } else {
      item.body.setLinvel({ x: dir.x * sp, y: dir.y * sp, z: dir.z * sp }, true);
      item.thrownBy = this; item.thrownT = this.game.time;
    }
    // 反作用
    this.bodies.torso.applyImpulse({ x: -dir.x * 3, y: 0, z: -dir.z * 3 }, true);
    this.startAct('throw', 0.35, 'R');
    this.game.onThrow?.(this, target);
  }

  // ---- 攀爬 ----
  startClimb() {
    if (!this.hangPoint) return;
    this.climbing = { t: 0, point: this.hangPoint.clone() };
    this.hanging = false;
    this.game.onClimb?.(this);
  }
  updateClimb(dt) {
    const c = this.climbing;
    c.t += dt;
    const B = this.bodies, torso = B.torso;
    const v = torso.linvel();
    const m = MASS.torso;
    const p = this.pos;
    if (c.t < 0.32) {
      // 竖直上翻
      const vy = (c.point.y + 0.75 - p.y) * 12;
      torso.applyImpulse({ x: -v.x * m * 0.3, y: m * (Math.max(2, Math.min(7, vy)) - v.y) * 0.6, z: -v.z * m * 0.3 }, true);
    } else {
      if (c.t < 0.34) this.releaseAll();
      this.facing(_v);
      torso.applyImpulse({ x: m * (_v.x * 3.2 - v.x) * 0.4, y: m * (1.2 - v.y) * 0.3, z: m * (_v.z * 3.2 - v.z) * 0.4 }, true);
      if (c.t > 0.6) { this.climbing = null; this.airT = 0; }
    }
  }

  // ---- 武器 ----
  pickWeapon(item) {
    this.weapon = item;
    item.attachTo(this, this.bodies.armR, HAND_LOCAL);
    this.game.onPickup?.(this, item);
  }
  dropWeapon(silent = false) {
    const w = this.weapon;
    if (!w) return;
    this.weapon = null;
    w.detach();
    this.facing(_v);
    w.body.setLinvel({ x: _v.x * 1.5 + this.vel.x, y: 1.5, z: _v.z * 1.5 + this.vel.z }, true);
    if (!silent) this.game.onDrop?.(this, w);
  }
  useWeapon() {
    const w = this.weapon;
    if (!w) return;
    if (w.def.type === 'taser') {
      if (w.uses <= 0) { this.dropWeapon(); return; }
      w.uses--;
      this.startAct('shoot', 0.45, 'R');
      this.game.fireTaser(this, w);
      if (w.uses <= 0) setTimeout(() => { if (this.weapon === w) this.dropWeapon(); }, 400);
      return;
    }
    if (w.def.type === 'bomb') {
      // 扔炸弹
      this.weapon = null;
      w.detach();
      const dir = this.facing(new THREE.Vector3()); dir.y = 0.5 + Math.max(-0.2, Math.min(0.5, -this.intent.aimPitch * 0.6)); dir.normalize();
      w.body.setLinvel({ x: dir.x * 11 + this.vel.x, y: dir.y * 11, z: dir.z * 11 + this.vel.z }, true);
      w.thrownBy = this; w.thrownT = this.game.time;
      this.startAct('throw', 0.35, 'R');
      this.game.onThrow?.(this, w);
      return;
    }
    this.startAct('swing', w.def.swingT, 'R');
    this.game.onSwing?.(this, w.def.type === 'hammer');
  }

  // ---- 淘汰 ----
  eliminate(reason) {
    if (!this.alive) return;
    this.alive = false;
    this.eliminatedAt = this.game.time;
    this.releaseAll();
    if (this.weapon) this.dropWeapon(true);
    if (this.grabbedBy) { this.grabbedBy.releaseAll(); }
    // 不再与任何人碰撞,免得尸体挡路
    for (const c of Object.values(this.colliders)) c.setCollisionGroups(GROUPS.legRag);
    this.setLegMode(true);
    this.face.set(reason === 'win' ? 'happy' : 'ko', 99);
    this.game.onEliminated?.(this, reason);
  }

  // 瞬移重生(练习场)
  teleport(pos, yaw = 0) {
    const B = this.bodies;
    this.releaseAll();
    this.yaw = yaw;
    this.ko = false; this.koT = 0; this.stunned = 0; this.consc = R.CONSC_MAX; this.knockT = 0;
    const off = { torso: [0, 0, 0], head: [0, 0.58, 0], armL: [0.27, -0.04, 0], armR: [-0.27, -0.04, 0], legL: [0.11, -0.44, 0], legR: [-0.11, -0.44, 0] };
    _q.setFromEuler(_e.set(0, yaw, 0));
    for (const [k, b] of Object.entries(B)) {
      const o = off[k];
      b.setTranslation({ x: pos.x + o[0], y: pos.y + o[1], z: pos.z + o[2] }, true);
      b.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.snapshot(); this.snapshot();
  }

  // ---- 渲染同步 ----
  snapshot() {
    if (!this.bodies) return;
    for (const [k, b] of Object.entries(this.bodies)) {
      const pr = this.prev[k], cu = this.cur[k];
      pr.p.copy(cu.p); pr.q.copy(cu.q);
      const t = b.translation(), r = b.rotation();
      cu.p.set(t.x, t.y, t.z); cu.q.set(r.x, r.y, r.z, r.w);
    }
  }
  render(alpha, dt) {
    if (!this.bodies || !this.root) return;
    for (const [k, part] of Object.entries(this.parts)) {
      const pr = this.prev[k], cu = this.cur[k];
      part.position.lerpVectors(pr.p, cu.p, alpha);
      part.quaternion.slerpQuaternions(pr.q, cu.q, alpha);
    }
    // 表情
    let expr = 'idle';
    if (!this.alive) expr = this.face.override ? this.face.expr : 'ko';
    else if (this.ko || this.stunned > 0) expr = 'ko';
    else if (this.charging || this.act?.type === 'heavy') expr = 'angry';
    else if (this.grabbedBy?.lifted) expr = 'scared';
    else if (!this.grounded && this.groundDist > 2) expr = 'scared';
    this.face.update(dt, expr);
    const wob = this.knockT > 0 ? 1 : this.hitFlash;
    for (const m of this.furMats) {
      m.uniforms.uFlash.value = this.hitFlash * 0.6;
      m.uniforms.uWobble.value = wob;
      m.uniforms.uFrozen.value = this.stunned > 0 ? 0.6 + 0.4 * Math.sin(this.game.time * 40) : 0;
    }
  }
}

export { MASS, HOVER_H };
