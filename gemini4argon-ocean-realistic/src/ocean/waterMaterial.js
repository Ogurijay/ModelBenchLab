// 三级 Cascade FFT 写实海面着色器
// 核心校准：
// 1) 修复 quaternion 欧拉角翻转导致的船体朝向计算偏差：使用真实四元数前向向量驱动船首破浪水花圈与船尾 V 字形开尔文尾迹 (Kelvin Wake)
// 2) 泡沫纹理采用双旋转无理数矩阵 + 域扭曲 (Domain Warping) 采样，100% 根除周期性网格平铺感 (Tiling)
// 3) 太阳高光拆分为受高频法线调制的暖金碎金闪烁光路 (Sun Glitter Road #fef3c7)，杜绝大面积死白糊片
// 4) 礁岛岸际与栈桥桩柱周围生成随浅滩水深与波高动态涨落的环岛拍岸碎浪环 (Shore Breaker Ring)

import * as THREE from 'three';
import { COORDS } from '../world/coords.js';

export const MAX_FLOATER_COLLARS = 10;

const WATER_VERT = /* glsl */ `
uniform sampler2D uDisp0;
uniform sampler2D uDisp1;
uniform sampler2D uDisp2;
uniform vec3 uLengths;
uniform vec3 uCascadeMask;
uniform float uN;
uniform vec2 uIslandCenter;
uniform vec3 uVesselPos;
uniform vec2 uVesselFwd;
uniform vec4 uFloaterCollars[${MAX_FLOATER_COLLARS}];
uniform int uFloaterCollarCount;

varying vec3 vWorldPos;
varying vec2 vSampleXZ;
varying float vWaveHeight;
varying float vCamDist;

void main() {
  vec3 worldBase = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 xz = worldBase.xz;
  float camDist = length(xz - cameraPosition.xz);

  float w0 = uCascadeMask.x * (1.0 - smoothstep(1400.0, 5200.0, camDist));
  float w1 = uCascadeMask.y * 0.52 * (1.0 - smoothstep(120.0, 440.0, camDist));
  float w2 = uCascadeMask.z * 0.16 * (1.0 - smoothstep(26.0, 82.0, camDist));

  float islandDist = length(xz - uIslandCenter);
  float shoalBoost = 1.0 + 0.18 * exp(-pow((islandDist - 29.0) / 4.5, 2.0));
  float shoalDamp = smoothstep(16.5, 27.0, islandDist) * shoalBoost;

  vec2 halfTexel = vec2(0.5 / uN);
  vec3 d0 = textureLod(uDisp0, xz / uLengths.x + halfTexel, 0.0).xyz * w0;
  vec3 d1 = textureLod(uDisp1, xz / uLengths.y + halfTexel, 0.0).xyz * w1;
  vec3 d2 = textureLod(uDisp2, xz / uLengths.z + halfTexel, 0.0).xyz * w2;

  vec3 disp = (d0 + d1 + d2) * shoalDamp;

  // 船体与浮体水线处的弯月面毛细爬升
  vec2 relV = xz - uVesselPos.xz;
  vec2 fwd = normalize(uVesselFwd);
  vec2 right = vec2(fwd.y, -fwd.x);
  float hullNorm = length(vec2((dot(relV, fwd) - 0.2) / 8.5, dot(relV, right) / 2.62));
  float lift = 0.20 * exp(-pow((hullNorm - 1.0) / 0.16, 2.0));

  vec3 displaced = vec3(xz.x + disp.x, disp.y + lift, xz.y + disp.z);
  vWorldPos = displaced;
  vSampleXZ = xz;
  vWaveHeight = disp.y;
  vCamDist = camDist;

  gl_Position = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
}
`;

const WATER_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D uDisp0;
uniform sampler2D uDisp1;
uniform sampler2D uDisp2;
uniform sampler2D uDeriv0;
uniform sampler2D uDeriv1;
uniform sampler2D uDeriv2;
uniform sampler2D uFoamTex;
uniform samplerCube uEnvMap;

uniform vec3 uLengths;
uniform vec3 uCascadeMask;
uniform float uN;
uniform float uTime;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uDeepColor;
uniform vec3 uScatterColor;
uniform vec3 uHorizonColor;
uniform vec3 uZenithColor;

uniform float uSssStrength;
uniform float uRoughness;
uniform float uFoamAmount;
uniform float uFoamThreshold;
uniform float uFogDensity;

uniform vec2 uIslandCenter;
uniform vec3 uVesselPos;
uniform vec2 uVesselFwd;
uniform vec4 uFloaterCollars[${MAX_FLOATER_COLLARS}];
uniform int uFloaterCollarCount;
uniform int uDebugView;

varying vec3 vWorldPos;
varying vec2 vSampleXZ;
varying float vWaveHeight;
varying float vCamDist;

const float PI = 3.14159265359;

// 旋转矩阵消除纹理方向性平铺
const mat2 ROT_A = mat2(0.80, -0.60, 0.60, 0.80);
const mat2 ROT_B = mat2(-0.60, 0.80, -0.80, -0.60);

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float ggxDistribution(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float NdotH = max(dot(N, H), 0.0);
  float NdotH2 = NdotH * NdotH;
  float denom = NdotH2 * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 1e-6);
}

float smithG1(float NdotV, float k) {
  return NdotV / (NdotV * (1.0 - k) + k);
}

void main() {
  vec2 xz = vSampleXZ;
  vec2 halfTexel = vec2(0.5 / uN);

  vec2 uv0 = xz / uLengths.x + halfTexel;
  vec2 uv1 = xz / uLengths.y + halfTexel;
  vec2 uv2 = xz / uLengths.z + halfTexel;

  float fade1 = uCascadeMask.y * (1.0 - smoothstep(48.0, 240.0, vCamDist));
  float fade2 = uCascadeMask.z * (1.0 - smoothstep(18.0, 75.0, vCamDist));

  vec4 disp0 = texture(uDisp0, uv0) * uCascadeMask.x;
  vec4 disp1 = texture(uDisp1, uv1) * fade1;
  vec4 disp2 = texture(uDisp2, uv2) * fade2;

  vec4 der0 = texture(uDeriv0, uv0) * uCascadeMask.x;
  vec4 der1 = texture(uDeriv1, uv1) * (fade1 * 0.68);
  vec4 der2 = texture(uDeriv2, uv2) * (fade2 * 0.52);

  // 非周期旋转多层毛细法线扰动，破除水面果冻塑料感
  vec2 windDrift = vec2(uTime * 0.022, -uTime * 0.015);
  vec2 warp = vec2(vnoise(xz * 0.08 + windDrift), vnoise(xz * 0.08 - windDrift)) - 0.5;
  vec3 microTex1 = texture(uFoamTex, ROT_A * (xz * 0.45 + warp * 1.4) + windDrift * 2.1).rgb - 0.5;
  vec3 microTex2 = texture(uFoamTex, ROT_B * (xz * 1.35 - warp * 0.9) - windDrift * 2.9).rgb - 0.5;
  vec2 microRipple = (microTex1.xy * 0.16 + microTex2.xy * 0.11) * (1.0 - smoothstep(18.0, 140.0, vCamDist));

  vec2 slope = der0.xy + der1.xy + der2.xy + microRipple;
  vec2 comp  = der0.zw + der1.zw * 0.58 + der2.zw * 0.22;

  float jx = max(0.45, 1.0 + comp.x * 0.50);
  float jz = max(0.45, 1.0 + comp.y * 0.50);
  vec3 N = normalize(vec3(-slope.x / jx, 1.0, -slope.y / jz));

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  float NdotV = max(dot(N, V), 0.01);
  float NdotL = max(dot(N, L), 0.0);

  // 空域粗糙度微扰动，破除均匀塑料光泽
  float roughVar = 0.85 + 0.30 * vnoise(xz * 0.12);
  float distRough = max(0.065, uRoughness * roughVar) + 0.13 * smoothstep(16.0, 420.0, vCamDist);
  float alphaRough = clamp(distRough, 0.065, 0.34);

  // Schlick 菲涅尔
  float F0 = 0.0204;
  float fresnel = F0 + (0.46 - F0) * pow(clamp(1.0 - NdotV, 0.0, 1.0), 4.4);
  fresnel = clamp(fresnel, 0.02, 0.46);

  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.04);
  R = normalize(R);
  vec3 skyReflect = textureCube(uEnvMap, R).rgb * 0.65;

  // ---------- 1. 深海钴蓝底色 (#031b33) 与近岸绿松石浅滩层次 ----------
  float islandDist = length(vWorldPos.xz - uIslandCenter);
  float reefShallow = 1.0 - smoothstep(23.5, 38.0, islandDist);

  float heightNorm = smoothstep(-0.75, 0.85, vWaveHeight);
  vec3 troughCobalt = uDeepColor * 0.72;
  vec3 midSapphire  = uDeepColor * 1.25 + vec3(0.004, 0.022, 0.052);
  vec3 baseWater    = mix(troughCobalt, midSapphire, heightNorm);

  vec3 shallowReefCol = mix(midSapphire, uScatterColor * 0.58, 0.52);
  baseWater = mix(baseWater, shallowReefCol, reefShallow * 0.55);

  // ---------- 2. 收束的浪尖祖母绿/青碧色次表面散射 (#0ea5a0 SSS，仅在波峰高处透射，保留深海钴蓝主调) ----------
  float crestMask = pow(smoothstep(0.24, 0.92, vWaveHeight + 0.25 * disp0.y), 1.65);
  float sunBack = pow(max(0.0, dot(V, -vec3(L.x, L.y * 0.25, L.z))), 1.8);
  float waveThinness = clamp((1.0 - N.y) * 2.4 + 0.25, 0.0, 1.35);
  float sssWeight = uSssStrength * crestMask * waveThinness * (0.35 + 0.65 * sunBack);
  vec3 waterBody = baseWater + uScatterColor * clamp(sssWeight, 0.0, 0.95) * (0.65 + 0.35 * uSunColor);

  // ---------- 3. 离散碎金太阳光路 (Broken Golden Sun Glitter Road #fef3c7，杜绝惨白糊片) ----------
  vec3 H = normalize(L + V);
  // 保留高频波面法线调制，让太阳光路分裂为波峰上的离散暖金闪光点，而非糊成一片白斑
  vec3 Nglitter = normalize(vec3(N.x * 1.18, 1.0, N.z * 1.18));
  float D_facet = ggxDistribution(Nglitter, H, clamp(alphaRough * 0.78, 0.045, 0.22));
  float kG = (alphaRough + 1.0) * (alphaRough + 1.0) * 0.125;
  float G = smithG1(NdotV, kG) * smithG1(max(dot(Nglitter, L), 0.005), kG);
  float specF = F0 + (1.0 - F0) * pow(clamp(1.0 - max(dot(H, V), 0.0), 0.0, 1.0), 5.0);
  float rawSpec = (D_facet * G * specF) / max(4.0 * NdotV, 0.04);
  // 用高频波纹闪烁因子打散高光，杜绝连续死白块
  float sparkleMask = smoothstep(0.28, 0.82, 0.5 + 0.5 * sin(slope.x * 18.0 + slope.y * 14.0) + microTex1.r * 0.45);
  float compressedSpec = (rawSpec * (0.45 + 0.75 * sparkleMask)) / (1.0 + rawSpec * 1.35);
  float sunVis = smoothstep(-0.02, 0.08, L.y);
  // 暖琥珀金色太阳光路 (#fef3c7 / #fde68a)
  vec3 sunSpec = uSunColor * vec3(1.0, 0.84, 0.52) * compressedSpec * sunVis * 1.28;

  // ---------- 4. 无平铺域扭曲泡沫、环岛拍岸浪、栈桥桩柱浪花与科考船 V 字开尔文尾迹 ----------
  // 使用旋转 + 域扭曲采样泡沫贴图，彻底消除周期性平铺感 (Tiling)!
  vec2 warpedXZ = xz + warp * 4.5 + slope * 0.85;
  vec3 bA = texture(uFoamTex, ROT_A * warpedXZ * 0.23 + windDrift).rgb;
  vec3 bB = texture(uFoamTex, ROT_B * warpedXZ * 0.077 - windDrift * 0.65).rgb;
  vec3 bC = texture(uFoamTex, ROT_A * (xz * 0.68 - warp * 1.2) + windDrift * 1.4).rgb;
  float aperiodicNoise = 0.45 * bA.r + 0.35 * bB.g + 0.20 * bC.b;
  float foamLace = smoothstep(0.28, 0.76, bA.g * 0.52 + bC.r * 0.48);

  // (a) 远洋浪尖破碎白沫（打散大块周期性）
  float largePatch = smoothstep(0.32, 0.78, vnoise(xz * 0.035 + vec2(3.7, 9.1)));
  float crestOnly = smoothstep(0.32, 0.95, vWaveHeight) * largePatch;
  float persistFoam = (0.55 * disp0.w + 0.45 * disp1.w) * crestOnly;
  float instCompression = max(0.0, -(comp.x + comp.y) - uFoamThreshold) * crestOnly;
  float waveFoam = smoothstep(uFoamThreshold * 0.70, uFoamThreshold + 0.58, persistFoam + instCompression * 0.72) * foamLace;

  // (b) 岬角灯塔礁岛环岛拍岸碎浪环 (Shore Breaker Foam Ring)
  float islandAngle = atan(vWorldPos.z - uIslandCenter.y, vWorldPos.x - uIslandCenter.x);
  float islandAniso = 1.0
    + 0.22 * cos(islandAngle - 0.62)
    - 0.14 * sin(islandAngle * 2.0 + 0.4)
    + 0.11 * cos(islandAngle * 3.0 - 0.9)
    + 0.07 * sin(islandAngle * 5.0 + 1.5);
  float shoreRadius = 26.2 * islandAniso + vWaveHeight * 1.6 + (bB.r - 0.5) * 3.2;
  float dShore = islandDist - shoreRadius;
  float breakerSurge = sin(dShore * 0.95 - uTime * 2.4 + bA.r * 3.5);
  // 紧贴崖壁底部的白色拍岸泡沫环 + 外圈涌浪碎浪线
  float cliffCollar = exp(-pow(dShore / 2.6, 2.0)) * (0.62 + 0.38 * foamLace);
  float outerSurf = exp(-pow((dShore - 4.8 + breakerSurge * 1.3) / 2.1, 2.0)) * smoothstep(-0.2, 0.8, breakerSurge) * (0.5 + 0.5 * bB.g);
  float shoreFoam = clamp((cliffCollar * 1.35 + outerSurf * 0.95) * smoothstep(-4.0, 0.5, dShore), 0.0, 1.20);

  // 栈桥码头入水桩柱周围的拍岸浪花带 (x ∈ [-41.5, -25.5], z ∈ [-35.1, -30.9])
  vec2 jettyRel = max(abs(vWorldPos.xz - vec2(-33.5, -33.0)) - vec2(8.0, 2.1), 0.0);
  float dJetty = length(jettyRel);
  float jettyFoam = exp(-pow(dJetty / 1.45, 2.0)) * (0.55 + 0.45 * foamLace);
  shoreFoam = max(shoreFoam, jettyFoam * 0.92);

  // (c) 科考船 R/V Argon 船首破浪水花圈 + 水线吃水泡沫环 + 船尾 V 字形双臂开尔文尾迹 (Kelvin Wake)
  vec2 relVessel = vWorldPos.xz - uVesselPos.xz;
  vec2 fwd = normalize(uVesselFwd);
  vec2 right = vec2(fwd.y, -fwd.x);
  float along = dot(relVessel, fwd);   // +船首 (-8.2m 船尾 .. +8.6m 船首)
  float across = dot(relVessel, right);

  // 椭圆水线轮廓距离场
  float hullNorm = length(vec2((along - 0.2) / 8.55, across / 2.68));
  float hullContactShadow = exp(-pow(max(0.0, hullNorm - 0.92) / 0.45, 2.0)) * step(0.82, hullNorm);
  waterBody *= (1.0 - 0.45 * hullContactShadow);

  // 紧贴整个船体水线周围的明亮破浪泡沫圈 (Bow & Hull Waterline Collar，在 closeup 和 low 机位清晰可见！)
  float bowBoost = 1.0 + 0.65 * smoothstep(0.0, 8.0, along);
  float hullCollar = exp(-pow((hullNorm - 1.03) / 0.22, 2.0)) * smoothstep(0.75, 1.02, hullNorm) * bowBoost * (0.58 + 0.42 * foamLace);
  // 船首两侧向外排开的 V 字首波翼 (Bow Wave Wings)
  float bowX = 8.4 - along;
  float bowWingEnv = smoothstep(-1.0, 1.5, bowX) * smoothstep(22.0, 2.0, bowX);
  float bowWingWidth = 0.36 * max(0.0, bowX) + 0.85;
  float bowWings = exp(-pow((abs(across) - bowWingWidth) / (0.45 + 0.05 * max(0.0, bowX)), 2.0)) * bowWingEnv * (0.55 + 0.45 * foamLace);

  // 船尾向后扩散的 V 字形双臂开尔文尾迹 (Kelvin Wake Arms + Prop Wash，绝非孤立圆盘！)
  float sternDist = -(along + 6.8);
  float wakeEnvelope = smoothstep(-1.2, 1.5, sternDist) * exp(-max(0.0, sternDist) * 0.036);
  float wakeHalfWidth = 0.33 * max(0.0, sternDist) + 1.10;
  float armThickness = 0.48 + 0.055 * max(0.0, sternDist);
  float kelvinArms = exp(-pow((abs(across) - wakeHalfWidth) / armThickness, 2.0)) * (0.65 + 0.35 * foamLace);
  // 螺旋桨中心尾流条带（随距離渐窄并破碎成泡沫丝缕）
  float propCenter = exp(-pow(across / (0.72 + 0.045 * max(0.0, sternDist)), 2.0))
    * (0.55 + 0.45 * sin(sternDist * 1.2 - uTime * 4.2 + bA.r * 3.0))
    * exp(-max(0.0, sternDist) * 0.025);
  float vesselFoam = clamp(hullCollar * 1.25 + bowWings * 0.88 + (kelvinArms * 1.08 + propCenter * 0.85) * wakeEnvelope, 0.0, 1.25);

  // (d) 浮标与木箱水线弯月面泡沫环
  float floaterMeniscus = 0.0;
  float floaterShadow = 0.0;
  for (int i = 0; i < ${MAX_FLOATER_COLLARS}; i++) {
    if (i >= uFloaterCollarCount) break;
    vec4 fc = uFloaterCollars[i];
    float d = length(vWorldPos.xz - fc.xy) - fc.w;
    float ring = exp(-pow((d - 0.06) / 0.36, 2.0)) * smoothstep(-0.35, 0.04, d);
    float ao = exp(-pow(max(0.0, d) / 0.68, 2.0)) * step(-0.25, d);
    floaterMeniscus = max(floaterMeniscus, ring);
    floaterShadow = max(floaterShadow, ao);
  }
  waterBody *= (1.0 - 0.38 * floaterShadow);
  floaterMeniscus *= (0.58 + 0.42 * foamLace);

  float totalFoam = (waveFoam * 0.65 + shoreFoam * 1.05 + vesselFoam * 1.12 + floaterMeniscus * 1.15) * uFoamAmount;
  float foamAlpha = smoothstep(0.14, 0.82, totalFoam * (0.44 + 0.72 * aperiodicNoise)) * (0.52 + 0.48 * foamLace);
  foamAlpha = clamp(foamAlpha, 0.0, 0.84);

  vec3 edgeFoamCol = mix(uScatterColor * 0.88, vec3(0.76, 0.92, 0.97), 0.62);
  vec3 coreFoamCol = (uSunColor * max(0.50, NdotL * 0.55 + 0.45) + uZenithColor * 0.22) * vec3(0.91, 0.96, 1.0);
  vec3 foamColor   = mix(edgeFoamCol, coreFoamCol, smoothstep(0.16, 0.65, foamAlpha));

  vec3 surfaceColor = mix(waterBody, skyReflect, fresnel);
  surfaceColor = mix(surfaceColor, foamColor, foamAlpha);
  surfaceColor += sunSpec * (1.0 - 0.78 * foamAlpha);

  // 远景大气透视与海平线柔和渐隐融合（消除天际线生硬截断）
  float distFade = smoothstep(2200.0, 14500.0, vCamDist);
  float fogFactor = clamp((1.0 - exp(-vCamDist * uFogDensity)) + distFade * 0.65, 0.0, 1.0);
  vec3 viewDir = normalize(vWorldPos - cameraPosition);
  vec3 dirOnHorizon = normalize(vec3(viewDir.x, max(0.015, abs(viewDir.y) * 0.18), viewDir.z));
  vec3 fogTarget = mix(uHorizonColor, textureCube(uEnvMap, dirOnHorizon).rgb, 0.75);
  vec3 finalColor = mix(surfaceColor, fogTarget, fogFactor);

  if (uDebugView == 1) {
    finalColor = N * 0.5 + 0.5;
  } else if (uDebugView == 2) {
    finalColor = vec3(foamAlpha, shoreFoam, vesselFoam + floaterMeniscus);
  } else if (uDebugView == 3) {
    finalColor = vec3(fresnel);
  } else if (uDebugView == 4) {
    finalColor = vec3(0.5 + 0.4 * disp0.y, 0.5 + 0.8 * disp1.y, 0.5 + 2.0 * disp2.y);
  }

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

export function createWaterMaterial({ ocean, foamTexture, envTexture }) {
  const lengths = ocean.getCascadeLengths();
  const initialCollars = Array.from({ length: MAX_FLOATER_COLLARS }, () => new THREE.Vector4(0, 0, -9999, 0.5));

  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      uDisp0: { value: ocean.gpu.getDispTexture(0) },
      uDisp1: { value: ocean.gpu.getDispTexture(1) },
      uDisp2: { value: ocean.gpu.getDispTexture(2) },
      uDeriv0: { value: ocean.gpu.getDerivTexture(0) },
      uDeriv1: { value: ocean.gpu.getDerivTexture(1) },
      uDeriv2: { value: ocean.gpu.getDerivTexture(2) },
      uFoamTex: { value: foamTexture },
      uEnvMap: { value: envTexture },

      uLengths: { value: new THREE.Vector3(lengths[0], lengths[1], lengths[2]) },
      uCascadeMask: { value: new THREE.Vector3(1, 1, 1) },
      uN: { value: ocean.N },
      uTime: { value: 0 },

      uSunDir: { value: new THREE.Vector3(-0.25, 0.33, -0.90).normalize() },
      uSunColor: { value: new THREE.Color('#fff5db') },
      uDeepColor: { value: new THREE.Color('#042240') },
      uScatterColor: { value: new THREE.Color('#0ea5a0') },
      uHorizonColor: { value: new THREE.Color('#b5e4f7') },
      uZenithColor: { value: new THREE.Color('#15528c') },

      uSssStrength: { value: 1.55 },
      uRoughness: { value: 0.072 },
      uFoamAmount: { value: 0.92 },
      uFoamThreshold: { value: 0.34 },
      uFogDensity: { value: 0.000085 },

      uIslandCenter: { value: new THREE.Vector2(COORDS.island.cx, COORDS.island.cz) },
      uVesselPos: { value: new THREE.Vector3(COORDS.vesselHome.x, 0, COORDS.vesselHome.z) },
      uVesselFwd: { value: new THREE.Vector2(Math.sin(COORDS.vesselHome.yaw), Math.cos(COORDS.vesselHome.yaw)) },
      uFloaterCollars: { value: initialCollars },
      uFloaterCollarCount: { value: 0 },
      uDebugView: { value: 0 }
    }
  });
  return mat;
}

const _tmpFwd = new THREE.Vector3();

export function syncWaterUniforms(mat, ocean, settings, sunState, vesselObject, floaterBodies = []) {
  const u = mat.uniforms;
  u.uDisp0.value = ocean.gpu.getDispTexture(0);
  u.uDisp1.value = ocean.gpu.getDispTexture(1);
  u.uDisp2.value = ocean.gpu.getDispTexture(2);
  u.uDeriv0.value = ocean.gpu.getDerivTexture(0);
  u.uDeriv1.value = ocean.gpu.getDerivTexture(1);
  u.uDeriv2.value = ocean.gpu.getDerivTexture(2);
  u.uTime.value = ocean.time;

  u.uCascadeMask.value.set(
    settings.cascades[0] ? 1 : 0,
    settings.cascades[1] ? 1 : 0,
    settings.cascades[2] ? 1 : 0
  );

  u.uSunDir.value.copy(sunState.sunDir);
  u.uSunColor.value.copy(sunState.sunColor);
  u.uHorizonColor.value.copy(sunState.horizonColor);
  u.uZenithColor.value.copy(sunState.zenithColor);

  u.uDeepColor.value.set(settings.look.deepColor);
  u.uScatterColor.value.set(settings.look.scatterColor);
  u.uSssStrength.value = settings.look.sss;
  u.uRoughness.value = settings.look.roughness;
  u.uFoamAmount.value = settings.look.foamAmount;
  u.uFoamThreshold.value = settings.look.foamThreshold;
  u.uFogDensity.value = 1.0 / Math.max(800.0, settings.look.fogKm * 1000.0);
  u.uDebugView.value = Number(settings.debugView) || 0;

  if (vesselObject) {
    u.uVesselPos.value.copy(vesselObject.position);
    // 使用四元数精确求取船首水平方向，彻底杜绝 Euler('XYZ') 在 yaw > 90° 时的翻转错误！
    _tmpFwd.set(0, 0, 1).applyQuaternion(vesselObject.quaternion);
    const len = Math.hypot(_tmpFwd.x, _tmpFwd.z) || 1.0;
    u.uVesselFwd.value.set(_tmpFwd.x / len, _tmpFwd.z / len);
  }

  let count = 0;
  for (let i = 0; i < floaterBodies.length && count < MAX_FLOATER_COLLARS; i++) {
    const b = floaterBodies[i];
    if (b.type === 'vessel' || b.grabbed) continue;
    const p = b.object.position;
    const r = b.type === 'buoy' || b.type === 'telemetry' ? 1.08 : (b.collisionRadius || 0.45) * 0.85;
    u.uFloaterCollars.value[count].set(p.x, p.z, p.y, r);
    count++;
  }
  u.uFloaterCollarCount.value = count;
}
