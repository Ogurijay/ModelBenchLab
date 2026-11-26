import * as THREE from 'three';

function hash2D(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

/**
 * Generates dark architectural micro-cement / brutalist concrete PBR maps
 */
export function createConcreteTextures(size = 512) {
  const albedoCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  albedoCanvas.width = roughCanvas.width = bumpCanvas.width = size;
  albedoCanvas.height = roughCanvas.height = bumpCanvas.height = size;

  const aCtx = albedoCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 8;
      const v = (y / size) * 8;
      const n1 = fbm(u, v, 5);
      const n2 = fbm(u * 4.1 + 13.7, v * 4.1 + 7.2, 3);
      const streak = fbm(u * 0.65, v * 5.2, 3);

      const seamY = y % 128 < 2 ? -14 : 0;
      const seamX = x % 256 < 2 ? -10 : 0;
      const tx = ((x + 64) % 128) - 64;
      const ty = ((y + 64) % 128) - 64;
      const distHole = Math.sqrt(tx * tx + ty * ty);
      const tieHole = distHole < 3.6 ? -18 : 0;

      const base = 28 + n1 * 26 + (n2 - 0.5) * 14 + (streak - 0.5) * 13 + seamY + seamX + tieHole;
      const r = Math.max(8, Math.min(82, base * 0.96));
      const g = Math.max(9, Math.min(86, base * 1.0));
      const b = Math.max(11, Math.min(94, base * 1.08));

      const rough = Math.max(95, Math.min(242, 182 - n1 * 56 + n2 * 38 - seamY));
      const bump = Math.max(0, Math.min(255, 128 + (n2 - 0.5) * 95 + seamY * 3 + tieHole * 4));

      const idx = (y * size + x) * 4;
      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const configure = (canvas, isColor = false) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    map: configure(albedoCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    bumpMap: configure(bumpCanvas, false),
  };
}

/**
 * Generates high-contrast architectural clerestory window mullion Gobo projection map
 * Projects realistic oblique window light bars across concrete pillars & rear walls (Bricelab signature)
 */
export function createWindowGoboTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Soft outer light vignette inside spotlight cone
  const rad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.48);
  rad.addColorStop(0, 'rgba(215, 240, 255, 1.0)');
  rad.addColorStop(0.65, 'rgba(155, 205, 240, 0.72)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Architectural diagonal window mullions & organic hanging vine shadow silhouettes
  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  ctx.rotate(-0.28);
  ctx.fillStyle = '#000000';
  for (let i = -3; i <= 3; i++) {
    ctx.fillRect(i * 68 - 7, -size, 14, size * 2);
  }
  for (let j = -2; j <= 2; j++) {
    ctx.fillRect(-size, j * 118 - 6, size * 2, 12);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates perforated LED matrix texture for the suspended glass vitrine ceiling
 */
export function createLedMatrixTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#070a0e';
  ctx.fillRect(0, 0, size, size);

  const cols = 22;
  const step = size / cols;
  for (let gy = 0; gy < cols; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const cx = (gx + 0.5) * step;
      const cy = (gy + 0.5) * step;
      const dx = (gx / (cols - 1) - 0.5) * 2;
      const dy = (gy / (cols - 1) - 0.5) * 2;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const falloff = Math.max(0.2, 1.0 - dist * 0.58);
      const jitter = 0.72 + hash2D(gx * 3.1, gy * 5.7) * 0.28;
      const alpha = Math.min(1, falloff * jitter);

      const grad = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, step * 0.36);
      grad.addColorStop(0, `rgba(242, 250, 255, ${alpha})`);
      grad.addColorStop(0.42, `rgba(155, 212, 248, ${alpha * 0.58})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, step * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Soft radial fog puff texture for mist above the reflecting pool
 */
export function createMistTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, size * 0.04, cx, cx, size * 0.5);
  grad.addColorStop(0, 'rgba(182, 214, 240, 0.34)');
  grad.addColorStop(0.45, 'rgba(128, 172, 210, 0.14)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Custom dark architectural studio environment map via PMREM
 */
export function createAtelierEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x06090d);

  const skylight = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 7),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x88c8f5).multiplyScalar(2.4), side: THREE.DoubleSide })
  );
  skylight.position.set(-4.5, 9.5, 2.5);
  skylight.lookAt(0, 0, 0);
  envScene.add(skylight);

  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 5.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff4e8).multiplyScalar(1.9), side: THREE.DoubleSide })
  );
  topPanel.position.set(0, 8.2, 0);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  const warmLeft = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 2.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf0a65a).multiplyScalar(1.9), side: THREE.DoubleSide })
  );
  warmLeft.position.set(-7.5, -2.5, 2.5);
  warmLeft.lookAt(0, 1.5, 0);
  envScene.add(warmLeft);

  const warmRight = new THREE.Mesh(
    new THREE.PlaneGeometry(4.5, 2.8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd9924f).multiplyScalar(1.6), side: THREE.DoubleSide })
  );
  warmRight.position.set(7.5, -2.2, 1.5);
  warmRight.lookAt(0, 1.2, 0);
  envScene.add(warmRight);

  const tealRim = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 6.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x00d2b4).multiplyScalar(1.0), side: THREE.DoubleSide })
  );
  tealRim.position.set(6.5, 3.2, -5.5);
  tealRim.lookAt(0, 1.5, 0);
  envScene.add(tealRim);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}
