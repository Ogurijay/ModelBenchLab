// 八种原创通用动物的造型与配色:每只动物由 6 个物理部件(躯干、头、双臂、双腿)的毛绒网格加上物种特征(耳朵、嘴、尾巴等)组成。
// 尺寸与 animal.js 中的碰撞体保持一致。
import * as THREE from 'three';
import { furMesh } from './fur.js';

export const DIM = {
  torsoR: 0.2, torsoH: 0.14,   // 胶囊半径 / 半长
  headR: 0.24,
  armR: 0.07, armH: 0.19,
  legR: 0.08, legH: 0.12,
};

const plain = (color, rough = 0.8) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
const SHINY = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.25, metalness: 0.1 });

export const SPECIES = [
  {
    id: 'cat', name: '橘猫', emoji: '🐱', fur: 0.06,
    palettes: [{ fur: '#f28c38', belly: '#ffe3c2', accent: '#f6a860' }, { fur: '#8d8d99', belly: '#e8e8ef', accent: '#aeaeba' }, { fur: '#2c2c33', belly: '#f1f1f1', accent: '#444' }],
    extras(head, torso, pal, q) {
      for (const s of [-1, 1]) {
        const ear = furMesh(new THREE.ConeGeometry(0.09, 0.17, 10), { color: pal.fur, belly: pal.belly, bellyAmt: 0.6, bellyDir: [0, 0, 1], length: 0.03, density: 140 }, q.shells);
        ear.position.set(s * 0.15, 0.2, 0.0); ear.rotation.z = -s * 0.35; head.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.42, 4, 8), plain(pal.fur));
      tail.position.set(0, -0.08, -0.26); tail.rotation.x = -0.9; tail.castShadow = true; torso.add(tail);
      // 鼻子
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), plain('#e07a8a', 0.5));
      nose.position.set(0, -0.03, 0.245); head.add(nose);
    },
  },
  {
    id: 'dog', name: '柴犬', emoji: '🐶', fur: 0.065,
    palettes: [{ fur: '#d9a55a', belly: '#fff3dc', accent: '#b8803a' }, { fur: '#6b4a2e', belly: '#d8c3a5', accent: '#4c3320' }, { fur: '#f4f1e8', belly: '#ffffff', accent: '#cfc9b8' }],
    extras(head, torso, pal, q) {
      for (const s of [-1, 1]) {
        const ear = furMesh(new THREE.SphereGeometry(0.085, 10, 8), { color: pal.accent, length: 0.03, density: 140 }, q.shells);
        ear.scale.set(0.7, 1.4, 0.5); ear.position.set(s * 0.22, 0.05, -0.02); head.add(ear);
      }
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), plain(pal.belly));
      snout.scale.set(1.1, 0.8, 1); snout.position.set(0, -0.07, 0.2); head.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), SHINY);
      nose.position.set(0, -0.04, 0.3); head.add(nose);
      const tail = furMesh(new THREE.CapsuleGeometry(0.05, 0.18, 4, 8), { color: pal.fur, length: 0.04, density: 120 }, q.shells);
      tail.position.set(0, 0.1, -0.25); tail.rotation.x = -0.6; torso.add(tail);
    },
  },
  {
    id: 'rabbit', name: '兔子', emoji: '🐰', fur: 0.07,
    palettes: [{ fur: '#f5f0ea', belly: '#ffffff', accent: '#f7bfd0' }, { fur: '#b9a48f', belly: '#efe3d2', accent: '#e8b2b2' }, { fur: '#8fa5c8', belly: '#e3ebf7', accent: '#f0c4d8' }],
    extras(head, torso, pal, q) {
      for (const s of [-1, 1]) {
        const ear = furMesh(new THREE.CapsuleGeometry(0.055, 0.3, 4, 8), { color: pal.fur, belly: pal.accent, bellyAmt: 0.9, bellyDir: [0, 0, 1], length: 0.03, density: 150 }, q.shells);
        ear.position.set(s * 0.1, 0.38, -0.02); ear.rotation.z = -s * 0.15; head.add(ear);
      }
      const tail = furMesh(new THREE.SphereGeometry(0.07, 10, 8), { color: pal.belly, length: 0.05, density: 120 }, q.shells);
      tail.position.set(0, -0.1, -0.24); torso.add(tail);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), plain('#e38aa0', 0.5));
      nose.position.set(0, -0.03, 0.245); head.add(nose);
    },
  },
  {
    id: 'duck', name: '鸭鸭', emoji: '🦆', fur: 0.05,
    palettes: [{ fur: '#f6d343', belly: '#fff2a8', accent: '#ff8a3d' }, { fur: '#ffffff', belly: '#fffbe6', accent: '#ffa64d' }, { fur: '#5fb9a3', belly: '#c8ece2', accent: '#ff9a4d' }],
    extras(head, torso, pal, q) {
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 4), plain(pal.accent, 0.5));
      beak.scale.set(1.3, 1, 0.6); beak.rotation.x = Math.PI / 2; beak.rotation.y = Math.PI / 4; beak.position.set(0, -0.05, 0.3); head.add(beak);
      const tuft = furMesh(new THREE.ConeGeometry(0.06, 0.12, 8), { color: pal.fur, length: 0.03, density: 150 }, q.shells);
      tuft.position.set(0, 0.26, -0.03); tuft.rotation.x = -0.4; head.add(tuft);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 6), plain(pal.fur));
      tail.rotation.x = -Math.PI / 2 - 0.5; tail.position.set(0, -0.05, -0.27); torso.add(tail);
    },
    legColor: 'accent',
  },
  {
    id: 'bear', name: '棕熊', emoji: '🐻', fur: 0.07,
    palettes: [{ fur: '#8a5a33', belly: '#d9b48b', accent: '#6a4224' }, { fur: '#f1f1f1', belly: '#ffffff', accent: '#dcdcdc' }, { fur: '#2e2e34', belly: '#c9b79c', accent: '#1f1f24' }],
    extras(head, torso, pal, q) {
      for (const s of [-1, 1]) {
        const ear = furMesh(new THREE.SphereGeometry(0.08, 10, 8), { color: pal.fur, belly: pal.belly, bellyAmt: 0.8, bellyDir: [0, 0, 1], length: 0.03, density: 140 }, q.shells);
        ear.position.set(s * 0.17, 0.19, -0.02); head.add(ear);
      }
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), plain(pal.belly));
      muzzle.scale.set(1.15, 0.85, 0.9); muzzle.position.set(0, -0.08, 0.18); head.add(muzzle);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), SHINY);
      nose.position.set(0, -0.05, 0.28); head.add(nose);
    },
    headScale: 1.05,
  },
  {
    id: 'pig', name: '小猪', emoji: '🐷', fur: 0.04,
    palettes: [{ fur: '#f3a7b8', belly: '#ffd6df', accent: '#e58aa0' }, { fur: '#6e6e73', belly: '#c9c9cf', accent: '#f0a0b0' }, { fur: '#f7c9a0', belly: '#ffe9d6', accent: '#e9a37e' }],
    extras(head, torso, pal, q) {
      const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.09, 14), plain(pal.accent, 0.6));
      snout.rotation.x = Math.PI / 2; snout.position.set(0, -0.05, 0.26); head.add(snout);
      for (const s of [-1, 1]) {
        const n = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), plain('#8c4b5d'));
        n.position.set(s * 0.028, -0.05, 0.31); head.add(n);
        const ear = furMesh(new THREE.ConeGeometry(0.075, 0.14, 8), { color: pal.fur, length: 0.02, density: 150 }, q.shells);
        ear.position.set(s * 0.16, 0.19, -0.02); ear.rotation.z = -s * 0.7; ear.rotation.x = -0.3; head.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 6, 12, 4.5), plain(pal.fur));
      tail.position.set(0, -0.02, -0.25); tail.rotation.y = Math.PI / 2; torso.add(tail);
    },
  },
  {
    id: 'penguin', name: '企鹅', emoji: '🐧', fur: 0.035,
    palettes: [{ fur: '#1f2430', belly: '#f7f7fb', accent: '#ffb347' }, { fur: '#3d5a80', belly: '#eef3ff', accent: '#ffa94d' }, { fur: '#4a4a52', belly: '#f0e9dd', accent: '#ff9f43' }],
    bellyAmt: 1.0, bellyDir: [0, -0.1, 1],
    extras(head, torso, pal, q) {
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 8), plain(pal.accent, 0.5));
      beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.04, 0.3); head.add(beak);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 6), plain(pal.fur));
      tail.rotation.x = -Math.PI / 2 - 0.6; tail.position.set(0, -0.12, -0.24); torso.add(tail);
    },
    legColor: 'accent',
    headBelly: true,
  },
  {
    id: 'dino', name: '小恐龙', emoji: '🦖', fur: 0.045,
    palettes: [{ fur: '#67b86b', belly: '#d7f0b6', accent: '#2f7d4a' }, { fur: '#7e6bd6', belly: '#e0d8ff', accent: '#4b3aa8' }, { fur: '#e0855a', belly: '#ffe0c2', accent: '#a9522f' }],
    extras(head, torso, pal, q) {
      for (let i = 0; i < 3; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 6), plain(pal.accent));
        spike.position.set(0, 0.22 - i * 0.03, -0.02 - i * 0.09); spike.rotation.x = -0.5 - i * 0.25; head.add(spike);
      }
      const tail = furMesh(new THREE.CapsuleGeometry(0.075, 0.38, 4, 10), { color: pal.fur, length: 0.03, density: 120 }, q.shells);
      tail.position.set(0, -0.12, -0.36); tail.rotation.x = -1.25; torso.add(tail);
      for (let i = 0; i < 3; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 6), plain(pal.accent));
        spike.position.set(0, 0.26 - i * 0.02, 0.04 - i * 0.12); spike.rotation.x = -0.4; torso.add(spike);
      }
      for (const s of [-1, 1]) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.04, 4), plain('#ffffff', 0.4));
        tooth.position.set(s * 0.05, -0.1, 0.22); tooth.rotation.x = Math.PI; head.add(tooth);
      }
    },
  },
];

export const speciesById = (id) => SPECIES.find((s) => s.id === id) || SPECIES[0];

// ---- 表情贴花 ----
const FACE_CACHE = new Map();
function faceTexture(expr) {
  if (FACE_CACHE.has(expr)) return FACE_CACHE.get(expr);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 192);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const eye = (x, y, r, kind) => {
    g.fillStyle = '#1b1b22'; g.strokeStyle = '#1b1b22'; g.lineWidth = 9;
    if (kind === 'open') {
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35, r * 0.35, 0, Math.PI * 2); g.fill();
    } else if (kind === 'closed') {
      g.beginPath(); g.moveTo(x - r, y); g.quadraticCurveTo(x, y + r * 0.9, x + r, y); g.stroke();
    } else if (kind === 'happy') {
      g.beginPath(); g.moveTo(x - r, y + r * 0.3); g.quadraticCurveTo(x, y - r * 1.1, x + r, y + r * 0.3); g.stroke();
    } else if (kind === 'hurt') {
      g.beginPath(); g.moveTo(x - r * 0.8, y - r * 0.8); g.lineTo(x + r * 0.8, y + r * 0.8); g.moveTo(x + r * 0.8, y - r * 0.8); g.lineTo(x - r * 0.8, y + r * 0.8); g.stroke();
    } else if (kind === 'spiral') {
      g.lineWidth = 7; g.beginPath();
      for (let t = 0; t < Math.PI * 5; t += 0.1) { const rr = r * t / (Math.PI * 5); const px = x + Math.cos(t) * rr, py = y + Math.sin(t) * rr; if (t === 0) g.moveTo(px, py); else g.lineTo(px, py); }
      g.stroke();
    } else if (kind === 'angry') {
      g.beginPath(); g.arc(x, y, r * 0.85, 0, Math.PI * 2); g.fill();
      g.lineWidth = 12; g.beginPath(); g.moveTo(x - r * 1.2, y - r * 1.5 + (x < 128 ? 0 : 0)); g.lineTo(x + r * 1.2, y - r * 0.7); g.stroke();
    }
  };
  const mouth = (kind) => {
    g.strokeStyle = '#1b1b22'; g.lineWidth = 8; g.beginPath();
    if (kind === 'smile') { g.moveTo(100, 130); g.quadraticCurveTo(128, 158, 156, 130); }
    else if (kind === 'o') { g.ellipse(128, 140, 14, 18, 0, 0, Math.PI * 2); }
    else if (kind === 'wavy') { g.moveTo(96, 140); g.quadraticCurveTo(112, 125, 128, 140); g.quadraticCurveTo(144, 155, 160, 140); }
    else if (kind === 'grit') { g.moveTo(100, 138); g.lineTo(156, 138); g.moveTo(118, 128); g.lineTo(118, 148); g.moveTo(138, 128); g.lineTo(138, 148); }
    else if (kind === 'frown') { g.moveTo(104, 146); g.quadraticCurveTo(128, 124, 152, 146); }
    g.stroke();
  };
  switch (expr) {
    case 'blink': eye(86, 80, 22, 'closed'); eye(170, 80, 22, 'closed'); mouth('smile'); break;
    case 'hurt': eye(86, 80, 20, 'hurt'); eye(170, 80, 20, 'hurt'); mouth('wavy'); break;
    case 'ko': eye(86, 80, 24, 'spiral'); eye(170, 80, 24, 'spiral'); mouth('o'); break;
    case 'angry': eye(86, 84, 20, 'angry'); eye(170, 84, 20, 'angry'); mouth('grit'); break;
    case 'happy': eye(86, 80, 22, 'happy'); eye(170, 80, 22, 'happy'); mouth('smile'); break;
    case 'scared': eye(86, 78, 24, 'open'); eye(170, 78, 24, 'open'); mouth('frown'); break;
    default: eye(86, 80, 22, 'open'); eye(170, 80, 22, 'open'); mouth('smile');
  }
  // 腮红
  g.fillStyle = 'rgba(255,120,140,0.45)';
  g.beginPath(); g.ellipse(50, 118, 20, 12, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(206, 118, 20, 12, 0, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  FACE_CACHE.set(expr, tex);
  return tex;
}

export class Face {
  constructor(head, radius) {
    this.mat = new THREE.MeshBasicMaterial({ map: faceTexture('idle'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.mat.toneMapped = false;
    // 贴在球面前方的一块弧面
    const geo = new THREE.SphereGeometry(radius + 0.012, 24, 16, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.28, Math.PI * 0.4);
    // SphereGeometry 的 uv 是整个球面的,重新映射到 [0,1]
    const uv = geo.attributes.uv;
    let minU = 1, maxU = 0, minV = 1, maxV = 0;
    for (let i = 0; i < uv.count; i++) { minU = Math.min(minU, uv.getX(i)); maxU = Math.max(maxU, uv.getX(i)); minV = Math.min(minV, uv.getY(i)); maxV = Math.max(maxV, uv.getY(i)); }
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - minU) / (maxU - minU), (uv.getY(i) - minV) / (maxV - minV));
    this.mesh = new THREE.Mesh(geo, this.mat); // 弧面正对 +Z(动物的正前方)
    head.add(this.mesh);
    this.expr = 'idle';
    this.blinkT = 2 + Math.random() * 3;
    this.override = null; this.overrideT = 0;
  }
  set(expr, t = 0) { this.override = expr; this.overrideT = t; }
  update(dt, state) {
    let e = state;
    if (this.override) { this.overrideT -= dt; if (this.overrideT <= 0) this.override = null; else e = this.override; }
    if (e === 'idle') {
      this.blinkT -= dt;
      if (this.blinkT < 0.12 && this.blinkT > 0) e = 'blink';
      if (this.blinkT <= 0) this.blinkT = 2 + Math.random() * 3.5;
    }
    if (e !== this.expr) { this.expr = e; this.mat.map = faceTexture(e); this.mat.needsUpdate = true; }
  }
}

// 为一只动物构建全部网格。返回 { parts: {torso, head, armL, armR, legL, legR}, face, furMats }
export function buildAnimalMeshes(speciesId, paletteIdx, quality = { shells: 8 }, teamColor = null) {
  const sp = speciesById(speciesId);
  const pal = sp.palettes[paletteIdx % sp.palettes.length];
  const furLen = sp.fur;
  const furMats = [];
  const mk = (geo, opts) => { const m = furMesh(geo, { length: furLen, density: 90, ...opts }, quality.shells); furMats.push(m.material); return m; };
  const parts = {};

  const torso = new THREE.Group();
  const torsoMesh = mk(new THREE.CapsuleGeometry(DIM.torsoR, DIM.torsoH * 2, 6, 16), { color: pal.fur, belly: pal.belly, bellyAmt: sp.bellyAmt ?? 0.85, bellyDir: sp.bellyDir || [0, -0.3, 1] });
  torso.add(torsoMesh);
  parts.torso = torso;

  const head = new THREE.Group();
  const headMesh = mk(new THREE.SphereGeometry(DIM.headR, 22, 16), { color: pal.fur, belly: pal.belly, bellyAmt: sp.headBelly ? 0.9 : 0.35, bellyDir: [0, -0.5, 1], density: 80 });
  if (sp.headScale) headMesh.scale.setScalar(sp.headScale);
  head.add(headMesh);
  parts.head = head;
  const face = new Face(head, DIM.headR * (sp.headScale || 1));

  const limbColor = sp.legColor ? pal[sp.legColor] : pal.fur;
  for (const side of ['L', 'R']) {
    const arm = new THREE.Group();
    arm.add(mk(new THREE.CapsuleGeometry(DIM.armR, DIM.armH * 2, 4, 10), { color: pal.fur, density: 120 }));
    const hand = new THREE.Mesh(new THREE.SphereGeometry(DIM.armR * 1.25, 10, 8), plain(limbColor === pal.fur ? pal.belly : limbColor));
    hand.position.y = -DIM.armH - DIM.armR; hand.castShadow = true; arm.add(hand);
    parts['arm' + side] = arm;

    const leg = new THREE.Group();
    leg.add(mk(new THREE.CapsuleGeometry(DIM.legR, DIM.legH * 2, 4, 10), { color: limbColor, density: 120 }));
    const foot = new THREE.Mesh(new THREE.SphereGeometry(DIM.legR * 1.3, 10, 8), plain(sp.legColor ? pal[sp.legColor] : pal.belly));
    foot.scale.set(1, 0.7, 1.3); foot.position.set(0, -DIM.legH - DIM.legR * 0.4, 0.03); foot.castShadow = true; leg.add(foot);
    parts['leg' + side] = leg;
  }

  sp.extras(head, torso, pal, quality);

  if (teamColor) {
    // 队伍围巾
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(DIM.torsoR + 0.02, 0.045, 8, 20), plain(teamColor, 0.7));
    scarf.rotation.x = Math.PI / 2; scarf.position.y = DIM.torsoH + 0.1; torso.add(scarf);
    const tailEnd = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.04), plain(teamColor, 0.7));
    tailEnd.position.set(0.12, DIM.torsoH, -DIM.torsoR - 0.02); tailEnd.rotation.x = 0.3; torso.add(tailEnd);
  }

  for (const p of Object.values(parts)) p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { parts, face, furMats, palette: pal, species: sp };
}
