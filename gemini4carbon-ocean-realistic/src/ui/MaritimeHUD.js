import { OCEAN_PRESETS } from '../config/presets.js';
import { WaveSpectrum } from '../ocean/WaveSpectrum.js';

/**
 * 海洋遥测仪表盘、30 秒航标波高计示波器与参数控制抽屉
 */
export class MaritimeHUD {
  constructor({ state, callbacks }) {
    this.state = state;
    this.callbacks = callbacks;

    // 30 秒波高滚动采样缓冲 (240 点 @ ~8Hz 刷新)
    this.scopeMaxSamples = 240;
    this.scopeHistory = new Float32Array(this.scopeMaxSamples);
    this.scopeTimer = 0;

    this._cacheElements();
    this._bindEvents();
    this.syncControlsFromState();
  }

  _cacheElements() {
    this.hudRoot = document.getElementById('hud-root');
    this.restoreBtn = document.getElementById('btn-restore-hud');
    this.uwBanner = document.getElementById('underwater-banner');
    this.presetBadge = document.getElementById('preset-badge');

    this.elBeaufort = document.getElementById('val-beaufort');
    this.elHs = document.getElementById('val-hs');
    this.elWind = document.getElementById('val-wind');
    this.elShip = document.getElementById('val-ship');
    this.elDepth = document.getElementById('val-depth');
    this.elFps = document.getElementById('val-fps');

    this.elBuoyEta = document.getElementById('val-buoy-eta');
    this.elPeriod = document.getElementById('val-period');
    this.elPropsCount = document.getElementById('val-props-count');
    this.scopeCanvas = document.getElementById('wave-scope');
    this.scopeCtx = this.scopeCanvas.getContext('2d');

    this.drawer = document.getElementById('control-drawer');
    this.btnDrawer = document.getElementById('btn-drawer');
    this.btnAudio = document.getElementById('btn-audio');
    this.btnHideHud = document.getElementById('btn-hide-hud');

    this.sliderDefs = [
      { key: 'windSpeed', id: 'inp-windSpeed', out: 'out-windSpeed', fmt: (v) => `${v.toFixed(1)} m/s` },
      { key: 'windAngle', id: 'inp-windAngle', out: 'out-windAngle', fmt: (v) => `${Math.round(v)}°` },
      { key: 'waveScale', id: 'inp-waveScale', out: 'out-waveScale', fmt: (v) => v.toFixed(2) },
      { key: 'choppiness', id: 'inp-choppiness', out: 'out-choppiness', fmt: (v) => v.toFixed(2) },
      { key: 'swell', id: 'inp-swell', out: 'out-swell', fmt: (v) => `${v.toFixed(2)} m` },
      { key: 'capillary', id: 'inp-capillary', out: 'out-capillary', fmt: (v) => v.toFixed(2) },
      { key: 'sunElev', id: 'inp-sunElev', out: 'out-sunElev', fmt: (v) => `${v.toFixed(1)}°` },
      { key: 'sunAzimuth', id: 'inp-sunAzimuth', out: 'out-sunAzimuth', fmt: (v) => `${Math.round(v)}°` },
      { key: 'cloudCover', id: 'inp-cloudCover', out: 'out-cloudCover', fmt: (v) => v.toFixed(2) },
      { key: 'fogDensity', id: 'inp-fogDensity', out: 'out-fogDensity', fmt: (v) => v.toFixed(2) },
      { key: 'sss', id: 'inp-sss', out: 'out-sss', fmt: (v) => v.toFixed(2) },
      { key: 'foam', id: 'inp-foam', out: 'out-foam', fmt: (v) => v.toFixed(2) },
      { key: 'biolum', id: 'inp-biolum', out: 'out-biolum', fmt: (v) => v.toFixed(2) },
    ];

    this.chkBloom = document.getElementById('chk-bloom');
    this.chkAutopilot = document.getElementById('chk-autopilot');
    this.chkClickSpawn = document.getElementById('chk-click-spawn');
    this.chkWireframe = document.getElementById('chk-wireframe');
  }

  _bindEvents() {
    // 预设切换按钮
    document.querySelectorAll('#preset-buttons [data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-preset');
        this.applyPreset(pid);
      });
    });

    // 视角切换按钮
    document.querySelectorAll('#camera-buttons [data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const camMode = btn.getAttribute('data-cam');
        this.setActiveCameraButton(camMode);
        this.callbacks.onCameraMode(camMode);
      });
    });

    // 快捷动作
    document.getElementById('btn-spawn-prop').addEventListener('click', () => {
      this.callbacks.onSpawnProp();
    });
    document.getElementById('btn-lightning').addEventListener('click', () => {
      this.callbacks.onLightning();
    });
    document.getElementById('btn-reseed').addEventListener('click', () => {
      this.callbacks.onReseed();
    });

    this.btnAudio.addEventListener('click', () => {
      const on = this.callbacks.onToggleAudio();
      this.updateAudioButton(on);
    });

    this.btnDrawer.addEventListener('click', () => this.toggleDrawer());
    this.btnHideHud.addEventListener('click', () => this.toggleHudVisibility());
    this.restoreBtn.addEventListener('click', () => this.toggleHudVisibility(true));

    // 参数滑杆实时联动
    for (const def of this.sliderDefs) {
      const inp = document.getElementById(def.id);
      const out = document.getElementById(def.out);
      inp.addEventListener('input', () => {
        const val = parseFloat(inp.value);
        this.state[def.key] = val;
        out.textContent = def.fmt(val);
        this.presetBadge.textContent = '自定义海况';
        this.callbacks.onParamsChanged();
      });
    }

    this.chkBloom.addEventListener('change', () => {
      this.state.bloom = this.chkBloom.checked;
    });
    this.chkAutopilot.addEventListener('change', () => {
      this.state.autopilot = this.chkAutopilot.checked;
    });
    this.chkClickSpawn.addEventListener('change', () => {
      this.state.clickSpawn = this.chkClickSpawn.checked;
    });
    this.chkWireframe.addEventListener('change', () => {
      this.callbacks.onToggleWireframe(this.chkWireframe.checked);
    });
  }

  applyPreset(presetId) {
    const p = OCEAN_PRESETS[presetId];
    if (!p) return;
    Object.assign(this.state, p);

    document.querySelectorAll('#preset-buttons [data-preset]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-preset') === presetId);
    });
    this.presetBadge.textContent = p.label;
    this.syncControlsFromState();
    this.callbacks.onParamsChanged();
  }

  setActiveCameraButton(mode) {
    document.querySelectorAll('#camera-buttons [data-cam]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-cam') === mode);
    });
  }

  updateAudioButton(on) {
    this.btnAudio.textContent = on ? '🔊 声景: 开' : '🔇 声景: 关';
    this.btnAudio.classList.toggle('active', on);
  }

  toggleDrawer() {
    const collapsed = this.drawer.classList.toggle('collapsed');
    this.btnDrawer.classList.toggle('active', !collapsed);
  }

  toggleHudVisibility(forceShow = null) {
    const hiddenNow = forceShow === true ? false : !this.hudRoot.classList.contains('hidden');
    this.hudRoot.classList.toggle('hidden', hiddenNow);
    this.restoreBtn.classList.toggle('hidden', !hiddenNow);
  }

  syncControlsFromState() {
    for (const def of this.sliderDefs) {
      const inp = document.getElementById(def.id);
      const out = document.getElementById(def.out);
      if (inp && this.state[def.key] !== undefined) {
        inp.value = String(this.state[def.key]);
        out.textContent = def.fmt(this.state[def.key]);
      }
    }
    this.chkBloom.checked = !!this.state.bloom;
    this.chkAutopilot.checked = !!this.state.autopilot;
    this.chkClickSpawn.checked = !!this.state.clickSpawn;
  }

  updateTelemetry({
    dt,
    fps,
    significantWaveHeight,
    meanPeriod,
    buoyElevation,
    shipKnots,
    shipHeading,
    localDepth,
    propsCount,
    isUnderwater,
  }) {
    this.uwBanner.classList.toggle('hidden', !isUnderwater);

    const bf = WaveSpectrum.getBeaufortInfo(this.state.windSpeed);
    this.elBeaufort.textContent = `Bf ${bf.bf} · ${bf.name}`;
    this.elHs.textContent = `${significantWaveHeight.toFixed(2)} m`;
    this.elWind.textContent = `${this.state.windSpeed.toFixed(1)} m/s`;
    this.elShip.textContent = `${shipKnots.toFixed(1)} kn · ${String(shipHeading).padStart(3, '0')}°`;
    this.elDepth.textContent = `${Math.max(0, localDepth).toFixed(1)} m`;
    this.elFps.textContent = `${Math.round(fps)} FPS`;

    const sign = buoyElevation >= 0 ? '+' : '';
    this.elBuoyEta.textContent = `${sign}${buoyElevation.toFixed(2)} m`;
    this.elPeriod.textContent = `主周期 Tz: ${meanPeriod.toFixed(1)} s`;
    this.elPropsCount.textContent = `海面浮体: ${propsCount}`;

    // 以固定间隔推入航标波面高程历史并绘制示波器
    this.scopeTimer += dt;
    if (this.scopeTimer >= 0.125) {
      this.scopeTimer = 0;
      this.scopeHistory.copyWithin(0, 1);
      this.scopeHistory[this.scopeMaxSamples - 1] = buoyElevation;
      this._drawWaveScope(significantWaveHeight);
    }
  }

  _drawWaveScope(hs) {
    const ctx = this.scopeCtx;
    const w = this.scopeCanvas.width;
    const h = this.scopeCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const midY = h * 0.5;
    const maxRange = Math.max(1.2, hs * 0.95);
    const scaleY = (h * 0.40) / maxRange;

    // 静水面基准线与 +-Hs/2 虚线参考线
    ctx.strokeStyle = 'rgba(135, 195, 240, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    const refOffset = Math.min(h * 0.42, hs * 0.5 * scaleY);
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = 'rgba(255, 190, 85, 0.24)';
    ctx.beginPath();
    ctx.moveTo(0, midY - refOffset);
    ctx.lineTo(w, midY - refOffset);
    ctx.moveTo(0, midY + refOffset);
    ctx.lineTo(w, midY + refOffset);
    ctx.stroke();
    ctx.setLineDash([]);

    // 渐变水波填充区
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(56, 214, 255, 0.34)');
    grad.addColorStop(0.5, 'rgba(24, 130, 190, 0.08)');
    grad.addColorStop(1, 'rgba(56, 214, 255, 0.24)');

    ctx.beginPath();
    for (let i = 0; i < this.scopeMaxSamples; i++) {
      const x = (i / (this.scopeMaxSamples - 1)) * (w - 8) + 2;
      const y = midY - this.scopeHistory[i] * scaleY;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.strokeStyle = '#38d6ff';
    ctx.lineWidth = 1.75;
    ctx.stroke();

    ctx.lineTo(w - 6, midY);
    ctx.lineTo(2, midY);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // 右端实时波峰指示光点
    const curY = midY - this.scopeHistory[this.scopeMaxSamples - 1] * scaleY;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(w - 6, Math.min(h - 4, Math.max(4, curY)), 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
