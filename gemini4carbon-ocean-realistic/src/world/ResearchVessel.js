import * as THREE from 'three';
import { ISLAND_CENTER } from '../config/presets.js';

/**
 * 海洋科考船 R/V CARBON-01
 * - 8 控制点三维阿基米德浮力 + 水质点轨道速度阻尼 + 龙骨侧向抗漂移流体力学
 * - WASD / 方向键实时操舵推进（Shift 全速加力）或自动环岛巡航
 * - 实时驱动船首排浪偶极子、螺旋桨湍流白沫与船首拍浪飞沫
 */
export class ResearchVessel {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.position.set(-12, 0.2, 6);
    scene.add(this.group);

    this.heading = 0.58; // 初始朝向东北偏东
    this.group.rotation.y = this.heading;

    this.velocity = new THREE.Vector3();
    this.angularVel = new THREE.Vector3(); // pitch(x), yaw(y), roll(z)
    this.pitch = 0;
    this.roll = 0;

    this.throttle = 0;
    this.rudder = 0;
    this.forwardSpeed = 0;
    this.bowSlamIntensity = 0;

    // 8 个船体浮力采样点 (局部坐标: +Z 为船首, +X 为左舷或右舷，此处右手法则 +Z 朝前, -X 右舷/+X 左舷)
    this.buoyancyPoints = [
      new THREE.Vector3(0.0, -1.15, 9.4),    // 球鼻艏
      new THREE.Vector3(-2.3, -1.05, 5.2),   // 前右舷
      new THREE.Vector3(2.3, -1.05, 5.2),    // 前左舷
      new THREE.Vector3(-2.85, -1.10, 0.0),  // 舯右舷
      new THREE.Vector3(2.85, -1.10, 0.0),   // 舯左舷
      new THREE.Vector3(-2.55, -1.05, -6.2), // 艉右舷
      new THREE.Vector3(2.55, -1.05, -6.2),  // 艉左舷
      new THREE.Vector3(0.0, -1.25, -8.8),   // 艉龙骨
    ];

    this._tmpWorldPt = new THREE.Vector3();
    this._sampleCache = {};

    this._buildShipMesh();
  }

  _buildShipMesh() {
    const hullRedMat = new THREE.MeshStandardMaterial({
      color: 0xc83228,
      roughness: 0.36,
      metalness: 0.18,
    });
    const lowerHullMat = new THREE.MeshStandardMaterial({
      color: 0x26181a,
      roughness: 0.55,
      metalness: 0.22,
    });
    const whiteMat = new THREE.MeshStandardMaterial({
      color: 0xf0f5fa,
      roughness: 0.34,
      metalness: 0.12,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x394856,
      roughness: 0.72,
      metalness: 0.25,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x1e2630,
      roughness: 0.45,
      metalness: 0.75,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.28,
      metalness: 0.86,
    });
    const craneYellowMat = new THREE.MeshStandardMaterial({
      color: 0xf2a922,
      roughness: 0.40,
      metalness: 0.32,
    });

    this.bridgeGlassMat = new THREE.MeshStandardMaterial({
      color: 0x14324a,
      emissive: 0x35a8e8,
      emissiveIntensity: 0.35,
      roughness: 0.1,
      metalness: 0.6,
    });

    // 1. 分段放样构造流线型破冰科考船壳 (+Z 为船首，总长 ~21.6m，型宽 ~5.8m)
    const stations = [
      { z: -10.2, halfW: 2.05, deckY: 1.55, keelY: -0.95, flare: 1.05 },
      { z: -7.5, halfW: 2.68, deckY: 1.52, keelY: -1.35, flare: 1.08 },
      { z: -3.0, halfW: 2.92, deckY: 1.55, keelY: -1.45, flare: 1.10 },
      { z: 2.0, halfW: 2.85, deckY: 1.68, keelY: -1.42, flare: 1.14 },
      { z: 6.2, halfW: 2.15, deckY: 2.05, keelY: -1.32, flare: 1.24 },
      { z: 9.4, halfW: 0.85, deckY: 2.48, keelY: -1.10, flare: 1.35 },
      { z: 10.9, halfW: 0.08, deckY: 2.72, keelY: -0.65, flare: 1.0 },
    ];

    const profPts = 9; // 从龙骨中线 -> 舭部 -> 水线 -> 干舷甲板外缘 (双侧对称)
    const hullPositions = [];
    const hullColors = [];
    const hullIndices = [];

    const colAntiFoul = new THREE.Color(0x2d1719);
    const colBootStripe = new THREE.Color(0xf4f8fc);
    const colTopside = new THREE.Color(0xc93127);

    for (let s = 0; s < stations.length; s++) {
      const st = stations[s];
      for (let p = -profPts; p <= profPts; p++) {
        const frac = Math.abs(p) / profPts; // 0=龙骨底, 1=甲板舷边
        const sign = p < 0 ? -1 : p > 0 ? 1 : 0;
        const x = sign * st.halfW * Math.pow(Math.sin(frac * Math.PI * 0.5), 0.72) * (0.88 + 0.12 * frac * st.flare);
        const y = THREE.MathUtils.lerp(st.keelY, st.deckY, Math.pow(frac, 1.32));

        hullPositions.push(x, y, st.z);

        let c = colTopside;
        if (y < -0.18) c = colAntiFoul;
        else if (y < 0.08) c = colBootStripe;
        hullColors.push(c.r, c.g, c.b);
      }
    }

    const rowStride = profPts * 2 + 1;
    for (let s = 0; s < stations.length - 1; s++) {
      const r0 = s * rowStride;
      const r1 = (s + 1) * rowStride;
      for (let j = 0; j < rowStride - 1; j++) {
        const a = r0 + j;
        const b = r0 + j + 1;
        const c = r1 + j;
        const d = r1 + j + 1;
        hullIndices.push(a, c, b, b, c, d);
      }
    }

    const hullGeo = new THREE.BufferGeometry();
    hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPositions, 3));
    hullGeo.setAttribute('color', new THREE.Float32BufferAttribute(hullColors, 3));
    hullGeo.setIndex(hullIndices);
    hullGeo.computeVertexNormals();

    const hullVertexMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.16,
      side: THREE.DoubleSide,
    });
    const hullMesh = new THREE.Mesh(hullGeo, hullVertexMat);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    this.group.add(hullMesh);

    // 艉封板与主工作甲板
    const transom = new THREE.Mesh(new THREE.BoxGeometry(4.1, 2.35, 0.25), hullRedMat);
    transom.position.set(0, 0.32, -10.15);
    this.group.add(transom);

    const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.22, 17.8), deckMat);
    mainDeck.position.set(0, 1.52, -0.8);
    mainDeck.receiveShadow = true;
    this.group.add(mainDeck);

    const foreDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 2.55, 5.2, 4), deckMat);
    foreDeck.rotation.y = Math.PI * 0.25;
    foreDeck.rotation.x = Math.PI * 0.5;
    foreDeck.scale.set(1.0, 1.0, 0.35);
    foreDeck.position.set(0, 2.05, 8.1);
    this.group.add(foreDeck);

    // 2. 多层白色上层建筑与全景驾驶舰桥
    const cabinBase = new THREE.Mesh(new THREE.BoxGeometry(4.35, 2.25, 7.2), whiteMat);
    cabinBase.position.set(0, 2.68, 0.4);
    cabinBase.castShadow = true;
    cabinBase.receiveShadow = true;
    this.group.add(cabinBase);

    const bridgeHouse = new THREE.Mesh(new THREE.BoxGeometry(4.65, 1.85, 4.2), whiteMat);
    bridgeHouse.position.set(0, 4.55, 1.35);
    bridgeHouse.castShadow = true;
    this.group.add(bridgeHouse);

    // 舰桥环绕前倾舷窗玻璃带
    const bridgeWindows = new THREE.Mesh(new THREE.BoxGeometry(4.76, 0.82, 3.85), this.bridgeGlassMat);
    bridgeWindows.position.set(0, 4.72, 1.48);
    this.group.add(bridgeWindows);

    const bridgeRoof = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.22, 4.55), whiteMat);
    bridgeRoof.position.set(0, 5.52, 1.4);
    this.group.add(bridgeRoof);

    // 烟囱 (红黑科考涂装)
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.82, 2.6, 14), hullRedMat);
    funnel.position.set(0, 4.9, -1.65);
    funnel.rotation.x = -0.16;
    funnel.castShadow = true;
    this.group.add(funnel);

    const funnelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.48, 14), darkSteelMat);
    funnelCap.position.set(0, 6.05, -1.84);
    funnelCap.rotation.x = -0.16;
    this.group.add(funnelCap);

    // 3. 雷达桅杆与旋转海事雷达天线
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.20, 4.1, 10), whiteMat);
    mast.position.set(0, 7.5, 1.5);
    this.group.add(mast);

    const yardArm = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.09, 0.09), whiteMat);
    yardArm.position.set(0, 8.3, 1.5);
    this.group.add(yardArm);

    this.radarScanner = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.18, 0.26), whiteMat);
    this.radarScanner.position.set(0, 7.05, 1.75);
    this.group.add(this.radarScanner);

    // 左红右绿航行灯 + 桅顶白闪灯
    const portLightMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b })
    );
    portLightMesh.position.set(2.42, 5.15, 2.9);
    this.group.add(portLightMesh);

    const stbdLightMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x22ff6e })
    );
    stbdLightMesh.position.set(-2.42, 5.15, 2.9);
    this.group.add(stbdLightMesh);

    this.mastBeaconMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mastBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), this.mastBeaconMat);
    mastBeacon.position.set(0, 9.62, 1.5);
    this.group.add(mastBeacon);

    // 4. 船艉黄色 A 字科考绞车门架与救生圈
    const aFrameGroup = new THREE.Group();
    aFrameGroup.position.set(0, 1.6, -8.9);
    aFrameGroup.rotation.x = -0.22;
    this.group.add(aFrameGroup);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 4.4, 10), craneYellowMat);
      leg.position.set(side * 1.65, 2.05, 0);
      leg.rotation.z = side * 0.16;
      leg.castShadow = true;
      aFrameGroup.add(leg);
    }
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.24, 0.24), craneYellowMat);
    crossBeam.position.set(0, 4.15, 0);
    aFrameGroup.add(crossBeam);

    // 两侧橘红救生圈
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.45 });
    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.10, 10, 20), ringMat);
      ring.rotation.y = Math.PI * 0.5;
      ring.position.set(side * 2.24, 3.1, 0.8);
      this.group.add(ring);
    }

    // 5. 水下双黄铜螺旋桨与船舵（水下潜航视角清晰可见）
    this.propellers = [];
    for (const side of [-0.95, 0.95]) {
      const propGroup = new THREE.Group();
      propGroup.position.set(side, -0.92, -9.85);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.10, 0.45, 10), brassMat);
      hub.rotation.x = Math.PI * 0.5;
      propGroup.add(hub);
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.04), brassMat);
        const ang = (b * Math.PI) / 2;
        blade.position.set(Math.cos(ang) * 0.26, Math.sin(ang) * 0.26, 0);
        blade.rotation.z = ang + 0.35;
        propGroup.add(blade);
      }
      this.group.add(propGroup);
      this.propellers.push(propGroup);
    }

    // 夜间甲板探照暖光
    this.deckLight = new THREE.PointLight(0xffe0a8, 0, 28, 1.5);
    this.deckLight.position.set(0, 5.8, -3.5);
    this.group.add(this.deckLight);
  }

  update({ dt, time, keys, autopilot, waveSpectrum, wakeSim, sunDir }) {
    const stepDt = Math.min(0.033, Math.max(0.001, dt));

    // 1. 推进与舵角控制
    let targetThrottle = 0;
    let targetRudder = 0;
    const boost = keys.ShiftLeft || keys.ShiftRight ? 1.55 : 1.0;

    if (keys.KeyW || keys.ArrowUp) targetThrottle += 1.0 * boost;
    if (keys.KeyS || keys.ArrowDown) targetThrottle -= 0.65;
    if (keys.KeyA || keys.ArrowLeft) targetRudder += 1.0;
    if (keys.KeyD || keys.ArrowRight) targetRudder -= 1.0;

    if (autopilot && targetThrottle === 0 && targetRudder === 0) {
      // 自动环绕观测航线（稳健 ~10.5 节科考巡航航速）
      targetThrottle = 0.58;
      const orbitCenter = new THREE.Vector2(-24, -18);
      const desiredRadius = 46.0;
      const relX = this.group.position.x - orbitCenter.x;
      const relZ = this.group.position.z - orbitCenter.y;
      const curR = Math.hypot(relX, relZ);
      const tangentAngle = Math.atan2(-relZ, relX) + (curR - desiredRadius) * 0.022;
      const desiredHeading = Math.atan2(Math.cos(tangentAngle), Math.sin(tangentAngle));
      let diff = desiredHeading - this.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      targetRudder = THREE.MathUtils.clamp(diff * 1.65, -0.78, 0.78);
    }

    this.throttle = THREE.MathUtils.lerp(this.throttle, targetThrottle, 1.0 - Math.exp(-stepDt * 3.2));
    this.rudder = THREE.MathUtils.lerp(this.rudder, targetRudder, 1.0 - Math.exp(-stepDt * 4.2));

    // 雷达与螺旋桨动画
    this.radarScanner.rotation.y = (time * 2.4) % (Math.PI * 2.0);
    const propSpin = (this.throttle * 16.0 + this.forwardSpeed * 1.4) * stepDt;
    this.propellers[0].rotation.z += propSpin;
    this.propellers[1].rotation.z -= propSpin;

    const isNightOrStorm = 1.0 - THREE.MathUtils.smoothstep(sunDir.y, -0.02, 0.16);
    this.bridgeGlassMat.emissiveIntensity = 0.28 + isNightOrStorm * 1.45;
    this.deckLight.intensity = isNightOrStorm * 12.0;
    this.mastBeaconMat.color.setScalar(0.5 + 0.5 * Math.sin(time * 4.5) > 0.82 ? 2.0 : 0.35);

    // 2. 多点水线采样计算真实吃水升沉 (Heave)、纵摇 (Pitch) 与横摇 (Roll)
    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    const portLeft = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading)); // 局部 +X

    const sx = this.group.position.x;
    const sz = this.group.position.z;

    const sCenter = waveSpectrum.sampleWave(sx, sz, time, this._sampleCache);
    const hCenter = sCenter.height;
    const wVx = sCenter.velocity.x;
    const wVz = sCenter.velocity.z;

    const hBow = waveSpectrum.sampleWave(sx + forward.x * 8.6, sz + forward.z * 8.6, time, this._sampleCache).height;
    const hStern = waveSpectrum.sampleWave(sx - forward.x * 8.6, sz - forward.z * 8.6, time, this._sampleCache).height;
    const hPort = waveSpectrum.sampleWave(sx + portLeft.x * 2.7, sz + portLeft.z * 2.7, time, this._sampleCache).height;
    const hStbd = waveSpectrum.sampleWave(sx - portLeft.x * 2.7, sz - portLeft.z * 2.7, time, this._sampleCache).height;

    // 船体平均水线与设计吃水 (-0.12m)
    const hullMeanWave = hCenter * 0.4 + (hBow + hStern) * 0.2 + (hPort + hStbd) * 0.1;
    const targetY = hullMeanWave - 0.12;
    const heaveAccel = (targetY - this.group.position.y) * 24.0 - this.velocity.y * 6.8;
    this.velocity.y += heaveAccel * stepDt;

    // 右手系 +X 轴旋转：rx < 0 使船首 (+Z) 向上抬起，故 targetRx = atan2(hStern - hBow, L)
    const targetPitch = THREE.MathUtils.clamp(Math.atan2(hStern - hBow, 18.5) * 0.86, -0.22, 0.22);
    // 右手系 +Z 轴旋转：rz > 0 使局部 +X (portLeft) 向上抬起，叠加转向内倾
    const helmRoll = -this.rudder * this.forwardSpeed * 0.011;
    const targetRoll = THREE.MathUtils.clamp(Math.atan2(hPort - hStbd, 6.2) * 0.82 + helmRoll, -0.28, 0.28);

    const pitchAccel = (targetPitch - this.pitch) * 20.0 - this.angularVel.x * 6.2;
    const rollAccel = (targetRoll - this.roll) * 22.0 - this.angularVel.z * 5.8;
    this.angularVel.x += pitchAccel * stepDt;
    this.angularVel.z += rollAccel * stepDt;

    this.pitch += this.angularVel.x * stepDt;
    this.roll += this.angularVel.z * stepDt;

    const bowWorldY = this.group.position.y - Math.sin(this.pitch) * 8.6;
    const bowSubmerge = hBow - bowWorldY;

    // 3. 水平推进力（稳健科考船速）、龙骨横向阻尼与岛屿浅滩防搁浅保护
    const thrustAccel = this.throttle * 5.8;
    this.velocity.x += forward.x * thrustAccel * stepDt;
    this.velocity.z += forward.z * thrustAccel * stepDt;

    this.velocity.x += (wVx * 0.10 - this.velocity.x * 0.65) * stepDt;
    this.velocity.z += (wVz * 0.10 - this.velocity.z * 0.65) * stepDt;

    const fwdVel = this.velocity.x * forward.x + this.velocity.z * forward.z;
    const latVel = this.velocity.x * portLeft.x + this.velocity.z * portLeft.z;
    const dampedLat = latVel * Math.exp(-stepDt * 6.0);
    this.forwardSpeed = fwdVel;

    this.velocity.x = forward.x * fwdVel + portLeft.x * dampedLat;
    this.velocity.z = forward.z * fwdVel + portLeft.z * dampedLat;

    const steerAuthority = Math.min(1.0, Math.abs(fwdVel) * 0.18 + Math.abs(this.throttle) * 0.30);
    const reverseSign = fwdVel < -0.3 ? -1.0 : 1.0;
    const targetYawRate = this.rudder * steerAuthority * 0.56 * reverseSign;
    this.angularVel.y = THREE.MathUtils.lerp(this.angularVel.y, targetYawRate, 1.0 - Math.exp(-stepDt * 4.0));
    this.heading = (this.heading + this.angularVel.y * stepDt) % (Math.PI * 2.0);

    this.group.position.addScaledVector(this.velocity, stepDt);

    // 灯塔礁岛安全吃水防搁浅柔性推离（保持距离岛心 >= 58m）
    const dxIso = this.group.position.x - ISLAND_CENTER.x;
    const dzIso = this.group.position.z - ISLAND_CENTER.z;
    const distIso = Math.hypot(dxIso, dzIso);
    if (distIso < 58.0 && distIso > 0.1) {
      const nx = dxIso / distIso;
      const nz = dzIso / distIso;
      const push = (58.0 - distIso) * 0.6;
      this.group.position.x += nx * push * stepDt * 8.0;
      this.group.position.z += nz * push * stepDt * 8.0;
      const inward = this.velocity.x * nx + this.velocity.z * nz;
      if (inward < 0) {
        this.velocity.x -= nx * inward * 1.2;
        this.velocity.z -= nz * inward * 1.2;
      }
    }

    // 应用 YXZ 欧拉姿态（航向 Yaw -> 纵摇 Pitch -> 横摇 Roll）
    this.group.rotation.order = 'YXZ';
    this.group.rotation.set(this.pitch, this.heading, this.roll);

    // 4. 向 GPU 尾迹场注入紧凑真实的船首 Kelvin 排浪与船艉螺旋桨白沫条带
    const absSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.bowSlamIntensity = Math.max(0, bowSubmerge - 0.35) * (0.35 + absSpeed * 0.18);

    if (wakeSim) {
      const bowX = this.group.position.x + forward.x * 9.8;
      const bowZ = this.group.position.z + forward.z * 9.8;
      const sternX = this.group.position.x - forward.x * 10.2;
      const sternZ = this.group.position.z - forward.z * 10.2;

      if (absSpeed > 0.25 || this.bowSlamIntensity > 0.15) {
        wakeSim.addImpulse({
          x: bowX,
          z: bowZ,
          radius: 1.45,
          strength: -Math.min(0.38, 0.055 * absSpeed + this.bowSlamIntensity * 0.16),
          vx: this.velocity.x,
          vz: this.velocity.z,
          foam: Math.min(0.42, absSpeed * 0.038 + this.bowSlamIntensity * 0.28),
          biolum: Math.min(0.85, absSpeed * 0.09 + this.bowSlamIntensity * 0.35),
        });
      }

      if (absSpeed > 0.2 || Math.abs(this.throttle) > 0.08) {
        const propWash = Math.abs(this.throttle) * 0.36 + absSpeed * 0.05;
        wakeSim.addImpulse({
          x: sternX,
          z: sternZ,
          radius: 1.35,
          strength: Math.sin(time * 24.0) * Math.min(0.24, propWash * 0.5),
          vx: -forward.x * Math.max(1.0, absSpeed),
          vz: -forward.z * Math.max(1.0, absSpeed),
          foam: Math.min(0.68, propWash * 0.85),
          biolum: Math.min(1.15, propWash * 1.3),
        });
      }
    }
  }

  getSpeedKnots() {
    return Math.abs(this.forwardSpeed) * 1.94384;
  }

  getHeadingDegrees() {
    const deg = ((THREE.MathUtils.radToDeg(this.heading) % 360) + 360) % 360;
    return Math.round(deg);
  }

  getBowWorldPosition(out = new THREE.Vector3()) {
    return out.set(0, 2.2, 9.6).applyMatrix4(this.group.matrixWorld);
  }

  getBridgeCameraPose() {
    const pos = new THREE.Vector3(0, 5.05, 2.2).applyMatrix4(this.group.matrixWorld);
    const look = new THREE.Vector3(0, 3.8, 28.0).applyMatrix4(this.group.matrixWorld);
    return { pos, look };
  }
}
