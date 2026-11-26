// 中文玻璃拟态控制面板、实时 2D 水波测试控件、机位切换栏、快捷键与遥测 HUD 绑定
import { TIME_PRESETS } from '../config.js';

export function createUIControls(state, callbacks) {
  const $ = (id) => document.getElementById(id);

  const elFps = $('stat-fps');
  const elWave = $('stat-wave');
  const elTide = $('stat-tide');
  const elBuoys = $('stat-buoys');

  const ctrlSunElev = $('ctrl-sun-elev');
  const ctrlSunAzim = $('ctrl-sun-azim');
  const ctrlClouds = $('ctrl-clouds');
  const ctrlWaveAmp = $('ctrl-wave-amp');
  const ctrlWind = $('ctrl-wind');
  const ctrlTide = $('ctrl-tide');
  const ctrlClarity = $('ctrl-clarity');
  const ctrlFoam = $('ctrl-foam');
  const ctrlRipplePower = $('ctrl-ripple-power');
  const ctrlRippleDamp = $('ctrl-ripple-damp');

  const valSunElev = $('val-sun-elev');
  const valSunAzim = $('val-sun-azim');
  const valClouds = $('val-clouds');
  const valWaveAmp = $('val-wave-amp');
  const valWind = $('val-wind');
  const valTide = $('val-tide');
  const valClarity = $('val-clarity');
  const valFoam = $('val-foam');
  const valRipplePower = $('val-ripple-power');
  const valRippleDamp = $('val-ripple-damp');

  const btnAudio = $('btn-audio');
  const btnToggleDrawer = $('btn-toggle-drawer');
  const drawerBody = $('drawer-body');
  const btnDragWake = $('btn-drag-wake');
  const btnWaveHeatmap = $('btn-wave-heatmap');
  const btnRainTest = $('btn-rain-test');
  const btnClearWaves = $('btn-clear-waves');
  const btnDropBuoy = $('btn-drop-buoy');
  const btnAutoTide = $('btn-auto-tide');
  const btnPause = $('btn-pause');
  const btnHideUi = $('btn-hide-ui');
  const btnRestoreUi = $('btn-restore-ui');

  const presetBtns = Array.from(document.querySelectorAll('.preset-btn'));
  const camBtns = Array.from(document.querySelectorAll('.cam-btn'));

  function formatTide(v) {
    const sign = v >= 0 ? '+' : '';
    return `${sign}${v.toFixed(2)}m`;
  }

  function syncInputsFromState() {
    ctrlSunElev.value = state.sunElevation;
    ctrlSunAzim.value = state.sunAzimuth;
    ctrlClouds.value = state.cloudCoverage;
    ctrlWaveAmp.value = state.waveAmplitude;
    ctrlWind.value = state.windStrength;
    ctrlTide.value = state.tideLevel;
    ctrlClarity.value = state.clarity;
    ctrlFoam.value = state.foamAmount;
    ctrlRipplePower.value = state.ripplePower;
    ctrlRippleDamp.value = state.rippleDamping;

    valSunElev.textContent = `${state.sunElevation.toFixed(1)}°`;
    valSunAzim.textContent = `${Math.round(state.sunAzimuth)}°`;
    valClouds.textContent = state.cloudCoverage.toFixed(2);
    valWaveAmp.textContent = state.waveAmplitude.toFixed(2);
    valWind.textContent = state.windStrength.toFixed(2);
    valTide.textContent = formatTide(state.tideLevel);
    valClarity.textContent = state.clarity.toFixed(2);
    valFoam.textContent = state.foamAmount.toFixed(2);
    valRipplePower.textContent = state.ripplePower.toFixed(2);
    valRippleDamp.textContent = state.rippleDamping.toFixed(3);

    elWave.textContent = `${(state.waveAmplitude * 1.18).toFixed(2)}m`;
    elTide.textContent = formatTide(state.tideLevel);

    btnDragWake.textContent = state.dragWakeMode ? '划水造浪: 开' : '划水造浪: 关';
    btnDragWake.classList.toggle('active', state.dragWakeMode);
    btnWaveHeatmap.textContent = state.showWaveHeatmap ? '波场热力: 开' : '波场热力: 关';
    btnWaveHeatmap.classList.toggle('active', state.showWaveHeatmap);
    btnRainTest.textContent = state.rainTest ? '雨滴干涉: 开' : '雨滴干涉: 关';
    btnRainTest.classList.toggle('active', state.rainTest);

    presetBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === state.preset);
    });
  }

  function setActiveCameraButton(index) {
    camBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.cam) === index);
    });
  }

  function setUiHidden(hidden) {
    document.body.classList.toggle('ui-hidden', hidden);
    btnRestoreUi.classList.toggle('hidden', !hidden);
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.preset;
      const preset = TIME_PRESETS[key];
      if (!preset) return;
      state.preset = key;
      state.sunElevation = preset.sunElevation;
      state.sunAzimuth = preset.sunAzimuth;
      state.cloudCoverage = preset.cloudCoverage;
      state.hazeDensity = preset.hazeDensity;
      state.exposure = preset.exposure;
      state.waveAmplitude = preset.waveAmplitude;
      state.windStrength = preset.windStrength;
      syncInputsFromState();
      callbacks.onAtmosphereChange();
      callbacks.onOceanChange();
    });
  });

  camBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.cam);
      setActiveCameraButton(idx);
      callbacks.onSelectCamera(idx);
    });
  });

  ctrlSunElev.addEventListener('input', () => {
    state.preset = '';
    state.sunElevation = parseFloat(ctrlSunElev.value);
    syncInputsFromState();
    callbacks.onAtmosphereChange();
  });

  ctrlSunAzim.addEventListener('input', () => {
    state.preset = '';
    state.sunAzimuth = parseFloat(ctrlSunAzim.value);
    syncInputsFromState();
    callbacks.onAtmosphereChange();
  });

  ctrlClouds.addEventListener('input', () => {
    state.cloudCoverage = parseFloat(ctrlClouds.value);
    syncInputsFromState();
    callbacks.onAtmosphereChange();
  });

  ctrlWaveAmp.addEventListener('input', () => {
    state.waveAmplitude = parseFloat(ctrlWaveAmp.value);
    syncInputsFromState();
    callbacks.onOceanChange();
  });

  ctrlWind.addEventListener('input', () => {
    state.windStrength = parseFloat(ctrlWind.value);
    syncInputsFromState();
    callbacks.onOceanChange();
  });

  ctrlTide.addEventListener('input', () => {
    state.autoTide = false;
    btnAutoTide.textContent = '潮汐律动: 关';
    btnAutoTide.classList.remove('active');
    state.tideLevel = parseFloat(ctrlTide.value);
    syncInputsFromState();
    callbacks.onOceanChange();
  });

  ctrlClarity.addEventListener('input', () => {
    state.clarity = parseFloat(ctrlClarity.value);
    syncInputsFromState();
    callbacks.onOceanChange();
  });

  ctrlFoam.addEventListener('input', () => {
    state.foamAmount = parseFloat(ctrlFoam.value);
    syncInputsFromState();
    callbacks.onOceanChange();
  });

  ctrlRipplePower.addEventListener('input', () => {
    state.ripplePower = parseFloat(ctrlRipplePower.value);
    syncInputsFromState();
  });

  ctrlRippleDamp.addEventListener('input', () => {
    state.rippleDamping = parseFloat(ctrlRippleDamp.value);
    syncInputsFromState();
  });

  btnDragWake.addEventListener('click', () => {
    state.dragWakeMode = !state.dragWakeMode;
    syncInputsFromState();
    callbacks.onDragWakeModeChange(state.dragWakeMode);
  });

  btnWaveHeatmap.addEventListener('click', () => {
    state.showWaveHeatmap = !state.showWaveHeatmap;
    syncInputsFromState();
    callbacks.onOceanChange();
  });

  btnRainTest.addEventListener('click', () => {
    state.rainTest = !state.rainTest;
    syncInputsFromState();
  });

  btnClearWaves.addEventListener('click', () => {
    callbacks.onClearWaves();
  });

  btnToggleDrawer.addEventListener('click', () => {
    const collapsed = drawerBody.classList.toggle('collapsed');
    btnToggleDrawer.textContent = collapsed ? '+' : '−';
  });

  function updateAudioButton(isOn) {
    btnAudio.textContent = isOn ? '🔊' : '🔇';
    btnAudio.classList.toggle('active', isOn);
  }
  btnAudio.addEventListener('click', () => {
    const isOn = callbacks.onToggleAudio();
    updateAudioButton(isOn);
  });

  btnDropBuoy.addEventListener('click', () => {
    callbacks.onDropBuoy();
  });

  btnAutoTide.addEventListener('click', () => {
    state.autoTide = !state.autoTide;
    btnAutoTide.textContent = state.autoTide ? '潮汐律动: 开' : '潮汐律动: 关';
    btnAutoTide.classList.toggle('active', state.autoTide);
  });

  btnPause.addEventListener('click', () => {
    state.paused = !state.paused;
    btnPause.textContent = state.paused ? '继续时间' : '暂停时间';
    btnPause.classList.toggle('active', state.paused);
  });

  btnHideUi.addEventListener('click', () => setUiHidden(true));
  btnRestoreUi.addEventListener('click', () => setUiHidden(false));

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key >= '1' && e.key <= '6') {
      const idx = Number(e.key) - 1;
      setActiveCameraButton(idx);
      callbacks.onSelectCamera(idx);
    } else if (e.key === 'h' || e.key === 'H') {
      setUiHidden(!document.body.classList.contains('ui-hidden'));
    } else if (e.key === 'm' || e.key === 'M') {
      const isOn = callbacks.onToggleAudio();
      updateAudioButton(isOn);
    } else if (e.key === 'v' || e.key === 'V') {
      state.showWaveHeatmap = !state.showWaveHeatmap;
      syncInputsFromState();
      callbacks.onOceanChange();
    } else if (e.code === 'Space') {
      e.preventDefault();
      btnPause.click();
    }
  });

  syncInputsFromState();

  return {
    syncInputsFromState,
    setActiveCameraButton,
    updateTelemetry(fps, buoyCount) {
      elFps.textContent = `${Math.round(fps)}`;
      elBuoys.textContent = `${buoyCount}`;
      elTide.textContent = formatTide(state.tideLevel);
      if (state.autoTide) {
        ctrlTide.value = state.tideLevel;
        valTide.textContent = formatTide(state.tideLevel);
      }
    },
  };
}
