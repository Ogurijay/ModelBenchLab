// 美术总监与海洋物理 lil-gui 调参面板（含「复制设置为 JSON」与「恢复默认」）
import GUI from 'lil-gui';
import { PRESETS, PRESET_ORDER } from '../presets.js';
import { FLOATER_LABELS } from '../objects/floaters.js';

export function createOceanGui({
  settings,
  defaultSettings,
  onPresetSelect,
  onSeaChange,
  onSkyChange,
  onLookChange,
  onWireframeChange,
  onClearFloaters,
  onSpawnRandom
}) {
  const gui = new GUI({ title: '苍澜 · 海洋物理与美术面板' });

  const presetOptions = {};
  for (const id of PRESET_ORDER) {
    presetOptions[`${PRESETS[id].key}. ${PRESETS[id].name}`] = id;
  }

  gui.add(settings, 'preset', presetOptions)
    .name('海况预设')
    .onChange((id) => onPresetSelect?.(id));

  // 1. 风浪与涌浪谱
  const fSea = gui.addFolder('风浪与涌浪谱 (FFT)');
  fSea.add(settings.sea, 'windSpeed', 1.0, 24.0, 0.2).name('风速 U10 (m/s)').onChange(onSeaChange);
  fSea.add(settings.sea, 'windDir', -180, 180, 1).name('风向 (°)').onChange(onSeaChange);
  fSea.add(settings.sea, 'fetchKm', 20, 500, 5).name('风区长度 (km)').onChange(onSeaChange);
  fSea.add(settings.sea, 'spread', 0.4, 2.0, 0.05).name('方向集中度').onChange(onSeaChange);
  fSea.add(settings.sea, 'swellHeight', 0.0, 3.2, 0.05).name('涌浪波高 Hs (m)').onChange(onSeaChange);
  fSea.add(settings.sea, 'swellPeriod', 5.0, 16.0, 0.2).name('涌浪周期 Tp (s)').onChange(onSeaChange);
  fSea.add(settings.sea, 'swellDir', -180, 180, 1).name('涌浪方向 (°)').onChange(onSeaChange);
  fSea.add(settings.sea, 'choppiness', 0.2, 2.0, 0.02).name('尖浪陡度 λ');
  fSea.add(settings, 'timeScale', 0.1, 2.5, 0.05).name('时间倍速');

  // 2. 天空与大气光照
  const fSky = gui.addFolder('天穹、云层与光照');
  fSky.add(settings.sky, 'sunElevation', 1.0, 85.0, 0.5).name('太阳高度角 (°)').onChange(onSkyChange);
  fSky.add(settings.sky, 'sunAzimuth', 0.0, 360.0, 1.0).name('太阳方位角 (°)').onChange(onSkyChange);
  fSky.add(settings.sky, 'cloudCover', 0.0, 1.0, 0.01).name('积云覆盖率').onChange(onSkyChange);
  fSky.add(settings.sky, 'cloudDensity', 0.1, 1.0, 0.01).name('云层光学厚度').onChange(onSkyChange);
  fSky.add(settings.sky, 'haze', 0.02, 0.85, 0.01).name('大气气溶胶薄雾').onChange(onSkyChange);
  fSky.add(settings.sky, 'rain', 0.0, 1.0, 0.02).name('降雨强度').onChange(onSkyChange);
  fSky.add(settings.look, 'exposure', 0.35, 1.35, 0.01).name('曝光度').onChange(onLookChange);
  fSky.add(settings.look, 'bloom', 0.0, 0.65, 0.01).name('太阳泛光强度').onChange(onLookChange);
  fSky.add(settings.look, 'fogKm', 1.5, 25.0, 0.5).name('海面能见度 (km)').onChange(onLookChange);

  // 3. 海水光学与白沫
  const fWater = gui.addFolder('海水光学与雅可比泡沫');
  fWater.addColor(settings.look, 'deepColor').name('深水吸收色').onChange(onLookChange);
  fWater.addColor(settings.look, 'scatterColor').name('浪尖透射色 (SSS)').onChange(onLookChange);
  fWater.add(settings.look, 'sss', 0.0, 2.2, 0.05).name('次表面散射强度').onChange(onLookChange);
  fWater.add(settings.look, 'roughness', 0.02, 0.18, 0.002).name('微表面粗糙度').onChange(onLookChange);
  fWater.add(settings.look, 'foamAmount', 0.0, 2.5, 0.05).name('白沫覆盖增益').onChange(onLookChange);
  fWater.add(settings.look, 'foamThreshold', 0.04, 0.35, 0.005).name('浪冠破碎阈值').onChange(onLookChange);
  fWater.add(settings.foam, 'decay', 0.2, 3.0, 0.05).name('泡沫消散时间 (s)');
  fWater.close();

  // 4. 浮体交互与调试
  const fInteract = gui.addFolder('浮体投放与 Cascade 调试');
  const spawnOptions = {};
  for (const [k, label] of Object.entries(FLOATER_LABELS)) {
    spawnOptions[label] = k;
  }
  fInteract.add(settings, 'spawnType', spawnOptions).name('点击海面投放');
  fInteract.add({ spawnNow: () => onSpawnRandom?.() }, 'spawnNow').name('立即投放浮体');
  fInteract.add({ clear: () => onClearFloaters?.() }, 'clear').name('清空投放浮体 (C)');
  fInteract.add(settings.cascades, '0').name('Cascade 0 (420m 涌浪)');
  fInteract.add(settings.cascades, '1').name('Cascade 1 (88m 风浪)');
  fInteract.add(settings.cascades, '2').name('Cascade 2 (19m 细浪)');
  fInteract.add(settings, 'debugView', {
    '正常写实渲染': 0,
    '世界法线视图': 1,
    '雅可比泡沫场': 2,
    '菲涅尔反射率': 3,
    'Cascade 分级高度': 4
  }).name('着色器调试层');
  fInteract.add(settings, 'wireframe').name('几何线框模式').onChange((v) => onWireframeChange?.(v));
  fInteract.close();

  // 5. 美术总监固化操作
  const actions = {
    copyJson: async () => {
      const payload = JSON.stringify({
        preset: settings.preset,
        sea: settings.sea,
        sky: settings.sky,
        look: settings.look,
        foam: settings.foam
      }, null, 2);
      try {
        await navigator.clipboard.writeText(payload);
        showToast('已复制当前参数 JSON，贴回对话即可固化为默认值');
      } catch {
        showToast('剪贴板受限，已在控制台打印参数 JSON');
        console.log(payload);
      }
    },
    resetDefault: () => {
      const clone = structuredClone(defaultSettings);
      settings.preset = clone.preset;
      Object.assign(settings.sea, clone.sea);
      Object.assign(settings.sky, clone.sky);
      Object.assign(settings.look, clone.look);
      Object.assign(settings.foam, clone.foam);
      settings.timeScale = clone.timeScale;
      settings.debugView = 0;
      settings.wireframe = false;
      onWireframeChange?.(false);
      onSeaChange?.();
      onSkyChange?.();
      onLookChange?.();
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      showToast('已恢复信风正午默认参数');
    }
  };

  gui.add(actions, 'copyJson').name('复制设置为 JSON');
  gui.add(actions, 'resetDefault').name('恢复默认参数');

  if (window.innerWidth < 900) {
    gui.close();
  }

  return gui;
}

function showToast(text) {
  const el = document.getElementById('ocean-toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('visible');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('visible'), 2400);
}
