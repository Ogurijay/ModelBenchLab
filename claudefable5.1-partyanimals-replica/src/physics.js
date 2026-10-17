// Rapier 封装:世界、碰撞分组、"同一只动物自身部件不互撞"的接触过滤、射线 / 形状查询。
import RAPIER from '@dimforge/rapier3d-compat';

export { RAPIER };
export const DT = 1 / 60;
export const GRAVITY = -18;

// 碰撞分组位
export const G = { ENV: 1, BODY: 2, LEG: 4, PROP: 8, SENSOR: 16, ALL: 0xffff };
export const groups = (member, filter) => ((member & 0xffff) << 16) | (filter & 0xffff);
export const GROUPS = {
  env: groups(G.ENV, G.BODY | G.LEG | G.PROP),
  body: groups(G.BODY, G.ENV | G.BODY | G.LEG | G.PROP | G.SENSOR),
  legStand: groups(G.LEG, G.BODY | G.LEG | G.PROP),           // 站立时腿不碰场景,由悬浮弹簧托起
  legRag: groups(G.LEG, G.ENV | G.BODY | G.LEG | G.PROP),      // 软瘫时腿与场景碰撞
  prop: groups(G.PROP, G.ENV | G.BODY | G.LEG | G.PROP | G.SENSOR),
  propHeld: groups(G.PROP, G.PROP),                            // 手持武器只和其他道具碰撞:不卡场景,也不把对手顶开(伤害走末端重叠判定)
  sensor: groups(G.SENSOR, G.BODY | G.PROP),
  queryBody: groups(G.ALL, G.BODY | G.LEG),
  queryEnv: groups(G.ALL, G.ENV),
  queryGround: groups(G.ALL, G.ENV | G.PROP),
  queryGrab: groups(G.ALL, G.ENV | G.BODY | G.LEG | G.PROP),
};

let inited = false;
export async function initPhysics() {
  if (!inited) { await RAPIER.init(); inited = true; }
}

const IDENT_Q = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };

export class Physics {
  constructor(gravity = GRAVITY) {
    this.world = new RAPIER.World({ x: 0, y: gravity, z: 0 });
    this.world.timestep = DT;
    this.world.integrationParameters.numSolverIterations = 6;
    this.events = new RAPIER.EventQueue(true);
    this.owner = new Map();        // rigidBody handle -> owner id(同一 owner 的刚体互不接触)
    this.colliderInfo = new Map(); // collider handle -> { kind, animal, part, item, tag ... }
    const owner = this.owner;
    this.hooks = {
      filterContactPair(c1, c2, b1, b2) {
        const o1 = owner.get(b1), o2 = owner.get(b2);
        if (o1 !== undefined && o1 === o2) return null;
        return RAPIER.SolverFlags.COMPUTE_IMPULSE;
      },
      filterIntersectionPair() { return true; },
    };
    this.ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
    this.shapes = new Map();
  }

  setGravity(y) { this.world.gravity = { x: 0, y, z: 0 }; }
  step() { this.world.step(this.events, this.hooks); }

  info(collider) { return collider ? this.colliderInfo.get(collider.handle) : undefined; }
  setInfo(collider, info) { this.colliderInfo.set(collider.handle, info); return collider; }

  // 静态盒体(默认挂在 ground 上,也可挂到运动学刚体)
  box(hx, hy, hz, pos, quat, opts = {}) {
    const d = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(pos.x, pos.y, pos.z)
      .setFriction(opts.friction ?? 0.9)
      .setRestitution(opts.restitution ?? 0.02)
      .setCollisionGroups(opts.groups ?? GROUPS.env);
    if (quat) d.setRotation(quat);
    if (opts.sensor) { d.setSensor(true); d.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS); }
    const c = this.world.createCollider(d, opts.body || this.ground);
    this.setInfo(c, { kind: opts.kind || 'env', tag: opts.tag, belt: opts.belt, grabbable: opts.grabbable !== false, data: opts.data });
    return c;
  }

  cylinder(hh, r, pos, quat, opts = {}) {
    const d = RAPIER.ColliderDesc.cylinder(hh, r)
      .setTranslation(pos.x, pos.y, pos.z)
      .setFriction(opts.friction ?? 0.9)
      .setCollisionGroups(opts.groups ?? GROUPS.env);
    if (quat) d.setRotation(quat);
    const c = this.world.createCollider(d, opts.body || this.ground);
    this.setInfo(c, { kind: opts.kind || 'env', tag: opts.tag, grabbable: opts.grabbable !== false });
    return c;
  }

  kinematic(pos, quat) {
    const d = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z);
    if (quat) d.setRotation(quat);
    return this.world.createRigidBody(d);
  }

  dynamic(pos, { linDamp = 0.1, angDamp = 0.5, ccd = false, gravityScale = 1 } = {}) {
    const d = RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z)
      .setLinearDamping(linDamp).setAngularDamping(angDamp).setCcdEnabled(ccd).setGravityScale(gravityScale).setCanSleep(false);
    return this.world.createRigidBody(d);
  }

  removeBody(body) { if (body) this.world.removeRigidBody(body); }
  removeCollider(c) { if (c) { this.colliderInfo.delete(c.handle); this.world.removeCollider(c, true); } }

  // 射线。excludeOwner:忽略该动物自身部件
  castRay(origin, dir, maxDist, filterGroups, excludeOwner) {
    this.ray.origin = origin;
    this.ray.dir = dir;
    const owner = this.owner;
    const pred = excludeOwner === undefined || excludeOwner === null ? undefined : (col) => {
      const b = col.parent();
      return !(b && owner.get(b.handle) === excludeOwner);
    };
    // 注意:compat 0.12 的 QueryFilterFlags.EXCLUDE_SENSORS 会把动态刚体一起排除掉,所以传感器统一靠碰撞分组过滤,不传 flags
    return this.world.castRayAndGetNormal(this.ray, maxDist, true, undefined, filterGroups, undefined, undefined, pred);
  }

  // 向下扫掠小球:边缘比单根射线宽容
  castBallDown(origin, r, maxDist, filterGroups, excludeOwner) {
    const owner = this.owner;
    const pred = excludeOwner === undefined ? undefined : (col) => {
      const b = col.parent();
      return !(b && owner.get(b.handle) === excludeOwner);
    };
    const hit = this.world.castShape(origin, IDENT_Q, DOWN, this.ball(r), maxDist, true, undefined, filterGroups, undefined, undefined, pred);
    if (!hit) return null;
    return { collider: hit.collider, dist: hit.toi + r, normal: hit.normal1 };
  }

  ball(r) {
    const key = 'b' + r;
    let s = this.shapes.get(key);
    if (!s) { s = new RAPIER.Ball(r); this.shapes.set(key, s); }
    return s;
  }

  // 球形范围内的碰撞体。先收集再回调:查询期间 world 被借用,回调里不能改刚体
  overlapBall(center, r, filterGroups, cb) {
    const found = [];
    this.world.intersectionsWithShape(center, IDENT_Q, this.ball(r), (c) => { found.push(c); return true; }, undefined, filterGroups);
    for (const c of found) cb(c);
    return found.length;
  }

  // 收集本步的碰撞事件(传感器进出 + 碰撞开始)
  drainEvents(cb) {
    this.events.drainCollisionEvents((h1, h2, started) => {
      const c1 = this.world.getCollider(h1), c2 = this.world.getCollider(h2);
      if (c1 && c2) cb(c1, c2, started);
    });
  }
}

export const V = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  scale: (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s }),
  len: (a) => Math.hypot(a.x, a.y, a.z),
  cross: (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }),
};
