// TSL 物理大气散射天空（Rayleigh + 收窄型 Mie + 高空 Ozone）+ 体积感多层积云/卷云 + 线性大气透视节点库
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  mat2,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  sin,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

const skyHashTSL = Fn(([pIn]) => {
  const p = fract(pIn.mul(vec2(123.34, 456.21))).toVar();
  p.addAssign(dot(p, p.add(45.32)));
  return fract(p.x.mul(p.y));
});

const skyNoiseTSL = Fn(([p]) => {
  const i = floor(p).toVar();
  const f = fract(p).toVar();
  const u = f.mul(f).mul(vec2(3.0).sub(f.mul(2.0))).toVar();
  const a = skyHashTSL(i);
  const b = skyHashTSL(i.add(vec2(1.0, 0.0)));
  const c = skyHashTSL(i.add(vec2(0.0, 1.0)));
  const d = skyHashTSL(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
});

export const skyFbmTSL = Fn(([pIn]) => {
  const p = pIn.toVar();
  const rot = mat2(0.8, 0.6, -0.6, 0.8);
  const v = float(0.0).toVar();
  v.addAssign(skyNoiseTSL(p).mul(0.5));
  p.assign(rot.mul(p).mul(2.04).add(vec2(13.7, 7.3)));
  v.addAssign(skyNoiseTSL(p).mul(0.25));
  p.assign(rot.mul(p).mul(2.04).add(vec2(13.7, 7.3)));
  v.addAssign(skyNoiseTSL(p).mul(0.125));
  p.assign(rot.mul(p).mul(2.04).add(vec2(13.7, 7.3)));
  v.addAssign(skyNoiseTSL(p).mul(0.0625));
  return v;
});

// 工厂函数：绑定统一大气 uniform 后返回可被天空、海面、沙漠共同调用的 TSL 物理大气节点函数
export function createSkyNodeLibrary(u) {
  // 1. 物理大气底色（Rayleigh + Ozone 天顶深湛蓝 + 收窄型 Mie 太阳辉光）
  const evalAtmosphereBase = Fn(([dirIn]) => {
    const d = normalize(dirIn).toVar();
    const y = max(d.y, 0.0).toVar();

    // 高空 Ozone 臭氧吸收带来清冽深邃的天顶普鲁士蓝，地平线柔和暖亮
    const horizonCurve = pow(float(1.0).sub(y), 5.0);
    const midCurve = pow(float(1.0).sub(y), 1.9);
    const sky = mix(u.uSkyZenithColor, u.uSkyHorizonColor, mix(midCurve.mul(0.26), horizonCurve, 0.80)).toVar();

    // 贴近海平线的一抹薄海岸光晕（不污染中上空蓝度）
    const lowBand = exp(y.mul(float(-20.0).div(max(0.45, u.uHazeDensity))));
    const hazeTint = mix(u.uSkyHorizonColor.mul(1.05), u.uSunColor.mul(0.95), float(0.24).mul(float(1.0).sub(u.uNightFactor)));
    sky.assign(mix(sky, hazeTint, lowBand.mul(clamp(u.uHazeDensity.mul(0.24), 0.0, 0.45))));

    // 太阳 Mie 前向散射辉光（Henyey-Greenstein 近似，聚焦在太阳方向形成温暖日晕）
    const sunDir = normalize(u.uSunDir);
    const sunCos = max(dot(d, sunDir), 0.0);
    const mieBroad = pow(sunCos, 9.0).mul(float(0.16).add(horizonCurve.mul(0.32)));
    const mieTight = pow(sunCos, 64.0).mul(0.68);
    const sunsetWarm = smoothstep(0.36, 0.02, max(sunDir.y, 0.0)).mul(float(1.0).sub(u.uNightFactor));
    const mieColor = mix(u.uSunColor, vec3(1.0, 0.54, 0.22), sunsetWarm);
    sky.addAssign(
      mieColor
        .mul(mieBroad.add(mieTight))
        .mul(float(0.46).add(u.uSunIntensity.mul(0.52)))
        .mul(float(1.0).sub(u.uNightFactor.mul(0.84)))
    );

    // 月夜清冷银辉
    If(u.uNightFactor.greaterThan(0.01), () => {
      const moonDir = normalize(vec3(sunDir.x.negate(), max(0.24, sunDir.y.negate().add(0.32)), sunDir.z.negate()));
      const moonCos = max(dot(d, moonDir), 0.0);
      sky.addAssign(vec3(0.20, 0.34, 0.60).mul(pow(moonCos, 18.0)).mul(0.32).mul(u.uNightFactor));
    });

    return max(sky, vec3(0.0));
  });

  // 2. 完整天空采样（大气 + 体积感多层积云与卷云 + 太阳/明月与繁星）
  const sampleSkyColor = Fn(([dirIn, includeSunFlag, includeCloudsFlag]) => {
    const d = normalize(dirIn).toVar();
    const upDir = vec3(d.x, max(d.y, 0.001), d.z);
    const col = evalAtmosphereBase(upDir).toVar();
    const sunDir = normalize(u.uSunDir);
    const sunCos = dot(d, sunDir);

    // 太阳高动态范围圆盘（在 HDR Bloom 下绽放柔和真实日冕！）
    If(includeSunFlag.greaterThan(0.5).and(sunDir.y.greaterThan(-0.05)), () => {
      const sunVis = smoothstep(-0.04, 0.04, sunDir.y);
      const sunDisk = smoothstep(0.99945, 0.99982, sunCos);
      const sunCorona = pow(max(sunCos, 0.0), 340.0).mul(2.4);
      col.addAssign(u.uSunColor.mul(sunDisk.mul(16.0).add(sunCorona.mul(1.8))).mul(u.uSunIntensity).mul(sunVis));
    });

    // 月夜明月与繁星
    If(u.uNightFactor.greaterThan(0.05).and(d.y.greaterThan(0.02)), () => {
      const moonDir = normalize(vec3(sunDir.x.negate(), max(0.24, sunDir.y.negate().add(0.32)), sunDir.z.negate()));
      const moonCos = dot(d, moonDir);
      If(includeSunFlag.greaterThan(0.5), () => {
        const moonDisk = smoothstep(0.99935, 0.9997, moonCos);
        const moonHalo = pow(max(moonCos, 0.0), 140.0).mul(0.9);
        col.addAssign(vec3(0.75, 0.86, 1.0).mul(moonDisk.mul(5.5).add(moonHalo.mul(0.55))).mul(u.uNightFactor));

        const starUv = d.xz.div(d.y.add(0.22)).mul(120.0);
        const st = skyHashTSL(floor(starUv));
        const starMask = smoothstep(0.994, 0.9998, st).mul(smoothstep(0.05, 0.35, d.y));
        const twinkle = float(0.65).add(sin(u.uTime.mul(2.4).add(st.mul(90.0))).mul(0.35));
        col.addAssign(vec3(0.78, 0.88, 1.0).mul(starMask).mul(twinkle).mul(1.1).mul(u.uNightFactor));
      });
    });

    // 多层体积感积云 + 高空丝状卷云（双高度层视差 + 太阳体积透射 + Henyey-Greenstein 银边！）
    If(includeCloudsFlag.greaterThan(0.5).and(u.uCloudCoverage.greaterThan(0.01)).and(d.y.greaterThan(0.012)), () => {
      const windDrift = vec2(u.uTime.mul(0.0075), u.uTime.mul(-0.0038));

      // 主积云底面层（高度 h = 1.0）与云顶鼓包层（高度 h = 1.18，形成真实 3D 厚度视差！）
      const invYBase = float(1.0).div(d.y.add(0.12));
      const invYTop = float(1.18).div(d.y.add(0.14));
      const uvBase = d.xz.mul(invYBase).mul(0.42).add(windDrift);
      const uvTop = d.xz.mul(invYTop).mul(0.42).add(windDrift.mul(1.06));

      const macroBase = skyFbmTSL(uvBase.mul(0.85));
      const billowBase = skyFbmTSL(uvBase.mul(2.4).add(vec2(macroBase.mul(1.1))));
      const shapeBase = macroBase.mul(0.66).add(billowBase.mul(0.44));

      const macroTop = skyFbmTSL(uvTop.mul(0.85).add(vec2(0.15, -0.08)));
      const shapeTop = macroTop.mul(0.68).add(skyFbmTSL(uvTop.mul(2.2)).mul(0.38));

      const threshold = mix(0.78, 0.35, u.uCloudCoverage);
      const dBase = smoothstep(threshold, threshold.add(0.20), shapeBase);
      const dTop = smoothstep(threshold.add(0.04), threshold.add(0.24), shapeTop);
      const cloudDensity = clamp(max(dBase, dTop.mul(0.92)), 0.0, 1.0);

      // 沿太阳方向两步采样的物理光学厚度（Beer-Powder 体积散射！）
      const sunStep = normalize(sunDir.xz.add(vec2(0.0001))).mul(0.095);
      const s1 = skyFbmTSL(uvBase.add(sunStep).mul(0.85)).mul(0.66).add(skyFbmTSL(uvBase.add(sunStep).mul(2.2)).mul(0.38));
      const s2 = skyFbmTSL(uvTop.add(sunStep.mul(2.1)).mul(0.85));
      const opticalDepth = max(0.0, s1.sub(shapeBase).mul(2.4).add(s2.sub(0.45).mul(1.2)));
      const beer = exp(opticalDepth.mul(-2.2));
      // 云顶更亮、云底沉着
      const verticalGrad = clamp(float(0.45).add(dTop.sub(dBase).mul(0.95)).add(beer.mul(0.55)), 0.14, 1.0);

      // Henyey-Greenstein 太阳前向银边散射（Silver Lining）
      const hgPhase = pow(max(sunCos, 0.0), 8.0).mul(0.65).add(pow(max(sunCos, 0.0), 32.0).mul(0.75));

      const cloudLit = mix(vec3(1.0, 0.99, 0.97), u.uSunColor.mul(1.45), 0.48).mul(float(0.62).add(u.uSunIntensity.mul(0.58))).toVar();
      const cloudShadow = mix(u.uSkyZenithColor.mul(0.82), vec3(0.30, 0.37, 0.48), 0.45).mul(float(0.52).add(u.uSunIntensity.mul(0.35))).toVar();

      If(u.uNightFactor.greaterThan(0.05), () => {
        cloudLit.assign(mix(cloudLit, vec3(0.15, 0.21, 0.34), u.uNightFactor));
        cloudShadow.assign(mix(cloudShadow, vec3(0.03, 0.05, 0.10), u.uNightFactor));
      });

      const cloudCol = mix(cloudShadow, cloudLit, verticalGrad).toVar();
      // 太阳穿透云缘的高亮银/金边
      cloudCol.addAssign(
        u.uSunColor
          .mul(hgPhase)
          .mul(float(0.45).add(float(1.0).sub(cloudDensity).mul(0.85)))
          .mul(u.uSunIntensity)
          .mul(float(1.0).sub(u.uNightFactor.mul(0.85)))
      );

      // 高空丝状卷云（独立高空层）
      const cirrusUv = d.xz.mul(float(1.45).div(d.y.add(0.16))).mul(vec2(0.55, 1.85)).add(windDrift.mul(0.42));
      const cirrus = skyFbmTSL(cirrusUv.add(vec2(4.1, 2.7)));
      const cirrusMask = smoothstep(0.62, 0.88, cirrus).mul(0.28).mul(u.uCloudCoverage);

      const horizonFade = smoothstep(0.015, 0.15, d.y);
      const totalAlpha = clamp(cloudDensity.mul(0.92).add(cirrusMask).mul(horizonFade), 0.0, 0.95);
      col.assign(mix(col, cloudCol, totalAlpha));
    });

    // 地平线以下反射过渡
    If(d.y.lessThan(0.0), () => {
      const downT = smoothstep(0.0, -0.35, d.y);
      col.assign(mix(u.uSkyHorizonColor.mul(0.86), u.uGroundBounceColor, downT));
    });

    return col;
  });

  // 3. 统一通透线性大气透视（近中景清晰锐利，远景平稳融入海天一线）
  const applyAerialPerspective = Fn(([colorIn, worldPos, camPos]) => {
    const toFrag = worldPos.sub(camPos);
    const dist = length(toFrag);
    const viewDir = toFrag.div(max(dist, 0.0001));

    const effDist = max(0.0, dist.sub(60.0));
    const heightAtten = exp(max(worldPos.y, 0.0).mul(-0.022));
    const fogDensity = float(0.00032).mul(u.uHazeDensity).mul(float(0.55).add(heightAtten.mul(0.45)));
    const fogFactor = clamp(
      float(1.0).sub(exp(effDist.mul(fogDensity).negate())).add(smoothstep(950.0, 2250.0, dist).mul(0.96)),
      0.0,
      1.0
    );

    const fogColor = evalAtmosphereBase(vec3(viewDir.x, max(viewDir.y, 0.015), viewDir.z));
    return mix(colorIn, fogColor, fogFactor);
  });

  return {
    evalAtmosphereBase,
    sampleSkyColor,
    applyAerialPerspective,
  };
}

export function createSkyNodeMaterial(skyLib) {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'WebGPUAtmosphericSkyMaterial';
  mat.side = THREE.BackSide;
  mat.depthWrite = false;
  mat.fog = false;
  mat.colorNode = vec4(skyLib.sampleSkyColor(normalize(positionLocal), float(1.0), float(1.0)), 1.0);
  return mat;
}
