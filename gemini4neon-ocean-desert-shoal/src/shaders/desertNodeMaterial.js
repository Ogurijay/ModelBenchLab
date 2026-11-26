// 次世代 TSL 沙漠浅滩与水下焦散 PBR 节点材质（WebGPU / WebGL2 通用）
// - 基于 MeshStandardNodeMaterial，100% 保留硬件 PCF 软阴影、动态 PMREM 反射与 scene.fogNode 大气透视
// - 512x512 无缝自然 Y 型分叉风成沙纹法线图 + 多尺度氧化铁纳米布沙丘三段配色
// - 与海浪 Swash 实时同步的镜面湿沙冲刷带（变暗 + 0.048 镜面反射 + 退潮多孔蕾丝残沫）
// - 干沙石英砂粒 HDR 阳光微闪星点
// - 水下真实双层相移光学色散太阳焦散直接投射在海底沙地上（供海面屏幕折射透视！）
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  dot,
  exp,
  float,
  floor,
  length,
  max,
  mix,
  normalView,
  normalWorld,
  normalize,
  positionWorld,
  pow,
  reflect,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { computeSwashTSL, getShorelineZTSL, tHash21TSL, tValueNoiseTSL } from '../math/terrainTSL.js';
import { skyFbmTSL } from './skyNodeMaterial.js';

export function createDesertNodeMaterial(skyUniforms, skyLib, texPack) {
  const oceanUniforms = {
    uWaveAmp: uniform(1.15),
    uWindStrength: uniform(1.05),
    uTideLevel: uniform(0.0),
    uClarity: uniform(1.05),
    uFoamAmount: uniform(1.0),
  };

  const material = new THREE.MeshStandardNodeMaterial({
    name: 'PhotorealDesertShoalNodeMaterial',
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 1.2,
  });
  material.fog = true;
  material.userData.oceanUniforms = oceanUniforms;

  // 共享地表状态计算（返回基础信息供 color / roughness / normal / emissive 复用）
  const evalSurfaceMasks = Fn(() => {
    const wPos = positionWorld;
    const wNorm = normalize(normalWorld);
    const shoreZ = getShorelineZTSL(wPos.x);
    const coastDist = wPos.z.sub(shoreZ); // >0 向海, <0 向沙漠
    const swash = computeSwashTSL(wPos.xz, skyUniforms.uTime, oceanUniforms.uWaveAmp);
    const heightAboveTide = wPos.y.sub(oceanUniforms.uTideLevel);

    const wetUpper = swash.y.add(0.24);
    const wetBand = float(1.0).sub(smoothstep(wetUpper.sub(0.55), wetUpper.add(0.42), heightAboveTide));
    const instantWater = oceanUniforms.uTideLevel.add(swash.x);
    const freshWet = float(1.0).sub(smoothstep(-0.04, 0.34, wPos.y.sub(instantWater)));
    const wetness = clamp(max(wetBand.mul(0.86), freshWet), 0.0, 1.0);

    // 退潮瞬间残留在湿沙上的极淡柔和泡沫薄痕
    const foamUv = vec2(wPos.x.mul(0.085), wPos.z.mul(0.062)).add(vec2(skyUniforms.uTime.mul(0.004), skyUniforms.uTime.mul(-0.009)));
    const foamSample = texture(texPack.foamTexture, foamUv);
    const retreatLine = swash.z
      .mul(smoothstep(-0.015, 0.10, wPos.y.sub(instantWater)))
      .mul(float(1.0).sub(smoothstep(0.10, 0.36, wPos.y.sub(instantWater))));
    const sandFoam = clamp(
      retreatLine.mul(smoothstep(0.28, 0.78, foamSample.z.mul(0.65).add(foamSample.x.mul(0.35)))).mul(oceanUniforms.uFoamAmount).mul(0.42),
      0.0,
      0.46
    );

    const slope = float(1.0).sub(clamp(wNorm.y, 0.0, 1.0));
    const slipFace = smoothstep(0.11, 0.25, slope);

    // vec4(wetness, freshWet, sandFoam, slipFace)
    return vec4(wetness, freshWet, sandFoam, slipFace);
  });

  // 1. 纳米布沙漠多尺度反照率（浅滩米金 -> 过渡麦金 -> 氧化铁红杏主沙丘 -> 镜面暗湿沙 -> 退潮残沫）
  material.colorNode = Fn(() => {
    const wPos = positionWorld;
    const shoreZ = getShorelineZTSL(wPos.x);
    const coastDist = wPos.z.sub(shoreZ);
    const masks = evalSurfaceMasks().toVar();
    const wetness = masks.x;
    const sandFoam = masks.z;
    const slipFace = masks.w;

    const macroVar = skyFbmTSL(wPos.xz.mul(0.013).add(vec2(2.3, -1.7)));
    const detailTex = texture(texPack.sandMicroAlbedoMap, wPos.xz.mul(0.14));
    const fineGrain = texture(texPack.sandMicroAlbedoMap, wPos.xz.mul(0.68));

    // 真实纳米布沙漠氧化铁自然色彩层次（线性空间）
    const beachDrySand = vec3(0.64, 0.48, 0.28);
    const foreduneSand = vec3(0.70, 0.42, 0.18);
    const megaDuneSand = vec3(0.73, 0.33, 0.12);
    const valleySand = vec3(0.45, 0.24, 0.10);
    const submergedSand = vec3(0.52, 0.41, 0.24);

    const inlandT = smoothstep(-7.0, -76.0, coastDist);
    const heightT = smoothstep(2.5, 22.0, wPos.y);
    const dryAlbedo = mix(beachDrySand, foreduneSand, smoothstep(-3.5, -34.0, coastDist)).toVar();
    dryAlbedo.assign(mix(dryAlbedo, megaDuneSand, clamp(inlandT.mul(0.74).add(heightT.mul(0.40)), 0.0, 1.0)));
    dryAlbedo.assign(mix(dryAlbedo, valleySand, float(1.0).sub(heightT).mul(macroVar).mul(0.28).mul(inlandT)));
    dryAlbedo.mulAssign(mix(1.04, 0.90, slipFace));
    dryAlbedo.mulAssign(detailTex.rgb.mul(0.55).add(fineGrain.rgb.mul(0.45)));

    // 潮间带高潮贝壳与微粒细碎带
    const swash = computeSwashTSL(wPos.xz, skyUniforms.uTime, oceanUniforms.uWaveAmp);
    const heightAboveTide = wPos.y.sub(oceanUniforms.uTideLevel);
    const wrackT = heightAboveTide.sub(swash.y.add(0.40)).div(0.22);
    const wrackMask = exp(wrackT.mul(wrackT).negate()).mul(smoothstep(0.44, 0.85, skyFbmTSL(wPos.xz.mul(0.35))));
    dryAlbedo.assign(mix(dryAlbedo, vec3(0.26, 0.19, 0.12), wrackMask.mul(0.34)));

    // 湿沙光学变暗（水膜填满沙粒空隙导致多次内反射吸收，温润深褐饱和！）
    const wetSand = dryAlbedo.mul(vec3(0.40, 0.37, 0.33));
    const sandCol = mix(dryAlbedo, wetSand, smoothstep(0.0, 0.92, wetness)).toVar();

    // 水下浅滩沙底保持温暖金沙底色，以便在海面屏幕折射中呈现绚丽的翡翠浅洲！
    const underWaterT = smoothstep(-0.05, 0.45, oceanUniforms.uTideLevel.sub(wPos.y));
    sandCol.assign(mix(sandCol, submergedSand.mul(detailTex.rgb), underWaterT.mul(0.85)));

    // 退潮残留在湿沙上的蕾丝白沫
    sandCol.assign(mix(sandCol, vec3(0.88, 0.90, 0.90), sandFoam));

    return vec4(sandCol, 1.0);
  })();

  // 2. 动态粗糙度（干沙哑光 0.88 <-> 刚退潮镜面水膜 0.048！）
  material.roughnessNode = Fn(() => {
    const masks = evalSurfaceMasks().toVar();
    const wetness = masks.x;
    const freshWet = masks.y;
    const sandFoam = masks.z;

    const r = mix(0.88, 0.20, smoothstep(0.16, 0.95, wetness)).toVar();
    r.assign(mix(r, 0.048, smoothstep(0.55, 0.98, freshWet)));
    r.assign(mix(r, 0.68, sandFoam));
    return r;
  })();

  // 3. 高分辨率无缝 Y 型分叉风成沙纹 + 水下水流沙纹（View-Space 精确法线扰动）
  material.normalNode = Fn(() => {
    const wPos = positionWorld;
    const camDist = length(cameraPosition.sub(wPos));
    const shoreZ = getShorelineZTSL(wPos.x);
    const coastDist = wPos.z.sub(shoreZ);
    const masks = evalSurfaceMasks().toVar();
    const wetness = masks.x;
    const freshWet = masks.y;
    const slipFace = masks.w;

    const distFade = float(1.0).sub(smoothstep(28.0, 145.0, camDist));

    // 将贴图坐标旋转到风向坐标系，采样两层错尺度的分叉沙纹法线图
    const rotUV = vec2(wPos.x.mul(0.84).add(wPos.z.mul(0.54)), wPos.x.mul(-0.54).add(wPos.z.mul(0.84)));
    const nMap1 = texture(texPack.sandRippleNormalMap, rotUV.mul(0.085)).xyz.mul(2.0).sub(1.0);
    const nMap2 = texture(texPack.sandRippleNormalMap, rotUV.mul(0.21).add(vec2(0.37, 0.61))).xyz.mul(2.0).sub(1.0);
    const rippleXY = nMap1.xy.mul(0.68).add(nMap2.xy.mul(0.32));
    // 旋回世界 XZ 梯度
    const worldGradDry = vec2(
      rippleXY.x.mul(0.84).sub(rippleXY.y.mul(0.54)),
      rippleXY.x.mul(0.54).add(rippleXY.y.mul(0.84))
    );

    // 干沙迎风沙丘展现丝绸般风成沙纹，海滩平缓区极轻柔，背风滑坡与镜面湿沙区自动平滑！
    const dryMask = float(1.0).sub(wetness).mul(float(1.0).sub(slipFace.mul(0.90))).mul(smoothstep(-5.0, -20.0, coastDist));
    const beachMask = float(1.0)
      .sub(freshWet.mul(0.95))
      .mul(float(1.0).sub(wetness.mul(0.75)))
      .mul(smoothstep(-1.0, -9.0, coastDist))
      .mul(float(1.0).sub(smoothstep(-14.0, -30.0, coastDist)));

    // 水下沙洲的平缓水流波纹
    const subMask = smoothstep(0.05, 0.45, oceanUniforms.uTideLevel.sub(wPos.y));
    const subN = texture(texPack.sandRippleNormalMap, wPos.xz.mul(0.055)).xyz.mul(2.0).sub(1.0);

    const worldGrad = worldGradDry
      .mul(dryMask.mul(0.28).add(beachMask.mul(0.09)))
      .add(subN.xy.mul(subMask.mul(0.18)))
      .mul(distFade);

    const worldPerturb = vec3(worldGrad.x, 0.0, worldGrad.y);
    const viewPerturb = cameraViewMatrix.mul(vec4(worldPerturb, 0.0)).xyz;
    return normalize(normalView.add(viewPerturb));
  })();

  // 4. 自发光叠加通道：
  //    A) 水下真实双层相移光学色散太阳焦散（直接照亮海底金沙，经海面屏幕折射后宛如实拍！）
  //    B) 镜面湿沙直采物理天空云层清晰倒影（与海面反射无缝连成一体！）
  //    C) 干沙石英砂粒 HDR 微闪星点（受电影级 Bloom 微微泛光！）
  material.emissiveNode = Fn(() => {
    const wPos = positionWorld;
    const wNorm = normalize(normalWorld);
    const camDist = length(cameraPosition.sub(wPos));
    const viewDir = normalize(cameraPosition.sub(wPos));
    const masks = evalSurfaceMasks().toVar();
    const wetness = masks.x;
    const freshWet = masks.y;

    const sunDir = normalize(skyUniforms.uSunDir);
    const moonDir = normalize(vec3(sunDir.x.negate(), max(0.24, sunDir.y.negate().add(0.32)), sunDir.z.negate()));
    const L = normalize(mix(sunDir, moonDir, skyUniforms.uNightFactor));
    const lightCol = mix(skyUniforms.uSunColor.mul(skyUniforms.uSunIntensity), vec3(0.45, 0.62, 0.88).mul(0.45), skyUniforms.uNightFactor);

    const extra = vec3(0.0).toVar();

    // A) 柔和自然的水下浅滩阳光焦散（克制、无夸张彩虹色散，还原真海浅滩微微晃动的日光斑！）
    const subDepth = oceanUniforms.uTideLevel.sub(wPos.y);
    const causticMask = smoothstep(0.06, 0.32, subDepth)
      .mul(float(1.0).sub(smoothstep(1.4, float(3.2).mul(oceanUniforms.uClarity), subDepth)))
      .mul(float(1.0).sub(smoothstep(42.0, 145.0, camDist)));

    If(causticMask.greaterThan(0.004), () => {
      const t = skyUniforms.uTime;
      const baseUV = wPos.xz.add(L.xz.mul(subDepth.mul(0.30))).mul(0.135);
      const uv1 = baseUV.add(vec2(t.mul(0.022), t.mul(-0.036)));
      const uv2 = baseUV.mul(1.26).add(vec2(t.mul(-0.028), t.mul(-0.018)));

      const cVal = texture(texPack.causticsTexture, uv1).x.mul(0.58).add(texture(texPack.causticsTexture, uv2).y.mul(0.42));
      const bedSun = max(dot(wNorm, L), 0.12);
      extra.addAssign(lightCol.mul(vec3(0.95, 1.0, 0.94)).mul(cVal).mul(causticMask).mul(bedSun).mul(0.26));
    });

    // B) 镜面湿沙清晰物理天空与体积云倒影（水膜未淹没但刚润湿的湿沙滩！）
    const wetReflMask = smoothstep(0.22, 0.96, freshWet).mul(smoothstep(-0.06, 0.04, wPos.y.sub(oceanUniforms.uTideLevel.sub(0.06))));
    If(wetReflMask.greaterThan(0.01), () => {
      const reflDir = reflect(viewDir.negate(), wNorm);
      const wetNdotV = max(dot(wNorm, viewDir), 0.01);
      const wetFresnel = float(0.025).add(float(0.975).mul(pow(float(1.0).sub(wetNdotV), 4.6)));
      const skyRefl = skyLib.sampleSkyColor(vec3(reflDir.x, max(reflDir.y, 0.02), reflDir.z), float(0.0), float(1.0));
      extra.addAssign(skyRefl.mul(wetFresnel).mul(wetReflMask).mul(0.62));
    });

    // C) 近中景干沙石英晶粒阳光微闪点（极克制的 HDR 细碎星光）
    const sparkleDist = float(1.0).sub(smoothstep(10.0, 58.0, camDist));
    If(sparkleDist.greaterThan(0.01).and(wetness.lessThan(0.4)).and(skyUniforms.uNightFactor.lessThan(0.5)), () => {
      const halfV = normalize(viewDir.add(sunDir));
      const cell = floor(wPos.xz.mul(36.0));
      const grainN = normalize(vec3(
        tHash21TSL(cell).sub(0.5),
        float(1.55).add(tHash21TSL(cell.add(vec2(17.3, 5.1))).mul(0.8)),
        tHash21TSL(cell.add(vec2(41.9, 13.7))).sub(0.5)
      ));
      const glint = pow(max(dot(grainN, halfV), 0.0), 110.0);
      const sp = smoothstep(0.76, 0.99, glint)
        .mul(sparkleDist)
        .mul(float(1.0).sub(wetness.mul(2.5)))
        .mul(max(dot(wNorm, sunDir), 0.0));
      extra.addAssign(skyUniforms.uSunColor.mul(sp).mul(0.72).mul(skyUniforms.uSunIntensity));
    });

    return extra;
  })();

  return material;
}
