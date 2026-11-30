import GUI from 'lil-gui';
import {
  DISTRICTS,
  BUILDING_LOTS,
  BRIDGES,
  LANDMARKS,
  districtAt,
  findBuildingContaining,
} from '../world/coords.js';

export class StormwindHUD {
  constructor(appState, callbacks) {
    this.appState = appState;
    this.callbacks = callbacks;
    this.randomHouseIndex = 0;

    this.bannerTitleEl = document.getElementById('banner-title');
    this.bannerSubEl = document.getElementById('banner-subtitle');
    this.interiorBadgeEl = document.getElementById('interior-badge');
    this.statsEl = document.getElementById('stats-readout');
    this.timeReadoutEl = document.getElementById('time-readout');
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

    this._initButtons();
    this._initMinimapClick();
    this._initGui();
  }

  _initButtons() {
    const districtBar = document.getElementById('district-buttons');
    if (districtBar) {
      districtBar.innerHTML = '';
      DISTRICTS.forEach((d, idx) => {
        const btn = document.createElement('button');
        btn.className = 'sw-btn district-btn';
        btn.dataset.district = d.id;
        btn.textContent = `${idx + 1} ${d.shortName}`;
        btn.addEventListener('click', () => {
          this.callbacks.onSelectDistrict(d.id);
        });
        districtBar.appendChild(btn);
      });
    }

    // Mode buttons
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSelectMode(btn.dataset.mode);
      });
    });

    // Time preset buttons
    document.querySelectorAll('[data-hour]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSelectHour(parseFloat(btn.dataset.hour));
      });
    });

    // Action buttons
    const btnRandomHouse = document.getElementById('btn-random-house');
    if (btnRandomHouse) {
      btnRandomHouse.addEventListener('click', () => this.teleportRandomHouse());
    }

    const btnRampart = document.getElementById('btn-wall-rampart');
    if (btnRampart) {
      btnRampart.addEventListener('click', () => {
        this.callbacks.onTeleport(-18, 11.3, 114, Math.PI * 0.5, -0.05);
      });
    }

    const btnXray = document.getElementById('btn-roof-xray');
    if (btnXray) {
      btnXray.addEventListener('click', () => {
        this.callbacks.onToggleRoofXray();
      });
    }

    const btnAutoTime = document.getElementById('btn-auto-time');
    if (btnAutoTime) {
      btnAutoTime.addEventListener('click', () => {
        this.callbacks.onToggleAutoTime();
      });
    }
  }

  teleportRandomHouse(insideDirectly = false) {
    const lot = BUILDING_LOTS[this.randomHouseIndex % BUILDING_LOTS.length];
    this.randomHouseIndex++;
    if (insideDirectly) {
      this.callbacks.onTeleport(lot.x, lot.y + 0.2, lot.z, lot.ry + Math.PI, 0.0);
    } else {
      // Teleport right outside the open front door facing straight inside!
      this.callbacks.onTeleport(
        lot.outsideEntryX,
        lot.y + 0.2,
        lot.outsideEntryZ,
        lot.ry,
        0.02
      );
    }
    return lot;
  }

  _initMinimapClick() {
    if (!this.minimapCanvas) return;
    this.minimapCanvas.addEventListener('click', (e) => {
      const rect = this.minimapCanvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const nz = (e.clientY - rect.top) / rect.height;
      // Map bounds: x in [-235, 155], z in [-195, 215]
      const wx = -235 + nx * (155 - -235);
      const wz = -195 + nz * (215 - -195);
      this.callbacks.onTeleport(wx, 0.5, wz);
    });
  }

  _initGui() {
    const guiContainer = document.getElementById('gui-container');
    this.gui = new GUI({
      title: '暴风城 · 场景与渲染控制',
      container: guiContainer || undefined,
      width: 265,
    });

    const envFolder = this.gui.addFolder('昼夜光照与大气');
    envFolder
      .add(this.appState, 'hour', 0, 24, 0.05)
      .name('世界时辰 (h)')
      .listen()
      .onChange((v) => this.callbacks.onSelectHour(v));
    envFolder
      .add(this.appState, 'autoTime')
      .name('昼夜自动流转 (R)')
      .listen();
    envFolder
      .add(this.appState, 'weather', { '晴朗王都 (Clear)': 'clear', '艾尔文晨雾 (Mist)': 'mist' })
      .name('天气氛围')
      .onChange((v) => this.callbacks.onChangeWeather(v));
    envFolder
      .add(this.appState, 'exposure', 0.5, 2.0, 0.05)
      .name('色调映射曝光')
      .onChange((v) => this.callbacks.onChangeExposure(v));

    const viewFolder = this.gui.addFolder('建筑内景与视角');
    viewFolder
      .add(this.appState, 'roofXray')
      .name('掀顶剖视全城内景 (X)')
      .listen()
      .onChange((v) => this.callbacks.onToggleRoofXray(v));
    viewFolder
      .add(this.appState, 'wireframe')
      .name('网格线框检视')
      .listen()
      .onChange((v) => this.callbacks.onToggleWireframe(v));
    viewFolder
      .add({ enterRandom: () => this.teleportRandomHouse(true) }, 'enterRandom')
      .name('直接传送进随机民居');
    viewFolder
      .add(
        {
          enterNave: () =>
            this.callbacks.onTeleport(
              LANDMARKS.cathedral.x,
              LANDMARKS.cathedral.naveY + 0.2,
              LANDMARKS.cathedral.z + 12,
              0,
              0.08
            ),
        },
        'enterNave'
      )
      .name('进入圣光大教堂中殿');
    viewFolder
      .add(
        {
          enterThrone: () =>
            this.callbacks.onTeleport(
              LANDMARKS.keep.x,
              LANDMARKS.keep.throneY + 0.2,
              LANDMARKS.keep.z + 8,
              0,
              0.06
            ),
        },
        'enterThrone'
      )
      .name('进入暴风要塞王座厅');

    this.gui.close();
  }

  update(player, perfStats) {
    const { x, y, z, yaw } = player.state;
    const dist = districtAt(x, z);
    const insideHouse = findBuildingContaining(x, y, z);

    // Check if inside one of the 4 major landmarks
    let landmarkInside = null;
    const cath = LANDMARKS.cathedral;
    if (
      Math.abs(x - cath.x) < cath.naveWidth * 0.5 &&
      Math.abs(z - cath.z) < cath.naveDepth * 0.5 &&
      y < cath.naveY + cath.naveHeight
    ) {
      landmarkInside = '圣光大教堂 · 哥特中殿与圣光高坛';
    }
    const keep = LANDMARKS.keep;
    if (
      Math.abs(x - keep.x) < keep.hallWidth * 0.5 &&
      Math.abs(z - keep.z) < keep.hallDepth * 0.5 &&
      y >= keep.throneY - 0.5
    ) {
      landmarkInside = '暴风要塞 · 皇家王座厅';
    }
    const sanc = LANDMARKS.sanctum;
    if (Math.hypot(x - sanc.x, z - sanc.z) < sanc.radius - 0.4 && y < sanc.hallHeight) {
      landmarkInside = '巫师圣所 · 奥术法阵大厅';
    }
    const forge = LANDMARKS.forge;
    if (Math.hypot(x - forge.x, z - forge.z) < forge.radius && y < 9.5) {
      landmarkInside = '矮人区 · 大熔炉核心锻造台';
    }

    const tourLabel = player.getTourLabel();
    if (this.bannerTitleEl) {
      this.bannerTitleEl.textContent = dist ? dist.name : '暴风城 · 艾泽拉斯王都';
    }
    if (this.bannerSubEl) {
      this.bannerSubEl.textContent = tourLabel || (dist ? dist.subtitle : '');
    }

    if (this.interiorBadgeEl) {
      if (insideHouse) {
        this.interiorBadgeEl.style.display = 'inline-flex';
        this.interiorBadgeEl.textContent = `🏠 室内 · ${insideHouse.lot.name}（${
          insideHouse.floor === 2 ? '二层阁楼' : '一层大厅'
        }）`;
      } else if (landmarkInside) {
        this.interiorBadgeEl.style.display = 'inline-flex';
        this.interiorBadgeEl.textContent = `🏛️ 地标室内 · ${landmarkInside}`;
      } else if (y >= 10.8 && Math.abs(z - 114) < 5) {
        this.interiorBadgeEl.style.display = 'inline-flex';
        this.interiorBadgeEl.textContent = '🛡️ 环城城墙 · 可通行雉堞马道 (Y=11.2m)';
      } else {
        this.interiorBadgeEl.style.display = 'none';
      }
    }

    // Format Time of Day
    if (this.timeReadoutEl) {
      const h = Math.floor(this.appState.hour) % 24;
      const m = Math.floor((this.appState.hour % 1) * 60);
      const hh = String(h).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      const period =
        h >= 6 && h < 11
          ? '晨光'
          : h >= 11 && h < 17
          ? '白昼'
          : h >= 17 && h < 20
          ? '黄昏'
          : '星夜';
      this.timeReadoutEl.textContent = `${hh}:${mm} · ${period}`;
    }

    // Highlight active mode & roof X-ray buttons
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === player.mode);
    });
    const btnXray = document.getElementById('btn-roof-xray');
    if (btnXray) btnXray.classList.toggle('active', this.appState.roofXray);
    const btnAutoTime = document.getElementById('btn-auto-time');
    if (btnAutoTime) btnAutoTime.classList.toggle('active', this.appState.autoTime);

    // Update Telemetry Stats
    if (this.statsEl) {
      this.statsEl.innerHTML = `
        <span><b>FPS</b> ${perfStats.fps}</span>
        <span><b>DrawCalls</b> ${perfStats.drawCalls}</span>
        <span><b>三角面</b> ${(perfStats.triangles / 1000).toFixed(1)}k</span>
        <span><b>空心建筑</b> ${BUILDING_LOTS.length}+4地标</span>
        <span><b>碰撞盒</b> ${perfStats.colliders}</span>
        <span><b>光源池</b> ${perfStats.activeLights}/16</span>
        <span><b>坐标</b> (${x.toFixed(0)}, ${y.toFixed(1)}, ${z.toFixed(0)})</span>
      `;
    }

    this._drawMinimap(x, z, yaw);
  }

  _drawMinimap(px, pz, yaw) {
    if (!this.minimapCtx || !this.minimapCanvas) return;
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;

    const toMapX = (wx) => ((wx - -235) / (155 - -235)) * w;
    const toMapY = (wz) => ((wz - -195) / (215 - -195)) * h;

    // Background land & sea
    ctx.fillStyle = '#0f2942';
    ctx.fillRect(0, 0, w, h);

    // Main city land mass
    ctx.fillStyle = '#293529';
    ctx.fillRect(toMapX(-142), toMapY(-195), toMapX(155) - toMapX(-142), toMapY(215) - toMapY(-195));

    // Canals & Moat Water
    ctx.fillStyle = '#0ea5e9';
    // Horizontal canal
    ctx.fillRect(toMapX(-132), toMapY(8), toMapX(138) - toMapX(-132), toMapY(22) - toMapY(8));
    // West canal
    ctx.fillRect(toMapX(-52), toMapY(22), toMapX(-38) - toMapX(-52), toMapY(110) - toMapY(22));
    // East canal
    ctx.fillRect(toMapX(48), toMapY(-118), toMapX(62) - toMapX(48), toMapY(110) - toMapY(-118));
    // Valley of Heroes Moat
    ctx.fillRect(toMapX(-95), toMapY(132), toMapX(95) - toMapX(-95), toMapY(168) - toMapY(132));

    // Bridges
    ctx.fillStyle = '#e2e8f0';
    for (const br of BRIDGES) {
      ctx.fillRect(toMapX(br.x - 4), toMapY(br.z - 4), 5, 5);
    }
    // Hero Bridge
    ctx.fillRect(toMapX(-8), toMapY(126), toMapX(8) - toMapX(-8), toMapY(174) - toMapY(126));

    // Major Landmarks
    ctx.fillStyle = '#facc15';
    ctx.fillRect(toMapX(-37), toMapY(-99), toMapX(-11) - toMapX(-37), toMapY(-53) - toMapY(-99));
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(toMapX(84), toMapY(-181), toMapX(108) - toMapX(84), toMapY(-147) - toMapY(-181));

    // 54 Hollow Building Lots
    const roofColors = {
      cobalt: '#3b82f6',
      gold: '#facc15',
      royal: '#60a5fa',
      amethyst: '#c084fc',
      copper: '#fb923c',
      ochre: '#d97706',
    };
    for (const lot of BUILDING_LOTS) {
      ctx.fillStyle = roofColors[lot.roof] || '#60a5fa';
      const mx = toMapX(lot.x);
      const my = toMapY(lot.z);
      ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
    }

    // Player Marker & Heading Cone
    const pmx = toMapX(px);
    const pmy = toMapY(pz);
    const dirX = -Math.sin(yaw);
    const dirZ = -Math.cos(yaw);

    ctx.save();
    ctx.translate(pmx, pmy);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dirX * 16 - dirZ * 7, dirZ * 16 + dirX * 7);
    ctx.lineTo(dirX * 16 + dirZ * 7, dirZ * 16 - dirX * 7);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.38)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fef08a';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();
  }
}
