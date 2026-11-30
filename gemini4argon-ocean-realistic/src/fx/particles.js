// 水花飞溅粒子系统 (Splashes，带柔和径向渐变圆形水滴纹理) 与暴风雨幕粒子系统 (Rain)
import * as THREE from 'three';

function createDropletTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy);
      const alpha = Math.max(0, 1.0 - r * r);
      const smoothAlpha = alpha * alpha;
      const idx = (y * size + x) * 4;
      data[idx + 0] = 240;
      data[idx + 1] = 249;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(smoothAlpha * 220);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class SplashSystem {
  constructor(scene, maxParticles = 320) {
    this.maxParticles = maxParticles;
    this.positions = new Float32Array(maxParticles * 3);
    this.velocities = new Float32Array(maxParticles * 3);
    this.life = new Float32Array(maxParticles);
    this.maxLife = new Float32Array(maxParticles);
    this.cursor = 0;
    this.enabled = false; // 预热阶段禁用，预热完成后开启

    for (let i = 0; i < maxParticles; i++) {
      this.positions[i * 3 + 1] = -999;
      this.life[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    const mat = new THREE.PointsMaterial({
      color: '#e0f2fe',
      map: createDropletTexture(64),
      size: 0.42,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.NormalBlending
    });

    this.points = new THREE.Points(geo, mat);
    this.points.name = 'water-splashes';
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  burst(x, y, z, intensity = 1.0) {
    if (!this.enabled) return;
    const count = Math.min(36, Math.round(18 * intensity));
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.maxParticles;

      const angle = Math.random() * Math.PI * 2;
      const speed = (1.0 + Math.random() * 2.8) * intensity;
      this.positions[idx * 3 + 0] = x + (Math.random() - 0.5) * 0.7;
      this.positions[idx * 3 + 1] = y + 0.12;
      this.positions[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.7;

      this.velocities[idx * 3 + 0] = Math.cos(angle) * speed * 0.55;
      this.velocities[idx * 3 + 1] = (1.8 + Math.random() * 3.0) * intensity;
      this.velocities[idx * 3 + 2] = Math.sin(angle) * speed * 0.55;

      this.maxLife[idx] = 0.38 + Math.random() * 0.35;
      this.life[idx] = this.maxLife[idx];
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  update(dt) {
    let active = false;
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.life[i] <= 0) continue;
      active = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 1] = -999;
        continue;
      }
      this.velocities[i * 3 + 1] -= 9.81 * dt;
      this.positions[i * 3 + 0] += this.velocities[i * 3 + 0] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
    }
    if (active) {
      this.points.geometry.attributes.position.needsUpdate = true;
    }
  }
}

export class RainSystem {
  constructor(scene, count = 1000) {
    this.count = count;
    this.positions = new Float32Array(count * 6);
    this.offsets = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      this.offsets[i * 3 + 0] = (Math.random() - 0.5) * 70;
      this.offsets[i * 3 + 1] = Math.random() * 32;
      this.offsets[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    this.material = new THREE.LineBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.0,
      depthWrite: false
    });

    this.lines = new THREE.LineSegments(geo, this.material);
    this.lines.name = 'storm-rain';
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
  }

  update(dt, camera, rainIntensity = 0) {
    if (rainIntensity <= 0.02) {
      this.lines.visible = false;
      return;
    }
    this.lines.visible = true;
    this.material.opacity = Math.min(0.42, rainIntensity * 0.40);

    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;

    for (let i = 0; i < this.count; i++) {
      let y = this.offsets[i * 3 + 1] - 26.0 * dt;
      if (y < -4.0) y += 32.0;
      this.offsets[i * 3 + 1] = y;

      const wx = cx + this.offsets[i * 3 + 0];
      const wy = cy + y - 8.0;
      const wz = cz + this.offsets[i * 3 + 2];

      const base = i * 6;
      this.positions[base + 0] = wx;
      this.positions[base + 1] = wy;
      this.positions[base + 2] = wz;
      this.positions[base + 3] = wx - 0.35;
      this.positions[base + 4] = wy - 1.45;
      this.positions[base + 5] = wz - 0.2;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}
