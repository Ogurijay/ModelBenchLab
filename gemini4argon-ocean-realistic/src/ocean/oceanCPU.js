// CPU 低频逆 FFT 海洋副本：从同一份 h0 和 omega 提取中心 M×M 低频子集，
// 实时求取任意世界坐标 (x, z) 的波高、法线、拉格朗日水质点速度与雅可比泡沫。

import { REPEAT_PERIOD } from './spectrum.js';
import { ifft2D } from './fft.js';

export class OceanCPU {
  constructor(cascades, { M = 64, activeCascades = 2 } = {}) {
    this.M = M;
    this.activeCascades = Math.min(activeCascades, cascades.length);
    this.time = 0;
    this.choppiness = 1.25;

    this.layers = [];
    for (let c = 0; c < this.activeCascades; c++) {
      const src = cascades[c];
      const N = src.N;
      const subH0 = new Float32Array(M * M * 4);
      const subOmega = new Float32Array(M * M);
      const offset = (N - M) >> 1;

      for (let j = 0; j < M; j++) {
        for (let i = 0; i < M; i++) {
          const srcIdx = (j + offset) * N + (i + offset);
          const dstIdx = j * M + i;
          subOmega[dstIdx] = src.omega[srcIdx];
          subH0[dstIdx * 4 + 0] = src.h0[srcIdx * 4 + 0];
          subH0[dstIdx * 4 + 1] = src.h0[srcIdx * 4 + 1];
          subH0[dstIdx * 4 + 2] = src.h0[srcIdx * 4 + 2];
          subH0[dstIdx * 4 + 3] = src.h0[srcIdx * 4 + 3];
        }
      }

      this.layers.push({
        L: src.L,
        M,
        h0: subH0,
        omega: subOmega,
        // 打包两路复数 IFFT:
        // pair0: re = Dx, im = Dz
        // pair1: re = Dy, im = Vz_or_slope
        dxRe: new Float32Array(M * M),
        dzIm: new Float32Array(M * M),
        dyRe: new Float32Array(M * M),
        vyIm: new Float32Array(M * M),
        sxRe: new Float32Array(M * M),
        szIm: new Float32Array(M * M),
        scratchRe: new Float32Array(M * M),
        scratchIm: new Float32Array(M * M)
      });
    }
  }

  updateCascades(cascades) {
    const M = this.M;
    for (let c = 0; c < this.activeCascades; c++) {
      const src = cascades[c];
      const N = src.N;
      const layer = this.layers[c];
      const offset = (N - M) >> 1;
      for (let j = 0; j < M; j++) {
        for (let i = 0; i < M; i++) {
          const srcIdx = (j + offset) * N + (i + offset);
          const dstIdx = j * M + i;
          layer.omega[dstIdx] = src.omega[srcIdx];
          layer.h0[dstIdx * 4 + 0] = src.h0[srcIdx * 4 + 0];
          layer.h0[dstIdx * 4 + 1] = src.h0[srcIdx * 4 + 1];
          layer.h0[dstIdx * 4 + 2] = src.h0[srcIdx * 4 + 2];
          layer.h0[dstIdx * 4 + 3] = src.h0[srcIdx * 4 + 3];
        }
      }
    }
  }

  update(time, choppiness = 1.25) {
    this.time = time;
    this.choppiness = choppiness;
    const tMod = ((time % REPEAT_PERIOD) + REPEAT_PERIOD) % REPEAT_PERIOD;
    const M = this.M;
    const half = M >> 1;

    for (let c = 0; c < this.activeCascades; c++) {
      const layer = this.layers[c];
      const { L, h0, omega, dxRe, dzIm, dyRe, vyIm, sxRe, szIm, scratchRe, scratchIm } = layer;
      const dk = (2.0 * Math.PI) / L;

      for (let j = 0; j < M; j++) {
        const nz = j - half;
        const kz = nz * dk;
        for (let i = 0; i < M; i++) {
          const nx = i - half;
          const kx = nx * dk;
          const k = Math.hypot(kx, kz);
          const idx = j * M + i;

          const w = omega[idx];
          const wt = w * tMod;
          const cosWt = Math.cos(wt);
          const sinWt = Math.sin(wt);

          const h0r = h0[idx * 4 + 0];
          const h0i = h0[idx * 4 + 1];
          const h0mr = h0[idx * 4 + 2];
          const h0mi = h0[idx * 4 + 3];

          // h~(k, t) = h0(k) e^{iwt} + h0^*(-k) e^{-iwt}
          const hr = (h0r + h0mr) * cosWt - (h0i - h0mi) * sinWt;
          const hi = (h0r - h0mr) * sinWt + (h0i + h0mi) * cosWt;

          // dh~/dt = i w (h0 e^{iwt} - h0^*(-k) e^{-iwt})
          const dhr = -w * ((h0r + h0mr) * sinWt + (h0i - h0mi) * cosWt);
          const dhi =  w * ((h0r - h0mr) * cosWt - (h0i + h0mi) * sinWt);

          // Dy + i * dDy/dt
          dyRe[idx] = hr - dhi;
          vyIm[idx] = hi + dhr;

          if (k > 1e-6) {
            const invK = 1.0 / k;
            // Dx = -i (kx/k) h~ = (kx/k) hi - i (kx/k) hr
            const dxr = (kx * invK) * hi;
            const dxi = -(kx * invK) * hr;
            const dzr = (kz * invK) * hi;
            const dzi = -(kz * invK) * hr;
            // 打包 Dx + i Dz
            dxRe[idx] = dxr - dzi;
            dzIm[idx] = dxi + dzr;

            // 斜率 i kx h~ = -kx hi + i kx hr
            const sxr = -kx * hi;
            const sxi =  kx * hr;
            const szr = -kz * hi;
            const szi =  kz * hr;
            sxRe[idx] = sxr - szi;
            szIm[idx] = sxi + szr;
          } else {
            dxRe[idx] = 0;
            dzIm[idx] = 0;
            sxRe[idx] = 0;
            szIm[idx] = 0;
          }
        }
      }

      ifft2D(dyRe, vyIm, M, scratchRe, scratchIm);
      ifft2D(dxRe, dzIm, M, scratchRe, scratchIm);
      ifft2D(sxRe, szIm, M, scratchRe, scratchIm);
    }
  }

  _sampleLayerEulerian(layer, x, z) {
    const { M, L, dyRe, vyIm, dxRe, dzIm, sxRe, szIm } = layer;
    // 将世界坐标映射到 [0, M)
    let u = ((x / L) % 1.0);
    if (u < 0) u += 1.0;
    let v = ((z / L) % 1.0);
    if (v < 0) v += 1.0;

    const fx = u * M;
    const fz = v * M;
    const x0 = Math.floor(fx) & (M - 1);
    const z0 = Math.floor(fz) & (M - 1);
    const x1 = (x0 + 1) & (M - 1);
    const z1 = (z0 + 1) & (M - 1);
    const tx = fx - Math.floor(fx);
    const tz = fz - Math.floor(fz);

    const i00 = z0 * M + x0;
    const i10 = z0 * M + x1;
    const i01 = z1 * M + x0;
    const i11 = z1 * M + x1;

    const w00 = (1 - tx) * (1 - tz);
    const w10 = tx * (1 - tz);
    const w01 = (1 - tx) * tz;
    const w11 = tx * tz;

    return {
      dx: (dxRe[i00] * w00 + dxRe[i10] * w10 + dxRe[i01] * w01 + dxRe[i11] * w11) * this.choppiness,
      dz: (dzIm[i00] * w00 + dzIm[i10] * w10 + dzIm[i01] * w01 + dzIm[i11] * w11) * this.choppiness,
      dy: dyRe[i00] * w00 + dyRe[i10] * w10 + dyRe[i01] * w01 + dyRe[i11] * w11,
      vy: vyIm[i00] * w00 + vyIm[i10] * w10 + vyIm[i01] * w01 + vyIm[i11] * w11,
      sx: sxRe[i00] * w00 + sxRe[i10] * w10 + sxRe[i01] * w01 + sxRe[i11] * w11,
      sz: szIm[i00] * w00 + szIm[i10] * w10 + szIm[i01] * w01 + szIm[i11] * w11
    };
  }

  /**
   * 迭代反求拉格朗日水平位移 (x - Dx, z - Dz)，返回世界坐标 (x, z) 处的精确海面状态
   */
  sample(x, z) {
    let qx = x;
    let qz = z;

    const chopWeights = [1.0, 0.58];
    const heightWeights = [1.0, 0.52];

    for (let iter = 0; iter < 3; iter++) {
      let totalDx = 0;
      let totalDz = 0;
      for (let c = 0; c < this.activeCascades; c++) {
        const s = this._sampleLayerEulerian(this.layers[c], qx, qz);
        const cw = chopWeights[c] ?? 0.5;
        totalDx += s.dx * cw;
        totalDz += s.dz * cw;
      }
      qx = x - totalDx;
      qz = z - totalDz;
    }

    let height = 0;
    let vy = 0;
    let sx = 0;
    let sz = 0;
    let dx = 0;
    let dz = 0;
    for (let c = 0; c < this.activeCascades; c++) {
      const s = this._sampleLayerEulerian(this.layers[c], qx, qz);
      const hw = heightWeights[c] ?? 0.5;
      const cw = chopWeights[c] ?? 0.5;
      height += s.dy * hw;
      vy += s.vy * hw;
      sx += s.sx * hw;
      sz += s.sz * hw;
      dx += s.dx * cw;
      dz += s.dz * cw;
    }

    const nx = -sx;
    const ny = 1.0;
    const nz = -sz;
    const invLen = 1.0 / Math.hypot(nx, ny, nz);

    return {
      height,
      normal: [nx * invLen, ny * invLen, nz * invLen],
      velocity: [dx * 0.65, Math.max(-10, Math.min(10, vy)), dz * 0.65]
    };
  }

  heightAt(x, z) {
    return this.sample(x, z).height;
  }
}
