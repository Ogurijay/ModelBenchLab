// 程序化材质纹理生成器（无缝岩石噪波、细腻砌石纹理、甲板木纹与无网格伪影的微表面粗糙度贴图）
import * as THREE from 'three';

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoisePeriodic(x, y, period) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash(x0, y0);
  const b = hash(x1, y0);
  const c = hash(x0, y1);
  const d = hash(x1, y1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function createRockTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const u = y / size;
    for (let x = 0; x < size; x++) {
      const v = x / size;
      const n1 = valueNoisePeriodic(v * 8, u * 8, 8);
      const n2 = valueNoisePeriodic(v * 20, u * 20, 20);
      const n3 = valueNoisePeriodic(v * 48, u * 48, 48);
      const val = Math.round((0.42 * n1 + 0.35 * n2 + 0.23 * n3) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = Math.min(255, val + 5);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createMasonryTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const u = y / size;
    for (let x = 0; x < size; x++) {
      const v = x / size;
      const n1 = valueNoisePeriodic(v * 12, u * 12, 12);
      const n2 = valueNoisePeriodic(v * 32, u * 32, 32);
      const val = Math.round((0.86 + 0.09 * n1 + 0.05 * n2) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createPlankTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const planks = 10;
  const plankW = size / planks;
  for (let y = 0; y < size; y++) {
    const u = y / size;
    for (let x = 0; x < size; x++) {
      const p = Math.floor(x / plankW);
      const px = (x % plankW) / plankW;
      const seam = px < 0.05 ? 0.76 : 1.0;
      const wood = 0.88 + 0.09 * valueNoisePeriodic((x / size) * 24, u * 6, 24) + 0.03 * hash(p, 3);
      const v = Math.round(Math.min(1.0, seam * wood) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = v;
      data[idx + 1] = Math.round(v * 0.95);
      data[idx + 2] = Math.round(v * 0.88);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 细腻无网格线的船舶漆面微粗糙度贴图（消除砖墙状重复网格伪影）
 */
export function createHullPlateTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const u = y / size;
    for (let x = 0; x < size; x++) {
      const v = x / size;
      const n1 = valueNoisePeriodic(v * 10, u * 10, 10);
      const n2 = valueNoisePeriodic(v * 28, u * 28, 28);
      const val = Math.round((0.92 + 0.05 * n1 + 0.03 * n2) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}
