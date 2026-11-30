// 程序化周期平铺气泡与浪沫纹理（多层 Worley 胞状噪声 + 值噪声，无缝平铺）
import * as THREE from 'three';

function hash2(ix, iy, period) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function worleyPeriodic(u, v, cells) {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let minD2 = 10.0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx + hash2(ix + dx, iy + dy, cells);
      const cy = iy + dy + hash2(ix + dx + 97, iy + dy + 131, cells);
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d2 < minD2) minD2 = d2;
    }
  }
  return Math.min(1.0, Math.sqrt(minD2));
}

export function createFoamTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = worleyPeriodic(u, v, 12);
      const w2 = worleyPeriodic(u, v, 28);
      const w3 = worleyPeriodic(u, v, 64);

      // 气泡环与细密泡沫复合
      const bubble1 = Math.pow(Math.max(0, 1.0 - Math.abs(w1 - 0.52) * 2.4), 1.8);
      const bubble2 = Math.pow(Math.max(0, 1.0 - w2 * 0.95), 1.4);
      const fine = 1.0 - w3 * 0.65;

      const composite = Math.min(1.0, 0.38 * bubble1 + 0.36 * bubble2 + 0.34 * fine);
      const byte = Math.round(composite * 255);
      const idx = (y * size + x) * 4;
      data[idx + 0] = byte;
      data[idx + 1] = Math.round(Math.min(1.0, bubble2 * 0.7 + fine * 0.4) * 255);
      data[idx + 2] = Math.round(fine * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
