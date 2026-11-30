import { CANAL_SEGMENTS, HOLLOW_BUILDING_PLOTS } from '../world/cityPlan.js';

// 暴风城实时建筑级雷达小地图（绘制运河、城墙、54 栋真空心建筑、三大核心地标、玩家朝向锥与点击瞬移）

const MAP_MIN_X = -268;
const MAP_MAX_X = 224;
const MAP_MIN_Z = -198;
const MAP_MAX_Z = 228;

export function createMinimap(canvas, onTeleportClick) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  const toMapX = (wx) => ((wx - MAP_MIN_X) / (MAP_MAX_X - MAP_MIN_X)) * w;
  const toMapY = (wz) => ((wz - MAP_MIN_Z) / (MAP_MAX_Z - MAP_MIN_Z)) * h;
  const toWorldX = (px) => MAP_MIN_X + (px / w) * (MAP_MAX_X - MAP_MIN_X);
  const toWorldZ = (py) => MAP_MIN_Z + (py / h) * (MAP_MAX_Z - MAP_MIN_Z);

  // 预渲染静态底图（大海、陆地、运河、城墙、54 栋空心建筑与三大地标）以省去每帧重复绘制开销
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bctx = bgCanvas.getContext('2d');

  function bakeStaticLayer() {
    bctx.fillStyle = '#182436';
    bctx.fillRect(0, 0, w, h);

    // 陆地区域底色
    bctx.fillStyle = '#2a332b';
    bctx.fillRect(toMapX(-196), 0, w - toMapX(-196), h);

    // 城内石板街区底色
    bctx.fillStyle = '#3c4048';
    bctx.fillRect(toMapX(-140), toMapY(-180), toMapX(140) - toMapX(-140), toMapY(140) - toMapY(-180));

    // 西部海洋与运河水系
    bctx.fillStyle = '#1b5c82';
    bctx.fillRect(0, 0, toMapX(-196), h);
    for (const seg of CANAL_SEGMENTS) {
      const x0 = toMapX(seg.minX);
      const y0 = toMapY(seg.minZ);
      bctx.fillRect(x0, y0, toMapX(seg.maxX) - x0, toMapY(seg.maxZ) - y0);
    }

    // 三大宏伟地标色块（大教堂、暴风要塞、巫师圣所、大熔炉）
    bctx.fillStyle = '#e8c45a';
    // 圣光大教堂
    bctx.fillRect(toMapX(-17), toMapY(-67), toMapX(17) - toMapX(-17), toMapY(-11) - toMapY(-67));
    // 暴风要塞
    bctx.fillRect(toMapX(166), toMapY(-57), toMapX(214) - toMapX(166), toMapY(-19) - toMapY(-57));
    // 巫师圣所
    bctx.fillStyle = '#a864ff';
    bctx.beginPath();
    bctx.arc(toMapX(-96), toMapY(88), 5.5, 0, Math.PI * 2);
    bctx.fill();
    // 矮人大熔炉
    bctx.fillStyle = '#ff7630';
    bctx.beginPath();
    bctx.arc(toMapX(95), toMapY(-135), 5.5, 0, Math.PI * 2);
    bctx.fill();

    // 54 栋真空心可进入普通建筑
    const distColors = {
      trade: '#4b86e8',
      mage: '#9b6ae8',
      oldtown: '#d66853',
      dwarven: '#b58459',
      park: '#4ea89c',
      royal: '#6699eb',
    };
    for (const p of HOLLOW_BUILDING_PLOTS) {
      bctx.fillStyle = distColors[p.district] || '#6b9be0';
      const px = toMapX(p.cx);
      const py = toMapY(p.cz);
      const pw = Math.max(3.5, (p.w / (MAP_MAX_X - MAP_MIN_X)) * w);
      const pd = Math.max(3.5, (p.d / (MAP_MAX_Z - MAP_MIN_Z)) * h);
      bctx.fillRect(px - pw * 0.5, py - pd * 0.5, pw, pd);
    }

    // 环城城墙轮廓线
    bctx.strokeStyle = '#d8d2c5';
    bctx.lineWidth = 2;
    bctx.strokeRect(toMapX(-140), toMapY(-180), toMapX(140) - toMapX(-140), toMapY(140) - toMapY(-180));
  }

  bakeStaticLayer();

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * w;
    const py = ((e.clientY - rect.top) / rect.height) * h;
    const wx = toWorldX(px);
    const wz = toWorldZ(py);
    if (onTeleportClick) onTeleportClick(wx, wz);
  });

  return {
    bakeStaticLayer,
    render(x, z, yaw, isIndoors) {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(bgCanvas, 0, 0);

      const px = toMapX(x);
      const py = toMapY(z);

      // 视野扇形锥
      const dirAngle = -yaw - Math.PI * 0.5;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(dirAngle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 18, -0.45, 0.45);
      ctx.closePath();
      ctx.fillStyle = isIndoors ? 'rgba(255, 214, 102, 0.38)' : 'rgba(110, 205, 255, 0.34)';
      ctx.fill();
      ctx.restore();

      // 玩家光标圆点
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = isIndoors ? '#ffd452' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#102548';
      ctx.stroke();
    },
  };
}
