// 电脑对手:和玩家一样只通过 intent 操作。
// 优先级:机关规避 → 挣扎 → 扛着晕倒目标去最近悬崖扔 → 捡武器 → 追打 → 把贴边的对手推下去。
import * as THREE from 'three';
import { GROUPS } from './physics.js';
import { HOVER_H } from './animal.js';

const DIFF = [
  { think: 0.38, attackRate: 0.8, struggle: 2.5, edgePush: 0.3, dodge: 0.3, weapon: 0.4, carry: 0.5, aim: 0.5 },
  { think: 0.22, attackRate: 1.3, struggle: 4.5, edgePush: 0.6, dodge: 0.7, weapon: 0.75, carry: 0.8, aim: 0.75 },
  { think: 0.12, attackRate: 1.9, struggle: 7, edgePush: 0.9, dodge: 0.95, weapon: 0.95, carry: 0.95, aim: 0.95 },
];

const _v = new THREE.Vector3();

export class Brain {
  constructor(animal, game, difficulty = 1) {
    this.a = animal; this.game = game;
    this.d = DIFF[Math.max(0, Math.min(2, difficulty))];
    this.thinkT = Math.random() * 0.3;
    this.target = null;
    this.plan = { move: new THREE.Vector3(), sprint: false, faceYaw: null, attack: null, grab: false, jump: false, headbutt: false };
    this.attackT = 0;
    this.struggleT = 0;
    this.stuckT = 0;
    this.wander = new THREE.Vector3();
    this.wanderT = 0;
    this.carryDir = null;
    this.chargeT = 0;
  }

  update(dt) {
    const a = this.a, I = a.intent, d = this.d;
    if (!a.alive || !a.bodies) return;
    this.thinkT -= dt;
    this.attackT -= dt;
    this.struggleT -= dt;
    // 写意图(每步)
    I.moveX = 0; I.moveZ = 0; I.punch = false; I.kick = false; I.jump = false; I.drop = false; I.struggle = 0; I.camYaw = 0; I.grabOnly = null;
    if (a.ko || a.stunned > 0 || (a.grabbedBy && a.grabbedBy.awake)) {
      if (this.struggleT <= 0) { this.struggleT = 1 / d.struggle; I.struggle = 1; }
      I.grab = false; I.headbutt = false;
      return;
    }
    if (this.thinkT <= 0) { this.thinkT = d.think * (0.7 + Math.random() * 0.6); this.think(); }
    const p = this.plan;
    // 把计划的世界方向写成 camYaw=0 下的 moveX/moveZ(moveX 为右方 = -X)
    I.moveX = -p.move.x; I.moveZ = p.move.z;
    I.sprint = p.sprint;
    I.faceYaw = p.faceYaw;
    I.grab = p.grab;
    I.headbutt = p.headbutt;
    I.grabOnly = p.grabOnly || null;
    if (p.jump) { I.jump = true; p.jump = false; }
    if (p.attack && this.attackT <= 0) {
      this.attackT = 1 / d.attackRate * (0.6 + Math.random() * 0.8);
      if (p.attack === 'punch') I.punch = true; else if (p.attack === 'kick') I.kick = true; else if (p.attack === 'throw') { I.punch = true; }
      p.attack = null;
    }
    // 卡住检测:想走却不动 → 跳
    if (p.move.lengthSq() > 0.2 && a.grounded && a.speedNow() < 0.4) { this.stuckT += dt; if (this.stuckT > 0.8) { I.jump = true; this.stuckT = 0; } } else this.stuckT = Math.max(0, this.stuckT - dt);
  }

  think() {
    this.decide();
    const a = this.a;
    if (a.alive && a.bodies && !(a.heldAnimal() && !a.heldAnimal().awake)) this.edgeBias(a.pos);
  }

  decide() {
    const a = this.a, g = this.game, d = this.d, p = this.plan;
    const me = a.pos;
    p.move.set(0, 0, 0); p.sprint = false; p.faceYaw = null; p.attack = null; p.headbutt = false; p.grabOnly = null;
    const held = a.heldAnimal();
    const enemies = g.animals.filter((o) => o !== a && o.alive && (!g.teamMode || o.team !== a.team));

    // 1. 机关规避
    const hint = g.map?.aiHint?.(a, g);
    if (hint && Math.random() < d.dodge + (hint.urgent ? 0.3 : 0)) {
      if (hint.jump) p.jump = true;
      if (hint.to) { this.moveToward(hint.to, hint.urgent, true); p.grab = !!held && !a.heldAnimal()?.awake; return; }
    }

    // 2. 扛着晕倒的目标 → 找最近的悬崖扔
    if (held) {
      if (!held.awake || held.consc < 25) {
        p.grab = true;
        const edge = this.nearestEdge(me, 7);
        if (edge) {
          const dist = Math.hypot(edge.x - me.x, edge.z - me.z);
          const dirE = _v.set(edge.x - me.x, 0, edge.z - me.z).normalize();
          const atEdge = !this.groundAhead(me, dirE, 0.8 + a.speedNow() * 0.3);
          if (dist < 1.3 || atEdge || (dist < 2.2 && a.lifted)) {
            // 面向悬崖扔
            p.faceYaw = Math.atan2(edge.x - me.x, edge.z - me.z);
            const dy = Math.abs(((p.faceYaw - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
            if (dy < 0.35 && a.lifted) p.attack = 'throw';
            p.move.set(0, 0, 0);
          } else this.moveToward(edge, dist > 3.5);
        } else {
          // 没有悬崖:朝远离场地中心的方向走
          p.move.set(me.x, 0, me.z).normalize();
          if (a.lifted && Math.random() < 0.1) p.attack = 'throw';
        }
        return;
      }
      // 抓着清醒的人:只有边缘就在附近且握力还够时才拖过去推,否则松手继续打
      const edge = this.nearestEdge(held.pos, 2.0);
      if (edge && a.grip > 30) {
        const dir = _v.set(edge.x - me.x, 0, edge.z - me.z).normalize();
        if (!this.groundAhead(me, dir, 0.75 + a.speedNow() * 0.3)) { p.grab = false; p.attack = 'throw'; p.move.set(0, 0, 0); return; } // 自己到边了:推一把松手
        p.grab = true; this.moveToward(edge, false); return;
      }
      p.grab = false; return;
    }
    p.grab = false;

    // 3. 捡武器
    if (!a.weapon && Math.random() < d.weapon) {
      let best = null, bd = 6;
      for (const it of g.items.weaponsFree()) { const ip = it.pos; const dd = Math.hypot(ip.x - me.x, ip.z - me.z); if (dd < bd && Math.abs(ip.y - me.y) < 1.5) { bd = dd; best = it; } }
      if (best) {
        const ip = best.pos;
        if (bd < 0.9) { p.grab = true; p.faceYaw = Math.atan2(ip.x - me.x, ip.z - me.z); p.move.set(0, 0, 0); }
        else this.moveToward(new THREE.Vector3(ip.x, ip.y, ip.z), false);
        return;
      }
    }

    // 4. 选目标:最近 / 晕倒优先
    let target = null, bestScore = Infinity;
    for (const o of enemies) {
      const op = o.pos;
      let s = Math.hypot(op.x - me.x, op.z - me.z);
      if (!o.awake) s *= 0.45;
      if (o.grabbedBy && o.grabbedBy !== a) s *= 1.6;
      if (s < bestScore) { bestScore = s; target = o; }
    }
    this.target = target;
    if (!target) { this.wanderAround(me); return; }
    const tp = target.pos;
    const dist = Math.hypot(tp.x - me.x, tp.z - me.z);
    const toYaw = Math.atan2(tp.x - me.x, tp.z - me.z);

    // 晕倒的目标:抓起来
    if (!target.awake && Math.random() < d.carry) {
      if (dist < 1.1) { p.grab = true; p.grabOnly = target; p.faceYaw = toYaw; p.move.set(0, 0, 0); if (Math.abs(tp.y - me.y) > 0.5) p.move.set(tp.x - me.x, 0, tp.z - me.z).normalize().multiplyScalar(0.4); }
      else this.moveToward(new THREE.Vector3(tp.x, tp.y, tp.z), dist > 4, true);
      return;
    }

    // 对手贴边且很近:抓住往边上推(概率随难度)
    const tEdge = this.nearestEdge(tp, 1.0);
    if (tEdge && dist < 1.2 && Math.random() < d.edgePush * 0.5) {
      p.faceYaw = toYaw;
      p.grab = true; p.grabOnly = target; this.moveToward(new THREE.Vector3(tEdge.x, tp.y, tEdge.z), false);
      return;
    }

    // 追打
    if (dist > 0.9) {
      this.moveToward(new THREE.Vector3(tp.x, tp.y, tp.z), dist > 3.5, true);
      if (dist < 2.4 && dist > 1.6 && Math.random() < 0.08 && a.grounded && !a.weapon) { p.headbutt = true; this.chargeT = 0.5; }
      if (!a.grounded && dist < 2.2 && g.roundT > 2 && Math.random() < 0.25) p.attack = 'kick';
    } else {
      p.faceYaw = toYaw;
      // 保持距离微调
      if (dist < 0.65) { p.move.set(me.x - tp.x, 0, me.z - tp.z).normalize().multiplyScalar(0.5); }
      const r = Math.random();
      if (a.weapon) p.attack = 'punch';
      else if (r < 0.6) p.attack = 'punch';
      else if (r < 0.85) p.attack = 'kick';
      else if (a.grounded && Math.random() < 0.5) { p.headbutt = true; }
      else p.attack = 'punch';
      if (Math.random() < 0.08) p.jump = true;
    }
    if (p.headbutt) { this.headbuttHold = 0.3 + Math.random() * 0.5; }
  }

  // 自己离边缘太近时,把移动意图往场地里偏一偏(扛人去悬崖时不用)
  edgeBias(me) {
    const p = this.plan;
    const edge = this.nearestEdge(me, 1.6);
    if (!edge) return;
    const dx = me.x - edge.x, dz = me.z - edge.z; const d = Math.hypot(dx, dz) || 1;
    const w = Math.max(0, 1.6 - d) * 0.8;
    p.move.x += (dx / d) * w; p.move.z += (dz / d) * w;
    if (p.move.lengthSq() > 1) p.move.normalize();
  }

  moveToward(target, sprint, allowJump = false) {
    const a = this.a, p = this.plan;
    const me = a.pos;
    const dir = _v.set(target.x - me.x, 0, target.z - me.z);
    const dist = dir.length();
    if (dist < 0.05) { p.move.set(0, 0, 0); return; }
    dir.normalize();
    // 前方探测:沿途出现缺口就要处理
    const look = 0.9 + a.speedNow() * 0.18;
    const hole = this.firstHole(me, dir, look);
    if (hole !== null) {
      // 缺口对面 1.2 m 内又有地面(车厢缝、砧板缝)且允许跳:助跑跳过去
      const resumes = this.groundAt(me.x + dir.x * (hole + 1.2), me.y, me.z + dir.z * (hole + 1.2));
      if (allowJump && resumes && a.grounded && dist > hole + 0.6) { p.jump = hole < 0.7; p.sprint = true; p.move.copy(dir); return; }
      // 刹车并侧向绕
      p.move.set(-dir.z, 0, dir.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1).multiplyScalar(0.5);
      return;
    }
    p.move.copy(dir);
    p.sprint = !!sprint;
  }

  wanderAround(me) {
    const p = this.plan;
    this.wanderT -= this.d.think;
    if (this.wanderT <= 0) { this.wanderT = 2 + Math.random() * 2; const ang = Math.random() * Math.PI * 2; this.wander.set(Math.cos(ang), 0, Math.sin(ang)); }
    if (!this.groundAhead(me, this.wander, 1.2)) { this.wander.multiplyScalar(-1); }
    p.move.copy(this.wander).multiplyScalar(0.5);
  }

  // 某一点下方是否有地面
  groundAt(x, y, z) {
    const hit = this.game.phys.castRay({ x, y: y + 0.2, z }, { x: 0, y: -1, z: 0 }, HOVER_H + 1.6, GROUPS.queryGround, this.a.id);
    return !!hit;
  }
  // 沿方向每 0.3 m 采样到 dist:全程有地面才算安全(能发现车厢间的缝)
  groundAhead(me, dir, dist) {
    return this.firstHole(me, dir, dist) === null;
  }
  // 沿途第一个没有地面的采样距离;没有则 null
  firstHole(me, dir, dist) {
    if (dist <= 0) return this.groundAt(me.x, me.y, me.z) ? null : 0;
    for (let d = Math.min(0.3, dist); ; d += 0.3) {
      if (d > dist) d = dist;
      if (!this.groundAt(me.x + dir.x * d, me.y, me.z + dir.z * d)) return d;
      if (d >= dist) return null;
    }
  }

  // 12 个方向、4 个距离探测最近的"无地面"点
  nearestEdge(from, maxR) {
    let best = null, bd = Infinity;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      for (const r of [0.8, 1.6, 2.6, 3.8, 5.2]) {
        if (r > maxR) break;
        if (!this.groundAhead(from, { x: dx, z: dz }, r)) {
          if (r < bd) { bd = r; best = new THREE.Vector3(from.x + dx * (r + 0.4), from.y, from.z + dz * (r + 0.4)); }
          break;
        }
      }
    }
    return best;
  }
}
