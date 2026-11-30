// 海洋模拟统一门面：管理三级 Cascade 波谱生成、平滑海况过渡、GPU FFT 与 CPU 同步副本
import { CASCADES, buildCascadeSpectrum, computeSeaMetrics } from './spectrum.js';
import { OceanGPU } from './oceanGPU.js';
import { OceanCPU } from './oceanCPU.js';

export class Ocean {
  constructor(renderer, { N = 256, cpuM = 64, sea = {}, seed = 20261029 } = {}) {
    this.renderer = renderer;
    this.N = N;
    this.cpuM = cpuM;
    this.seed = seed;
    this.time = 0;

    this.currentSea = { ...sea };
    this.targetSea = { ...sea };

    this.cascades = CASCADES.map((c) => buildCascadeSpectrum(N, c, this.currentSea, seed));
    this.targetCascades = null;
    this.transitionAlpha = 1.0;
    this.transitionDuration = 2.4;

    this.gpu = renderer ? new OceanGPU(renderer, this.cascades, { N }) : null;
    this.cpu = new OceanCPU(this.cascades, { M: cpuM, activeCascades: 2 });
    this.metrics = computeSeaMetrics(this.currentSea);

    // 先跑一帧初始状态
    this.update(0.016, { choppiness: this.currentSea.choppiness ?? 1.28 });
  }

  /**
   * 设定目标海况参数，支持立即重建或 2.4 秒平滑频谱插值过渡
   */
  setSea(nextSea, { immediate = false, duration = 2.2 } = {}) {
    const merged = { ...this.currentSea, ...nextSea };
    this.targetSea = merged;
    this.metrics = computeSeaMetrics(merged);

    if (immediate) {
      this.currentSea = { ...merged };
      this.cascades = CASCADES.map((c) => buildCascadeSpectrum(this.N, c, this.currentSea, this.seed));
      this.targetCascades = null;
      this.transitionAlpha = 1.0;
      this.gpu?.updateCascadeData(this.cascades);
      this.cpu.updateCascades(this.cascades);
      return;
    }

    // 从当前插值状态作为新起点，平滑过渡到新目标谱
    this.targetCascades = CASCADES.map((c) => buildCascadeSpectrum(this.N, c, merged, this.seed));
    this.transitionDuration = Math.max(0.2, duration);
    this.transitionAlpha = 0.0;
  }

  update(dt, {
    timeScale = 1.0,
    paused = false,
    choppiness = this.currentSea.choppiness ?? 1.28,
    foamBias = 0.84,
    foamDecay = 1.2,
    foamGain = 1.05
  } = {}) {
    const safeDt = Math.min(0.05, Math.max(0.0, dt));
    if (!paused) {
      this.time += safeDt * timeScale;
    }

    if (this.targetCascades && this.transitionAlpha < 1.0) {
      const step = safeDt / this.transitionDuration;
      this.transitionAlpha = Math.min(1.0, this.transitionAlpha + step);
      const t = this.transitionAlpha;
      const blend = t * t * (3.0 - 2.0 * t);

      for (let c = 0; c < this.cascades.length; c++) {
        const curH0 = this.cascades[c].h0;
        const tgtH0 = this.targetCascades[c].h0;
        const rate = Math.min(1.0, safeDt * 3.5 + blend * 0.15);
        for (let i = 0; i < curH0.length; i++) {
          curH0[i] += (tgtH0[i] - curH0[i]) * rate;
        }
      }

      // 同步插值标量参数
      for (const k of Object.keys(this.targetSea)) {
        if (typeof this.targetSea[k] === 'number' && typeof this.currentSea[k] === 'number') {
          this.currentSea[k] += (this.targetSea[k] - this.currentSea[k]) * Math.min(1.0, safeDt * 3.0);
        }
      }

      this.gpu?.updateCascadeData(this.cascades);
      this.cpu.updateCascades(this.cascades);

      if (this.transitionAlpha >= 1.0) {
        this.currentSea = { ...this.targetSea };
        for (let c = 0; c < this.cascades.length; c++) {
          this.cascades[c].h0.set(this.targetCascades[c].h0);
        }
        this.gpu?.updateCascadeData(this.cascades);
        this.cpu.updateCascades(this.cascades);
        this.targetCascades = null;
      }
    }

    const chop = choppiness ?? this.currentSea.choppiness ?? 1.28;
    this.gpu?.update(this.time, paused ? 0.0 : safeDt, {
      choppiness: chop,
      foamBias,
      foamDecay,
      foamGain
    });
    this.cpu.update(this.time, chop);
  }

  sample(x, z) {
    return this.cpu.sample(x, z);
  }

  heightAt(x, z) {
    return this.cpu.heightAt(x, z);
  }

  getCascadeLengths() {
    return CASCADES.map((c) => c.L);
  }
}
