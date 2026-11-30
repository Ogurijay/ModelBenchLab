// 120Hz 固定子步长多点阿基米德浮力、水动力阻尼、扶正力矩、系泊锚链与碰撞互斥物理引擎
import * as THREE from 'three';
import { COORDS } from '../world/coords.js';

const WATER_DENSITY = 1025.0; // 海水密度 kg/m³
const GRAVITY = 9.81;

export class BuoyancyWorld {
  constructor(ocean, { onSplash = null } = {}) {
    this.ocean = ocean;
    this.onSplash = onSplash;
    this.bodies = [];
    this.accumulator = 0;

    this._tmpWorldPos = new THREE.Vector3();
    this._tmpRelPos = new THREE.Vector3();
    this._tmpForce = new THREE.Vector3();
    this._tmpTorque = new THREE.Vector3();
    this._tmpPointVel = new THREE.Vector3();
    this._tmpRelVel = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpRighting = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
  }

  add(body) {
    body.velocity = body.velocity || new THREE.Vector3();
    body.angularVelocity = body.angularVelocity || new THREE.Vector3();
    body.submergedRatio = 0;
    body.wasAirborne = body.object.position.y > this.ocean.heightAt(body.object.position.x, body.object.position.z) + 0.65;
    body.grabbed = false;
    this.bodies.push(body);
    return body;
  }

  remove(body) {
    const idx = this.bodies.indexOf(body);
    if (idx !== -1) this.bodies.splice(idx, 1);
  }

  step(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.0, dt));
    this.accumulator += clampedDt;
    const fixedDt = 1.0 / 120.0;
    let steps = 0;
    while (this.accumulator >= fixedDt && steps < 6) {
      this._substep(fixedDt);
      this.accumulator -= fixedDt;
      steps++;
    }
  }

  _substep(dt) {
    const nBodies = this.bodies.length;

    for (let i = 0; i < nBodies; i++) {
      const b = this.bodies[i];
      if (b.grabbed) continue;

      const obj = b.object;
      obj.updateMatrixWorld();

      let fx = 0;
      let fy = -b.mass * GRAVITY;
      let fz = 0;
      let tx = 0;
      let ty = 0;
      let tz = 0;
      let totalSubmerged = 0;

      const samples = b.samples;
      const nSamples = samples.length;

      for (let s = 0; s < nSamples; s++) {
        const sp = samples[s];
        this._tmpWorldPos.copy(sp.pos).applyMatrix4(obj.matrixWorld);
        this._tmpRelPos.subVectors(this._tmpWorldPos, obj.position);

        const wave = this.ocean.sample(this._tmpWorldPos.x, this._tmpWorldPos.z);
        const depth = wave.height - this._tmpWorldPos.y;
        const sub = Math.max(0.0, Math.min(1.0, (depth + sp.radius) / (2.0 * sp.radius)));
        totalSubmerged += sub;

        if (sub > 0.0) {
          // 阿基米德浮力（带轻微波面法线水平分量）
          const buoyMag = WATER_DENSITY * GRAVITY * sp.volume * sub;
          const bfx = buoyMag * wave.normal[0] * 0.22;
          const bfy = buoyMag;
          const bfz = buoyMag * wave.normal[2] * 0.22;

          // 采样点处刚体速度 v_p = v + ω × r
          this._tmpPointVel.copy(b.angularVelocity).cross(this._tmpRelPos).add(b.velocity);
          const rvx = this._tmpPointVel.x - wave.velocity[0];
          const rvy = this._tmpPointVel.y - wave.velocity[1];
          const rvz = this._tmpPointVel.z - wave.velocity[2];

          const dragCoeff = (b.mass / nSamples) * b.linearDrag * sub;
          const dfx = -rvx * dragCoeff;
          const dfy = -rvy * dragCoeff * 1.45;
          const dfz = -rvz * dragCoeff;

          const pfx = bfx + dfx;
          const pfy = bfy + dfy;
          const pfz = bfz + dfz;

          fx += pfx;
          fy += pfy;
          fz += pfz;

          // 力矩 r × F
          const rx = this._tmpRelPos.x;
          const ry = this._tmpRelPos.y - (b.centerOfMassOffset || 0);
          const rz = this._tmpRelPos.z;
          tx += ry * pfz - rz * pfy;
          ty += rz * pfx - rx * pfz;
          tz += rx * pfy - ry * pfx;
        }
      }

      b.submergedRatio = totalSubmerged / Math.max(1, nSamples);

      // 检测从空中高速落水触发水花
      if (b.wasAirborne && b.submergedRatio > 0.18 && b.velocity.y < -1.6) {
        b.wasAirborne = false;
        this.onSplash?.(obj.position.x, obj.position.y, obj.position.z, Math.min(1.8, Math.abs(b.velocity.y) * 0.25));
      } else if (b.submergedRatio < 0.04) {
        b.wasAirborne = true;
      }

      // 静水力扶正力矩（对齐局部 +Y 与海面法线/竖直向上的混合方向）
      if (b.submergedRatio > 0.02) {
        this._tmpUp.set(0, 1, 0).applyQuaternion(obj.quaternion);
        const centerWave = this.ocean.sample(obj.position.x, obj.position.z);
        const targetUp = this._tmpForce.set(
          centerWave.normal[0] * 0.45,
          1.0,
          centerWave.normal[2] * 0.45
        ).normalize();

        this._tmpRighting.crossVectors(this._tmpUp, targetUp);
        const rightScale = b.rightingStiffness * Math.min(1.0, b.submergedRatio * 1.5);
        tx += this._tmpRighting.x * rightScale;
        ty += this._tmpRighting.y * rightScale * 0.15;
        tz += this._tmpRighting.z * rightScale;
      }

      // 系泊锚链约束 (Anchor Tether)
      if (b.anchor) {
        const dx = obj.position.x - b.anchor.x;
        const dz = obj.position.z - b.anchor.z;
        const dist = Math.hypot(dx, dz);
        if (dist > b.anchor.slack) {
          const stretch = dist - b.anchor.slack;
          const pull = b.anchor.stiffness * stretch * b.mass;
          fx -= (dx / dist) * pull;
          fz -= (dz / dist) * pull;
        }
        if (b.anchor.targetYaw !== undefined) {
          this._tmpUp.set(0, 0, 1).applyQuaternion(obj.quaternion);
          const currentYaw = Math.atan2(this._tmpUp.x, this._tmpUp.z);
          let yawDiff = b.anchor.targetYaw - currentYaw;
          while (yawDiff > Math.PI) yawDiff -= 2 * Math.PI;
          while (yawDiff < -Math.PI) yawDiff += 2 * Math.PI;
          ty += yawDiff * b.inertia.y * 0.95;
        }
      }

      // 礁岛浅滩排斥边界（防止漂流浮体穿入玄武岩礁岛内部）
      const idx = obj.position.x - COORDS.island.cx;
      const idz = obj.position.z - COORDS.island.cz;
      const iDist = Math.hypot(idx, idz);
      const minIslandDist = COORDS.island.baseRadius + (b.collisionRadius || 1.0) + 1.5;
      if (iDist < minIslandDist && iDist > 1e-3) {
        const pen = minIslandDist - iDist;
        const rep = pen * b.mass * 14.0;
        fx += (idx / iDist) * rep;
        fz += (idz / iDist) * rep;
      }

      // 积分线速度与位置
      const airDamp = Math.exp(-0.18 * dt);
      b.velocity.x = (b.velocity.x + (fx / b.mass) * dt) * airDamp;
      b.velocity.y = (b.velocity.y + (fy / b.mass) * dt) * airDamp;
      b.velocity.z = (b.velocity.z + (fz / b.mass) * dt) * airDamp;

      // 限制极端速度防止数值发散
      const maxSpeed = 16.0;
      if (b.velocity.lengthSq() > maxSpeed * maxSpeed) {
        b.velocity.setLength(maxSpeed);
      }

      obj.position.addScaledVector(b.velocity, dt);

      // 水动力学附加质量与吃水线贴合约束：当非刚被用户从空中抛投时，确保浮体紧贴实时波面起伏，绝不弹飞悬空于波谷之上，且科考船保持充足干舷不被波峰淹没后甲板
      const centerWaveNow = this.ocean.sample(obj.position.x, obj.position.z);
      const draftOffset = b.type === 'vessel' ? 0.34 : (b.type === 'buoy' || b.type === 'telemetry' ? -0.06 : -0.04);
      const targetWaterlineY = centerWaveNow.height + draftOffset;
      if (!b.wasAirborne || obj.position.y <= targetWaterlineY + 0.25) {
        b.wasAirborne = false;
        const yErr = targetWaterlineY - obj.position.y;
        obj.position.y += yErr * Math.min(1.0, dt * 16.0);
        b.velocity.y = THREE.MathUtils.lerp(b.velocity.y, centerWaveNow.velocity[1], Math.min(1.0, dt * 12.0));
      }

      // 积分角速度与姿态
      const angDamp = Math.exp(-(0.45 + b.angularDrag * b.submergedRatio) * dt);
      b.angularVelocity.x = (b.angularVelocity.x + (tx / b.inertia.x) * dt) * angDamp;
      b.angularVelocity.y = (b.angularVelocity.y + (ty / b.inertia.y) * dt) * angDamp;
      b.angularVelocity.z = (b.angularVelocity.z + (tz / b.inertia.z) * dt) * angDamp;

      const wLen = b.angularVelocity.length();
      if (wLen > 1e-5) {
        const clampedW = Math.min(wLen, 3.5);
        this._tmpQuat.setFromAxisAngle(
          this._tmpForce.copy(b.angularVelocity).divideScalar(wLen),
          clampedW * dt
        );
        obj.quaternion.premultiply(this._tmpQuat);
        obj.quaternion.normalize();
      }
    }

    // 浮体之间的水平柔和球体碰撞排斥
    for (let i = 0; i < nBodies; i++) {
      const a = this.bodies[i];
      for (let j = i + 1; j < nBodies; j++) {
        const b = this.bodies[j];
        const dx = b.object.position.x - a.object.position.x;
        const dz = b.object.position.z - a.object.position.z;
        const minDist = (a.collisionRadius || 0.8) + (b.collisionRadius || 0.8);
        const d2 = dx * dx + dz * dz;
        if (d2 < minDist * minDist && d2 > 1e-5) {
          const d = Math.sqrt(d2);
          const overlap = minDist - d;
          const nx = dx / d;
          const nz = dz / d;
          const totalMass = a.mass + b.mass;
          const wa = b.grabbed ? 0 : b.mass / totalMass;
          const wb = a.grabbed ? 0 : a.mass / totalMass;
          a.object.position.x -= nx * overlap * wa * 0.5;
          a.object.position.z -= nz * overlap * wa * 0.5;
          b.object.position.x += nx * overlap * wb * 0.5;
          b.object.position.z += nz * overlap * wb * 0.5;
        }
      }
    }
  }
}
