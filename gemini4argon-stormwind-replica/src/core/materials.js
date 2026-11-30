import * as THREE from 'three';
import { mulberry32 } from '../world/coords.js';

const HAS_DOM = typeof document !== 'undefined';

function makeCanvasTexture(width, height, drawFn, repeatMeters = 4.0) {
  if (!HAS_DOM) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.userData.repeatMeters = repeatMeters;
  return tex;
}

function drawAshlarStone(ctx, w, h, baseHex, mortarHex, variance = 16, seed = 101) {
  const rand = mulberry32(seed);
  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, w, h);

  const rows = 8;
  const rowH = h / rows;
  const baseCol = new THREE.Color(baseHex);

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = r % 2 === 0 ? 4 : 5;
    const colW = w / cols;
    const offset = (r % 2) * (colW * 0.45);

    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + (rand() - 0.5) * 4;
      const bw = colW - 3;
      const bh = rowH - 3;

      const delta = ((rand() - 0.5) * variance) / 255;
      const col = baseCol.clone().offsetHSL(
        (rand() - 0.5) * 0.015,
        (rand() - 0.5) * 0.04,
        delta
      );
      ctx.fillStyle = `#${col.getHexString()}`;
      ctx.fillRect(x + 1.5, y + 1.5, bw, bh);

      // Top highlight & bottom shadow bevel
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x + 2, y + 2, bw - 1, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x + 2, y + bh - 1, bw - 1, 2);
    }
  }

  // Subtle surface grain
  for (let i = 0; i < 900; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(gx, gy, 2, 2);
  }
}

function drawRoofShingles(ctx, w, h, baseHex, darkHex, accentHex = null, seed = 202) {
  const rand = mulberry32(seed);
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, w, h);

  const rows = 10;
  const cols = 8;
  const rowH = h / rows;
  const colW = w / cols;
  const baseCol = new THREE.Color(baseHex);

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const shift = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + shift;
      const delta = (rand() - 0.5) * 0.07;
      const col = baseCol.clone().offsetHSL((rand() - 0.5) * 0.02, 0, delta);
      ctx.fillStyle = `#${col.getHexString()}`;

      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, colW - 2, rowH - 2, [0, 0, 5, 5]);
      ctx.fill();

      // Shingle bottom overlap shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(x + 1, y + rowH - 3, colW - 2, 2.5);

      if (accentHex && r % 4 === 0 && c % 3 === 0) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(x + 3, y + rowH - 5, colW - 6, 1.5);
      }
    }
  }
}

function drawCobblestone(ctx, w, h, baseHex, mortarHex, seed = 303) {
  const rand = mulberry32(seed);
  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, w, h);

  const rows = 12;
  const cols = 12;
  const rw = w / cols;
  const rh = h / rows;
  const baseCol = new THREE.Color(baseHex);

  for (let r = 0; r < rows; r++) {
    const shift = (r % 2) * (rw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * rw + shift + (rand() - 0.5) * 2;
      const y = r * rh + (rand() - 0.5) * 2;
      const col = baseCol.clone().offsetHSL(
        (rand() - 0.5) * 0.03,
        (rand() - 0.5) * 0.05,
        (rand() - 0.5) * 0.09
      );
      ctx.fillStyle = `#${col.getHexString()}`;
      ctx.beginPath();
      ctx.roundRect(x + 1.5, y + 1.5, rw - 3, rh - 3, 4);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 3, y + 2, rw - 6, 1.5);
    }
  }
}

function drawWoodPlanks(ctx, w, h, baseHex, darkHex, vertical = false, seed = 404) {
  const rand = mulberry32(seed);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  const baseCol = new THREE.Color(baseHex);
  const planks = 6;
  for (let p = 0; p < planks; p++) {
    const col = baseCol.clone().offsetHSL(0, 0, (rand() - 0.5) * 0.06);
    ctx.fillStyle = `#${col.getHexString()}`;
    if (vertical) {
      const pw = w / planks;
      ctx.fillRect(p * pw + 1, 0, pw - 2, h);
      ctx.fillStyle = darkHex;
      ctx.fillRect(p * pw, 0, 1.5, h);
    } else {
      const ph = h / planks;
      ctx.fillRect(0, p * ph + 1, w, ph - 2);
      ctx.fillStyle = darkHex;
      ctx.fillRect(0, p * ph, w, 1.5);
    }
  }

  // Wood grain streaks
  ctx.fillStyle = 'rgba(0,0,0,0.07)';
  for (let i = 0; i < 140; i++) {
    if (vertical) {
      ctx.fillRect(rand() * w, rand() * h, 1.5, 14 + rand() * 24);
    } else {
      ctx.fillRect(rand() * w, rand() * h, 14 + rand() * 24, 1.5);
    }
  }
}

export function createMaterialLibrary() {
  const stoneTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawAshlarStone(ctx, w, h, '#dcd6c8', '#8f887a', 20, 101);
  }, 4.0);

  const ivoryStoneTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawAshlarStone(ctx, w, h, '#eee9dc', '#a59e8f', 14, 102);
  }, 4.0);

  const darkStoneTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawAshlarStone(ctx, w, h, '#8c877e', '#4f4b44', 22, 103);
  }, 4.0);

  const dwarfStoneTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawAshlarStone(ctx, w, h, '#6e6a66', '#383532', 20, 104);
  }, 4.0);

  const cobbleTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawCobblestone(ctx, w, h, '#9e9789', '#5e594f', 301);
  }, 3.0);

  const plazaTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawCobblestone(ctx, w, h, '#cfc7b6', '#8a8272', 302);
  }, 3.5);

  const roofCobaltTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawRoofShingles(ctx, w, h, '#23569c', '#102a52', '#3b82f6', 201);
  }, 3.0);

  const roofRoyalTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawRoofShingles(ctx, w, h, '#1d4487', '#0f2347', '#eab308', 202);
  }, 3.0);

  const roofGoldTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawRoofShingles(ctx, w, h, '#d49e2a', '#7c580f', '#fef08a', 203);
  }, 3.0);

  const roofAmethystTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawRoofShingles(ctx, w, h, '#6b349e', '#351654', '#c084fc', 204);
  }, 3.0);

  const roofCopperTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawRoofShingles(ctx, w, h, '#9c3e27', '#4f1b0e', '#f97316', 205);
  }, 3.0);

  const roofOchreTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawRoofShingles(ctx, w, h, '#965c2c', '#4d2c10', '#f59e0b', 206);
  }, 3.0);

  const plasterTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const rand = mulberry32(501);
    ctx.fillStyle = '#f2ead7';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(160,140,110,0.08)';
      ctx.fillRect(rand() * w, rand() * h, 4, 4);
    }
  }, 3.0);

  const woodBeamTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    drawWoodPlanks(ctx, w, h, '#523620', '#2e1c0e', false, 401);
  }, 2.5);

  const woodFloorTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    drawWoodPlanks(ctx, w, h, '#875c36', '#4a3019', false, 402);
  }, 2.0);

  const stainedGlassTex = makeCanvasTexture(128, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#fde047');
    grad.addColorStop(0.45, '#f59e0b');
    grad.addColorStop(0.8, '#2563eb');
    grad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Lead mullion lattice & Holy Light sunburst
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.32, w * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = '#fef9c3';
    ctx.fill();
    ctx.stroke();
  }, 2.0);

  const bannerTex = makeCanvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, w, h);
    // Gold border
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    // Stylized Golden Lion Crest
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.42, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.42, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(w / 2 - 8, h * 0.28, 16, 68);
    ctx.fillRect(w / 2 - 26, h * 0.40, 52, 14);
  }, 1.0);

  const mats = {
    // Stone & Masonry
    stoneWall: new THREE.MeshStandardMaterial({
      color: 0xe6e1d5,
      map: stoneTex,
      roughness: 0.82,
      metalness: 0.04,
    }),
    ivoryStone: new THREE.MeshStandardMaterial({
      color: 0xf5f1e6,
      map: ivoryStoneTex,
      roughness: 0.74,
      metalness: 0.06,
    }),
    darkStone: new THREE.MeshStandardMaterial({
      color: 0x999388,
      map: darkStoneTex,
      roughness: 0.86,
      metalness: 0.05,
    }),
    dwarfStone: new THREE.MeshStandardMaterial({
      color: 0x75706b,
      map: dwarfStoneTex,
      roughness: 0.85,
      metalness: 0.15,
    }),

    // Streets & Terraces
    cobbleStreet: new THREE.MeshStandardMaterial({
      color: 0xb5ae9e,
      map: cobbleTex,
      roughness: 0.88,
      metalness: 0.03,
    }),
    plazaStone: new THREE.MeshStandardMaterial({
      color: 0xdcd5c5,
      map: plazaTex,
      roughness: 0.78,
      metalness: 0.05,
    }),
    grassValley: new THREE.MeshStandardMaterial({
      color: 0x4d8c42,
      roughness: 0.92,
      metalness: 0.02,
    }),
    cliffRock: new THREE.MeshStandardMaterial({
      color: 0x78736a,
      map: darkStoneTex,
      roughness: 0.9,
      metalness: 0.04,
    }),

    // House Walls & Timber
    plasterWall: new THREE.MeshStandardMaterial({
      color: 0xf4ecda,
      map: plasterTex,
      roughness: 0.84,
      metalness: 0.02,
    }),
    interiorWall: new THREE.MeshStandardMaterial({
      color: 0xf7f1e3,
      map: plasterTex,
      roughness: 0.8,
      metalness: 0.02,
      emissive: new THREE.Color(0x2a2115),
      emissiveIntensity: 0.22,
    }),
    woodBeam: new THREE.MeshStandardMaterial({
      color: 0x593a22,
      map: woodBeamTex,
      roughness: 0.85,
      metalness: 0.04,
    }),
    woodFloor: new THREE.MeshStandardMaterial({
      color: 0x94663c,
      map: woodFloorTex,
      roughness: 0.78,
      metalness: 0.04,
      emissive: new THREE.Color(0x1f140b),
      emissiveIntensity: 0.16,
    }),
    woodFurniture: new THREE.MeshStandardMaterial({
      color: 0x754c29,
      map: woodFloorTex,
      roughness: 0.74,
      metalness: 0.06,
    }),

    // District Roof Slates
    roof_cobalt: new THREE.MeshStandardMaterial({
      color: 0x2860ad,
      map: roofCobaltTex,
      roughness: 0.65,
      metalness: 0.12,
    }),
    roof_royal: new THREE.MeshStandardMaterial({
      color: 0x224e99,
      map: roofRoyalTex,
      roughness: 0.6,
      metalness: 0.18,
    }),
    roof_gold: new THREE.MeshStandardMaterial({
      color: 0xe0aa2f,
      map: roofGoldTex,
      roughness: 0.45,
      metalness: 0.48,
    }),
    roof_amethyst: new THREE.MeshStandardMaterial({
      color: 0x763bad,
      map: roofAmethystTex,
      roughness: 0.62,
      metalness: 0.15,
    }),
    roof_copper: new THREE.MeshStandardMaterial({
      color: 0xa8432b,
      map: roofCopperTex,
      roughness: 0.58,
      metalness: 0.28,
    }),
    roof_ochre: new THREE.MeshStandardMaterial({
      color: 0xa36431,
      map: roofOchreTex,
      roughness: 0.72,
      metalness: 0.08,
    }),

    // Metals, Gold, Statues & Carpets
    goldTrim: new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.3,
      metalness: 0.78,
      emissive: new THREE.Color(0x452c04),
      emissiveIntensity: 0.2,
    }),
    ironDark: new THREE.MeshStandardMaterial({
      color: 0x333942,
      roughness: 0.5,
      metalness: 0.72,
    }),
    statueBronze: new THREE.MeshStandardMaterial({
      color: 0xb89f72,
      roughness: 0.42,
      metalness: 0.58,
    }),
    carpetRed: new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.85,
      metalness: 0.04,
      emissive: new THREE.Color(0x240606),
      emissiveIntensity: 0.18,
    }),
    carpetBlue: new THREE.MeshStandardMaterial({
      color: 0x1e40af,
      roughness: 0.82,
      metalness: 0.05,
      emissive: new THREE.Color(0x081338),
      emissiveIntensity: 0.18,
    }),
    bannerAlliance: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bannerTex,
      roughness: 0.7,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
    sailCloth: new THREE.MeshStandardMaterial({
      color: 0xf8f5eb,
      map: bannerTex,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),

    // Emissive Windows, Lamps, Fire & Magic
    stainedGlass: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stainedGlassTex,
      roughness: 0.25,
      metalness: 0.1,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.65,
      side: THREE.DoubleSide,
    }),
    lanternGlow: new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: new THREE.Color(0xff9d2e),
      emissiveIntensity: 1.8,
      roughness: 0.2,
    }),
    hearthFire: new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: new THREE.Color(0xff6b1a),
      emissiveIntensity: 2.4,
      roughness: 0.2,
    }),
    arcaneCrystal: new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: new THREE.Color(0x9333ea),
      emissiveIntensity: 2.0,
      roughness: 0.18,
      metalness: 0.3,
    }),
    holyLight: new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: new THREE.Color(0xfacc15),
      emissiveIntensity: 2.2,
      roughness: 0.15,
    }),
    godRay: new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),

    // Foliage
    treeLeafGreen: new THREE.MeshStandardMaterial({
      color: 0x3b7a36,
      roughness: 0.85,
      metalness: 0.02,
    }),
    treeLeafGold: new THREE.MeshStandardMaterial({
      color: 0x5c8f38,
      roughness: 0.85,
      metalness: 0.02,
    }),
    cypressLeaf: new THREE.MeshStandardMaterial({
      color: 0x26592b,
      roughness: 0.86,
      metalness: 0.02,
    }),
  };

  // Signboard material cache
  const signCache = new Map();
  mats.getSignMaterial = function getSignMaterial(text, theme = 'cobalt') {
    const key = `${text}_${theme}`;
    if (signCache.has(key)) return signCache.get(key);

    const bgMap = {
      cobalt: '#172554',
      gold: '#422006',
      royal: '#1e3a8a',
      amethyst: '#3b0764',
      copper: '#431407',
      ochre: '#3f2305',
    };
    const tex = makeCanvasTexture(256, 80, (ctx, w, h) => {
      ctx.fillStyle = bgMap[theme] || '#1e293b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.strokeStyle = 'rgba(251,191,36,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 26px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 1);
    }, 1.0);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      roughness: 0.55,
      metalness: 0.2,
      emissive: new THREE.Color(0x3a2a0a),
      emissiveIntensity: 0.25,
    });
    signCache.set(key, mat);
    return mat;
  };

  mats.getRoofMaterial = function getRoofMaterial(roofKey) {
    return mats[`roof_${roofKey}`] || mats.roof_cobalt;
  };

  return mats;
}
