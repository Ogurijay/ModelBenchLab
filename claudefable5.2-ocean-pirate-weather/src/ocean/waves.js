// 波谱波库：四级级联的"稀疏谱"。
// 每级是一块边长 L 的周期贴片，波矢取整数格点 (nx,nz)·2π/L，因此贴片严格无缝；
// 波库（方向、波数、初相）固定，天气只改变各波的振幅——风速/风向/涌浪变化时海面连续过渡，没有相位跳变。
// GPU（cascades.js）与 CPU（sample，用于浮力）读取同一份数据，两端解析一致。
import { TAU, clamp, mulberry, angDiff } from '../core/util.js';

const G = 9.81;
const ALPHA = 0.0065; // Phillips 饱和常数（按有限风区略低于 PM 的 0.0081）

export const CASCADES = [
  { L: 1024, nMin: 2, nMax: 60, count: 128 }, // 512 m … 17 m   涌浪与主风浪
  { L: 128, nMin: 7.6, nMax: 60, count: 128 }, // 17 m … 2.1 m   风浪
  { L: 16, nMin: 7.6, nMax: 60, count: 96 }, //   2.1 m … 0.27 m 短波
  { L: 2.9, nMin: 9, nMax: 54, count: 64 }, //    0.32 m … 5 cm  毛细波（仅法线）
];
export const MAXN = 128;

export class WaveBank {
  constructor(seed = 20261202) {
    const rand = mulberry(seed);
    this.data = new Float32Array(MAXN * 8 * 4); // 每级两行：(nx,nz,amp,phase) / (kx,kz,dx,dz)
    this.cascades = CASCADES.map((c) => {
      const waves = [];
      const seen = new Set();
      const R = Math.log(c.nMax / c.nMin);
      for (let i = 0; i < c.count; i++) {
        for (let tries = 0; tries < 24; tries++) {
          const m = c.nMin * Math.exp((R * (i + rand())) / c.count);
          const ang = TAU * ((i * 0.6180339887 + rand() * 0.35) % 1);
          const nx = Math.round(m * Math.cos(ang));
          const nz = Math.round(m * Math.sin(ang));
          if (nx === 0 && nz === 0) continue;
          const key = nx + ',' + nz;
          if (seen.has(key)) continue;
          seen.add(key);
          const n = Math.hypot(nx, nz);
          const k = (TAU * n) / c.L;
          waves.push({
            nx, nz, k,
            kx: (TAU * nx) / c.L, kz: (TAU * nz) / c.L,
            dx: nx / n, dz: nz / n,
            omega: Math.sqrt(G * k * (1 + (k / 363) ** 2)), // 含表面张力修正
            phi: rand() * TAU,
            ang: Math.atan2(nz, nx),
            dlnk: R / c.count,
            amp: 0,
          });
          break;
        }
      }
      waves.sort((a, b) => a.k - b.k);
      return { ...c, waves };
    });
    this.counts = [0, 0, 0, 0];
    this.variance = [0, 0, 0, 0]; // 各级斜率方差
    this.hs = 0; // 有效波高（前两级）
    this.peakLen = 0;
    this.chop = 1;
    const cap = CASCADES[0].count + CASCADES[1].count;
    const f = () => new Float64Array(cap);
    this.s = { kx: f(), kz: f(), dx: f(), dz: f(), amp: f(), ph: f(), om: f() };
    this.nAct = 0;
    this.nLong = 0;
  }

  /**
   * @param {number} time 秒
   * @param {{wind:number, windDir:number, swell:number, swellDir:number, swellLen?:number, waveScale:number, chop:number}} p
   *   windDir/swellDir 为波浪传播方向（弧度，xz 平面内 (cos,sin)）
   */
  update(time, p) {
    const U = Math.max(p.wind, 0.6);
    const lamP = Math.min(0.42 * U * U, 210);
    const alpha = ALPHA * (1 + 0.75 * clamp((U - 8) / 16, 0, 1)); // 风越强、海越年轻越陡
    const kp = TAU / lamP;
    this.peakLen = lamP;
    this.chop = p.chop;
    const rip = clamp(0.35 + U / 11, 0.3, 2.3);
    const cap = clamp((U - 1) / 5, 0, 1);
    const ks = TAU / (p.swellLen || 190);
    const m0s = (p.swell / 4) ** 2;
    let m0 = 0;
    let sIdx = 0;
    this.nLong = 0;

    for (let ci = 0; ci < 4; ci++) {
      const { waves } = this.cascades[ci];
      // 涌浪权重归一
      let gSum = 0;
      if (ci === 0 && m0s > 0) {
        for (const w of waves) {
          const l = Math.log(w.k / ks);
          const c = Math.cos(angDiff(w.ang, p.swellDir) / 2);
          w._g = Math.exp(-(l * l) / 0.08) * Math.pow(c * c, 40);
          gSum += w._g;
        }
      }
      let maxA = 0, maxS = 0;
      for (const w of waves) {
        const kr = kp / w.k;
        const S = (alpha / (2 * w.k ** 3)) * Math.exp(-1.25 * kr * kr);
        const s = clamp(13 * Math.pow(w.k / kp, -1.1), 1.5, 13);
        const c = Math.cos(angDiff(w.ang, p.windDir) / 2);
        const D = (Math.sqrt(s + 0.3) / (2 * Math.sqrt(Math.PI))) * Math.pow(c * c, s);
        let E = S * w.k * w.dlnk * D * TAU;
        if (ci >= 2) E *= rip * rip;
        if (ci === 3) E *= cap * cap;
        let a = Math.sqrt(2 * E) * (ci < 2 ? p.waveScale : Math.sqrt(p.waveScale));
        if (ci === 0 && gSum > 0) a = Math.hypot(a, Math.sqrt((2 * m0s * w._g) / gSum));
        a = Math.min(a, 0.33 / w.k);
        w.amp = a;
        if (a > maxA) maxA = a;
        if (a * w.k > maxS) maxS = a * w.k;
      }
      let n = 0, varc = 0;
      const rowA = ci * 2 * MAXN * 4, rowB = (ci * 2 + 1) * MAXN * 4;
      const d = this.data;
      for (const w of waves) {
        if (w.amp < 0.015 * maxA && w.amp * w.k < 0.04 * maxS) continue;
        const ph = (w.phi - ((w.omega * time) % TAU) + TAU) % TAU;
        d[rowA + n * 4] = w.nx; d[rowA + n * 4 + 1] = w.nz; d[rowA + n * 4 + 2] = w.amp; d[rowA + n * 4 + 3] = ph;
        d[rowB + n * 4] = w.kx; d[rowB + n * 4 + 1] = w.kz; d[rowB + n * 4 + 2] = w.dx; d[rowB + n * 4 + 3] = w.dz;
        varc += 0.5 * (w.amp * w.k) ** 2;
        if (ci < 2) {
          m0 += 0.5 * w.amp * w.amp;
          const s = this.s;
          s.kx[sIdx] = w.kx; s.kz[sIdx] = w.kz; s.dx[sIdx] = w.dx; s.dz[sIdx] = w.dz;
          s.amp[sIdx] = w.amp; s.ph[sIdx] = ph; s.om[sIdx] = w.omega;
          sIdx++;
          if (w.k < TAU / 5) this.nLong = sIdx;
        }
        n++;
      }
      this.counts[ci] = n;
      this.variance[ci] = varc;
    }
    this.nAct = sIdx;
    this.hs = 4 * Math.sqrt(m0);
  }

  /**
   * CPU 采样世界坐标 (x,z) 处的水面：高度、斜率法线分量、水质点速度。
   * 先做不动点迭代反解水平位移（Gerstner 尖峰），再累加。
   */
  sample(x, z, out, n = this.nAct, iters = 2) {
    const { kx, kz, dx, dz, amp, ph, om } = this.s;
    const chop = this.chop;
    let qx = x, qz = z;
    for (let it = 0; it < iters; it++) {
      let Dx = 0, Dz = 0;
      for (let i = 0; i < n; i++) {
        const s = Math.sin(kx[i] * qx + kz[i] * qz + ph[i]) * amp[i];
        Dx -= dx[i] * s; Dz -= dz[i] * s;
      }
      qx = x - chop * Dx; qz = z - chop * Dz;
    }
    let h = 0, hx = 0, hz = 0, vx = 0, vy = 0, vz = 0;
    for (let i = 0; i < n; i++) {
      const th = kx[i] * qx + kz[i] * qz + ph[i];
      const a = amp[i], s = Math.sin(th) * a, c = Math.cos(th) * a;
      h += c;
      hx -= kx[i] * s; hz -= kz[i] * s;
      vy += om[i] * s;
      vx += dx[i] * om[i] * c; vz += dz[i] * om[i] * c;
    }
    out.h = h; out.nx = -hx; out.nz = -hz;
    out.vx = chop * vx; out.vy = vy; out.vz = chop * vz;
    return out;
  }

  height(x, z) {
    return this.sample(x, z, _tmp, this.nAct, 2).h;
  }
}
const _tmp = { h: 0, nx: 0, nz: 0, vx: 0, vy: 0, vz: 0 };
