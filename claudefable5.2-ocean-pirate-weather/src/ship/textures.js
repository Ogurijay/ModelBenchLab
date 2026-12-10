// 全部贴图由 Canvas 2D 程序化绘制：船壳、甲板、帆布、海盗旗、船艉楼窗、木桶、木箱
import * as THREE from 'three';
import { mulberry } from '../core/util.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { srgb = true, repeat = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}
const rgba = (r, g, b, a) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

/** 木纹：沿 x 方向的细长条纹 + 斑点 */
function grain(ctx, w, h, rand, n, dark = 0.5, vertical = false) {
  for (let i = 0; i < n; i++) {
    const x = rand() * w, y = rand() * h, l = 20 + rand() * 160, a = 0.03 + rand() * 0.09;
    ctx.strokeStyle = rand() < dark ? rgba(20, 12, 6, a) : rgba(255, 230, 190, a * 0.7);
    ctx.lineWidth = 0.6 + rand() * 1.4;
    ctx.beginPath();
    if (vertical) { ctx.moveTo(x, y); ctx.bezierCurveTo(x + (rand() - 0.5) * 6, y + l * 0.3, x + (rand() - 0.5) * 6, y + l * 0.7, x, y + l); }
    else { ctx.moveTo(x, y); ctx.bezierCurveTo(x + l * 0.3, y + (rand() - 0.5) * 6, x + l * 0.7, y + (rand() - 0.5) * 6, x + l, y); }
    ctx.stroke();
  }
}
function blotches(ctx, w, h, rand, n, color, rMin, rMax, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rand() * w, y = rand() * h, r = rMin + rand() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color.replace('A', (alpha * (0.4 + 0.6 * rand())).toFixed(3)));
    g.addColorStop(1, color.replace('A', '0'));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

export const HULL_Y0 = -3.5, HULL_Y1 = 7.3; // 船壳贴图的 v 轴覆盖的高度范围（米）

export function hullTextures() {
  const W = 4096, H = 1024, rand = mulberry(41);
  const [c, x] = canvas(W, H), [cb, xb] = canvas(W, H);
  const py = (m) => H - ((m - HULL_Y0) / (HULL_Y1 - HULL_Y0)) * H; // 高度(米) → 画布 y
  const band = (y0, y1, col) => { x.fillStyle = col; x.fillRect(0, py(y1), W, py(y0) - py(y1)); };
  band(HULL_Y0, -0.12, '#77705c'); // 水线下：泛白的牛脂防污层
  band(-0.12, 0.2, '#15110d');
  band(0.2, 1.05, '#2a1b10');
  band(1.05, 1.3, '#120e0a'); // 腰线板
  band(1.3, 2.35, '#7a5a22'); // 炮门赭黄带
  band(2.35, 2.6, '#120e0a');
  band(2.6, 4.25, '#2d1d11');
  band(4.25, 4.5, '#5c1912'); // 舷墙暗红饰带
  band(4.5, HULL_Y1, '#271812');
  band(5.6, 5.78, '#9a7a2e');
  xb.fillStyle = '#808080'; xb.fillRect(0, 0, W, H);
  // 列板接缝
  const ph = 0.26 * (H / (HULL_Y1 - HULL_Y0));
  for (let yy = 0; yy < H; yy += ph) {
    x.fillStyle = rgba(8, 5, 3, 0.55); x.fillRect(0, yy, W, 2);
    x.fillStyle = rgba(255, 220, 170, 0.06); x.fillRect(0, yy + 2, W, 1.5);
    xb.fillStyle = '#303030'; xb.fillRect(0, yy, W, 3);
    for (let k = 0; k < 9; k++) {
      const bx = rand() * W;
      x.fillStyle = rgba(8, 5, 3, 0.5); x.fillRect(bx, yy, 2, ph);
      xb.fillStyle = '#383838'; xb.fillRect(bx, yy, 2, ph);
      x.fillStyle = rgba(15, 10, 8, 0.6);
      x.fillRect(bx + 6, yy + ph * 0.3, 2.5, 2.5); x.fillRect(bx + 6, yy + ph * 0.7, 2.5, 2.5);
    }
    // 每条列板的色差
    x.fillStyle = rand() < 0.5 ? rgba(0, 0, 0, rand() * 0.14) : rgba(255, 220, 180, rand() * 0.07);
    x.fillRect(0, yy, W, ph);
  }
  grain(x, W, H, rand, 5200, 0.8);
  // 水线附近的盐渍、藻类与锈水
  for (let i = 0; i < 520; i++) {
    const bx = rand() * W, y0 = py(0.25 + rand() * 0.5), l = 30 + rand() * 120;
    const g = x.createLinearGradient(0, y0, 0, y0 + l);
    g.addColorStop(0, rgba(210, 205, 185, 0.16)); g.addColorStop(1, rgba(210, 205, 185, 0));
    x.fillStyle = g; x.fillRect(bx, y0, 3 + rand() * 9, l);
  }
  for (let i = 0; i < 700; i++) {
    const bx = rand() * W, y0 = py(-0.1) + rand() * 40;
    x.fillStyle = rgba(40 + rand() * 30, 70 + rand() * 40, 40, 0.1 + rand() * 0.16);
    x.fillRect(bx, y0, 6 + rand() * 30, 6 + rand() * 60);
  }
  for (let i = 0; i < 260; i++) { // 腰线板下的流挂
    const bx = rand() * W, y0 = py([1.05, 2.35, 4.25][i % 3]), l = 20 + rand() * 90;
    const g = x.createLinearGradient(0, y0, 0, y0 + l);
    g.addColorStop(0, rgba(10, 6, 4, 0.32)); g.addColorStop(1, rgba(10, 6, 4, 0));
    x.fillStyle = g; x.fillRect(bx, y0, 2 + rand() * 6, l);
  }
  blotches(x, W, H, rand, 240, 'rgba(0,0,0,A)', 30, 150, 0.16);
  return { map: tex(c), bump: tex(cb, { srgb: false }) };
}

export function deckTextures() {
  const S = 1024, rand = mulberry(7);
  const [c, x] = canvas(S, S), [cb, xb] = canvas(S, S);
  x.fillStyle = '#9b8463'; x.fillRect(0, 0, S, S);
  xb.fillStyle = '#909090'; xb.fillRect(0, 0, S, S);
  const pw = S / 14;
  for (let i = 0; i < 14; i++) {
    x.fillStyle = rand() < 0.5 ? rgba(40, 25, 10, rand() * 0.2) : rgba(255, 240, 210, rand() * 0.16);
    x.fillRect(i * pw, 0, pw, S);
    x.fillStyle = '#1b130c'; x.fillRect(i * pw, 0, 3, S);
    xb.fillStyle = '#202020'; xb.fillRect(i * pw, 0, 4, S);
    for (let k = 0; k < 2; k++) {
      const yy = rand() * S;
      x.fillStyle = '#1b130c'; x.fillRect(i * pw, yy, pw, 3);
      xb.fillStyle = '#282828'; xb.fillRect(i * pw, yy, pw, 3);
      x.fillStyle = rgba(30, 20, 12, 0.7);
      x.fillRect(i * pw + pw * 0.3, yy + 9, 4, 4); x.fillRect(i * pw + pw * 0.7, yy + 9, 4, 4);
    }
  }
  grain(x, S, S, rand, 2600, 0.55, true);
  blotches(x, S, S, rand, 60, 'rgba(35,25,15,A)', 30, 130, 0.22);
  blotches(x, S, S, rand, 30, 'rgba(230,220,200,A)', 30, 110, 0.12);
  return { map: tex(c), bump: tex(cb, { srgb: false }) };
}

export function woodTexture(base = '#6b4a2b', seed = 3, vertical = true) {
  const S = 512, rand = mulberry(seed);
  const [c, x] = canvas(S, S);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  grain(x, S, S, rand, 1500, 0.6, vertical);
  blotches(x, S, S, rand, 30, 'rgba(0,0,0,A)', 20, 90, 0.2);
  return tex(c);
}

export function sailTexture() {
  const S = 1024, rand = mulberry(19);
  const [c, x] = canvas(S, S);
  x.fillStyle = '#d6c9a8'; x.fillRect(0, 0, S, S);
  // 织纹
  for (let i = 0; i < S; i += 4) { x.fillStyle = rgba(120, 100, 70, 0.035); x.fillRect(0, i, S, 1); x.fillRect(i, 0, 1, S); }
  // 幅布接缝
  for (let i = 0; i <= 10; i++) {
    const sx = (i / 10) * S;
    x.fillStyle = rgba(90, 72, 48, 0.42); x.fillRect(sx - 1.5, 0, 3, S);
    x.fillStyle = rgba(255, 250, 235, 0.25); x.fillRect(sx + 2, 0, 2, S);
    x.fillStyle = rgba(0, 0, 0, rand() * 0.07); x.fillRect(sx, 0, S / 10, S);
  }
  // 缩帆带与缩帆索
  for (const v of [0.3, 0.52]) {
    x.fillStyle = rgba(120, 98, 66, 0.4); x.fillRect(0, v * S, S, 12);
    for (let i = 0; i < 40; i++) { x.fillStyle = rgba(70, 55, 38, 0.7); x.fillRect((i + 0.5) * (S / 40), v * S + 8, 2, 26); }
  }
  blotches(x, S, S, rand, 46, 'rgba(110,90,60,A)', 50, 220, 0.2);
  blotches(x, S, S, rand, 22, 'rgba(60,60,55,A)', 40, 160, 0.14);
  // 补丁
  for (let i = 0; i < 7; i++) {
    const px = rand() * S * 0.85, py = rand() * S * 0.85, pw = 50 + rand() * 90, ph = 50 + rand() * 90;
    x.fillStyle = rgba(190 + rand() * 30, 172 + rand() * 30, 135 + rand() * 30, 0.75);
    x.fillRect(px, py, pw, ph);
    x.strokeStyle = rgba(70, 55, 38, 0.6); x.setLineDash([5, 5]); x.lineWidth = 2; x.strokeRect(px + 4, py + 4, pw - 8, ph - 8); x.setLineDash([]);
  }
  // 底边污渍
  const g = x.createLinearGradient(0, S * 0.7, 0, S);
  g.addColorStop(0, rgba(80, 66, 46, 0)); g.addColorStop(1, rgba(80, 66, 46, 0.3));
  x.fillStyle = g; x.fillRect(0, S * 0.7, S, S * 0.3);
  return tex(c);
}

export function flagTexture() {
  const W = 512, H = 320, rand = mulberry(77);
  const [c, x] = canvas(W, H);
  x.fillStyle = '#0b0b0d'; x.fillRect(0, 0, W, H);
  blotches(x, W, H, rand, 30, 'rgba(60,60,66,A)', 20, 90, 0.25);
  const bone = '#e6e0cf';
  x.save(); x.translate(W * 0.47, H * 0.56);
  // 交叉骨
  for (const a of [0.5, -0.5]) {
    x.save(); x.rotate(a);
    x.fillStyle = bone; x.fillRect(-150, -11, 300, 22);
    for (const sx of [-150, 150]) for (const sy of [-13, 13]) { x.beginPath(); x.arc(sx, sy, 17, 0, 7); x.fill(); }
    x.restore();
  }
  // 颅骨
  x.fillStyle = bone;
  x.beginPath(); x.ellipse(0, -52, 66, 60, 0, 0, 7); x.fill();
  x.fillRect(-36, -12, 72, 42);
  x.fillStyle = '#0b0b0d';
  x.beginPath(); x.ellipse(-26, -50, 18, 20, 0.2, 0, 7); x.fill();
  x.beginPath(); x.ellipse(26, -50, 18, 20, -0.2, 0, 7); x.fill();
  x.beginPath(); x.moveTo(0, -30); x.lineTo(-9, -10); x.lineTo(9, -10); x.fill();
  for (let i = -3; i <= 3; i++) x.fillRect(i * 10 - 1.5, 4, 3, 26);
  x.fillRect(-36, 14, 72, 3);
  x.restore();
  // 残破的飘动边
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 16; i++) {
    const y = rand() * H, d = 14 + rand() * 46;
    x.beginPath(); x.moveTo(W, y - 10 - rand() * 14); x.lineTo(W - d, y); x.lineTo(W, y + 10 + rand() * 14); x.fill();
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function sternTextures() {
  const W = 1024, H = 512, rand = mulberry(5);
  const [c, x] = canvas(W, H), [ce, xe] = canvas(W, H);
  x.fillStyle = '#34221a'; x.fillRect(0, 0, W, H);
  grain(x, W, H, rand, 900, 0.6);
  xe.fillStyle = '#000'; xe.fillRect(0, 0, W, H);
  const gold = '#b08a30';
  x.strokeStyle = gold; x.lineWidth = 9; x.strokeRect(40, 26, W - 80, H - 150);
  x.lineWidth = 4; x.strokeRect(58, 44, W - 116, H - 186);
  x.fillStyle = '#6e1f17'; x.fillRect(62, 48, W - 124, 40);
  const row = (n, y, w, h) => {
    const gap = (W - 160 - n * w) / (n - 1);
    for (let i = 0; i < n; i++) {
      const wx = 80 + i * (w + gap);
      x.fillStyle = gold; x.fillRect(wx - 7, y - 7, w + 14, h + 14);
      x.beginPath(); x.ellipse(wx + w / 2, y - 4, w / 2 + 7, 20, 0, Math.PI, 0); x.fill();
      const g = x.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#27323c'); g.addColorStop(1, '#141b22');
      x.fillStyle = g; x.fillRect(wx, y, w, h);
      const ge = xe.createRadialGradient(wx + w / 2, y + h * 0.6, 4, wx + w / 2, y + h * 0.6, w * 0.9);
      ge.addColorStop(0, '#ffd28a'); ge.addColorStop(1, '#a8601c');
      xe.fillStyle = ge; xe.fillRect(wx, y, w, h);
      for (const X of [x, xe]) {
        X.fillStyle = X === x ? '#2a1c12' : '#000';
        for (let k = 1; k < 3; k++) X.fillRect(wx + (k * w) / 3 - 2, y, 4, h);
        for (let k = 1; k < 4; k++) X.fillRect(wx, y + (k * h) / 4 - 2, w, 4);
      }
    }
  };
  row(5, 120, 120, 150);
  // 下层雕饰
  x.fillStyle = gold;
  for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(110 + i * 100, H - 96, 34, 16, 0, 0, 7); x.fill(); }
  x.fillStyle = '#34221a';
  for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(110 + i * 100, H - 96, 22, 8, 0, 0, 7); x.fill(); }
  blotches(x, W, H, rand, 40, 'rgba(0,0,0,A)', 30, 120, 0.22);
  const map = tex(c), emissive = tex(ce);
  map.wrapS = map.wrapT = emissive.wrapS = emissive.wrapT = THREE.ClampToEdgeWrapping;
  return { map, emissive };
}

export function barrelTexture() {
  const W = 512, H = 256, rand = mulberry(23);
  const [c, x] = canvas(W, H);
  x.fillStyle = '#7a5530'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 16; i++) {
    x.fillStyle = rand() < 0.5 ? rgba(30, 18, 8, rand() * 0.3) : rgba(255, 225, 180, rand() * 0.15);
    x.fillRect(i * 32, 0, 32, H);
    x.fillStyle = '#20140a'; x.fillRect(i * 32, 0, 2.5, H);
  }
  grain(x, W, H, rand, 700, 0.6, true);
  blotches(x, W, H, rand, 24, 'rgba(0,0,0,A)', 20, 70, 0.25);
  return tex(c);
}

export function crateTexture() {
  const S = 512, rand = mulberry(31);
  const [c, x] = canvas(S, S);
  x.fillStyle = '#8a6a40'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 6; i++) {
    x.fillStyle = rand() < 0.5 ? rgba(30, 18, 8, rand() * 0.25) : rgba(255, 230, 190, rand() * 0.14);
    x.fillRect(0, (i * S) / 6, S, S / 6);
    x.fillStyle = '#22160c'; x.fillRect(0, (i * S) / 6, S, 4);
  }
  grain(x, S, S, rand, 900, 0.6);
  // 边框与斜撑
  x.fillStyle = '#6a4c2a';
  x.fillRect(0, 0, S, 58); x.fillRect(0, S - 58, S, 58); x.fillRect(0, 0, 58, S); x.fillRect(S - 58, 0, 58, S);
  x.save(); x.translate(S / 2, S / 2); x.rotate(Math.PI / 4); x.fillRect(-S * 0.62, -26, S * 1.24, 52); x.restore();
  x.strokeStyle = '#1e140a'; x.lineWidth = 4; x.strokeRect(58, 58, S - 116, S - 116); x.strokeRect(2, 2, S - 4, S - 4);
  grain(x, S, S, rand, 500, 0.7);
  x.fillStyle = rgba(25, 18, 12, 0.9);
  for (const [px, py] of [[28, 28], [S - 28, 28], [28, S - 28], [S - 28, S - 28], [S / 2, 28], [S / 2, S - 28], [28, S / 2], [S - 28, S / 2]]) { x.beginPath(); x.arc(px, py, 7, 0, 7); x.fill(); }
  blotches(x, S, S, rand, 20, 'rgba(0,0,0,A)', 30, 110, 0.22);
  return tex(c);
}
