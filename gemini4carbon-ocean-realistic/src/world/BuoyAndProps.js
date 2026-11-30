import * as THREE from 'three';
import { ISLAND_CENTER, getSeabedHeight } from '../config/presets.js';

/**
 * 系泊海洋波浪遥测浮标 (NOAA Wave Buoy) + 可交互阿基米德浮体物理道具池
 */
export class BuoyAndProps {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.anchorPos = new THREE.Vector3(11.5, 0, -7.5);
    this.buoyPos = new THREE.Vector3(11.5, 0, -7.5);
    this.buoyVel = new THREE.Vector3();
    this.buoyQuat = new THREE.Quaternion();
    this.buoyElevation = 0.0;

    this.props = [];
    this.maxProps = 28;
    this._sample = {};
    this._upVec = new THREE.Vector3(0, 1, 0);
    this._targetQuat = new THREE.Quaternion();

    this._initSharedGeometries();
    this._buildTelemetryBuoy();
    this._spawnInitialProps();
  }

  _initSharedGeometries() {
    // 1. 货舱木箱
    this.crateGroupProto = () => {
      const g = new THREE.Group();
      const wood = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 1.15, 1.35),
        new THREE.MeshStandardMaterial({ color: 0xb9854c, roughness: 0.78 })
      );
      wood.castShadow = true;
      wood.receiveShadow = true;
      g.add(wood);
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(1.41, 0.16, 1.41),
        new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 0.65, metalness: 0.35 })
      );
      trim.position.y = 0.36;
      g.add(trim);
      const trim2 = trim.clone();
      trim2.position.y = -0.36;
      g.add(trim2);
      return { mesh: g, radius: 0.85, draftOffset: -0.08, dampRot: 4.2 };
    };

    // 2. SOLAS 橙白救生圈
    this.lifebuoyProto = () => {
      const g = new THREE.Group();
      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(0.76, 0.22, 14, 28),
        new THREE.MeshStandardMaterial({ color: 0xff551a, roughness: 0.42 })
      );
      torus.rotation.x = Math.PI / 2;
      torus.castShadow = true;
      g.add(torus);
      const bandMat = new THREE.MeshStandardMaterial({ color: 0xf6f9fc, roughness: 0.38 });
      for (let i = 0; i < 4; i++) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.22, 12), bandMat);
        const a = (i * Math.PI) / 2;
        band.position.set(Math.cos(a) * 0.76, 0, Math.sin(a) * 0.76);
        band.rotation.z = Math.PI / 2;
        band.rotation.y = -a;
        g.add(band);
      }
      return { mesh: g, radius: 0.9, draftOffset: 0.04, dampRot: 6.5 };
    };

    // 3. 海洋漂流探测球
    this.drifterProto = () => {
      const g = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 20, 16),
        new THREE.MeshStandardMaterial({ color: 0x20b5e8, roughness: 0.26, metalness: 0.18 })
      );
      sphere.castShadow = true;
      g.add(sphere);
      const belt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.70, 0.70, 0.18, 20),
        new THREE.MeshStandardMaterial({ color: 0xf7d138, roughness: 0.35 })
      );
      g.add(belt);
      const whip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.035, 1.35, 6),
        new THREE.MeshStandardMaterial({ color: 0xdbe6f0, metalness: 0.7, roughness: 0.3 })
      );
      whip.position.y = 1.1;
      g.add(whip);
      return { mesh: g, radius: 0.72, draftOffset: -0.12, dampRot: 3.5 };
    };

    // 4. 铁箍橡木桶
    this.barrelProto = () => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.52, 0.52, 1.28, 16),
        new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.76 })
      );
      body.rotation.z = Math.PI / 2;
      body.castShadow = true;
      g.add(body);
      const hoopMat = new THREE.MeshStandardMaterial({ color: 0x252b30, metalness: 0.75, roughness: 0.45 });
      for (const xOff of [-0.42, 0.42]) {
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.09, 16), hoopMat);
        hoop.rotation.z = Math.PI / 2;
        hoop.position.x = xOff;
        g.add(hoop);
      }
      return { mesh: g, radius: 0.72, draftOffset: -0.05, dampRot: 4.8 };
    };

    this._factories = [this.crateGroupProto, this.lifebuoyProto, this.drifterProto, this.barrelProto];
  }

  _buildTelemetryBuoy() {
    this.buoyMesh = new THREE.Group();
    this.buoyMesh.position.copy(this.buoyPos);
    this.group.add(this.buoyMesh);

    const yellowMat = new THREE.MeshStandardMaterial({
      color: 0xf5c218,
      roughness: 0.36,
      metalness: 0.16,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xd0dae4,
      roughness: 0.35,
      metalness: 0.82,
    });
    const solarMat = new THREE.MeshStandardMaterial({
      color: 0x132b4c,
      roughness: 0.2,
      metalness: 0.65,
    });

    // 浮盘底舱与防撞护圈
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.15, 0.95, 24), yellowMat);
    hull.position.y = 0.05;
    hull.castShadow = true;
    hull.receiveShadow = true;
    this.buoyMesh.add(hull);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.18, 12, 24), yellowMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.22;
    this.buoyMesh.add(collar);

    // 水下配重平衡筒
    const keelTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.38, 2.2, 12),
      new THREE.MeshStandardMaterial({ color: 0x26323d, roughness: 0.6 })
    );
    keelTube.position.y = -1.45;
    this.buoyMesh.add(keelTube);

    // 四脚桁架仪器塔
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.85, 8), yellowMat);
      strut.position.set(Math.cos(a) * 0.52, 1.75, Math.sin(a) * 0.52);
      strut.rotation.z = Math.cos(a) * 0.14;
      strut.rotation.x = -Math.sin(a) * 0.14;
      strut.castShadow = true;
      this.buoyMesh.add(strut);
    }

    // 太阳能电池翼板与角反射器
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.82, 0.05), solarMat);
      panel.position.set(side * 0.58, 1.85, 0);
      panel.rotation.y = Math.PI * 0.5;
      panel.rotation.x = -0.32;
      this.buoyMesh.add(panel);
    }

    const radarRef = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), steelMat);
    radarRef.position.y = 2.65;
    this.buoyMesh.add(radarRef);

    // 顶部琥珀色闪烁航标灯
    this.buoyLampMat = new THREE.MeshBasicMaterial({ color: 0xffaa22 });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.32, 12), this.buoyLampMat);
    lamp.position.y = 3.35;
    this.buoyMesh.add(lamp);

    this.buoyLight = new THREE.PointLight(0xffaa22, 0, 22, 1.6);
    this.buoyLight.position.y = 3.55;
    this.buoyMesh.add(this.buoyLight);

    // 水下锚链几何线（水下视角可见连接至海床）
    const seabedY = getSeabedHeight(this.anchorPos.x, this.anchorPos.z);
    this.chainPoints = [
      new THREE.Vector3(this.buoyPos.x, -2.2, this.buoyPos.z),
      new THREE.Vector3(this.anchorPos.x, seabedY * 0.5, this.anchorPos.z),
      new THREE.Vector3(this.anchorPos.x, seabedY, this.anchorPos.z),
    ];
    this.chainGeo = new THREE.BufferGeometry().setFromPoints(this.chainPoints);
    const chainLine = new THREE.Line(
      this.chainGeo,
      new THREE.LineBasicMaterial({ color: 0x455866, transparent: true, opacity: 0.7 })
    );
    this.group.add(chainLine);
  }

  _spawnInitialProps() {
    const initialCoords = [
      [4.5, 9.2],
      [-4.2, 15.8],
      [16.8, 6.4],
      [-22.5, -14.0],
      [8.2, -19.5],
      [-18.0, 22.0],
    ];
    initialCoords.forEach(([x, z], idx) => {
      this.spawnProp(x, z, 0.2, idx % this._factories.length);
    });
  }

  spawnProp(x, z, dropHeight = 4.2, forceType = null) {
    if (this.props.length >= this.maxProps) {
      const oldest = this.props.shift();
      this.group.remove(oldest.mesh);
    }

    const typeIdx =
      forceType !== null ? forceType : Math.floor(Math.random() * this._factories.length);
    const built = this._factories[typeIdx]();
    built.mesh.position.set(x, dropHeight, z);
    built.mesh.rotation.y = Math.random() * Math.PI * 2;
    this.group.add(built.mesh);

    const prop = {
      ...built,
      vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2),
      yawAngle: built.mesh.rotation.y,
      yawSpin: (Math.random() - 0.5) * 0.6,
      wasSubmerged: dropHeight <= 0.5,
    };
    this.props.push(prop);
    return prop;
  }

  update({ dt, time, waveSpectrum, wakeSim, onSplash }) {
    const stepDt = Math.min(0.033, Math.max(0.001, dt));

    // 1. 更新系泊波浪遥测浮标
    const bSample = waveSpectrum.sampleWave(this.buoyPos.x, this.buoyPos.z, time, this._sample);
    this.buoyElevation = bSample.height;

    const sub = bSample.height - this.buoyPos.y;
    const buoyForceY = -9.81 + Math.max(0, sub + 0.38) * 26.5 + (bSample.velocity.y - this.buoyVel.y) * 5.2;

    // 锚链水平弹性拉回锚位 + 海浪轨道推力
    const anchorDx = this.anchorPos.x - this.buoyPos.x;
    const anchorDz = this.anchorPos.z - this.buoyPos.z;
    const forceX = anchorDx * 2.8 + (bSample.velocity.x - this.buoyVel.x) * 1.8;
    const forceZ = anchorDz * 2.8 + (bSample.velocity.z - this.buoyVel.z) * 1.8;

    this.buoyVel.x = (this.buoyVel.x + forceX * stepDt) * Math.exp(-stepDt * 1.6);
    this.buoyVel.y = (this.buoyVel.y + buoyForceY * stepDt) * Math.exp(-stepDt * 2.4);
    this.buoyVel.z = (this.buoyVel.z + forceZ * stepDt) * Math.exp(-stepDt * 1.6);

    this.buoyPos.addScaledVector(this.buoyVel, stepDt);
    this.buoyMesh.position.copy(this.buoyPos);

    // 浮标随海面法线摇摆
    const dampedNormal = bSample.normal.clone().lerp(this._upVec, 0.35).normalize();
    this._targetQuat.setFromUnitVectors(this._upVec, dampedNormal);
    this.buoyQuat.slerp(this._targetQuat, 1.0 - Math.exp(-stepDt * 6.5));
    this.buoyMesh.quaternion.copy(this.buoyQuat);

    // 2 秒周期双闪航标灯
    const cycle = time % 2.2;
    const flashOn = (cycle > 0.0 && cycle < 0.16) || (cycle > 0.32 && cycle < 0.48);
    this.buoyLampMat.color.setHex(flashOn ? 0xffcc44 : 0x55360a);
    this.buoyLight.intensity = flashOn ? 14.0 : 0.0;

    // 更新水下悬链线顶点
    const seabedY = getSeabedHeight(this.anchorPos.x, this.anchorPos.z);
    const posAttr = this.chainGeo.attributes.position;
    posAttr.setXYZ(0, this.buoyPos.x, this.buoyPos.y - 2.1, this.buoyPos.z);
    posAttr.setXYZ(
      1,
      (this.buoyPos.x + this.anchorPos.x) * 0.5,
      (this.buoyPos.y + seabedY) * 0.5 - 2.5,
      (this.buoyPos.z + this.anchorPos.z) * 0.5
    );
    posAttr.setXYZ(2, this.anchorPos.x, seabedY, this.anchorPos.z);
    posAttr.needsUpdate = true;

    // 2. 更新所有海面自由漂浮道具
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      const pos = p.mesh.position;
      const wSample = waveSpectrum.sampleWave(pos.x, pos.z, time, this._sample);
      const waterY = wSample.height + p.draftOffset;
      const depthBelow = waterY - pos.y;

      if (depthBelow > 0.0) {
        // 首次高速砸入水面触发涟漪与水花飞沫
        if (!p.wasSubmerged && p.vel.y < -1.8) {
          const impact = Math.min(1.0, Math.abs(p.vel.y) / 9.5);
          if (wakeSim) {
            wakeSim.addImpulse({
              x: pos.x,
              z: pos.z,
              radius: 1.6 + impact * 1.2,
              strength: -0.35 - impact * 0.45,
              vx: p.vel.x,
              vz: p.vel.z,
              foam: 0.65 + impact * 0.5,
              biolum: 0.9 + impact * 0.6,
            });
          }
          if (onSplash) onSplash(pos.x, wSample.height, pos.z, impact);
        }
        p.wasSubmerged = true;

        const fBuoy = -9.81 + Math.min(depthBelow + 0.36, 2.2) * 28.0 + (wSample.velocity.y - p.vel.y) * 5.8;
        p.vel.y += fBuoy * stepDt;
        p.vel.x += (wSample.velocity.x * 0.38 - p.vel.x * 1.65) * stepDt;
        p.vel.z += (wSample.velocity.z * 0.38 - p.vel.z * 1.65) * stepDt;
      } else {
        if (depthBelow < -0.25) p.wasSubmerged = false;
        p.vel.y -= 9.81 * stepDt;
        p.vel.x *= Math.exp(-stepDt * 0.18);
        p.vel.z *= Math.exp(-stepDt * 0.18);
      }

      pos.addScaledVector(p.vel, stepDt);

      // 防止浮体漂上干燥岛岸穿模
      const dxI = pos.x - ISLAND_CENTER.x;
      const dzI = pos.z - ISLAND_CENTER.z;
      const distI = Math.hypot(dxI, dzI);
      if (distI < 44.0 && distI > 0.1) {
        const nx = dxI / distI;
        const nz = dzI / distI;
        pos.x = ISLAND_CENTER.x + nx * 44.0;
        pos.z = ISLAND_CENTER.z + nz * 44.0;
        p.vel.x += nx * 1.5;
        p.vel.z += nz * 1.5;
      }

      // 姿态贴合波浪法线并叠加水平自旋
      p.yawAngle += p.yawSpin * stepDt;
      const propNormal = wSample.normal.clone().lerp(this._upVec, 0.25).normalize();
      this._targetQuat.setFromUnitVectors(this._upVec, propNormal);
      const yawQ = new THREE.Quaternion().setFromAxisAngle(this._upVec, p.yawAngle);
      this._targetQuat.multiply(yawQ);
      p.mesh.quaternion.slerp(this._targetQuat, 1.0 - Math.exp(-stepDt * p.dampRot));
    }

    // 浮体两两弹性排斥防重叠
    for (let i = 0; i < this.props.length; i++) {
      for (let j = i + 1; j < this.props.length; j++) {
        const a = this.props[i];
        const b = this.props[j];
        const dx = b.mesh.position.x - a.mesh.position.x;
        const dz = b.mesh.position.z - a.mesh.position.z;
        const minDist = a.radius + b.radius;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < minDist) {
          const push = (minDist - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.mesh.position.x -= nx * push;
          a.mesh.position.z -= nz * push;
          b.mesh.position.x += nx * push;
          b.mesh.position.z += nz * push;
        }
      }
    }
  }
}
