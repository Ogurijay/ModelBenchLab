import * as THREE from 'three';

// 100% 程序化生成暴风城 PBR 材质与纹章贴图（零外部二进制资产）

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hash2(x, y, seed = 13) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function toTexture(canvas, isColor = true, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// 1. 暴风城花岗岩条石贴图（Ashlar Stone + Bump）
function buildAshlarMaps() {
  const w = 512, h = 512;
  const col = makeCanvas(w, h);
  const bump = makeCanvas(w, h);
  const ctx = col.getContext('2d');
  const btx = bump.getContext('2d');

  ctx.fillStyle = '#d8d6cf';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#909090';
  btx.fillRect(0, 0, w, h);

  const rows = 8;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 4 : 5;
    const offset = (r % 2) * 48;
    const blockW = w / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * blockW + offset;
      const y = r * rowH;
      const n = hash2(c + 10, r + 20, 3);
      const lum = Math.round(212 + (n - 0.5) * 28);
      const warm = Math.round((hash2(c, r, 9) - 0.5) * 8);
      ctx.fillStyle = `rgb(${lum + warm}, ${lum}, ${lum - warm})`;
      ctx.fillRect(x + 3, y + 3, blockW - 5, rowH - 5);

      // 石块高光斜角与细微凿痕
      ctx.strokeStyle = 'rgba(255,255,255,0.32)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 4, blockW - 7, rowH - 7);

      ctx.fillStyle = 'rgba(92,88,82,0.55)';
      ctx.fillRect(x, y, blockW, 3);
      ctx.fillRect(x, y, 3, rowH);

      const bLum = Math.round(165 + (n - 0.5) * 45);
      btx.fillStyle = `rgb(${bLum},${bLum},${bLum})`;
      btx.fillRect(x + 4, y + 4, blockW - 7, rowH - 7);
      btx.fillStyle = '#282828';
      btx.fillRect(x, y, blockW, 4);
      btx.fillRect(x, y, 4, rowH);
    }
  }

  // 颗粒噪点防塑料感
  for (let i = 0; i < 6500; i++) {
    const px = (hash2(i, 1, 5) * w) | 0;
    const py = (hash2(i, 2, 7) * h) | 0;
    const a = hash2(i, 3, 11) > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(60,58,52,0.09)';
    ctx.fillStyle = a;
    ctx.fillRect(px, py, 2, 2);
  }

  return { map: toTexture(col, true), bumpMap: toTexture(bump, false) };
}

// 2. 白灰泥墙面贴图（Stucco Plaster + Bump）
function buildPlasterMaps() {
  const w = 256, h = 256;
  const col = makeCanvas(w, h);
  const bump = makeCanvas(w, h);
  const ctx = col.getContext('2d');
  const btx = bump.getContext('2d');

  ctx.fillStyle = '#f3efe6';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#888888';
  btx.fillRect(0, 0, w, h);

  for (let i = 0; i < 4200; i++) {
    const x = hash2(i, 4, 17) * w;
    const y = hash2(i, 8, 23) * h;
    const rw = 4 + hash2(i, 5, 31) * 16;
    const rh = 2 + hash2(i, 6, 37) * 6;
    const dark = hash2(i, 7, 41) > 0.5;
    ctx.fillStyle = dark ? 'rgba(180,170,154,0.11)' : 'rgba(255,253,248,0.14)';
    ctx.fillRect(x, y, rw, rh);

    btx.fillStyle = dark ? 'rgba(110,110,110,0.22)' : 'rgba(165,165,165,0.22)';
    btx.fillRect(x, y, rw, rh);
  }

  return { map: toTexture(col, true), bumpMap: toTexture(bump, false) };
}

// 3. 暴风城标志性石板瓦片贴图（白色基底供顶点色染成皇家蓝/法师紫/旧城红瓦/矮人铜瓦）
function buildRoofTileMaps() {
  const w = 256, h = 256;
  const col = makeCanvas(w, h);
  const bump = makeCanvas(w, h);
  const ctx = col.getContext('2d');
  const btx = bump.getContext('2d');

  ctx.fillStyle = '#dfe5ee';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, w, h);

  const rows = 8;
  const cols = 6;
  const rh = h / rows;
  const cw = w / cols;

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off;
      const y = r * rh;
      const v = hash2(c + 9, r + 3, 53);
      const shade = Math.round(218 + (v - 0.5) * 34);

      const grad = ctx.createLinearGradient(0, y, 0, y + rh);
      grad.addColorStop(0, `rgb(${shade - 26},${shade - 24},${shade - 18})`);
      grad.addColorStop(0.78, `rgb(${shade + 8},${shade + 10},${shade + 14})`);
      grad.addColorStop(1, 'rgb(95,100,112)');
      ctx.fillStyle = grad;
      ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);

      ctx.strokeStyle = 'rgba(60,66,78,0.48)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 1, y + 1, cw - 2, rh - 2);

      const bGrad = btx.createLinearGradient(0, y, 0, y + rh);
      bGrad.addColorStop(0, '#555555');
      bGrad.addColorStop(0.82, '#dadada');
      bGrad.addColorStop(1, '#202020');
      btx.fillStyle = bGrad;
      btx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
    }
  }

  return { map: toTexture(col, true), bumpMap: toTexture(bump, false) };
}

// 4. 橡木板与木筋贴图（Wood Plank + Bump）
function buildWoodMaps() {
  const w = 256, h = 256;
  const col = makeCanvas(w, h);
  const bump = makeCanvas(w, h);
  const ctx = col.getContext('2d');
  const btx = bump.getContext('2d');

  ctx.fillStyle = '#c8a882';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#909090';
  btx.fillRect(0, 0, w, h);

  const planks = 6;
  const ph = h / planks;
  for (let p = 0; p < planks; p++) {
    const y = p * ph;
    const n = hash2(p, 11, 67);
    const r = Math.round(196 + (n - 0.5) * 28);
    const g = Math.round(164 + (n - 0.5) * 24);
    const b = Math.round(126 + (n - 0.5) * 20);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y + 2, w, ph - 3);

    // 木纹纤维线
    for (let s = 0; s < 28; s++) {
      const sy = y + 3 + hash2(p, s, 71) * (ph - 6);
      ctx.fillStyle = s % 2 === 0 ? 'rgba(92,62,34,0.16)' : 'rgba(245,222,190,0.12)';
      ctx.fillRect(0, sy, w, 1.4);
      btx.fillStyle = s % 2 === 0 ? 'rgba(70,70,70,0.3)' : 'rgba(175,175,175,0.25)';
      btx.fillRect(0, sy, w, 1.4);
    }

    ctx.fillStyle = 'rgba(64,42,22,0.65)';
    ctx.fillRect(0, y, w, 2);
    btx.fillStyle = '#252525';
    btx.fillRect(0, y, w, 2);
  }

  return { map: toTexture(col, true), bumpMap: toTexture(bump, false) };
}

// 5. 街道鹅卵石与石砖贴图（Cobblestone + Bump）
function buildCobbleMaps() {
  const w = 512, h = 512;
  const col = makeCanvas(w, h);
  const bump = makeCanvas(w, h);
  const ctx = col.getContext('2d');
  const btx = bump.getContext('2d');

  ctx.fillStyle = '#8b877e';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#303030';
  btx.fillRect(0, 0, w, h);

  const rows = 12, cols = 12;
  const cw = w / cols, rh = h / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off + (hash2(c, r, 81) - 0.5) * 4;
      const y = r * rh + (hash2(c, r, 83) - 0.5) * 3;
      const v = hash2(c + 5, r + 7, 89);
      const lum = Math.round(182 + (v - 0.5) * 38);
      const warm = Math.round((hash2(c, r, 97) - 0.5) * 12);

      ctx.fillStyle = `rgb(${lum + warm},${lum},${lum - warm})`;
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 3, cw - 6, rh - 6, 6);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const bl = Math.round(168 + (v - 0.5) * 42);
      btx.fillStyle = `rgb(${bl},${bl},${bl})`;
      btx.beginPath();
      btx.roundRect(x + 3, y + 3, cw - 6, rh - 6, 6);
      btx.fill();
    }
  }

  return { map: toTexture(col, true), bumpMap: toTexture(bump, false) };
}

// 6. 王室白金大理石贴图（Marble）
function buildMarbleMap() {
  const w = 256, h = 256;
  const col = makeCanvas(w, h);
  const ctx = col.getContext('2d');
  ctx.fillStyle = '#f6f3ec';
  ctx.fillRect(0, 0, w, h);

  for (let v = 0; v < 18; v++) {
    ctx.beginPath();
    let x = hash2(v, 1, 101) * w;
    let y = 0;
    ctx.moveTo(x, y);
    for (let step = 1; step <= 8; step++) {
      x += (hash2(v, step, 103) - 0.48) * 38;
      y = (step / 8) * h;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = v % 4 === 0 ? 'rgba(212,182,110,0.26)' : 'rgba(168,172,182,0.28)';
    ctx.lineWidth = v % 3 === 0 ? 2.2 : 1.1;
    ctx.stroke();
  }
  return toTexture(col, true);
}

// 7. 暴风城皇家雄狮战旗贴图（蓝底金边 + 雄狮徽章）
function buildStormwindBannerTexture() {
  const w = 256, h = 512;
  const col = makeCanvas(w, h);
  const ctx = col.getContext('2d');

  // 皇家深蓝底色渐变
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#143878');
  bg.addColorStop(0.5, '#1d4ea3');
  bg.addColorStop(1, '#102c62');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 织物细纹
  for (let y = 0; y < h; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, y, w, 2);
  }

  // 双层鎏金边框
  ctx.strokeStyle = '#e7bd52';
  ctx.lineWidth = 12;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = '#f8df8c';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  // 中央暴风城金色雄狮徽记（几何纹章风格）
  const cx = w / 2, cy = h * 0.44;
  ctx.save();
  ctx.translate(cx, cy);

  // 外围光芒盾环
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 26, 62, 0.72)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ecc358';
  ctx.stroke();

  // 狮鬃放射冠（12瓣金色鬃毛）
  ctx.fillStyle = '#eab949';
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-13, -30);
    ctx.quadraticCurveTo(0, -68, 13, -30);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 王冠（上方三尖金冠）
  ctx.fillStyle = '#ffe082';
  ctx.beginPath();
  ctx.moveTo(-28, -44);
  ctx.lineTo(-34, -68);
  ctx.lineTo(-14, -54);
  ctx.lineTo(0, -74);
  ctx.lineTo(14, -54);
  ctx.lineTo(34, -68);
  ctx.lineTo(28, -44);
  ctx.closePath();
  ctx.fill();

  // 雄狮面部轮廓
  ctx.fillStyle = '#f6cf65';
  ctx.beginPath();
  ctx.moveTo(0, -40);
  ctx.lineTo(34, -18);
  ctx.lineTo(28, 22);
  ctx.lineTo(14, 44);
  ctx.lineTo(0, 52);
  ctx.lineTo(-14, 44);
  ctx.lineTo(-28, 22);
  ctx.lineTo(-34, -18);
  ctx.closePath();
  ctx.fill();

  // 雄狮眉骨、鼻梁与眼睛
  ctx.fillStyle = '#16356c';
  ctx.beginPath();
  ctx.polygon = null;
  ctx.moveTo(-22, -12);
  ctx.lineTo(-8, -6);
  ctx.lineTo(-18, 0);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(22, -12);
  ctx.lineTo(8, -6);
  ctx.lineTo(18, 0);
  ctx.closePath();
  ctx.fill();

  // 鼻吻与咆哮纹饰
  ctx.fillStyle = '#b98223';
  ctx.beginPath();
  ctx.moveTo(-8, 12);
  ctx.lineTo(8, 12);
  ctx.lineTo(0, 22);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#8c5d14';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-14, 30);
  ctx.quadraticCurveTo(0, 22, 14, 30);
  ctx.stroke();

  ctx.restore();

  // 下方绶带横纹
  ctx.fillStyle = '#eab949';
  ctx.fillRect(42, h * 0.78, w - 84, 14);
  ctx.fillRect(64, h * 0.83, w - 128, 8);

  const tex = toTexture(col, true, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// 8. 圣光大教堂彩绘玻璃玫瑰窗贴图
function buildStainedGlassTexture() {
  const w = 256, h = 256;
  const col = makeCanvas(w, h);
  const ctx = col.getContext('2d');
  const cx = w / 2, cy = h / 2;

  ctx.fillStyle = '#18244a';
  ctx.fillRect(0, 0, w, h);

  const colors = ['#ffd56b', '#4fa8ff', '#ff7c5c', '#ffe89e', '#6cd4ff', '#d67bff'];
  const petals = 16;
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a1 = ((i + 1) / petals) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 118, a0, a1);
    ctx.closePath();
    ctx.fillStyle = colors[i % colors.length];
    ctx.fill();
    ctx.strokeStyle = '#1b1d26';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // 中心圣光太阳徽记
  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 62);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.5, '#ffe07d');
  grad.addColorStop(1, '#2666c8');
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#1b1d26';
  ctx.stroke();

  return toTexture(col, true, 1, 1);
}

// 9. 程序化天穹环境反射贴图（PMREM），保证白昼室内也有自然漫反射光，绝不死黑
export function createProceduralEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const geo = new THREE.SphereGeometry(40, 24, 16);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const topCol = new THREE.Color(0x6ea8eb);
  const horCol = new THREE.Color(0xf5ead6);
  const grdCol = new THREE.Color(0x9d8f7a);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 40;
    if (ny >= 0) {
      tmp.copy(horCol).lerp(topCol, Math.pow(ny, 0.65));
    } else {
      tmp.copy(horCol).lerp(grdCol, Math.min(1, -ny * 1.6));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(geo, mat));

  const rt = pmrem.fromScene(envScene, 0.04);
  geo.dispose();
  mat.dispose();
  pmrem.dispose();
  return rt;
}

export function createMaterialLibrary() {
  const ashlar = buildAshlarMaps();
  const plaster = buildPlasterMaps();
  const roof = buildRoofTileMaps();
  const wood = buildWoodMaps();
  const cobble = buildCobbleMaps();
  const marbleMap = buildMarbleMap();
  const bannerMap = buildStormwindBannerTexture();
  const stainedMap = buildStainedGlassTexture();

  const materials = {
    ashlar: new THREE.MeshStandardMaterial({
      map: ashlar.map,
      bumpMap: ashlar.bumpMap,
      bumpScale: 0.08,
      roughness: 0.84,
      metalness: 0.04,
      vertexColors: true,
    }),
    plaster: new THREE.MeshStandardMaterial({
      map: plaster.map,
      bumpMap: plaster.bumpMap,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true,
    }),
    roof: new THREE.MeshStandardMaterial({
      map: roof.map,
      bumpMap: roof.bumpMap,
      bumpScale: 0.09,
      roughness: 0.62,
      metalness: 0.08,
      vertexColors: true,
    }),
    wood: new THREE.MeshStandardMaterial({
      map: wood.map,
      bumpMap: wood.bumpMap,
      bumpScale: 0.05,
      roughness: 0.78,
      metalness: 0.03,
      vertexColors: true,
    }),
    cobble: new THREE.MeshStandardMaterial({
      map: cobble.map,
      bumpMap: cobble.bumpMap,
      bumpScale: 0.09,
      roughness: 0.86,
      metalness: 0.03,
      vertexColors: true,
    }),
    marble: new THREE.MeshStandardMaterial({
      map: marbleMap,
      roughness: 0.28,
      metalness: 0.08,
      vertexColors: true,
    }),
    metal: new THREE.MeshStandardMaterial({
      roughness: 0.34,
      metalness: 0.76,
      vertexColors: true,
    }),
    fabric: new THREE.MeshStandardMaterial({
      roughness: 0.85,
      metalness: 0.02,
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
    foliage: new THREE.MeshStandardMaterial({
      roughness: 0.82,
      metalness: 0.01,
      vertexColors: true,
    }),
    rock: new THREE.MeshStandardMaterial({
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
      vertexColors: true,
    }),
    banner: new THREE.MeshStandardMaterial({
      map: bannerMap,
      roughness: 0.72,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
    stainedGlass: new THREE.MeshStandardMaterial({
      map: stainedMap,
      emissiveMap: stainedMap,
      emissive: new THREE.Color(0xffdfa8),
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.1,
      side: THREE.DoubleSide,
    }),
    // 常驻自发光（炉火、药剂瓶、奥术水晶、熔炉岩浆、大教堂圣光）
    glowAlways: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.55,
      roughness: 0.3,
      vertexColors: true,
    }),
    // 夜间联动发光（街灯灯芯、窗台夜灯、港口灯塔）
    nightLamp: new THREE.MeshStandardMaterial({
      color: 0xffcf75,
      emissive: 0xff9824,
      emissiveIntensity: 0.18,
      roughness: 0.35,
      vertexColors: true,
    }),
  };

  return {
    materials,
    dispose() {
      const seenTex = new Set();
      for (const m of Object.values(materials)) {
        for (const k of ['map', 'bumpMap', 'emissiveMap']) {
          if (m[k] && !seenTex.has(m[k])) {
            seenTex.add(m[k]);
            m[k].dispose();
          }
        }
        m.dispose();
      }
    },
  };
}
