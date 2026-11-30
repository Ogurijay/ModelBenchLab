import * as THREE from 'three';

// 暴风城天穹着色器（瑞利/米氏散射 + 动态积云 + 艾泽拉斯双月与繁星）、完整昼夜循环与 14 盏零重编译动态点光源池

const POOL_SIZE = 14;

export function createAtmosphereSystem(scene, materials, waterRefs) {
  // 1. 指数雾与全局光源组
  const fog = new THREE.FogExp2(0xc9dff2, 0.00135);
  scene.fog = fog;

  // 半球天光（提供柔和天空漫射与暖色地面反弹光，确保白昼室内背阴面层次丰富、绝不死黑）
  const hemiLight = new THREE.HemisphereLight(0x9ec8ff, 0x9c8b74, 0.95);
  hemiLight.position.set(0, 120, 0);
  scene.add(hemiLight);

  // 环境补光底座
  const ambientLight = new THREE.AmbientLight(0xdce8f8, 0.36);
  scene.add(ambientLight);

  // 主太阳/月光平行光（覆盖核心城区高精度软阴影）
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 460;
  const d = 185;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // 2. 程序化天穹球体 Shader（含流动云层、太阳日冕、夜间繁星与艾泽拉斯银月）
  const skyGeo = new THREE.SphereGeometry(620, 36, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.75, 0.5).normalize() },
      uSkyTop: { value: new THREE.Color(0x2868c8) },
      uSkyHorizon: { value: new THREE.Color(0xcfe4f7) },
      uSunColor: { value: new THREE.Color(0xfff2d2) },
      uNightFactor: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mvPosition = modelViewMatrix * vec4(position + cameraPosition, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(h, 0.58));

        // 太阳与日冕光晕
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 10.0) * 0.35 + pow(sunDot, 160.0) * 1.1;
        sky += uSunColor * halo * (1.0 - uNightFactor * 0.72);

        // 动态高空流云（仅仰角 > 0.05 处柔和浮现）
        if (dir.y > 0.03) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.35 + vec2(uTime * 0.008, uTime * 0.004);
          float c = fbm(cloudUv);
          float cloudMask = smoothstep(0.48, 0.78, c) * smoothstep(0.03, 0.24, dir.y);
          vec3 cloudCol = mix(vec3(0.98, 0.97, 0.95), uSunColor, 0.25) * mix(1.0, 0.24, uNightFactor);
          sky = mix(sky, cloudCol, cloudMask * 0.62);
        }

        // 星夜繁星与艾泽拉斯白女士银月
        if (uNightFactor > 0.05 && dir.y > 0.05) {
          vec2 starGrid = floor(dir.xz / (dir.y + 0.35) * 190.0);
          float st = hash(starGrid);
          if (st > 0.993) {
            float twinkle = 0.55 + 0.45 * sin(uTime * 3.5 + st * 90.0);
            sky += vec3(0.85, 0.9, 1.0) * twinkle * uNightFactor * smoothstep(0.05, 0.35, dir.y);
          }
          vec3 moonDir = normalize(vec3(-uSunDir.x, max(0.35, -uSunDir.y), -uSunDir.z));
          float mDot = max(dot(dir, moonDir), 0.0);
          sky += vec3(0.75, 0.85, 1.0) * (pow(mDot, 450.0) * 1.8 + pow(mDot, 22.0) * 0.18) * uNightFactor;
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // 3. 固定预分配 14 盏动态点光源池（始终保持 visible=true，零着色器重编译卡顿）
  const lightPool = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    const pl = new THREE.PointLight(0xffb85c, 0, 20, 1.65);
    pl.castShadow = false;
    pl.position.set(0, -500, 0);
    scene.add(pl);
    lightPool.push(pl);
  }

  const cSkyTop = new THREE.Color();
  const cSkyHor = new THREE.Color();
  const cSun = new THREE.Color();
  const cHemiSky = new THREE.Color();
  const cHemiGrd = new THREE.Color();
  const sunDir = new THREE.Vector3();

  const KEYFRAMES = [
    { h: 0.0, top: 0x0b1736, hor: 0x1c2f59, sun: 0x8fb2eb, sunI: 0.38, hemiI: 0.55, envI: 0.36, night: 1.0 },
    { h: 5.0, top: 0x13254f, hor: 0x3b4875, sun: 0xa6bce8, sunI: 0.45, hemiI: 0.62, envI: 0.42, night: 0.88 },
    { h: 6.5, top: 0x3366ad, hor: 0xf4a976, sun: 0xffb66e, sunI: 1.55, hemiI: 0.88, envI: 0.68, night: 0.25 },
    { h: 9.5, top: 0x286ed1, hor: 0xcbe3fa, sun: 0xfff0d4, sunI: 2.35, hemiI: 1.02, envI: 0.86, night: 0.0 },
    { h: 13.5, top: 0x2266cc, hor: 0xd4e8fc, sun: 0xfff5e2, sunI: 2.55, hemiI: 1.08, envI: 0.92, night: 0.0 },
    { h: 17.5, top: 0x2f5da8, hor: 0xf7b074, sun: 0xffae5c, sunI: 1.75, hemiI: 0.90, envI: 0.72, night: 0.18 },
    { h: 19.2, top: 0x1a2f63, hor: 0xd96e54, sun: 0xff8547, sunI: 0.72, hemiI: 0.68, envI: 0.48, night: 0.72 },
    { h: 21.0, top: 0x0d1b3e, hor: 0x223866, sun: 0x95b6ed, sunI: 0.40, hemiI: 0.56, envI: 0.38, night: 0.98 },
    { h: 24.0, top: 0x0b1736, hor: 0x1c2f59, sun: 0x8fb2eb, sunI: 0.38, hemiI: 0.55, envI: 0.36, night: 1.0 },
  ];

  function sampleKeyframe(hour) {
    const h = ((hour % 24) + 24) % 24;
    let k0 = KEYFRAMES[0];
    let k1 = KEYFRAMES[KEYFRAMES.length - 1];
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (h >= KEYFRAMES[i].h && h <= KEYFRAMES[i + 1].h) {
        k0 = KEYFRAMES[i];
        k1 = KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, k1.h - k0.h);
    const t = (h - k0.h) / span;
    const s = t * t * (3 - 2 * t);
    return { k0, k1, s };
  }

  let currentNightFactor = 0;
  let activeLightsCount = 0;

  return {
    get nightFactor() {
      return currentNightFactor;
    },
    get activeLightsCount() {
      return activeLightsCount;
    },

    update(hour, elapsedTime, cameraPos, lightAnchors, isIndoors = false) {
      const { k0, k1, s } = sampleKeyframe(hour);
      cSkyTop.setHex(k0.top).lerp(cSun.setHex(k1.top), s);
      cSkyHor.setHex(k0.hor).lerp(cSun.setHex(k1.hor), s);
      cSun.setHex(k0.sun).lerp(cHemiSky.setHex(k1.sun), s);

      const sunI = k0.sunI + (k1.sunI - k0.sunI) * s;
      const hemiI = k0.hemiI + (k1.hemiI - k0.hemiI) * s;
      const envI = k0.envI + (k1.envI - k0.envI) * s;
      currentNightFactor = k0.night + (k1.night - k0.night) * s;

      // 太阳轨迹：6:00 从东侧暴风要塞升起(+X)，正午偏南(+Z)，18:00 落入西侧暴风城港口海面(-X)！
      const sunAngle = ((hour - 6.0) / 24.0) * Math.PI * 2;
      const sx = Math.cos(sunAngle);
      const sy = Math.sin(sunAngle);
      const sz = 0.42;
      sunDir.set(sx, sy, sz).normalize();

      // 夜间切换为高悬银月主光方向，保持城市建筑立体轮廓与柔和月影
      const activeDirX = sy >= 0.05 ? sunDir.x : -sunDir.x;
      const activeDirY = sy >= 0.05 ? Math.max(0.14, sunDir.y) : Math.max(0.32, -sunDir.y);
      const activeDirZ = sy >= 0.05 ? sunDir.z : -sunDir.z * 0.6;

      sunLight.position.set(
        cameraPos.x * 0.35 + activeDirX * 210,
        activeDirY * 220,
        cameraPos.z * 0.35 + activeDirZ * 210,
      );
      sunLight.target.position.set(cameraPos.x * 0.35, 0, cameraPos.z * 0.35);
      sunLight.color.copy(cSun);
      sunLight.intensity = sunI;

      // 室内白昼补光保护：玩家步入室内时适度提升半球漫射与环境照度，确保屋里白天自然明亮
      const indoorBoost = isIndoors ? 1.32 : 1.0;
      hemiLight.color.copy(cSkyHor).lerp(cSkyTop, 0.35);
      cHemiGrd.setHex(currentNightFactor > 0.5 ? 0x2e354a : 0x9e8f7a);
      hemiLight.groundColor.copy(cHemiGrd);
      hemiLight.intensity = hemiI * indoorBoost;
      ambientLight.intensity = (0.28 + currentNightFactor * 0.22) * (isIndoors ? 1.45 : 1.0);
      scene.environmentIntensity = envI * (isIndoors ? 1.28 : 1.0);

      // 雾色与天际线无缝融合
      fog.color.copy(cSkyHor);
      fog.density = 0.00125 + currentNightFactor * 0.00035;

      // 更新天穹与水体 Uniforms
      skyMat.uniforms.uTime.value = elapsedTime;
      skyMat.uniforms.uSunDir.value.copy(sunDir);
      skyMat.uniforms.uSkyTop.value.copy(cSkyTop);
      skyMat.uniforms.uSkyHorizon.value.copy(cSkyHor);
      skyMat.uniforms.uSunColor.value.copy(cSun);
      skyMat.uniforms.uNightFactor.value = currentNightFactor;

      if (waterRefs) {
        for (const wm of [waterRefs.canalWaterMat, waterRefs.oceanWaterMat]) {
          if (!wm) continue;
          wm.uniforms.uTime.value = elapsedTime;
          wm.uniforms.uSunDir.value.set(activeDirX, activeDirY, activeDirZ).normalize();
          wm.uniforms.uSunColor.value.copy(cSun);
          wm.uniforms.uSkyTop.value.copy(cSkyTop);
          wm.uniforms.uSkyHorizon.value.copy(cSkyHor);
          wm.uniforms.uNightFactor.value = currentNightFactor;
          wm.uniforms.uFogColor.value.copy(cSkyHor);
          wm.uniforms.uFogDensity.value = fog.density;
        }
      }

      // 夜间窗户与路灯自发光强度联动
      if (materials.nightLamp) {
        const lampGlow = 0.12 + Math.pow(currentNightFactor, 0.75) * 2.35;
        materials.nightLamp.emissiveIntensity = lampGlow;
      }
      if (materials.stainedGlass) {
        materials.stainedGlass.emissiveIntensity = 0.75 + currentNightFactor * 1.15;
      }

      // 动态点光源池调度：按距离相机远近与当前时段亮度选出最优 14 盏光源
      const scored = [];
      for (let i = 0; i < lightAnchors.length; i++) {
        const a = lightAnchors[i];
        let baseInt = a.dayIntensity + (a.nightIntensity - a.dayIntensity) * currentNightFactor;
        if (isIndoors && a.indoor) baseInt *= 1.38;
        if (baseInt <= 0.08) continue;

        const dx = a.x - cameraPos.x;
        const dy = a.y - cameraPos.y;
        const dz = a.z - cameraPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > 88 * 88) continue;

        // 室内时优先分配给身边的室内灯与壁炉
        const weight = (isIndoors && a.indoor ? 0.35 : 1.0) * (distSq + 4.0) / Math.max(0.5, baseInt);
        scored.push({ anchor: a, baseInt, weight, idx: i });
      }
      scored.sort((a, b) => a.weight - b.weight);

      activeLightsCount = Math.min(POOL_SIZE, scored.length);
      for (let p = 0; p < POOL_SIZE; p++) {
        const pl = lightPool[p];
        if (p < activeLightsCount) {
          const { anchor, baseInt, idx } = scored[p];
          let flickerMul = 1.0;
          let jitterY = 0.0;
          if (anchor.flicker) {
            flickerMul = 0.84 + 0.16 * Math.sin(elapsedTime * 9.3 + idx * 1.7) * Math.cos(elapsedTime * 15.1 + idx * 2.9);
            jitterY = Math.sin(elapsedTime * 11.0 + idx) * 0.05;
          }
          pl.color.setHex(anchor.color);
          pl.intensity = baseInt * flickerMul;
          pl.distance = anchor.distance || 18;
          pl.position.set(anchor.x, anchor.y + jitterY, anchor.z);
        } else {
          pl.intensity = 0;
          pl.position.set(0, -500, 0);
        }
      }
    },

    dispose() {
      scene.remove(skyMesh, hemiLight, ambientLight, sunLight, sunLight.target);
      for (const pl of lightPool) scene.remove(pl);
      skyGeo.dispose();
      skyMat.dispose();
    },
  };
}
