// 沙漠浅滩地形与海岸冲刷 Swash TSL 节点函数库（与 src/math/terrain.js & waves.js 100% 数学同源）
import {
  Fn,
  If,
  abs,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  pow,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec4,
} from 'three/tsl';

export const tHash21TSL = Fn(([p]) => {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123));
});

export const tValueNoiseTSL = Fn(([p]) => {
  const i = floor(p).toVar();
  const f = fract(p).toVar();
  const u = f.mul(f).mul(vec2(3.0).sub(f.mul(2.0))).toVar();
  const a = tHash21TSL(i);
  const b = tHash21TSL(i.add(vec2(1.0, 0.0)));
  const c = tHash21TSL(i.add(vec2(0.0, 1.0)));
  const d = tHash21TSL(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
});

export const getShorelineZTSL = Fn(([x]) => {
  const sz = sin(x.mul(0.0115).add(0.35))
    .mul(13.5)
    .add(sin(x.mul(0.024).sub(1.15)).mul(7.0))
    .add(cos(x.mul(0.052).add(0.65)).mul(2.8))
    .toVar();

  const spitDx = x.sub(74.0).div(42.0);
  sz.addAssign(exp(spitDx.mul(spitDx).negate()).mul(16.5));

  const headDx = x.add(86.0).div(36.0);
  sz.addAssign(exp(headDx.mul(headDx).negate()).mul(9.5));

  return sz;
});

const tDuneRidgeTSL = Fn(([p, sharpness]) => {
  const skewed = p.add(sin(p).mul(0.36)).add(sin(p.mul(2.0)).mul(0.09));
  const s = sin(skewed);
  return float(1.0).sub(sqrt(s.mul(s).add(sharpness)));
});

export const getTerrainHeightTSL = Fn(([xz]) => {
  const x = xz.x;
  const z = xz.y;
  const shoreZ = getShorelineZTSL(x);
  const d = z.sub(shoreZ).toVar();

  const h = float(0.0).toVar();

  If(d.greaterThanEqual(0.0), () => {
    const shoalDrop = d.mul(-0.033);
    const midDrop = max(0.0, d.sub(28.0)).mul(-0.068).mul(smoothstep(22.0, 75.0, d));
    const deepDrop = max(0.0, d.sub(95.0)).mul(-0.085).mul(smoothstep(85.0, 210.0, d));
    h.assign(max(shoalDrop.add(midDrop).add(deepDrop), -46.0));
  }).Else(() => {
    const landDist = d.negate();
    const beachSlope = landDist.mul(0.044);
    const bermT = landDist.sub(13.5).div(7.5);
    const berm = exp(bermT.mul(bermT).negate()).mul(0.34);
    const desertBase = max(0.0, landDist.sub(22.0)).mul(0.042).mul(smoothstep(18.0, 85.0, landDist));
    h.assign(beachSlope.add(berm).add(desertBase));
  });

  // 浅滩水下沙洲与潮汐浅沟
  const shoalBand = smoothstep(4.0, 18.0, d).mul(float(1.0).sub(smoothstep(48.0, 92.0, d))).toVar();
  If(shoalBand.greaterThan(0.0001), () => {
    const barWarp = sin(x.mul(0.022).add(0.5)).mul(8.5).add(cos(x.mul(0.047)).mul(4.0));
    const b1t = d.sub(barWarp.mul(0.45).add(25.0)).div(9.5);
    const b2t = d.sub(float(52.0).sub(barWarp.mul(0.35))).div(13.0);
    const bar1 = exp(b1t.mul(b1t).negate());
    const bar2 = exp(b2t.mul(b2t).negate());
    const chT = x.sub(10.0).sub(d.mul(0.18)).div(15.0);
    const channelCut = exp(chT.mul(chT).negate());
    const shoalMod = bar1.mul(0.48).add(bar2.mul(0.62)).mul(float(1.0).sub(channelCut.mul(0.52)));
    const subRip = tValueNoiseTSL(xz.mul(0.09)).sub(0.5).mul(0.14);
    h.addAssign(shoalBand.mul(shoalMod.add(subRip)));
  });

  // 微型海滩弧（Beach Cusps）
  const cT = d.div(11.0);
  const cuspBand = exp(cT.mul(cT).negate());
  h.addAssign(cuspBand.mul(0.085).mul(sin(x.mul(0.19).add(sin(x.mul(0.04)).mul(0.4)))));

  // 沙漠风成沙丘群
  const foreduneMask = smoothstep(-13.0, -42.0, d).toVar();
  If(foreduneMask.greaterThan(0.0001), () => {
    const rx1 = x.mul(0.86).add(z.mul(0.51));
    const rz1 = x.mul(-0.51).add(z.mul(0.86));
    const warpA = sin(rx1.mul(0.014).add(0.7)).mul(14.0).add(cos(rz1.mul(0.019).sub(0.4)).mul(6.5));
    const warpB = sin(rz1.mul(0.017).add(1.2)).mul(9.0).sub(sin(rx1.mul(0.023)).mul(5.0));

    const forePhase = rz1.add(warpB.mul(0.65)).mul(0.082).add(sin(rx1.add(warpA).mul(0.032)).mul(0.45));
    const foreRidge = tDuneRidgeTSL(forePhase, float(0.035));
    const foreMod = float(0.65).add(tValueNoiseTSL(xz.mul(0.015).add(vec2(3.1, -2.4))).mul(0.35));
    h.addAssign(foreduneMask.mul(foreRidge).mul(5.8).mul(foreMod));

    const megaDuneMask = smoothstep(-30.0, -92.0, d).toVar();
    If(megaDuneMask.greaterThan(0.0001), () => {
      const megaPhase1 = rz1.mul(0.78).add(rx1.mul(0.28)).add(warpA.mul(1.15)).mul(0.036);
      const megaRidge1 = tDuneRidgeTSL(megaPhase1, float(0.032));
      const megaPhase2 = rx1.mul(0.65).sub(rz1.mul(0.42)).add(warpB.mul(1.25)).mul(0.024).add(1.4);
      const megaRidge2 = tDuneRidgeTSL(megaPhase2, float(0.036));

      const combinedMega = max(megaRidge1.mul(0.88), megaRidge2.mul(0.76)).add(megaRidge1.mul(megaRidge2).mul(0.26));
      const macroAmp = float(14.5).add(tValueNoiseTSL(xz.mul(0.0055).add(vec2(7.2, 1.8))).mul(15.5));
      const depthBoost = float(1.0).add(smoothstep(-95.0, -340.0, d).mul(0.45));
      h.addAssign(megaDuneMask.mul(combinedMega).mul(macroAmp).mul(depthBoost));

      const p1x = x.sub(52.0).div(58.0);
      const p1z = z.add(96.0).div(48.0);
      const peak1 = exp(p1x.mul(p1x).add(p1z.mul(p1z)).negate());
      const p2x = x.add(76.0).div(66.0);
      const p2z = z.add(124.0).div(56.0);
      const peak2 = exp(p2x.mul(p2x).add(p2z.mul(p2z)).negate());
      h.addAssign(megaDuneMask.mul(peak1.mul(11.5).add(peak2.mul(13.0))));
    });

    const mediumSand = tValueNoiseTSL(xz.mul(0.042)).sub(0.5).mul(0.65);
    h.addAssign(foreduneMask.mul(mediumSand));
  });

  return h;
});

// 海岸冲刷水舌（Swash Run-up）TSL 同源实现
// 返回 vec4(swashLift, maxRunupHeight, retreatFoam, swashZone)
export const computeSwashTSL = Fn(([xz, timeNode, waveAmpNode]) => {
  const shoreZ = getShorelineZTSL(xz.x);
  const d = xz.y.sub(shoreZ);
  const swashZone = smoothstep(-18.0, -4.0, d).mul(float(1.0).sub(smoothstep(10.0, 28.0, d)));

  const alongShift = sin(xz.x.mul(0.042).add(0.6)).mul(0.9).add(cos(xz.x.mul(0.095).sub(0.8)).mul(0.45));
  const p1 = d.mul(0.24).add(timeNode.mul(0.92)).add(alongShift);
  const p2 = d.mul(0.16).add(timeNode.mul(0.58)).sub(alongShift.mul(0.7)).add(1.9);

  const s1 = sin(p1.add(sin(p1).mul(0.32)));
  const s2 = sin(p2.add(sin(p2).mul(0.25)));
  const combined = s1.mul(0.64).add(s2.mul(0.36));

  const ampScale = clamp(waveAmpNode, 0.25, 1.8).mul(0.24);
  const lift = swashZone.mul(float(0.38).add(combined.mul(0.62))).mul(ampScale);

  const maxRunupHeight = float(0.28).add(min(waveAmpNode, 1.8).mul(0.36)).add(sin(xz.x.mul(0.08)).mul(0.06));
  const deriv = cos(p1).mul(0.64).add(cos(p2).mul(0.36));
  const retreatFoam = swashZone.mul(smoothstep(-0.2, 0.75, combined)).mul(smoothstep(0.35, -0.55, deriv));

  return vec4(lift, maxRunupHeight, retreatFoam, swashZone);
});
