// 次世代 WebGPU / TSL 3-Cascade JONSWAP FFT + 实时 2D 浅水物理波动方程海面节点材质（照片级克制写实版）
// 关键修复与写实进化：
// 1. 彻底移除斜视误触发的屏幕深度差接触泡沫（消灭整片浅滩抖动假条纹！），改用精确物理海岸/障碍物接触判定
// 2. 100% 纯粹 3-Cascade JONSWAP FFT 硬件 Mipmap 流体法线 + 实时 2D 波动方程解析坡度（移除非流体纹理混入）
// 3. 彻底弃用生硬蜘蛛网蜂窝泡沫：改用柔和粉状湍流泡沫 + 丝状消散气雾 + 水下微泡云，克制自然、95% 海面保持纯净液态大洋质感！
// 4. 沉静高级的大西洋青瓷浅滩 -> 普鲁士深海配色 + 温和真实无色散屏幕空间 Snell 折射
import * as THREE from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  cameraFar,
  cameraNear,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  fract,
  length,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalize,
  perspectiveDepthToViewZ,
  positionLocal,
  positionView,
  positionWorld,
  pow,
  reflect,
  screenUV,
  sin,
  smoothstep,
  texture,
  uniform,
  varyingProperty,
  vec2,
  vec3,
  vec4,
  viewportDepthTexture,
  viewportSharedTexture,
} from 'three/tsl';
import { COASTAL_OBSTACLES } from '../config.js';
import { computeSwashTSL, getShorelineZTSL, getTerrainHeightTSL } from '../math/terrainTSL.js';
import { WAVE_SIM_BOUNDS } from '../ocean/waveSim2D.js';

export function createOceanNodeMaterial(skyUniforms, skyLib, spectralEngine, waveSim, texPack) {
  const oceanUniforms = {
    uWaveAmp: uniform(1.05),
    uWindStrength: uniform(0.95),
    uTideLevel: uniform(0.0),
    uClarity: uniform(1.0),
    uFoamAmount: uniform(0.85),
    uShowWaveDebug: uniform(0.0),
  };

  const material = new THREE.MeshBasicNodeMaterial();
  material.name = 'WebGPUSpectralOceanMaterial';
  material.transparent = true;
  material.depthWrite = true;
  material.side = THREE.FrontSide;
  material.fog = false;
  material.userData.oceanUniforms = oceanUniforms;

  const [dispTex0, dispTex1, dispTex2] = spectralEngine.dispTextures;
  const [derivTex0, derivTex1, derivTex2] = spectralEngine.derivTextures;
  const [L0, L1, L2] = spectralEngine.lengthScales;
  const simTex = waveSim.simTex;

  const vOceanMeta = varyingProperty('vec4', 'vOceanMeta');
  const vOceanDepths = varyingProperty('vec4', 'vOceanDepths');

  const worldToSimUV = (xz) => {
    const u = xz.x.sub(WAVE_SIM_BOUNDS.minX).div(WAVE_SIM_BOUNDS.sizeX);
    const v = xz.y.sub(WAVE_SIM_BOUNDS.minZ).div(WAVE_SIM_BOUNDS.sizeZ);
    const edgeX = smoothstep(0.02, 0.08, u).mul(float(1.0).sub(smoothstep(0.92, 0.98, u)));
    const edgeZ = smoothstep(0.02, 0.08, v).mul(float(1.0).sub(smoothstep(0.92, 0.98, v)));
    return {
      uv: clamp(vec2(u, v), vec2(0.002), vec2(0.998)),
      weight: edgeX.mul(edgeZ),
    };
  };

  // =========================================================================
  // 1. 顶点着色器：3-Cascade JONSWAP FFT + 实时 2D 波动方程高度叠加 + 柔和浅水冲刷
  // =========================================================================
  material.positionNode = Fn(() => {
    const baseWorld = modelWorldMatrix.mul(vec4(positionLocal, 1.0)).xyz;
    const xz = baseWorld.xz;

    const terrainY = getTerrainHeightTSL(xz);
    const stillDepth = oceanUniforms.uTideLevel.sub(terrainY).toVar();

    const depthAtten = smoothstep(-0.28, 3.8, stillDepth);
    const horizAtten = smoothstep(0.22, 3.2, stillDepth);
    const shoaling = float(1.0).add(
      smoothstep(0.45, 2.2, stillDepth).mul(float(1.0).sub(smoothstep(2.6, 7.5, stillDepth))).mul(0.18)
    );

    const camDist = length(xz.sub(cameraPosition.xz));
    const farDamp0 = float(1.0).sub(smoothstep(650.0, 2000.0, camDist).mul(0.55));
    const farDamp1 = float(1.0).sub(smoothstep(220.0, 820.0, camDist).mul(0.85));
    const farDamp2 = float(1.0).sub(smoothstep(32.0, 120.0, camDist));

    const d0 = texture(dispTex0, xz.div(L0)).level(0);
    const d1 = texture(dispTex1, xz.div(L1)).level(0);
    const d2 = texture(dispTex2, xz.div(L2)).level(0);

    const dispRaw = d0.xyz.mul(farDamp0).add(d1.xyz.mul(farDamp1)).add(d2.xyz.mul(farDamp2));
    const ampScale = oceanUniforms.uWaveAmp.mul(depthAtten).mul(shoaling);

    // 实时 GPU 2D 波动方程高度叠加（真实而克制的点击水波振幅）
    const simMap = worldToSimUV(xz);
    const simSampleV = texture(simTex, simMap.uv).level(0);
    const simHeight = simSampleV.x.mul(simMap.weight).mul(0.46).mul(smoothstep(-0.06, 0.30, stillDepth));

    // 浅滩轻柔涌浪浅化（温和、自然起伏）
    const shoreZ = getShorelineZTSL(xz.x);
    const coastDist = xz.y.sub(shoreZ);
    const surfZone = smoothstep(0.30, 0.85, stillDepth).mul(float(1.0).sub(smoothstep(1.5, 3.3, stillDepth)));
    const alongWarp = sin(xz.x.mul(0.036).add(0.4)).mul(5.2).add(cos(xz.x.mul(0.088).sub(1.1)).mul(2.4));
    const breakerPhase = coastDist.mul(0.21).add(skyUniforms.uTime.mul(0.88)).add(alongWarp);
    const breakerSin = sin(breakerPhase.add(sin(breakerPhase).mul(0.32)));
    const breakerLift = surfZone.mul(max(0.0, breakerSin)).mul(0.14).mul(min(oceanUniforms.uWaveAmp, 1.7));

    // 海岸轻柔平行冲刷水舌（Swash Run-up）
    const swash = computeSwashTSL(xz, skyUniforms.uTime, oceanUniforms.uWaveAmp);

    const finalX = xz.x.add(dispRaw.x.mul(ampScale).mul(horizAtten));
    const finalY = oceanUniforms.uTideLevel.add(dispRaw.y.mul(ampScale)).add(breakerLift).add(swash.x).add(simHeight);
    const finalZ = xz.y.add(dispRaw.z.mul(ampScale).mul(horizAtten));

    const fftFold = d0.w.mul(0.35).add(d1.w.mul(0.85)).add(d2.w.mul(0.20)).mul(depthAtten);

    vOceanMeta.assign(vec4(xz.x, xz.y, dispRaw.y.mul(ampScale).add(breakerLift).add(simHeight), fftFold));
    vOceanDepths.assign(vec4(stillDepth, swash.z, swash.w, breakerSin));

    return vec3(finalX, finalY, finalZ);
  })();

  // =========================================================================
  // 2. 片元着色器：纯净 3-Cascade FFT 流体法线 + 实时交互波动坡度 + 克制真实自然浪花
  // =========================================================================
  const evalOceanFragment = Fn(() => {
    const wPos = positionWorld;
    const baseXZ = vOceanMeta.xy;
    const crestHeight = vOceanMeta.z;
    const fftFold = vOceanMeta.w;
    const stillDepth = vOceanDepths.x;
    const swashRetreat = vOceanDepths.y;
    const breakerSin = vOceanDepths.w;

    const terrainY = float(0.0).toVar();
    const geoDepth = float(0.0).toVar();
    If(stillDepth.greaterThan(7.5), () => {
      geoDepth.assign(stillDepth.add(crestHeight));
      terrainY.assign(wPos.y.sub(geoDepth));
    }).Else(() => {
      terrainY.assign(getTerrainHeightTSL(wPos.xz));
      geoDepth.assign(wPos.y.sub(terrainY));
    });

    If(geoDepth.lessThan(-0.02), () => {
      Discard();
    });

    const toCam = cameraPosition.sub(wPos);
    const camDist = length(toCam);
    const V = toCam.div(max(camDist, 0.0001));

    // A) 实时 GPU 2D 波动方程场 (height, gradX, gradZ, splashImpulse)
    const simMap = worldToSimUV(wPos.xz);
    const simData = texture(simTex, simMap.uv);
    const simH = simData.x.mul(simMap.weight);
    const simGx = simData.y.mul(simMap.weight).mul(1.05);
    const simGz = simData.z.mul(simMap.weight).mul(1.05);
    const simFoamImpulse = simData.w.mul(simMap.weight);

    // B) 100% 纯粹 3-Cascade JONSWAP FFT 硬件 Mipmap 流体斜率法线 + 2D 波动方程坡度！
    //    不再混入非流体纹理，水波平滑丝润如真实大洋！
    const safeGeoDepth = max(geoDepth, 0.0);
    const shallowCalm = smoothstep(0.0, 1.8, safeGeoDepth).mul(0.84).add(0.16);
    const slopeScale = oceanUniforms.uWaveAmp.mul(shallowCalm);
    const c1Fade = float(1.0).sub(smoothstep(180.0, 920.0, camDist).mul(0.65));
    const c2Fade = float(1.0).sub(smoothstep(24.0, 220.0, camDist).mul(0.86));

    const dv0 = texture(derivTex0, baseXZ.div(L0));
    const dv1 = texture(derivTex1, baseXZ.div(L1));
    const dv2 = texture(derivTex2, baseXZ.div(L2));

    const totalSx = dv0.x.add(dv1.x.mul(c1Fade)).add(dv2.x.mul(c2Fade).mul(0.88)).mul(slopeScale).add(simGx);
    const totalSz = dv0.y.add(dv1.y.mul(c1Fade)).add(dv2.y.mul(c2Fade).mul(0.88)).mul(slopeScale).add(simGz);

    const N = normalize(vec3(totalSx.negate(), 1.0, totalSz.negate())).toVar();
    If(dot(N, V).lessThan(0.0), () => {
      N.assign(normalize(N.sub(V.mul(dot(N, V).sub(0.02)))));
    });

    const sunDir = normalize(skyUniforms.uSunDir);
    const moonDir = normalize(vec3(sunDir.x.negate(), max(0.24, sunDir.y.negate().add(0.32)), sunDir.z.negate()));
    const L = normalize(mix(sunDir, moonDir, skyUniforms.uNightFactor));
    const lightCol = mix(
      skyUniforms.uSunColor.mul(skyUniforms.uSunIntensity),
      vec3(0.45, 0.62, 0.88).mul(0.54),
      skyUniforms.uNightFactor
    );

    const NdotV = max(dot(N, V), 0.001);
    const NdotL = max(dot(N, L), 0.0);

    // C) 真实硬件视线水体厚度 + 温和自然的屏幕空间 Snell 折射（去除过度扭曲与彩虹色散！）
    const waterEyeZ = positionView.z.negate();
    const rawSceneDepth = viewportDepthTexture(screenUV).x;
    const sceneEyeZ = perspectiveDepthToViewZ(rawSceneDepth, cameraNear, cameraFar).negate();
    const rawViewThickness = max(sceneEyeZ.sub(waterEyeZ), 0.0);

    // 用真实视线仰角 V.y 而非 NdotV 估算几何最大水体视线光程，杜绝斜视深度误判！
    const maxGeoPath = safeGeoDepth.div(max(V.y, 0.14));
    const viewThickness = min(rawViewThickness, max(maxGeoPath, 0.02)).toVar();

    // 柔和真实的物理折射偏移（近浅水清澈平稳、水下礁石与金沙优雅微晃）
    const refractScale = clamp(viewThickness.mul(0.0075), 0.0, 0.022).mul(float(1.0).sub(smoothstep(16.0, 85.0, camDist).mul(0.6)));
    const refractOffset = N.xz.mul(refractScale);
    const candidateUV = clamp(screenUV.add(refractOffset), vec2(0.002), vec2(0.998));

    const refrSceneEyeZ = perspectiveDepthToViewZ(viewportDepthTexture(candidateUV).x, cameraNear, cameraFar).negate();
    const refrThickness = refrSceneEyeZ.sub(waterEyeZ);
    const finalRefrUV = screenUV.toVar();
    const finalOpticalPath = viewThickness.toVar();

    If(refrThickness.greaterThan(0.015), () => {
      finalRefrUV.assign(candidateUV);
      finalOpticalPath.assign(min(refrThickness, max(maxGeoPath, 0.02)));
    });

    const sceneUnderWater = viewportSharedTexture(finalRefrUV).rgb;

    // =========================================================================
    // D) 克制、柔和、如实拍摄影般自然的浪花系统（零蜘蛛网、零假周期硬条、零深度误判抖动！）
    // =========================================================================
    const shoreZ = getShorelineZTSL(wPos.x);
    const coastDist = wPos.z.sub(shoreZ);

    // 双相位柔和流向平流（泡沫自然随水流柔滑滚动与消散）
    const flowCycle = skyUniforms.uTime.mul(0.11);
    const phaseA = fract(flowCycle);
    const phaseB = fract(flowCycle.add(0.5));
    const flowBlend = abs(phaseA.mul(2.0).sub(1.0));

    const flowDir = vec2(0.012, -0.040);
    const fUV = vec2(wPos.x.mul(0.075), wPos.z.mul(0.055)).add(N.xz.mul(0.04));
    const fA = texture(texPack.foamTexture, fUV.add(flowDir.mul(phaseA.mul(2.4))));
    const fB = texture(texPack.foamTexture, fUV.add(flowDir.mul(phaseB.mul(2.4))).add(vec2(0.41, 0.27)));
    const fMix = mix(fA, fB, flowBlend);

    // 第二尺度的细微粉状细节（消除任何贴图重复感）
    const fFine = texture(texPack.foamTexture, wPos.xz.mul(0.24).add(vec2(skyUniforms.uTime.mul(0.007), skyUniforms.uTime.mul(-0.018))));

    const powderCloud = fMix.x;      // 柔和丝绒粉状泡沫云
    const finePores = fFine.y;       // 极其细腻的有机微气泡颗粒
    const softStreak = fMix.z;       // 水中柔和拉丝消散气雾
    const foamThickness = fMix.w;

    // 宏观断续调制（自然打破长直线，让岸浪与碎浪有厚有薄、错落有致）
    const macroBreak = texture(texPack.foamTexture, vec2(wPos.x.mul(0.013), wPos.z.mul(0.017)).add(vec2(skyUniforms.uTime.mul(0.003), 0.0))).x;

    // 1. 岸线最前沿一缕极柔和细腻的冲刷薄白浪边（仅 0.005m ~ 0.14m，柔和羽化，不画硬死白条！）
    const edgeBand = float(1.0).sub(smoothstep(0.008, 0.14, safeGeoDepth)).mul(smoothstep(-0.014, 0.018, geoDepth));
    const shoreLip = edgeBand.mul(float(0.55).add(powderCloud.mul(0.45))).mul(float(0.68).add(macroBreak.mul(0.38)));
    // 退潮薄水中极其淡雅的柔和拉丝水痕
    const shoreTrail = swashRetreat
      .mul(smoothstep(0.02, 0.12, safeGeoDepth))
      .mul(float(1.0).sub(smoothstep(0.14, 0.52, safeGeoDepth)))
      .mul(softStreak)
      .mul(0.36);

    // 2. 浅滩局部自然破浪带（水深 0.42m ~ 1.65m）：仅在局部浪脊最陡处柔和泛起奶白翻滚浪花，后方自然渐隐！
    const surfZone = smoothstep(0.38, 0.80, safeGeoDepth).mul(float(1.0).sub(smoothstep(1.25, 2.25, safeGeoDepth)));
    const localPatch = smoothstep(0.32, 0.80, macroBreak.add(breakerSin.mul(0.18)));
    const surfCrest = pow(smoothstep(0.76, 0.99, breakerSin), 2.2)
      .mul(localPatch)
      .mul(float(0.45).add(powderCloud.mul(0.65)));
    const surfAfterglow = smoothstep(0.35, 0.88, breakerSin).mul(localPatch).mul(softStreak).mul(0.28);
    const surfFoam = surfZone
      .mul(surfCrest.mul(0.88).add(surfAfterglow))
      .mul(clamp(float(0.30).add(oceanUniforms.uWaveAmp.mul(0.48)), 0.15, 1.0));

    // 3. 精确解析礁石/古木船/木桩物理接触泡沫（零误判！只紧贴真实实体边缘 0 ~ 1.3m 柔和涌起！）
    const rockContact = float(0.0).toVar();
    If(safeGeoDepth.lessThan(4.5), () => {
      for (let i = 0; i < COASTAL_OBSTACLES.length; i++) {
        const o = COASTAL_OBSTACLES[i];
        const dObs = length(wPos.xz.sub(vec2(o.x, o.z))).sub(o.radius * 0.88);
        const rimMask = float(1.0).sub(smoothstep(-0.1, 1.35, dObs)).mul(smoothstep(-0.65, 0.0, dObs));
        const softPulse = float(0.55).add(sin(dObs.mul(2.2).sub(skyUniforms.uTime.mul(1.8)).add(i * 1.7)).mul(0.45));
        rockContact.assign(max(rockContact, rimMask.mul(softPulse).mul(float(0.45).add(powderCloud.mul(0.55))).mul(0.72)));
      }
    });

    // 4. 极度克制的深海尖浪白帽（晴日海面保持 97% 干净深邃大西洋蓝，只在最尖折叠浪尖点缀柔和碎沫）
    const steepTip = smoothstep(0.68, 1.28, fftFold.mul(oceanUniforms.uWaveAmp).add(crestHeight.mul(0.22)));
    const whitecap = steepTip
      .mul(powderCloud.mul(0.75).add(softStreak.mul(0.35)))
      .mul(clamp(float(0.20).add(oceanUniforms.uWindStrength.mul(0.52)), 0.10, 1.05))
      .mul(smoothstep(2.2, 6.0, safeGeoDepth))
      .mul(0.68);

    // 5. 点击/划水激波的柔和克制小水沫环（让关注点集中在真实的物理水波起伏与折射反光环上！）
    const clickFoam = clamp(simFoamImpulse.mul(0.48).add(max(0.0, simH.sub(0.22)).mul(0.65)), 0.0, 0.72)
      .mul(float(0.42).add(powderCloud.mul(0.58)));

    const foamDistFade = float(1.0).sub(smoothstep(210.0, 780.0, camDist).mul(0.82));
    const foamEnergy = clamp(
      shoreLip
        .add(shoreTrail)
        .add(surfFoam)
        .add(rockContact)
        .add(whitecap)
        .add(clickFoam)
        .mul(oceanUniforms.uFoamAmount)
        .mul(foamDistFade),
      0.0,
      1.25
    );

    // 极其柔和自然的双层泡沫分解（不再硬切硬斑块，羽毛状自然融入清澈海水！）
    // 底层：水中微充气海沫奶绿薄云
    const aeratedSubWater = clamp(smoothstep(0.08, 0.78, foamEnergy.mul(0.72)), 0.0, 0.56);
    // 顶层：细腻粉状柔白表面泡沫（用细微有机颗粒做柔和绒边，绝不生硬二值化！）
    const softMask = foamEnergy.mul(float(0.62).add(finePores.mul(0.52)));
    const surfaceFoam = clamp(smoothstep(0.18, 0.76, softMask), 0.0, 0.92);

    // =========================================================================
    // E) 高级沉静的真实大西洋水体光学（自然青瓷玉浅滩 -> 沉静宝石青蓝 -> 厚重普鲁士深蓝）
    // =========================================================================
    const clarityFactor = float(1.0).div(max(oceanUniforms.uClarity, 0.35));
    const extinction = vec3(0.52, 0.185, 0.095).mul(clarityFactor);
    const transmittance = exp(finalOpticalPath.mul(extinction).negate());

    const verticalDepth = min(safeGeoDepth, finalOpticalPath.mul(max(V.y, 0.28)));
    const shallowMix = exp(verticalDepth.mul(-0.32).mul(clarityFactor));
    const midMix = exp(verticalDepth.mul(-0.095).mul(clarityFactor));

    // 去荧光、自然电影胶片级的真实大洋色板！
    const deepScatter = vec3(0.004, 0.022, 0.062);    // 厚重深海普鲁士蓝
    const midScatter = vec3(0.010, 0.082, 0.145);     // 中海沉静深青蓝
    const shoalScatter = vec3(0.038, 0.195, 0.205);   // 浅滩自然青瓷玉绿（绝不荧光！）
    const volumeCol = mix(mix(deepScatter, midScatter, midMix), shoalScatter, shallowMix.mul(0.84)).toVar();

    // 水下微气泡云柔和提亮为自然海沫灰绿
    volumeCol.assign(mix(volumeCol, vec3(0.22, 0.38, 0.36), aeratedSubWater.mul(0.52)));

    const waterLight = lightCol.mul(float(0.28).add(max(L.y, 0.06).mul(0.54)))
      .add(skyUniforms.uSkyZenithColor.mul(0.45))
      .add(skyUniforms.uSkyHorizonColor.mul(0.08));
    const bodyColor = volumeCol.mul(waterLight);

    const effTransmittance = transmittance.mul(float(1.0).sub(aeratedSubWater.mul(0.55)));
    const refractedWater = mix(bodyColor, sceneUnderWater, effTransmittance);

    // F) 克制真实的浪峰逆光次表面散射（SSS）
    const sssDir = normalize(L.add(N.mul(0.46)));
    const backLight = pow(clamp(dot(V, sssDir.negate()), 0.0, 1.0), 4.5);
    const crestMask = smoothstep(0.0, 0.58, crestHeight.add(fftFold.mul(0.32)));
    const grazingSSS = pow(float(1.0).sub(NdotV), 2.4).mul(0.20).add(backLight.mul(0.85));
    const sssDepthMask = smoothstep(0.40, 2.2, verticalDepth);
    const sssTint = mix(vec3(0.018, 0.24, 0.26), vec3(0.075, 0.40, 0.35), shallowMix);
    const sssRadiance = sssTint.mul(lightCol).mul(grazingSSS).mul(float(0.15).add(crestMask.mul(0.85))).mul(sssDepthMask).mul(0.42);

    // G) 物理 Schlick Fresnel + 同源天空/体积云/近岸沙丘暖倒影（厚泡沫区物理减弱镜面反光）
    const rawFresnel = clamp(float(0.0204).add(float(0.9796).mul(pow(float(1.0).sub(NdotV), 5.0))), 0.02, 0.88);
    const fresnel = rawFresnel.mul(float(1.0).sub(surfaceFoam.mul(0.85))).mul(float(1.0).sub(aeratedSubWater.mul(0.22)));

    const R = reflect(V.negate(), N);
    const Rsky = normalize(vec3(R.x, max(R.y, 0.025).add(float(1.0).sub(NdotV).mul(0.055)), R.z));
    const skyRefl = skyLib.sampleSkyColor(Rsky, float(0.0), float(1.0));

    const duneReflMask = smoothstep(-0.10, -0.62, R.z)
      .mul(smoothstep(0.30, 0.01, max(R.y, 0.0)))
      .mul(float(1.0).sub(smoothstep(10.0, 128.0, max(coastDist, 0.0))));
    const duneBounce = mix(vec3(0.74, 0.47, 0.24), vec3(0.08, 0.09, 0.12), skyUniforms.uNightFactor)
      .mul(float(0.35).add(max(L.y, 0.12).mul(0.65)))
      .mul(float(0.65).add(skyUniforms.uSunIntensity.mul(0.35)));
    const reflectionColor = mix(skyRefl, duneBounce, duneReflMask.mul(0.48));

    const waterCol = mix(refractedWater.add(sssRadiance), reflectionColor, fresnel).toVar();

    // H) 细腻璀璨的双瓣 GGX 太阳/月亮高光光道（直观展现点击扩散波纹的镜面光环！）
    const H = normalize(L.add(V));
    const NdotH = max(dot(N, H), 0.0);
    const distRough = smoothstep(45.0, 820.0, camDist).mul(0.082);
    const rCore = clamp(float(0.022).add(oceanUniforms.uWindStrength.mul(0.014)).add(distRough), 0.018, 0.20);
    const rGlint = clamp(float(0.11).add(oceanUniforms.uWindStrength.mul(0.04)).add(distRough.mul(1.35)), 0.095, 0.34);

    const evalGGX = (rough) => {
      const a = rough.mul(rough);
      const a2 = a.mul(a);
      const d = NdotH.mul(NdotH).mul(a2.sub(1.0)).add(1.0);
      return a2.div(max(d.mul(d).mul(3.14159265), 0.00001));
    };

    const specVal = evalGGX(rCore).mul(0.105).add(evalGGX(rGlint).mul(0.14));
    const specMask = fresnel.mul(smoothstep(-0.04, 0.08, L.y)).mul(min(1.0, float(0.45).add(NdotL.mul(0.55))));
    waterCol.addAssign(min(lightCol.mul(specVal).mul(specMask), vec3(12.0)));

    // I) 柔润自然哑光泡沫受光着色（锚定真实物理反照率，绝不死白过曝！）
    const foamAlbedo = mix(vec3(0.78, 0.83, 0.84), vec3(0.89, 0.90, 0.90), foamThickness);
    const foamSunDiff = float(0.36).add(max(dot(N, L), 0.0).mul(0.64));
    const foamAmbient = mix(skyUniforms.uSkyZenithColor.mul(0.85), skyUniforms.uSkyHorizonColor, 0.52).mul(0.38);
    const foamLit = foamAlbedo.mul(foamAmbient.add(lightCol.mul(foamSunDiff).mul(0.86)));
    waterCol.assign(mix(waterCol, foamLit, surfaceFoam.mul(0.88)));

    // J) 可选：实时 2D 波动方程计算热力与等高线测试层（快捷键 V 开关）
    If(oceanUniforms.uShowWaveDebug.greaterThan(0.5), () => {
      const ampAbs = clamp(abs(simH).mul(3.6), 0.0, 1.0);
      const crestCol = vec3(1.0, 0.78, 0.28);
      const troughCol = vec3(0.18, 0.82, 1.0);
      const waveTint = mix(troughCol, crestCol, smoothstep(-0.04, 0.04, simH));
      const contour = smoothstep(0.74, 0.95, abs(sin(simH.mul(32.0)))).mul(smoothstep(0.012, 0.075, abs(simH)));
      const debugOverlay = waveTint.mul(ampAbs.mul(0.52).add(contour.mul(0.65))).mul(simMap.weight);
      waterCol.assign(mix(waterCol, waterCol.mul(0.55).add(debugOverlay.mul(1.45)), clamp(ampAbs.mul(0.72).add(contour.mul(0.52)), 0.0, 0.80)));
    });

    // K) 统一线性大气透视 + 丝滑亚像素海岸羽化
    const finalRGB = skyLib.applyAerialPerspective(waterCol, wPos, cameraPosition);
    const shoreAlpha = smoothstep(-0.014, 0.056, geoDepth);
    const lipAlpha = surfaceFoam.mul(smoothstep(-0.016, 0.012, geoDepth)).mul(0.75);
    const finalAlpha = clamp(max(shoreAlpha, lipAlpha), 0.0, 1.0);

    return vec4(finalRGB, finalAlpha);
  })();

  material.colorNode = evalOceanFragment;
  return material;
}
