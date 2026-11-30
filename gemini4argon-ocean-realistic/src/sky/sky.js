// 物理感瑞利/米氏/臭氧大气散射天穹 + 体积感程序化积云层 + 动态 CubeMap / PMREM 环境反射
// 严格对齐 concept-moodboard.svg 色板：明亮白昼钴蓝天顶 (#0f4c81) -> 晴空蔚蓝 (#3b82ba) -> 浅青地平线 (#bce6fa)，
// 杜绝白天海况显得像黄昏/夜晚！

import * as THREE from 'three';

const SKY_VERT = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vWorldDir = position;
  vec4 clipPos = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = clipPos.xyww;
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;

varying vec3 vWorldDir;

uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunColor;
uniform float uCloudCover;
uniform float uCloudDensity;
uniform float uHaze;
uniform float uTime;
uniform int uIsReflection;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbmClouds(vec2 p) {
  float v = 0.0;
  float amp = 0.54;
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += amp * valueNoise(p);
    p = rot * p * 2.05 + vec2(13.7, 29.1);
    amp *= 0.48;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  vec3 L = normalize(uSunDir);

  float y = max(dir.y, 0.001);
  float horizonBand = pow(1.0 - y, 5.2);

  // 明亮白昼三段式瑞利散射梯度（与 concept-moodboard.svg 严格对齐：#0d3b66 -> #3b82ba -> #8ecae6/#d8f3fc）
  vec3 upperSky = mix(uMidSkyColor, uZenithColor, smoothstep(0.10, 0.32, y));
  vec3 skyCol = mix(uHorizonColor, upperSky, smoothstep(0.0, 0.11, y));

  // 太阳暖白光晕（对齐概念图右上方的 #fde68a / #7dd3fc 径向辉光）
  float cosTheta = dot(dir, L);
  float sunHaloInner = pow(max(0.0, cosTheta), 24.0) * (0.38 + 0.35 * uHaze);
  float sunHaloOuter = pow(max(0.0, cosTheta), 4.5) * (0.14 + 0.18 * uHaze);
  skyCol += uSunColor * (sunHaloInner + sunHaloOuter) * smoothstep(-0.05, 0.25, L.y);

  // 低太阳高度角暖金霞光带
  float sunsetBand = smoothstep(0.28, -0.02, L.y) * pow(max(0.0, cosTheta * 0.5 + 0.5), 2.4) * horizonBand;
  skyCol += vec3(0.96, 0.52, 0.20) * sunsetBand * 0.55;

  // 太阳圆盘
  if (dir.y > 0.0) {
    float sunAng = acos(clamp(cosTheta, -1.0, 1.0));
    float diskRadius = uIsReflection == 1 ? 0.026 : 0.017;
    float diskEdge = uIsReflection == 1 ? 0.014 : 0.005;
    float sunDisk = 1.0 - smoothstep(diskRadius, diskRadius + diskEdge, sunAng);
    float diskIntensity = uIsReflection == 1 ? 2.8 : 4.5;
    skyCol += uSunColor * sunDisk * diskIntensity * (1.0 - 0.72 * uCloudCover);
  }

  // 饱满明亮的积云团块与明暗体积
  if (dir.y > 0.012 && uCloudCover > 0.01) {
    float projDist = 2.2 / (dir.y + 0.13);
    vec2 wind = vec2(uTime * 0.011, -uTime * 0.007);
    vec2 cloudUv = dir.xz * projDist * 0.34 + wind;

    float nMacro = fbmClouds(cloudUv * 0.68);
    float nDetail = fbmClouds(cloudUv * 1.95 - wind * 1.2);
    float rawCloud = mix(nMacro, nDetail, 0.30);

    float threshold = mix(0.66, 0.25, clamp(uCloudCover, 0.0, 1.0));
    float density = smoothstep(threshold, threshold + 0.22, rawCloud) * uCloudDensity;
    float horizonFade = smoothstep(0.012, 0.09, dir.y) * (1.0 - smoothstep(0.28, 0.58, dir.y) * 0.45);
    density *= horizonFade;

    if (density > 0.001) {
      vec2 sunStep = L.xz * 0.20;
      float nLit = fbmClouds((cloudUv + sunStep) * 0.68);
      float shadowFactor = clamp((nLit - nMacro) * 3.2 + 0.38, 0.0, 1.0);

      float silverLining = pow(max(0.0, cosTheta), 5.0) * (1.0 - density * 0.50);
      vec3 cloudLit = mix(vec3(1.0, 1.0, 1.0), uSunColor * 1.08, 0.38);
      vec3 cloudBase = mix(uMidSkyColor * 0.72 + vec3(0.18, 0.26, 0.36), uHorizonColor * 0.78, 0.48);
      cloudBase *= mix(1.0, 0.48, smoothstep(0.55, 0.95, uCloudCover));

      vec3 cloudCol = mix(cloudLit, cloudBase, clamp(shadowFactor * 0.65 + density * 0.22, 0.0, 1.0));
      cloudCol += uSunColor * silverLining * 0.45;

      skyCol = mix(skyCol, cloudCol, clamp(density * 0.92, 0.0, 0.94));
    }
  }

  // 下半球（提供充足的深海天光漫反射基底，杜绝海面波谷与船底陷入死黑）
  if (dir.y < 0.0) {
    vec3 upwardBounce = mix(uHorizonColor * 0.62, uMidSkyColor * 0.38, smoothstep(0.0, -0.45, dir.y));
    skyCol = upwardBounce;
  }

  gl_FragColor = vec4(skyCol, 1.0);
}
`;

export function computeSunState(skyParams) {
  const elevRad = ((skyParams.sunElevation ?? 19.5) * Math.PI) / 180.0;
  const azimRad = ((skyParams.sunAzimuth ?? 196.0) * Math.PI) / 180.0;

  const cosE = Math.cos(elevRad);
  const sinE = Math.sin(elevRad);
  const sunDir = new THREE.Vector3(
    cosE * Math.sin(azimRad),
    Math.max(0.01, sinE),
    cosE * Math.cos(azimRad)
  ).normalize();

  const elevFactor = Math.max(0, Math.min(1, (skyParams.sunElevation - 2.0) / 18.0));
  const stormFactor = Math.max(0, Math.min(1, ((skyParams.cloudCover ?? 0.3) - 0.5) / 0.45));

  // 太阳光色：明亮暖白金
  const lowSun = new THREE.Color('#ffa24c');
  const highSun = new THREE.Color('#fff5db');
  const overcastSun = new THREE.Color('#9cb0c6');
  const sunColor = lowSun.clone().lerp(highSun, Math.pow(elevFactor, 0.6)).lerp(overcastSun, stormFactor * 0.72);

  // 天顶钴蓝（提亮线性空间数值，对应 sRGB #134b80，杜绝天顶变成夜晚黑蓝！）
  const lowZenith = new THREE.Color('#123a63');
  const highZenith = new THREE.Color('#15528c');
  const stormZenith = new THREE.Color('#223244');
  const zenithColor = lowZenith.clone().lerp(highZenith, elevFactor).lerp(stormZenith, stormFactor * 0.82);

  // 中空晴蓝（对应 sRGB #3b82ba）
  const lowMid = new THREE.Color('#2d6494');
  const highMid = new THREE.Color('#3b82ba');
  const stormMid = new THREE.Color('#3b5066');
  const midSkyColor = lowMid.clone().lerp(highMid, elevFactor).lerp(stormMid, stormFactor * 0.82);

  // 地平线明亮天青色（对应 sRGB #b5e4f7）
  const lowHorizon = new THREE.Color('#e8b284');
  const highHorizon = new THREE.Color('#b5e4f7');
  const stormHorizon = new THREE.Color('#566c80');
  const horizonColor = lowHorizon.clone().lerp(highHorizon, Math.pow(elevFactor, 0.65)).lerp(stormHorizon, stormFactor * 0.82);

  return {
    sunDir,
    sunColor,
    zenithColor,
    midSkyColor,
    horizonColor,
    elevFactor,
    stormFactor
  };
}

export class SkySystem {
  constructor(renderer, { cubeSize = 192 } = {}) {
    this.renderer = renderer;
    this.cubeSize = cubeSize;

    const geo = new THREE.SphereGeometry(16000, 36, 20);
    this.material = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(-0.25, 0.33, -0.90).normalize() },
        uZenithColor: { value: new THREE.Color('#15528c') },
        uMidSkyColor: { value: new THREE.Color('#3b82ba') },
        uHorizonColor: { value: new THREE.Color('#b5e4f7') },
        uSunColor: { value: new THREE.Color('#fff5db') },
        uCloudCover: { value: 0.34 },
        uCloudDensity: { value: 0.66 },
        uHaze: { value: 0.18 },
        uTime: { value: 0.0 },
        uIsReflection: { value: 0 }
      }
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'sky-dome';
    this.mesh.frustumCulled = false;

    this.envScene = new THREE.Scene();
    this.envMesh = new THREE.Mesh(geo, this.material);
    this.envScene.add(this.envMesh);

    this.cubeTarget = new THREE.WebGLCubeRenderTarget(cubeSize, {
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter
    });
    this.cubeCamera = new THREE.CubeCamera(1, 20000, this.cubeTarget);

    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileCubemapShader();
    this.pmremTarget = null;

    this.lastBakeTime = -999;
    this.lastSignature = '';
  }

  update(skyParams, time, scene) {
    const sunState = computeSunState(skyParams);
    const u = this.material.uniforms;
    u.uSunDir.value.copy(sunState.sunDir);
    u.uZenithColor.value.copy(sunState.zenithColor);
    u.uMidSkyColor.value.copy(sunState.midSkyColor);
    u.uHorizonColor.value.copy(sunState.horizonColor);
    u.uSunColor.value.copy(sunState.sunColor);
    u.uCloudCover.value = skyParams.cloudCover ?? 0.34;
    u.uCloudDensity.value = skyParams.cloudDensity ?? 0.66;
    u.uHaze.value = skyParams.haze ?? 0.18;
    u.uTime.value = time;

    const sig = [
      skyParams.sunElevation?.toFixed(1),
      skyParams.sunAzimuth?.toFixed(1),
      skyParams.cloudCover?.toFixed(2),
      skyParams.cloudDensity?.toFixed(2),
      skyParams.haze?.toFixed(2)
    ].join('|');

    const paramChanged = sig !== this.lastSignature;
    if (paramChanged || (time - this.lastBakeTime) > 0.35) {
      this.lastSignature = sig;
      this.lastBakeTime = time;

      const prevToneMapping = this.renderer.toneMapping;
      this.renderer.toneMapping = THREE.NoToneMapping;
      u.uIsReflection.value = 1;
      this.cubeCamera.update(this.renderer, this.envScene);
      u.uIsReflection.value = 0;
      this.renderer.toneMapping = prevToneMapping;

      if (scene && (paramChanged || !this.pmremTarget)) {
        if (this.pmremTarget) this.pmremTarget.dispose();
        this.pmremTarget = this.pmremGenerator.fromCubemap(this.cubeTarget.texture);
        scene.environment = this.pmremTarget.texture;
      }
    }

    return sunState;
  }
}
