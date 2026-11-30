// Stockham 1D / 2D 逆快速傅里叶变换（无位反转开销，与 GPU 蝶形着色器严格同构）

/**
 * 原位或乒乓 1D 复数逆 FFT（未除以 N，符合 Tessendorf 离散谱求和定义：
 *   f(x) = Σ_k F(k) exp(+i k·x)
 * ）
 */
export function stockhamIFFT1D(reIn, imIn, reOut, imOut, N, stride, offset) {
  const stages = Math.round(Math.log2(N));
  let srcRe = reIn;
  let srcIm = imIn;
  let dstRe = reOut;
  let dstIm = imOut;

  for (let s = 0; s < stages; s++) {
    const m = 1 << s;
    const halfN = N >> 1;
    for (let p = 0; p < halfN; p++) {
      const k = p & (m - 1);
      const j = ((p - k) << 1) + k;
      const angle = (Math.PI * k) / m; // +i 2π k / (2m) 用于逆变换
      const wr = Math.cos(angle);
      const wi = Math.sin(angle);

      const i0 = offset + (p) * stride;
      const i1 = offset + (p + halfN) * stride;
      const aRe = srcRe[i0];
      const aIm = srcIm[i0];
      const bRe = srcRe[i1];
      const bIm = srcIm[i1];

      const bwRe = bRe * wr - bIm * wi;
      const bwIm = bRe * wi + bIm * wr;

      const o0 = offset + j * stride;
      const o1 = offset + (j + m) * stride;
      dstRe[o0] = aRe + bwRe;
      dstIm[o0] = aIm + bwIm;
      dstRe[o1] = aRe - bwRe;
      dstIm[o1] = aIm - bwIm;
    }
    const tmpRe = srcRe; srcRe = dstRe; dstRe = tmpRe;
    const tmpIm = srcIm; srcIm = dstIm; dstIm = tmpIm;
  }

  if (srcRe !== reIn) {
    for (let i = 0; i < N; i++) {
      const idx = offset + i * stride;
      reIn[idx] = srcRe[idx];
      imIn[idx] = srcIm[idx];
    }
  }
}

/**
 * 二维复数逆 FFT（先按行再按列执行 Stockham IFFT，并乘上中心化交错符号 (-1)^(x+y)）
 */
export function ifft2D(re, im, N, scratchRe, scratchIm) {
  const sRe = scratchRe || new Float32Array(N * N);
  const sIm = scratchIm || new Float32Array(N * N);

  // 水平行变换
  for (let row = 0; row < N; row++) {
    stockhamIFFT1D(re, im, sRe, sIm, N, 1, row * N);
  }
  // 垂直列变换
  for (let col = 0; col < N; col++) {
    stockhamIFFT1D(re, im, sRe, sIm, N, N, col);
  }
  // 频谱网格原点在 N/2，乘以 (-1)^(x+y) 还原空间相位
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const sign = ((x + y) & 1) ? -1.0 : 1.0;
      const idx = y * N + x;
      re[idx] *= sign;
      im[idx] *= sign;
    }
  }
}
