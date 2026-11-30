import * as THREE from 'three';
import { ISLAND_CENTER } from '../config/presets.js';

/**
 * 海洋大气特效系统：
 * 1. 船首拍浪、落水飞溅与岸际碎浪飞沫粒子池 (Spray & Splash Particles)
 * 2. 狂澜雷暴斜风骤雨雨丝场 (Wind-Slanted Rain Streaks)
 * 3. 3D 体积光带分叉闪电树、云层电离闪光与海面落雷涟漪 (3D Ribbon Branching Lightning)
 */
export class WeatherFX {
  constructor(scene) {
    this.scene = scene;
    this.lightningFlash = 0.0;
    this.lightningPos = new THREE.Vector3(60, 0, -180);
    this._stormTimer = 3.5;

    this._initSprayParticles();
    this._initRainField();
    this._initLightningGroup();
  }

  _initSprayParticles() {
    this.maxSpray = 420;
    this.sprayPtr = 0;

    const positions = new Float32Array(this.maxSpray * 3);
    const sizes = new Float32Array(this.maxSpray);
    const alphas = new Float32Array(this.maxSpray);

    this.sprayVel = new Float32Array(this.maxSpray * 3);
    this.sprayAge = new Float32Array(this.maxSpray);
    this.sprayLife = new Float32Array(this.maxSpray);

    for (let i = 0; i < this.maxSpray; i++) {
      this.sprayAge[i] = 999;
      this.sprayLife[i] = 1.0;
      positions[i * 3 + 1] = -999;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0.90, 0.95, 1.0) },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (280.0 / max(-mvPos.z, 1.0));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r2 = dot(c, c);
          if (r2 > 0.25) discard;
          float soft = pow(1.0 - r2 * 4.0, 1.6);
          gl_FragColor = vec4(uColor, vAlpha * soft);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.sprayPoints = new THREE.Points(geo, mat);
    this.sprayPoints.frustumCulled = false;
    this.scene.add(this.sprayPoints);
  }

  emitSprayBurst(x, y, z, count = 14, speedScale = 1.0, baseVelX = 0, baseVelZ = 0) {
    const posAttr = this.sprayPoints.geometry.attributes.position;
    const sizeAttr = this.sprayPoints.geometry.attributes.aSize;

    for (let n = 0; n < count; n++) {
      const idx = this.sprayPtr;
      this.sprayPtr = (this.sprayPtr + 1) % this.maxSpray;

      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * (2.4 + speedScale * 2.2);
      posAttr.setXYZ(
        idx,
        x + (Math.random() - 0.5) * 1.1,
        y + Math.random() * 0.4,
        z + (Math.random() - 0.5) * 1.1
      );

      this.sprayVel[idx * 3] = baseVelX * 0.45 + Math.cos(ang) * rad;
      this.sprayVel[idx * 3 + 1] = (2.6 + Math.random() * 4.2) * (0.65 + speedScale * 0.55);
      this.sprayVel[idx * 3 + 2] = baseVelZ * 0.45 + Math.sin(ang) * rad;

      this.sprayAge[idx] = 0;
      this.sprayLife[idx] = 0.65 + Math.random() * 0.65;
      sizeAttr.setX(idx, 0.9 + Math.random() * 1.6);
    }
  }

  _initRainField() {
    this.rainCount = 1600;
    const verts = new Float32Array(this.rainCount * 6);
    this.rainSeeds = new Float32Array(this.rainCount * 4);

    for (let i = 0; i < this.rainCount; i++) {
      this.rainSeeds[i * 4] = (Math.random() - 0.5) * 110;
      this.rainSeeds[i * 4 + 1] = Math.random() * 48;
      this.rainSeeds[i * 4 + 2] = (Math.random() - 0.5) * 110;
      this.rainSeeds[i * 4 + 3] = 26.0 + Math.random() * 14.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));

    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xa8c8e8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });

    this.rainMesh = new THREE.LineSegments(geo, this.rainMat);
    this.rainMesh.visible = false;
    this.rainMesh.frustumCulled = false;
    this.scene.add(this.rainMesh);
  }

  _initLightningGroup() {
    this.boltGroup = new THREE.Group();
    this.scene.add(this.boltGroup);
    this.activeBoltLife = 0;
    this.activeBoltMaxLife = 0.38;

    this.boltCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.8, 3.3, 4.4),
      transparent: true,
      opacity: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.boltGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.42, 0.78, 2.1),
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  _buildBranchSegment(start, end, jitter, depth, segmentsOut) {
    const steps = depth === 0 ? 18 : 9;
    let prev = start.clone();
    const dir = end.clone().sub(start);

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const env = Math.sin(t * Math.PI);
      const next = start.clone().addScaledVector(dir, t);
      if (i < steps) {
        next.x += (Math.random() - 0.5) * jitter * env;
        next.z += (Math.random() - 0.5) * jitter * env;
        next.y += (Math.random() - 0.5) * jitter * 0.20 * env;
      }
      segmentsOut.push({ a: prev.clone(), b: next.clone(), depth });

      if (depth < 2 && i > 2 && i < steps - 2 && Math.random() < (depth === 0 ? 0.38 : 0.25)) {
        const branchEnd = next.clone().add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 105 * (depth === 0 ? 1 : 0.55),
            -dir.length() * (0.28 + Math.random() * 0.22),
            (Math.random() - 0.5) * 105 * (depth === 0 ? 1 : 0.55)
          )
        );
        branchEnd.y = Math.max(2.0, branchEnd.y);
        this._buildBranchSegment(next, branchEnd, jitter * 0.55, depth + 1, segmentsOut);
      }

      prev = next;
    }
  }

  _createRibbonGeometry(segments, halfWidth, cameraPos) {
    const positions = [];
    const indices = [];
    let vCount = 0;

    for (const seg of segments) {
      const width = halfWidth * (seg.depth === 0 ? 1.0 : seg.depth === 1 ? 0.52 : 0.28);
      const segDir = seg.b.clone().sub(seg.a).normalize();
      const viewVec = cameraPos.clone().sub(seg.a).normalize();
      const side = new THREE.Vector3().crossVectors(segDir, viewVec).normalize().multiplyScalar(width);

      positions.push(
        seg.a.x - side.x, seg.a.y - side.y, seg.a.z - side.z,
        seg.a.x + side.x, seg.a.y + side.y, seg.a.z + side.z,
        seg.b.x - side.x, seg.b.y - side.y, seg.b.z - side.z,
        seg.b.x + side.x, seg.b.y + side.y, seg.b.z + side.z
      );
      indices.push(vCount, vCount + 1, vCount + 2, vCount + 1, vCount + 3, vCount + 2);
      vCount += 4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    return geo;
  }

  triggerLightning(cameraOrPos, wakeSim, onThunder) {
    while (this.boltGroup.children.length > 0) {
      const c = this.boltGroup.children.pop();
      c.geometry.dispose();
    }

    const camPos = cameraOrPos.isCamera ? cameraOrPos.position : cameraOrPos;
    let baseYaw = Math.PI * 1.25;
    if (cameraOrPos.isCamera) {
      const fwd = new THREE.Vector3();
      cameraOrPos.getWorldDirection(fwd);
      baseYaw = Math.atan2(fwd.x, fwd.z);
    }

    // 在视线前方扇区内劈落分叉体积闪电树
    const angle = baseYaw + (Math.random() - 0.5) * 0.78;
    const dist = 195 + Math.random() * 85;
    const strikeX = camPos.x + Math.sin(angle) * dist;
    const strikeZ = camPos.z + Math.cos(angle) * dist;

    this.lightningPos.set(strikeX, 0, strikeZ);

    const skyStart = new THREE.Vector3(
      strikeX + (Math.random() - 0.5) * 38,
      200,
      strikeZ + (Math.random() - 0.5) * 38
    );
    const seaEnd = new THREE.Vector3(strikeX, -0.5, strikeZ);

    const segs = [];
    this._buildBranchSegment(skyStart, seaEnd, 32.0, 0, segs);

    const coreGeo = this._createRibbonGeometry(segs, 0.85, camPos);
    this.boltGroup.add(new THREE.Mesh(coreGeo, this.boltCoreMat));

    const glowGeo = this._createRibbonGeometry(segs, 2.8, camPos);
    this.boltGroup.add(new THREE.Mesh(glowGeo, this.boltGlowMat));

    this.activeBoltMaxLife = 0.38;
    this.activeBoltLife = this.activeBoltMaxLife;
    this.lightningFlash = 2.35;

    if (wakeSim) {
      wakeSim.addImpulse({
        x: strikeX,
        z: strikeZ,
        radius: 5.5,
        strength: -0.95,
        foam: 0.95,
        biolum: 1.5,
      });
    }

    if (onThunder) onThunder(dist);
  }

  update({
    dt,
    time,
    camera,
    cameraPos,
    windVx,
    windVz,
    rainIntensity,
    stormDarkness,
    sunDir,
    vessel,
    wakeSim,
    onThunder,
  }) {
    const stepDt = Math.min(0.05, Math.max(0.001, dt));

    if (vessel && vessel.bowSlamIntensity > 0.18 && Math.random() < 0.65) {
      const bow = vessel.getBowWorldPosition();
      this.emitSprayBurst(
        bow.x,
        bow.y - 0.8,
        bow.z,
        Math.min(18, Math.ceil(vessel.bowSlamIntensity * 8)),
        vessel.bowSlamIntensity * 0.7,
        vessel.velocity.x,
        vessel.velocity.z
      );
    }

    if (Math.random() < 0.35) {
      const ang = Math.random() * Math.PI * 2;
      const sx = ISLAND_CENTER.x + Math.cos(ang) * 35.0;
      const sz = ISLAND_CENTER.z + Math.sin(ang) * 35.0;
      this.emitSprayBurst(sx, 0.5, sz, 4, 0.65, windVx * 0.2, windVz * 0.2);
    }

    const posAttr = this.sprayPoints.geometry.attributes.position;
    const alphaAttr = this.sprayPoints.geometry.attributes.aAlpha;
    const nightDim = THREE.MathUtils.lerp(0.28, 0.88, THREE.MathUtils.smoothstep(sunDir.y, -0.06, 0.15));
    this.sprayPoints.material.uniforms.uColor.value.setScalar(nightDim + this.lightningFlash * 0.35);

    for (let i = 0; i < this.maxSpray; i++) {
      if (this.sprayAge[i] >= this.sprayLife[i]) {
        alphaAttr.setX(i, 0.0);
        continue;
      }
      this.sprayAge[i] += stepDt;
      const frac = this.sprayAge[i] / this.sprayLife[i];

      this.sprayVel[i * 3] += (windVx * 0.35 - this.sprayVel[i * 3] * 0.9) * stepDt;
      this.sprayVel[i * 3 + 1] -= 9.81 * stepDt;
      this.sprayVel[i * 3 + 2] += (windVz * 0.35 - this.sprayVel[i * 3] * 0.9) * stepDt;

      const px = posAttr.getX(i) + this.sprayVel[i * 3] * stepDt;
      const py = posAttr.getY(i) + this.sprayVel[i * 3 + 1] * stepDt;
      const pz = posAttr.getZ(i) + this.sprayVel[i * 3 + 2] * stepDt;
      posAttr.setXYZ(i, px, py, pz);

      alphaAttr.setX(i, Math.sin(frac * Math.PI) * 0.68);
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;

    if (rainIntensity > 0.02 && cameraPos.y > -0.5) {
      this.rainMesh.visible = true;
      this.rainMat.opacity = rainIntensity * 0.42;

      const rPos = this.rainMesh.geometry.attributes.position;
      const streakDx = windVx * 0.032;
      const streakDz = windVz * 0.032;
      const streakDy = -1.45;

      for (let i = 0; i < this.rainCount; i++) {
        let rx = this.rainSeeds[i * 4];
        let ry = this.rainSeeds[i * 4 + 1];
        let rz = this.rainSeeds[i * 4 + 2];
        const fallSpeed = this.rainSeeds[i * 4 + 3];

        ry -= fallSpeed * stepDt;
        rx += windVx * 0.45 * stepDt;
        rz += windVz * 0.45 * stepDt;

        if (ry < -2.0) {
          ry += 48.0;
          rx = (Math.random() - 0.5) * 110;
          rz = (Math.random() - 0.5) * 110;
        }
        if (rx > 55) rx -= 110;
        if (rx < -55) rx += 110;
        if (rz > 55) rz -= 110;
        if (rz < -55) rz += 110;

        this.rainSeeds[i * 4] = rx;
        this.rainSeeds[i * 4 + 1] = ry;
        this.rainSeeds[i * 4 + 2] = rz;

        const wx = cameraPos.x + rx;
        const wy = cameraPos.y + ry - 12.0;
        const wz = cameraPos.z + rz;

        rPos.setXYZ(i * 2, wx, wy, wz);
        rPos.setXYZ(i * 2 + 1, wx + streakDx, wy + streakDy, wz + streakDz);
      }
      rPos.needsUpdate = true;

      if (wakeSim && Math.random() < rainIntensity * 0.65) {
        wakeSim.addImpulse({
          x: cameraPos.x + (Math.random() - 0.5) * 70,
          z: cameraPos.z + (Math.random() - 0.5) * 70,
          radius: 0.55,
          strength: -0.09 * rainIntensity,
          foam: 0.04,
          biolum: 0.12,
        });
      }
    } else {
      this.rainMesh.visible = false;
    }

    if (stormDarkness > 0.55) {
      this._stormTimer -= stepDt;
      if (this._stormTimer <= 0) {
        this._stormTimer = 3.6 + Math.random() * 5.8;
        this.triggerLightning(camera || cameraPos, wakeSim, onThunder);
      }
    }

    if (this.activeBoltLife > 0) {
      this.activeBoltLife -= stepDt;
      const u = Math.max(0, this.activeBoltLife / this.activeBoltMaxLife);
      const flicker = u > 0.55 || (u > 0.22 && u < 0.38) ? 1.0 : 0.25;
      this.boltGroup.visible = u > 0.02;
      this.boltCoreMat.opacity = u * flicker;
      this.boltGlowMat.opacity = u * 0.75 * flicker;
      this.lightningFlash = u * 2.2 * flicker;
    } else {
      this.boltGroup.visible = false;
      this.lightningFlash *= Math.exp(-stepDt * 8.0);
    }
  }
}
