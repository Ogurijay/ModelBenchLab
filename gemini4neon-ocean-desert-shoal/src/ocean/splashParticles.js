// 实时点击海面 3D 物理抛射水花飞溅粒子系统（WebGPU / WebGL2 原生 SpriteNodeMaterial）
import * as THREE from 'three/webgpu';
import {
  Fn,
  attribute,
  clamp,
  dot,
  exp,
  float,
  mix,
  smoothstep,
  uv,
  vec3,
  vec4,
} from 'three/tsl';

const MAX_SPLASH_PARTICLES = 360;

export function createSplashParticleSystem(scene, skyUniforms) {
  const posArr = new Float32Array(MAX_SPLASH_PARTICLES * 3);
  const velArr = new Float32Array(MAX_SPLASH_PARTICLES * 3);
  // meta: x = age, y = maxLife, z = baseSize, w = opacityScale
  const metaArr = new Float32Array(MAX_SPLASH_PARTICLES * 4);

  // 初始化为非活跃态（沉在视野外且 age > maxLife）
  for (let i = 0; i < MAX_SPLASH_PARTICLES; i++) {
    posArr[i * 3 + 1] = -999;
    metaArr[i * 4] = 99;
    metaArr[i * 4 + 1] = 1;
    metaArr[i * 4 + 2] = 0;
    metaArr[i * 4 + 3] = 0;
  }

  const posAttr = new THREE.InstancedBufferAttribute(posArr, 3);
  const metaAttr = new THREE.InstancedBufferAttribute(metaArr, 4);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  metaAttr.setUsage(THREE.DynamicDrawUsage);

  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aSplashPos', posAttr);
  geo.setAttribute('aSplashMeta', metaAttr);

  const aPos = attribute('aSplashPos', 'vec3');
  const aMeta = attribute('aSplashMeta', 'vec4');

  const mat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
  });
  mat.fog = false;

  const lifeT = clamp(aMeta.x.div(aMeta.y.max(0.001)), 0.0, 1.0);
  mat.positionNode = aPos;
  // 水花先微膨胀扩散后消散，非活跃粒子尺寸为 0
  mat.scaleNode = aMeta.z.mul(float(0.65).add(lifeT.mul(1.15))).mul(smoothstep(1.0, 0.85, lifeT));

  mat.colorNode = Fn(() => {
    const q = uv().sub(0.5);
    const r2 = dot(q, q);
    // 软水雾核 + 亮白水珠感
    const soft = exp(r2.mul(-12.5)).mul(smoothstep(0.25, 0.03, r2));
    const fade = smoothstep(0.0, 0.08, lifeT).mul(float(1.0).sub(smoothstep(0.35, 1.0, lifeT)));

    const sprayLight = mix(skyUniforms.uSkyHorizonColor, vec3(1.0, 1.0, 1.0), 0.52)
      .mul(float(0.55).add(skyUniforms.uSunIntensity.mul(0.55)))
      .mul(float(1.0).sub(skyUniforms.uNightFactor.mul(0.72)));

    const alpha = soft.mul(fade).mul(aMeta.w);
    return vec4(sprayLight, alpha);
  })();

  const mesh = new THREE.InstancedMesh(geo, mat, MAX_SPLASH_PARTICLES);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);

  let cursor = 0;
  let activeCount = 0;

  function emitBurst(x, y, z, power = 1.0, count = 18) {
    const p = Math.max(0.3, Math.min(1.5, power));
    for (let i = 0; i < count; i++) {
      const idx = cursor;
      cursor = (cursor + 1) % MAX_SPLASH_PARTICLES;

      const ang = Math.random() * Math.PI * 2;
      const isCrown = i < count * 0.7;
      // 克制自然的小水珠飞溅与轻薄微雾，绝不夸张炸成大白球！
      const speedH = isCrown ? (0.55 + Math.random() * 1.45) * p : (0.18 + Math.random() * 0.65) * p;
      const speedY = isCrown ? (1.3 + Math.random() * 2.1) * p : (1.9 + Math.random() * 1.8) * p;

      posArr[idx * 3] = x + Math.cos(ang) * (0.12 + Math.random() * 0.42);
      posArr[idx * 3 + 1] = y + 0.04 + Math.random() * 0.14;
      posArr[idx * 3 + 2] = z + Math.sin(ang) * (0.12 + Math.random() * 0.42);

      velArr[idx * 3] = Math.cos(ang) * speedH;
      velArr[idx * 3 + 1] = speedY;
      velArr[idx * 3 + 2] = Math.sin(ang) * speedH;

      metaArr[idx * 4] = 0.0;
      metaArr[idx * 4 + 1] = isCrown ? 0.42 + Math.random() * 0.30 : 0.55 + Math.random() * 0.35;
      metaArr[idx * 4 + 2] = isCrown ? (0.16 + Math.random() * 0.22) * p : (0.34 + Math.random() * 0.36) * p;
      metaArr[idx * 4 + 3] = isCrown ? 0.40 : 0.20;
    }
    activeCount = Math.min(MAX_SPLASH_PARTICLES, activeCount + count);
    posAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
  }

  function update(dt) {
    if (activeCount <= 0) return;
    const safeDt = Math.min(dt, 0.05);
    let alive = 0;

    for (let i = 0; i < MAX_SPLASH_PARTICLES; i++) {
      const m4 = i * 4;
      const age = metaArr[m4];
      const maxLife = metaArr[m4 + 1];
      if (age >= maxLife) continue;

      const nextAge = age + safeDt;
      metaArr[m4] = nextAge;
      if (nextAge >= maxLife) {
        posArr[i * 3 + 1] = -999;
        continue;
      }

      alive++;
      const p3 = i * 3;
      // 空气阻力 + 重力抛物线
      velArr[p3] *= Math.exp(-1.2 * safeDt);
      velArr[p3 + 2] *= Math.exp(-1.2 * safeDt);
      velArr[p3 + 1] -= 9.81 * safeDt;

      posArr[p3] += velArr[p3] * safeDt;
      posArr[p3 + 1] += velArr[p3 + 1] * safeDt;
      posArr[p3 + 2] += velArr[p3 + 2] * safeDt;
    }

    activeCount = alive;
    posAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
  }

  return {
    emitBurst,
    update,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
