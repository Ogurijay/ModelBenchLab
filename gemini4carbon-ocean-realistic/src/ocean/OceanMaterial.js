import * as THREE from 'three';
import { WAVE_COUNT } from './WaveSpectrum.js';
import { SEABED_GLSL } from '../config/presets.js';
import { ATMOSPHERE_COMMON_GLSL } from '../world/SkyAtmosphere.js';

const OCEAN_VERT = /* glsl */ `
attribute float aGridSpacing;

uniform float uTime;
uniform vec4 uWaveDirK[${WAVE_COUNT}];     // dx, dz, k, omega
uniform vec4 uWaveAmpPhase[${WAVE_COUNT}]; // amp, latAmp, phase0, wavelength

uniform sampler2D uWakeSimTex;
uniform vec2 uSimCenter;
uniform float uSimSize;

varying vec3 vWorldPos;
varying vec2 vRestXZ;
varying float vSeabedY;
varying float vCoastalDamp;
varying float vGridSpacing;
varying float vCrestHeight;

${SEABED_GLSL}

void main() {
  vec4 worldRest = modelMatrix * vec4(position, 1.0);
  vec2 p0 = worldRest.xz;

  float seabedY = getSeabedHeight(p0);
  float coastalDamp = getCoastalWaveDamping(seabedY);

  vec3 disp = vec3(0.0);

  for (int i = 0; i < ${WAVE_COUNT}; i++) {
    vec4 dk = uWaveDirK[i];
    vec4 ap = uWaveAmpPhase[i];
    float wl = ap.w;

    // Nyquist 几何抗锯齿：网格间距超过波长 1/3 时平滑将几何起伏移交片元法线表达
    float geomW = 1.0 - smoothstep(wl * 0.16, wl * 0.44, aGridSpacing);
    float a = ap.x * coastalDamp * geomW;
    if (a < 1e-4) continue;

    float l = ap.y * coastalDamp * geomW;
    float phi = dk.z * dot(dk.xy, p0) - dk.w * uTime + ap.z;
    float s = sin(phi);
    float c = cos(phi);

    disp.x -= dk.x * l * s;
    disp.y += a * c;
    disp.z -= dk.y * l * s;
  }

  // 叠加 GPU 180m 滑动窗口交互涟漪与科考船 Kelvin 尾迹几何起伏
  vec2 simUv = (p0 + disp.xz - uSimCenter) / uSimSize + 0.5;
  if (simUv.x > 0.01 && simUv.x < 0.99 && simUv.y > 0.01 && simUv.y < 0.99) {
    float wakeGeomW = 1.0 - smoothstep(0.6, 2.4, aGridSpacing);
    if (wakeGeomW > 0.01) {
      float wakeH = texture2D(uWakeSimTex, simUv).r;
      disp.y += wakeH * 0.48 * coastalDamp * wakeGeomW;
    }
  }

  vec3 finalWorld = vec3(p0.x + disp.x, disp.y, p0.y + disp.z);

  vWorldPos = finalWorld;
  vRestXZ = p0;
  vSeabedY = seabedY;
  vCoastalDamp = coastalDamp;
  vGridSpacing = aGridSpacing;
  vCrestHeight = disp.y;

  gl_Position = projectionMatrix * viewMatrix * vec4(finalWorld, 1.0);
}
`;

const OCEAN_FRAG = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec2 uWindVec;
uniform float uWindSpeed;

uniform vec4 uWaveDirK[${WAVE_COUNT}];
uniform vec4 uWaveAmpPhase[${WAVE_COUNT}];

uniform float uSignificantWaveHeight;
uniform float uCapillaryStrength;
uniform float uSssIntensity;
uniform float uFoamIntensity;
uniform float uBiolumIntensity;
uniform float uCloudCover;
uniform float uFogDensity;
uniform float uStormDarkness;
uniform float uLightningFlash;
uniform vec3 uLightningPos;

// 灯塔旋转聚光束海面高光参数
uniform vec3 uLighthousePos;
uniform vec3 uLighthouseBeamDir;
uniform float uLighthousePower;

uniform sampler2D uFoamMap;
uniform sampler2D uDetailNormalMap;
uniform sampler2D uCausticsMap;
uniform sampler2D uWakeSimTex;
uniform vec2 uSimCenter;
uniform float uSimSize;
uniform float uSimTexelUv;

varying vec3 vWorldPos;
varying vec2 vRestXZ;
varying float vSeabedY;
varying float vCoastalDamp;
varying float vGridSpacing;
varying float vCrestHeight;

${SEABED_GLSL}
${ATMOSPHERE_COMMON_GLSL}

// GGX 微表面法线分布函数 D_GGX
float D_GGX(float NoH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / max(3.14159265 * denom * denom, 1e-6);
}

void main() {
  vec3 toCam = uCameraPos - vWorldPos;
  float viewDist = length(toCam);
  vec3 V = toCam / max(viewDist, 1e-5);

  // 1. 逐像素解析求解 26 分量波浪导数与雅可比行列式 + LEADR 亚像素斜率方差转粗糙度
  float pixelSpan = viewDist * 0.00165;
  float jxx = 1.0;
  float jzz = 1.0;
  float jxz = 0.0;
  float dydx = 0.0;
  float dydz = 0.0;
  float subpixelSlopeVar = 0.0;

  for (int i = 0; i < ${WAVE_COUNT}; i++) {
    vec4 dk = uWaveDirK[i];
    vec4 ap = uWaveAmpPhase[i];
    float wl = ap.w;

    float a = ap.x * vCoastalDamp;
    if (a < 1e-4) continue;
    float l = ap.y * vCoastalDamp;

    float pixW = 1.0 - smoothstep(wl * 0.20, wl * 0.68, pixelSpan);
    float ka = dk.z * a;

    // 被距离滤波滤除的短波斜率能量守恒地转化为 GGX 粗糙度方差，消除远海摩尔闪点
    float filteredSlope = (1.0 - pixW) * ka;
    subpixelSlopeVar += 0.5 * filteredSlope * filteredSlope;

    if (pixW > 0.005) {
      float phi = dk.z * dot(dk.xy, vRestXZ) - dk.w * uTime + ap.z;
      float c = cos(phi);
      float s = sin(phi);

      float klc = dk.z * l * c * pixW;
      jxx -= klc * dk.x * dk.x;
      jzz -= klc * dk.y * dk.y;
      jxz -= klc * dk.x * dk.y;

      float kas = ka * s * pixW;
      dydx -= kas * dk.x;
      dydz -= kas * dk.y;
    }
  }

  float jacobian = jxx * jzz - jxz * jxz;
  vec3 macroN = normalize(vec3(
    dydz * jxz - jzz * dydx,
    max(jacobian, 0.06),
    jxz * dydx - dydz * jxx
  ));

  // 2. 采样 GPU 滑动窗口尾迹、涟漪、持久泡沫与夜光藻激发场
  vec2 simUv = (vWorldPos.xz - uSimCenter) / uSimSize + 0.5;
  float wakeFoam = 0.0;
  float wakeBiolum = 0.0;
  vec2 wakeSlope = vec2(0.0);

  if (simUv.x > 0.01 && simUv.x < 0.99 && simUv.y > 0.01 && simUv.y < 0.99) {
    vec2 edge = min(simUv, 1.0 - simUv);
    float simMask = smoothstep(0.01, 0.08, min(edge.x, edge.y));
    vec4 simCenterSample = texture2D(uWakeSimTex, simUv);
    float hL = texture2D(uWakeSimTex, simUv - vec2(uSimTexelUv, 0.0)).r;
    float hR = texture2D(uWakeSimTex, simUv + vec2(uSimTexelUv, 0.0)).r;
    float hD = texture2D(uWakeSimTex, simUv - vec2(0.0, uSimTexelUv)).r;
    float hU = texture2D(uWakeSimTex, simUv + vec2(0.0, uSimTexelUv)).r;

    float stepWorld = (uSimSize * uSimTexelUv) * 2.0;
    wakeSlope = vec2(hR - hL, hU - hD) / max(stepWorld, 0.1) * 0.72 * simMask * vCoastalDamp;
    wakeFoam = simCenterSample.b * simMask;
    wakeBiolum = simCenterSample.a * simMask;
  }

  // 3. 四尺度风向平流毛细波法线级联 (Capillary Cascade)
  float capFade = exp(-viewDist * 0.0042) * uCapillaryStrength;
  vec2 windDir = normalize(uWindVec + vec2(1e-4, 0.0));
  vec2 uvCap1 = vWorldPos.xz * 0.28 - windDir * uTime * 0.24;
  vec2 uvCap2 = vWorldPos.xz * 0.92 - windDir * uTime * 0.42 + vec2(0.37, 0.71);
  vec2 uvCap3 = vWorldPos.xz * 2.85 + vec2(-windDir.y, windDir.x) * uTime * 0.18;
  vec2 uvCap4 = vWorldPos.xz * 7.60 - windDir * uTime * 0.65;

  vec3 n1 = texture2D(uDetailNormalMap, uvCap1).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uDetailNormalMap, uvCap2).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(uDetailNormalMap, uvCap3).xyz * 2.0 - 1.0;
  vec3 n4 = texture2D(uDetailNormalMap, uvCap4).xyz * 2.0 - 1.0;

  float windCapScale = clamp(0.45 + uWindSpeed * 0.048, 0.4, 1.65);
  vec2 capSlope = (
    n1.xy * 0.46 +
    n2.xy * 0.36 +
    n3.xy * 0.24 * exp(-viewDist * 0.012) +
    n4.xy * 0.15 * exp(-viewDist * 0.032)
  ) * capFade * windCapScale;

  // 融合宏观波浪法线 + 尾迹涟漪斜率 + 毛细碎波斜率
  vec3 N = normalize(vec3(
    macroN.x - wakeSlope.x + capSlope.x,
    macroN.y,
    macroN.z - wakeSlope.y + capSlope.y
  ));

  float waterDepth = max(0.0, vWorldPos.y - vSeabedY);
  float sunH = uSunDir.y;
  float nightFactor = 1.0 - smoothstep(-0.10, 0.04, sunH);
  vec3 sunRad = computeSunRadiance(uSunDir, uStormDarkness);

  // ==================== 水下仰视分支：斯涅尔窗 (48.6°) 与全内反射 ====================
  if (!gl_FrontFacing) {
    vec3 N_uw = -N;
    float eta = 1.0 / 1.337; // 水 -> 空气折射率比，临界角 arcsin(1/1.337) = 48.4°
    vec3 refractedAir = refract(-V, N_uw, eta);
    float cosTheta = max(dot(N_uw, V), 0.0);

    // 真实水-气菲涅尔内反射系数（趋近 48.4° 临界角急剧升至 1.0 全内反射）
    float sin2ThetaT = (1.337 * 1.337) * (1.0 - cosTheta * cosTheta);
    float tirFactor = smoothstep(0.86, 1.0, sin2ThetaT);
    float fInternal = mix(0.02 + 0.98 * pow(1.0 - cosTheta, 5.0), 1.0, tirFactor);

    vec3 skyThroughWindow = vec3(0.0);
    if (length(refractedAir) > 0.001) {
      vec3 airRay = normalize(vec3(refractedAir.x, max(refractedAir.y, 0.004), refractedAir.z));
      skyThroughWindow = evaluateSkyWithClouds(
        airRay, uSunDir, uMoonDir, uTime, uWindVec,
        uCloudCover, uFogDensity, uStormDarkness, uLightningFlash, uLightningPos, uCameraPos, true
      );
      // 斯涅尔窗边缘色散彩虹微边与太阳穿透强高光
      float sunAlign = pow(max(dot(airRay, uSunDir), 0.0), 140.0);
      skyThroughWindow += sunRad * sunAlign * 1.6;
    }

    // 全内反射区域呈现深邃平滑的深海翡翠蓝镜面反射（映出清晰斯涅尔圆形天窗边界）
    vec3 reflUw = reflect(-V, N_uw);
    float upGrad = clamp(reflUw.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 internalCol = mix(
      mix(vec3(0.005, 0.072, 0.145), vec3(0.018, 0.205, 0.305), upGrad),
      vec3(0.002, 0.018, 0.038),
      nightFactor
    ) * (1.0 - uStormDarkness * 0.55);

    // 斯涅尔窗临界角边缘微色散亮环
    float windowRim = exp(-pow((sin2ThetaT - 0.93) * 14.0, 2.0)) * 0.28 * (1.0 - nightFactor);
    vec3 uwSurfaceCol = mix(skyThroughWindow, internalCol, fInternal) + vec3(0.18, 0.72, 0.95) * windowRim;

    // 水下视线体积消光雾化
    vec3 uwFogCol = mix(vec3(0.008, 0.115, 0.195), vec3(0.002, 0.014, 0.030), nightFactor);
    float uwFog = 1.0 - exp(-viewDist * 0.018);
    gl_FragColor = vec4(mix(uwSurfaceCol, uwFogCol, uwFog), 1.0);
    return;
  }

  // ==================== 水上俯视主分支 ====================

  // 4. 海沫四源合成（破浪白头 + GPU 尾迹残余海沫 + 岸际拍岸浪 + 朗缪尔风成泡沫带）
  vec2 foamUvFine = vWorldPos.xz * 0.24 + N.xz * 0.16 - windDir * uTime * 0.08;
  vec2 foamUvCoarse = vWorldPos.xz * 0.068 - windDir * uTime * 0.04;
  vec4 foamTexFine = texture2D(uFoamMap, foamUvFine);
  vec4 foamTexCoarse = texture2D(uFoamMap, foamUvCoarse);

  float cellularLace = foamTexFine.r * 0.65 + foamTexCoarse.g * 0.52;
  float bubbleHoles = mix(0.38, 1.0, foamTexFine.r);

  // (a) 雅可比行列式破浪判据：浪尖挤压 J < threshold 时翻卷碎白浪
  float crestNorm = clamp(vCrestHeight / max(uSignificantWaveHeight * 0.55, 0.25), 0.0, 2.0);
  float breakRaw = smoothstep(0.66, 0.20, jacobian) * (0.45 + 0.55 * crestNorm);
  float whitecapFoam = smoothstep(0.24, 0.78, breakRaw * (0.55 + 0.65 * cellularLace)) * bubbleHoles;

  // (b) 岸际浅滩与暗礁涌浪破碎环 (Surf & Swash)
  float shoreZone = (1.0 - smoothstep(0.05, 4.2, waterDepth)) * step(0.001, waterDepth);
  float surfPulse = 0.5 + 0.5 * sin(waterDepth * 3.8 - uTime * 2.9 + foamTexCoarse.b * 3.2);
  float shoreFoam = shoreZone * smoothstep(0.22, 0.85, surfPulse * cellularLace * 1.45 + (1.0 - smoothstep(0.0, 0.85, waterDepth)) * 0.75);

  // (c) 强风朗缪尔环流风向泡沫条带 (Langmuir Windrows)
  vec2 windPerp = vec2(-windDir.y, windDir.x);
  float windrowCoord = dot(vWorldPos.xz, windPerp) * 0.18 + foamTexCoarse.b * 1.8;
  float windrowBand = pow(0.5 + 0.5 * sin(windrowCoord * 3.14159), 6.0);
  float langmuirFoam = smoothstep(11.0, 22.0, uWindSpeed) * windrowBand * foamTexCoarse.b * cellularLace * 0.55;

  // (d) 科考船尾迹与落水溅沫 (镂空细胞气泡丝网调制，杜绝实心白斑)
  float persistentWake = smoothstep(0.12, 0.78, wakeFoam * (0.35 + 1.05 * cellularLace)) * bubbleHoles * 0.88;

  float totalFoam = clamp(
    (whitecapFoam * 1.02 + shoreFoam * 1.10 + langmuirFoam) * uFoamIntensity + persistentWake,
    0.0,
    0.95
  );
  // 极贴岸碎浪线与岛屿干地过渡消隐，防止硬切线
  float dryShoreAlpha = smoothstep(-0.08, 0.14, vWorldPos.y - vSeabedY);

  // 泡沫覆盖区阻尼高频镜面法线
  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), totalFoam * 0.42));

  // 5. 深浅海水体体积散射、比尔-朗伯光谱吸收与浅滩海底折射焦散
  float NoV = clamp(dot(N, V), 0.001, 1.0);
  float slantDepth = waterDepth / max(0.24, V.y * 0.78 + 0.22);

  // 纯净大洋水体上行散射色（深海普鲁士钴蓝 -> 浅海绿松石碧蓝）
  float skyLum = clamp(0.18 + max(sunH, 0.0) * 1.15, 0.06, 1.0) * (1.0 - uStormDarkness * 0.65);
  vec3 deepPelagicCol = vec3(0.005, 0.035, 0.082) * (0.45 + 1.15 * skyLum);
  vec3 midTurquoiseCol = vec3(0.012, 0.155, 0.215) * (0.40 + 1.10 * skyLum);

  // 雷暴闪电照明水体内部短暂泛亮
  deepPelagicCol += vec3(0.015, 0.045, 0.085) * uLightningFlash * 0.45;

  float shallowMix = exp(-slantDepth * 0.13);
  vec3 waterBodyCol = mix(deepPelagicCol, midTurquoiseCol, shallowMix);

  // 浅海（礁盘 < 16m）透视海底砂岩与双层动态阳光折射焦散
  if (waterDepth < 18.0) {
    vec2 refractedXZ = vWorldPos.xz - N.xz * clamp(waterDepth * 0.32, 0.0, 2.2);
    float rockVar = noise2DSky(refractedXZ * 0.45);
    vec3 sandTint = vec3(0.46, 0.43, 0.35);
    vec3 basaltReefTint = vec3(0.11, 0.13, 0.14);
    float sandFactor = smoothstep(-1.5, -7.5, vSeabedY) * smoothstep(0.25, 0.75, rockVar);
    vec3 seabedAlbedo = mix(basaltReefTint, sandTint, sandFactor);

    // 双层反向漂移折射焦散网络
    vec2 cUv1 = refractedXZ * 0.21 + vec2(uTime * 0.036, -uTime * 0.024);
    vec2 cUv2 = refractedXZ * 0.14 - vec2(uTime * 0.025, uTime * 0.031);
    vec3 caus1 = texture2D(uCausticsMap, cUv1).rgb;
    vec3 caus2 = texture2D(uCausticsMap, cUv2).rgb;
    vec3 causticsLight = (caus1 * 0.6 + caus2 * 0.6) * sunRad * (1.0 - uCloudCover * 0.65)
                       * exp(-waterDepth * 0.18) * smoothstep(0.02, 0.25, sunH);

    vec3 seabedLit = seabedAlbedo * (vec3(0.12, 0.26, 0.34) * skyLum + sunRad * 0.24 * max(sunH, 0.0)) + causticsLight * 0.55;

    // 海水红/绿/蓝真实比尔-朗伯波长吸收系数
    vec3 beerTrans = exp(-vec3(0.34, 0.075, 0.042) * slantDepth);
    waterBodyCol = mix(waterBodyCol, seabedLit, beerTrans * 0.88);
  }

  // 6. 次表面翡翠透光散射 (Subsurface Scattering — 背光浪尖薄壁透射)
  vec3 activeLightDir = nightFactor > 0.85 ? uMoonDir : uSunDir;
  vec3 activeLightRad = nightFactor > 0.85 ? vec3(0.16, 0.26, 0.45) : sunRad;

  float crestThinness = clamp(
    max(0.0, vCrestHeight / max(uSignificantWaveHeight * 0.48, 0.22)) * 0.62 +
    clamp(0.75 - jacobian, 0.0, 0.75) * 0.75 +
    (1.0 - N.y) * 0.55,
    0.0,
    1.65
  );
  vec3 backScatterVec = normalize(-activeLightDir + N * 0.56);
  float backPhase = pow(max(dot(V, backScatterVec), 0.0), 3.4);
  float ambientCrestGlow = clamp(crestThinness * 0.36, 0.0, 0.65) * max(activeLightDir.y + 0.12, 0.0);

  vec3 sssTint = vec3(0.028, 0.49, 0.44); // 远洋海水特征翡翠青绿透射色
  vec3 sssContribution = sssTint * activeLightRad * (backPhase * crestThinness * 0.82 + ambientCrestGlow * 0.34)
                       * uSssIntensity * (1.0 - totalFoam * 0.78);

  // 7. 粗糙度感知 Schlick 菲涅尔与同源天穹云层反射
  float slopeRoughness = clamp(
    0.042 + sqrt(subpixelSlopeVar) * 0.85 + (1.0 - capFade / max(uCapillaryStrength, 0.01)) * 0.035 + uWindSpeed * 0.0022,
    0.038,
    0.36
  );
  float F0 = 0.0204; // 海水折射率 1.337
  float maxF = max(1.0 - slopeRoughness * 0.52, F0);
  float fresnel = F0 + (maxF - F0) * pow(1.0 - NoV, 5.0);

  vec3 R = reflect(-V, N);
  // 防止陡峭迎面浪面反射负仰角出现死黑，自然过渡至邻波海面二次反射色
  float underHorizon = smoothstep(0.04, -0.14, R.y);
  vec3 clampedR = normalize(vec3(R.x, abs(R.y) * 0.35 + max(R.y, 0.006), R.z));

  vec3 skyReflection = evaluateSkyWithClouds(
    clampedR, uSunDir, uMoonDir, uTime, uWindVec,
    uCloudCover, uFogDensity, uStormDarkness, uLightningFlash, uLightningPos, uCameraPos, true
  );
  vec3 interWaveBounce = waterBodyCol * 1.35 + sssContribution * 0.35;
  skyReflection = mix(skyReflection, interWaveBounce, underHorizon * 0.58);

  // 8. 双瓣 GGX 太阳/月光海面碎金光路 (Solar & Lunar Glitter Road)
  vec3 L_spec = activeLightDir;
  vec3 H_spec = normalize(L_spec + V);
  float NoH = max(dot(N, H_spec), 0.0);
  float NoL = max(dot(N, L_spec), 0.0);
  float VoH = max(dot(V, H_spec), 0.0);

  float specVis = smoothstep(-0.03, 0.04, L_spec.y) * (1.0 - uCloudCover * 0.68);
  float F_spec = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);

  // 锐利碎金闪耀瓣 + 宽广海面暖金辉光瓣
  float dTight = D_GGX(NoH, clamp(slopeRoughness * 0.72, 0.036, 0.22));
  float dBroad = D_GGX(NoH, clamp(slopeRoughness * 2.15 + 0.11, 0.16, 0.48));
  float geomMask = 1.0 / max(4.0 * max(NoV, 0.08), 0.32);

  vec3 sunGlitter = activeLightRad * F_spec * (dTight * 0.62 + dBroad * 0.24) * NoL * geomMask * specVis * (1.0 - totalFoam * 0.85);

  // 9. 灯塔旋转聚光束在海面浪脊上的金色扫掠反射
  vec3 lighthouseGlint = vec3(0.0);
  if (uLighthousePower > 0.01) {
    vec3 toLH = uLighthousePos - vWorldPos;
    float lhDist = length(toLH);
    vec3 L_lh = toLH / max(lhDist, 1.0);
    // 光束自灯塔向外照射方向为 -L_lh，与旋转灯头朝向 uLighthouseBeamDir 点积判定扇区
    float beamAlign = max(dot(normalize(vec3(-L_lh.x, 0.0, -L_lh.z)), normalize(vec3(uLighthouseBeamDir.x, 0.0, uLighthouseBeamDir.z))), 0.0);
    float beamCone = pow(beamAlign, 26.0);
    float distAtten = exp(-lhDist * 0.0045);
    vec3 H_lh = normalize(L_lh + V);
    float dLH = D_GGX(max(dot(N, H_lh), 0.0), 0.14);
    lighthouseGlint = vec3(1.45, 1.08, 0.55) * uLighthousePower * beamCone * distAtten
                    * (dLH * 0.38 * max(dot(N, L_lh), 0.0) + totalFoam * 0.22);
  }

  // 10. 合成海水折射漫散射 + SSS + 菲涅尔天幕反射 + 碎金高光 + 细胞泡沫层
  vec3 waterSurface = mix(waterBodyCol + sssContribution, skyReflection, fresnel) + sunGlitter + lighthouseGlint;

  // 白浪海沫物理漫反射与湿润气泡微闪光（漫反射钳制在泛光阈值之下，保留清晰气泡纹理）
  vec3 foamAmbient = mix(vec3(0.46, 0.58, 0.70), vec3(0.09, 0.13, 0.19), max(uStormDarkness * 0.8, nightFactor * 0.90));
  vec3 foamDirect = min(activeLightRad * (0.18 + 0.30 * max(dot(N, L_spec), 0.0)), vec3(0.56));
  float bubbleSparkle = foamTexFine.a * pow(NoH, 32.0) * specVis * 0.45;
  vec3 foamColor = min((foamAmbient + foamDirect) * (0.82 + 0.18 * foamTexFine.g), vec3(0.92))
                 + activeLightRad * bubbleSparkle
                 + vec3(0.28, 0.40, 0.62) * uLightningFlash * 0.38;

  vec3 finalColor = mix(waterSurface, foamColor, totalFoam);

  // 11. 夜光藻生物荧光效应 (“蓝眼泪” — 仅在翻卷浪尖、船尾迹、划水轨迹与岸际碎浪高对比度激发)
  if (uBiolumIntensity > 0.01) {
    float waveBreakExcite = smoothstep(0.45, 0.14, jacobian) * pow(clamp(crestNorm, 0.0, 1.4), 1.4);
    float shoreExcite = shoreZone * smoothstep(0.45, 0.92, surfPulse) * 0.95;
    float wakeRibbon = smoothstep(0.08, 0.75, wakeBiolum);
    float biolumMask = clamp(waveBreakExcite * 1.15 + wakeRibbon * 1.45 + shoreExcite, 0.0, 1.6);
    float sparkleDots = 0.35 + 1.55 * foamTexFine.a * (0.55 + 0.45 * sin(uTime * 5.2 + vWorldPos.x * 3.1 + vWorldPos.z * 2.7));
    vec3 biolumCol = mix(vec3(0.01, 0.48, 1.15), vec3(0.16, 0.96, 1.55), clamp(biolumMask, 0.0, 1.0));
    finalColor += biolumCol * biolumMask * sparkleDots * uBiolumIntensity * (0.30 + 0.70 * cellularLace);
  }

  // 12. 远海大气透视与海雾天际线无缝融合（与 SkyDome 同源采样地平线辐射度）
  vec3 horizonDir = normalize(vec3(-V.x, max(-V.y * 0.15, 0.003), -V.z));
  vec3 horizonAtmosphere = evaluateSkyWithClouds(
    horizonDir, uSunDir, uMoonDir, uTime, uWindVec,
    uCloudCover, uFogDensity, uStormDarkness, uLightningFlash, uLightningPos, uCameraPos, true
  );
  float fogCoeff = mix(0.00018, 0.0042, uFogDensity * uFogDensity);
  float distFade = 1.0 - exp(-viewDist * fogCoeff);
  // 远边界 (6800m ~ 9200m) 100% 汇入天际线
  float horizonEdge = smoothstep(6400.0, 9150.0, viewDist);
  float aerialMix = clamp(max(distFade, horizonEdge), 0.0, 1.0);

  finalColor = mix(finalColor, horizonAtmosphere, aerialMix);

  gl_FragColor = vec4(max(finalColor, vec3(0.0)), dryShoreAlpha);
}
`;

export function createOceanMaterial({ waveSpectrum, maps, wakeSim, sky }) {
  const uniforms = {
    uTime: { value: 0 },
    uCameraPos: { value: new THREE.Vector3() },
    uSunDir: { value: sky.sunDir },
    uMoonDir: { value: sky.moonDir },
    uWindVec: { value: new THREE.Vector2(6, 4) },
    uWindSpeed: { value: 8.8 },

    uWaveDirK: { value: waveSpectrum.uWaveDirK },
    uWaveAmpPhase: { value: waveSpectrum.uWaveAmpPhase },

    uSignificantWaveHeight: { value: waveSpectrum.significantWaveHeight },
    uCapillaryStrength: { value: 1.0 },
    uSssIntensity: { value: 1.38 },
    uFoamIntensity: { value: 1.02 },
    uBiolumIntensity: { value: 0.0 },
    uCloudCover: { value: 0.32 },
    uFogDensity: { value: 0.10 },
    uStormDarkness: { value: 0.0 },
    uLightningFlash: { value: 0.0 },
    uLightningPos: { value: new THREE.Vector3(0, 600, -300) },

    uLighthousePos: { value: new THREE.Vector3(-118, 36, -106) },
    uLighthouseBeamDir: { value: new THREE.Vector3(1, 0, 0) },
    uLighthousePower: { value: 0.0 },

    uFoamMap: { value: maps.foamMap },
    uDetailNormalMap: { value: maps.detailNormalMap },
    uCausticsMap: { value: maps.causticsMap },
    uWakeSimTex: { value: wakeSim.texture },
    uSimCenter: { value: wakeSim.center },
    uSimSize: { value: wakeSim.worldSpan },
    uSimTexelUv: { value: 1.0 / wakeSim.size },
  };

  return new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    uniforms,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
  });
}
