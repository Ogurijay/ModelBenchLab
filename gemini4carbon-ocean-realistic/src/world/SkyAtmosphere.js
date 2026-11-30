import * as THREE from 'three';

/**
 * 天穹瑞利/米氏散射 + 臭氧暮色 + 地球曲率壳层体积云 + 星夜月光共享着色器库
 * 同时供 SkyDome 与 OceanMaterial 反射及海平线大气透视调用，确保天海交界 100% 零接缝融合
 */
export const ATMOSPHERE_COMMON_GLSL = /* glsl */ `
float hash21Sky(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2DSky(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21Sky(i);
  float b = hash21Sky(i + vec2(1.0, 0.0));
  float c = hash21Sky(i + vec2(0.0, 1.0));
  float d = hash21Sky(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float cloudFbm(vec2 p, int octaves) {
  float v = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    if (i >= octaves) break;
    v += amp * noise2DSky(p);
    p = rot * p * 2.07 + vec2(13.7, 29.3);
    amp *= 0.5;
  }
  return v;
}

vec3 computeSunRadiance(vec3 sunDir, float stormDark) {
  float sunH = sunDir.y;
  float dayVis = smoothstep(-0.06, 0.05, sunH);
  // 大气光学质量近似 (Kasten-Young 简化)
  float zenithCos = clamp(sunH, 0.015, 1.0);
  float airMass = 1.0 / (zenithCos + 0.15 * pow(max(93.885 - acos(zenithCos) * 57.2958, 0.5), -1.253));
  airMass = min(airMass, 18.0);

  // 瑞利与气溶胶消光系数 (RGB 波长选择性吸收，低太阳角呈现金橙绯红)
  vec3 betaExt = vec3(0.068, 0.138, 0.275);
  vec3 trans = exp(-betaExt * airMass * 0.58);
  vec3 rawSun = vec3(1.05, 0.99, 0.94) * trans * 3.4 * dayVis;
  return rawSun * (1.0 - stormDark * 0.78);
}

/**
 * 计算任意视线方向 rayDir 的物理天穹与体积云辐射亮度
 * isReflection = true 时自动过滤高频星点与碎云噪波，防止粗糙波面反射闪烁
 */
vec3 evaluateSkyWithClouds(
  vec3 rayDir,
  vec3 sunDir,
  vec3 moonDir,
  float time,
  vec2 windVec,
  float cloudCover,
  float fogDensity,
  float stormDarkness,
  float lightningFlash,
  vec3 lightningPos,
  vec3 worldOrigin,
  bool isReflection
) {
  vec3 dir = normalize(rayDir);
  float dy = max(dir.y, 0.001);

  float sunH = sunDir.y;
  float dayFactor = smoothstep(-0.08, 0.16, sunH);
  float twilightFactor = smoothstep(-0.12, 0.02, sunH) * (1.0 - smoothstep(0.04, 0.26, sunH));
  float nightFactor = 1.0 - smoothstep(-0.10, 0.04, sunH);

  // 1. 晴空瑞利天顶-地平线梯度（深邃纯净天青蓝）
  vec3 dayZenith = vec3(0.055, 0.235, 0.64);
  vec3 dayHorizon = vec3(0.40, 0.66, 0.89);
  float horizonCurve = pow(max(1.0 - dy, 0.0), 3.6);
  vec3 clearDay = mix(dayZenith, dayHorizon, horizonCurve);

  // 2. 晨昏臭氧带与金霞地平线
  float sunCos = dot(dir, sunDir);
  float sunAzimuthGlow = pow(max(sunCos * 0.5 + 0.5, 0.0), 3.8);
  vec3 duskZenith = vec3(0.055, 0.095, 0.26);
  vec3 duskAntiSun = vec3(0.16, 0.19, 0.35); // 维纳斯带 (Belt of Venus)
  vec3 duskSolarHorizon = vec3(1.08, 0.42, 0.13);
  vec3 duskHorizon = mix(duskAntiSun, duskSolarHorizon, sunAzimuthGlow);
  vec3 twilightSky = mix(duskZenith, duskHorizon, pow(max(1.0 - dy, 0.0), 2.55));

  // 3. 星夜深空基底
  vec3 nightZenith = vec3(0.005, 0.012, 0.030);
  vec3 nightHorizon = vec3(0.018, 0.038, 0.072);
  vec3 nightSky = mix(nightZenith, nightHorizon, pow(max(1.0 - dy, 0.0), 2.8));

  vec3 sky = clearDay * dayFactor + twilightSky * twilightFactor * 0.95 + nightSky * nightFactor;

  // 风暴阴霾压暗与灰蓝偏移
  vec3 stormSkyTint = mix(vec3(0.042, 0.058, 0.078), vec3(0.085, 0.11, 0.135), horizonCurve);
  sky = mix(sky, stormSkyTint, stormDarkness * 0.86);

  // 4. 太阳 Cornette-Shanks 米氏前向散射日冕与锐利日盘（收敛散射角，杜绝天空泛白）
  vec3 sunRad = computeSunRadiance(sunDir, stormDarkness);
  float g = 0.86;
  float g2 = g * g;
  float miePhase = (1.5 * (1.0 - g2) / (2.0 + g2)) * (1.0 + sunCos * sunCos)
                 / pow(max(1.0 + g2 - 2.0 * g * sunCos, 1e-4), 1.5);
  sky += sunRad * min(miePhase, 14.0) * (0.0085 + 0.018 * fogDensity) * smoothstep(-0.05, 0.06, sunH);

  if (!isReflection) {
    // 清晰日盘与高光边缘
    float sunDisc = smoothstep(0.99945, 0.99982, sunCos) * smoothstep(-0.02, 0.02, sunH);
    sky += sunRad * sunDisc * (4.8 * (1.0 - cloudCover * 0.75));
  } else {
    float reflSunGlow = pow(max(sunCos, 0.0), 96.0) * smoothstep(-0.03, 0.03, sunH);
    sky += sunRad * reflSunGlow * 0.55 * (1.0 - cloudCover * 0.65);
  }

  // 5. 夜空星野、银河微光与皎洁银月
  if (nightFactor > 0.01) {
    float moonCos = dot(dir, moonDir);
    float moonHalo = pow(max(moonCos, 0.0), 22.0) * 0.16 + pow(max(moonCos, 0.0), 180.0) * 0.45;
    sky += vec3(0.45, 0.62, 0.88) * moonHalo * nightFactor * (1.0 - cloudCover * 0.65);

    if (!isReflection && dir.y > 0.02) {
      float moonDisc = smoothstep(0.99935, 0.99972, moonCos);
      sky += vec3(1.65, 1.82, 2.15) * moonDisc * nightFactor * (1.0 - cloudCover * 0.7);

      // 无闪烁球面网格星点 + 银河星云带
      vec2 starUv = dir.xz / (dir.y + 0.35) * 165.0;
      vec2 starCell = floor(starUv);
      vec2 starFrac = fract(starUv) - 0.5;
      float rnd = hash21Sky(starCell);
      if (rnd > 0.968) {
        float dist = length(starFrac);
        float twinkle = 0.72 + 0.28 * sin(time * 2.4 + rnd * 95.0);
        float starBright = smoothstep(0.24, 0.02, dist) * pow((rnd - 0.968) / 0.032, 1.4) * twinkle;
        vec3 starCol = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.88, 0.72), fract(rnd * 31.7));
        sky += starCol * starBright * 1.45 * nightFactor * smoothstep(0.02, 0.22, dir.y) * (1.0 - cloudCover);
      }

      // 柔和银河天幕光带
      float milkyBand = exp(-pow((dir.x * 0.65 + dir.z * 0.42 - dir.y * 0.32) * 3.6, 2.0));
      float milkyTex = cloudFbm(dir.xz * 4.5 + vec2(1.7, 3.1), 3);
      sky += vec3(0.035, 0.062, 0.115) * milkyBand * milkyTex * nightFactor * (1.0 - cloudCover) * dy;
    }
  }

  // 6. 地球曲率壳层体积积云与风暴雨云 (Curved Atmospheric Shell)
  if (cloudCover > 0.01 && dir.y > 0.004) {
    float Re = 42000.0;
    float Hc = 1350.0;
    float distCloud = sqrt(Re * Re * dy * dy + 2.0 * Re * Hc + Hc * Hc) - Re * dy;
    vec2 cloudWorld = dir.xz * distCloud;
    vec2 drift = windVec * time * 3.2 + vec2(time * 4.5, -time * 2.0);
    vec2 cUv = (cloudWorld - drift) * 0.00038;

    int oct = isReflection ? 3 : 5;
    float baseN = cloudFbm(cUv, oct);
    float detailN = cloudFbm(cUv * 2.85 + vec2(7.4, -3.2), isReflection ? 2 : 3);
    float rawShape = baseN * 0.76 + detailN * 0.24;

    float threshold = mix(0.68, 0.24, cloudCover);
    float density = smoothstep(threshold, threshold + 0.28, rawShape);

    // 沿太阳方向采样一步估算体积自阴影与银边透射 (Henyey-Greenstein)
    vec2 sunStepUv = cUv + sunDir.xz * 0.065;
    float shadowSample = cloudFbm(sunStepUv, isReflection ? 2 : 3);
    float lightTrans = exp(-max(0.0, shadowSample - threshold) * (3.6 + stormDarkness * 2.8));

    float silverLining = pow(max(sunCos, 0.0), 8.0) * exp(-density * 1.4) * 0.85;
    vec3 cloudAmbientTop = mix(vec3(0.45, 0.58, 0.74), vec3(0.08, 0.10, 0.14), stormDarkness);
    cloudAmbientTop = mix(cloudAmbientTop, vec3(0.03, 0.05, 0.09), nightFactor);
    vec3 cloudBottomOceanBounce = mix(vec3(0.06, 0.14, 0.22), vec3(0.025, 0.035, 0.05), stormDarkness) * (1.0 - nightFactor * 0.75);

    vec3 directLit = sunRad * (lightTrans * 0.68 + silverLining * 0.55);
    // 夜间月光银云边缘
    vec3 moonCloudLit = vec3(0.18, 0.26, 0.42) * nightFactor * (0.35 + 0.65 * pow(max(dot(dir, moonDir), 0.0), 6.0));

    vec3 cloudCol = mix(cloudBottomOceanBounce, cloudAmbientTop, 0.35 + 0.65 * lightTrans) + directLit + moonCloudLit;

    // 雷暴闪电体积云内电离辉光
    if (lightningFlash > 0.005) {
      vec3 cloudHitWorld = vec3(worldOrigin.x + cloudWorld.x, Hc, worldOrigin.z + cloudWorld.y);
      float boltDist = length(cloudHitWorld.xz - lightningPos.xz);
      float localFlash = exp(-boltDist * 0.00055);
      cloudCol += vec3(0.58, 0.76, 1.0) * lightningFlash * (0.28 + 1.35 * localFlash) * (0.4 + 0.6 * density);
    }

    // 远方地平线云层受大气雾化融合，杜绝硬边
    float cloudHorizonFade = smoothstep(0.004, 0.13, dir.y) * exp(-distCloud * 0.000042);
    sky = mix(sky, cloudCol, clamp(density * cloudHorizonFade * (0.65 + 0.35 * cloudCover), 0.0, 0.96));
  }

  // 7. 闪电全局天幕散射闪白 + 海雾层混合
  if (lightningFlash > 0.005) {
    sky += vec3(0.24, 0.32, 0.48) * lightningFlash * 0.32;
  }

  vec3 mistColor = mix(
    mix(vec3(0.46, 0.66, 0.84), vec3(0.68, 0.46, 0.32), twilightFactor),
    vec3(0.10, 0.13, 0.17),
    max(stormDarkness * 0.85, nightFactor * 0.88)
  );
  float mistBand = exp(-dy * mix(22.0, 2.4, fogDensity)) * (0.06 + 0.88 * fogDensity);
  sky = mix(sky, mistColor, clamp(mistBand, 0.0, 0.92));

  return max(sky, vec3(0.0));
}
`;

const SKY_VERT = /* glsl */ `
varying vec3 vWorldOffset;
void main() {
  vWorldOffset = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;

varying vec3 vWorldOffset;

uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform float uTime;
uniform vec2 uWindVec;
uniform float uCloudCover;
uniform float uFogDensity;
uniform float uStormDarkness;
uniform float uLightningFlash;
uniform vec3 uLightningPos;
uniform vec3 uCameraPos;
uniform float uCameraUnderwater;

${ATMOSPHERE_COMMON_GLSL}

void main() {
  vec3 dir = normalize(vWorldOffset);
  if (uCameraUnderwater > 0.5) {
    float nightF = 1.0 - smoothstep(-0.10, 0.04, uSunDir.y);
    vec3 abyssTop = mix(vec3(0.012, 0.155, 0.245), vec3(0.002, 0.020, 0.042), nightF);
    vec3 abyssBot = mix(vec3(0.004, 0.055, 0.115), vec3(0.001, 0.008, 0.020), nightF);
    vec3 uwCol = mix(abyssBot, abyssTop, clamp(dir.y * 0.5 + 0.5, 0.0, 1.0));
    gl_FragColor = vec4(uwCol, 1.0);
    return;
  }
  vec3 safeDir = normalize(vec3(dir.x, max(dir.y, 0.001), dir.z));
  vec3 col = evaluateSkyWithClouds(
    safeDir,
    uSunDir,
    uMoonDir,
    uTime,
    uWindVec,
    uCloudCover,
    uFogDensity,
    uStormDarkness,
    uLightningFlash,
    uLightningPos,
    uCameraPos,
    false
  );
  gl_FragColor = vec4(col, 1.0);
}
`;

export class SkyAtmosphere {
  constructor(scene) {
    this.sunDir = new THREE.Vector3(0.5, 0.38, -0.78).normalize();
    this.moonDir = new THREE.Vector3(-0.5, 0.52, 0.68).normalize();

    this.uniforms = {
      uSunDir: { value: this.sunDir },
      uMoonDir: { value: this.moonDir },
      uTime: { value: 0 },
      uWindVec: { value: new THREE.Vector2(4, 2) },
      uCloudCover: { value: 0.32 },
      uFogDensity: { value: 0.10 },
      uStormDarkness: { value: 0.0 },
      uLightningFlash: { value: 0.0 },
      uLightningPos: { value: new THREE.Vector3(0, 600, -300) },
      uCameraPos: { value: new THREE.Vector3() },
      uCameraUnderwater: { value: 0.0 },
    };

    const skyGeo = new THREE.SphereGeometry(13500, 64, 40);
    this.material = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(skyGeo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    scene.add(this.mesh);

    // 场景实体船只、灯塔礁岛与浮体的太阳/月光主方向光源 + 天海漫反射半球光
    this.dirLight = new THREE.DirectionalLight(0xfff4e2, 2.6);
    this.dirLight.position.copy(this.sunDir).multiplyScalar(320);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 40;
    this.dirLight.shadow.camera.far = 680;
    const d = 165;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.00045;
    scene.add(this.dirLight);
    scene.add(this.dirLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x7ec0f8, 0x0b2a44, 1.05);
    scene.add(this.hemiLight);

    this.sunColor = new THREE.Color(1, 0.96, 0.9);
    this.horizonFogColor = new THREE.Color(0.5, 0.72, 0.88);
  }

  update({
    time,
    cameraPos,
    sunElev,
    sunAzimuth,
    windVx,
    windVz,
    cloudCover,
    fogDensity,
    stormDarkness,
    lightningFlash,
    lightningPos,
    isUnderwater = false,
  }) {
    const elevRad = THREE.MathUtils.degToRad(sunElev);
    const azimRad = THREE.MathUtils.degToRad(sunAzimuth);

    const cosE = Math.cos(elevRad);
    this.sunDir.set(cosE * Math.sin(azimRad), Math.sin(elevRad), cosE * Math.cos(azimRad)).normalize();

    // 夜间月亮位于太阳对侧偏高仰角
    this.moonDir
      .set(-this.sunDir.x, Math.max(0.32, -this.sunDir.y * 1.85 + 0.26), -this.sunDir.z)
      .normalize();

    this.mesh.position.copy(cameraPos);

    this.uniforms.uTime.value = time;
    this.uniforms.uCameraPos.value.copy(cameraPos);
    this.uniforms.uWindVec.value.set(windVx, windVz);
    this.uniforms.uCloudCover.value = cloudCover;
    this.uniforms.uFogDensity.value = fogDensity;
    this.uniforms.uStormDarkness.value = stormDarkness;
    this.uniforms.uLightningFlash.value = lightningFlash;
    this.uniforms.uCameraUnderwater.value = isUnderwater ? 1.0 : 0.0;
    if (lightningPos) this.uniforms.uLightningPos.value.copy(lightningPos);

    // 同步实体主光源颜色与强度（太阳白昼 -> 金红落日 -> 银蓝月光）
    const sunH = this.sunDir.y;
    const isNight = sunH < -0.01;
    const activeDir = isNight ? this.moonDir : this.sunDir;

    this.dirLight.target.position.set(cameraPos.x * 0.25, 0, cameraPos.z * 0.25);
    this.dirLight.position.copy(this.dirLight.target.position).addScaledVector(activeDir, 300);

    if (isNight) {
      this.sunColor.setRGB(0.45, 0.62, 0.92);
      this.dirLight.color.copy(this.sunColor);
      this.dirLight.intensity = 0.52 * (1.0 - cloudCover * 0.5) + lightningFlash * 2.5;
      this.hemiLight.color.setRGB(0.14, 0.24, 0.42);
      this.hemiLight.groundColor.setRGB(0.02, 0.05, 0.09);
      this.hemiLight.intensity = 0.55 + lightningFlash * 1.2;
      this.horizonFogColor.setRGB(0.02, 0.04, 0.075);
    } else {
      const warm = THREE.MathUtils.clamp(1.0 - sunH / 0.34, 0.0, 1.0);
      const r = 1.0;
      const g = THREE.MathUtils.lerp(0.97, 0.52, warm * warm);
      const b = THREE.MathUtils.lerp(0.93, 0.24, Math.pow(warm, 1.35));
      this.sunColor.setRGB(r, g, b);
      this.dirLight.color.copy(this.sunColor);

      const stormDim = 1.0 - stormDarkness * 0.72;
      const cloudDim = 1.0 - cloudCover * 0.45;
      this.dirLight.intensity =
        THREE.MathUtils.smoothstep(sunH, -0.03, 0.14) * 3.1 * stormDim * cloudDim +
        lightningFlash * 2.6;

      this.hemiLight.color.setRGB(
        THREE.MathUtils.lerp(0.52, 0.24, stormDarkness),
        THREE.MathUtils.lerp(0.75 - warm * 0.18, 0.29, stormDarkness),
        THREE.MathUtils.lerp(0.96 - warm * 0.32, 0.36, stormDarkness)
      );
      this.hemiLight.groundColor.setRGB(0.04, 0.14, 0.22);
      this.hemiLight.intensity = THREE.MathUtils.lerp(1.15, 0.62, stormDarkness);

      this.horizonFogColor.setRGB(
        THREE.MathUtils.lerp(0.50 + warm * 0.26, 0.10, stormDarkness),
        THREE.MathUtils.lerp(0.72 - warm * 0.14, 0.13, stormDarkness),
        THREE.MathUtils.lerp(0.88 - warm * 0.34, 0.17, stormDarkness)
      );
    }
  }
}
