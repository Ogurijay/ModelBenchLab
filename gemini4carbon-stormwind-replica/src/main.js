import * as THREE from 'three';
import { createRng, normalizeSeed } from './core/prng.js';
import { createMaterialLibrary, createProceduralEnvMap } from './core/textures.js';
import { MeshBatchBuilder } from './core/batcher.js';
import { PhysicsWorld } from './core/physics.js';
import { HOLLOW_BUILDING_PLOTS, TELEPORT_WAYPOINTS, getDistrictNameAt } from './world/cityPlan.js';
import { buildTerrainAndWater } from './world/terrainAndWater.js';
import { buildFortifications } from './world/fortifications.js';
import { buildHollowBuilding } from './world/hollowBuilding.js';
import { buildLandmarks } from './world/landmarks.js';
import { buildPropsAndLife } from './world/propsAndLife.js';
import { createAtmosphereSystem } from './systems/atmosphere.js';
import { createControlSystem } from './systems/controls.js';
import { createMinimap } from './systems/minimap.js';
import { createProceduralAudio } from './systems/audio.js';

// 暴风城 3D 王都全景主入口（Gemini 4 Carbon）

const wrap = document.getElementById('canvas-wrap');
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;
wrap.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 950);

// 初始化程序化 PBR 材质库与天光漫射环境贴图（确保白昼室内明亮柔和）
const matLib = createMaterialLibrary();
const envRT = createProceduralEnvMap(renderer);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.85;

// 初始化四模态相机控制器与程序化声景
const controls = createControlSystem(camera, renderer.domElement, scene);
const audio = createProceduralAudio();

// 世界运行态句柄（支持同种子确定性重建与零内存泄漏释放）
let currentSeed = 20261111;
let cityState = null;
let roofCutaway = false;
let timeOfDay = 10.5;
let autoTimeFlow = true;
let uiHidden = false;

function buildStormwindCity(seedInput) {
  if (cityState) {
    cityState.dispose();
    cityState = null;
  }

  currentSeed = normalizeSeed(seedInput);
  const rootRng = createRng(currentSeed);
  const physics = new PhysicsWorld(10);
  const staticBatcher = new MeshBatchBuilder(160);
  const lightAnchors = [];

  // 1. 街区地面、下沉运河、石拱桥、高台阶梯与群山天际线
  const waterRefs = buildTerrainAndWater(staticBatcher, physics, scene, lightAnchors);

  // 2. 环城城墙（含可登城步行马道）、正门双塔、英雄谷连拱大桥与 6 尊远征军巨像
  const fortRefs = buildFortifications(staticBatcher, physics, matLib.materials, scene, lightAnchors);

  // 3. 六大标志性地标（圣光大教堂中殿、暴风要塞王座厅、巫师圣所、大熔炉与矿道地铁、港口战舰与灯塔、雄狮之眠）
  const landmarkRefs = buildLandmarks(staticBatcher, physics, matLib.materials, scene, lightAnchors);

  // 4. 54 栋真空心可进入普通建筑（同源门窗切洞 + 二层楼梯井 + 独立室内陈设 LOD）
  const interiorLodEntries = [];
  const interiorRoot = new THREE.Group();
  for (const plot of HOLLOW_BUILDING_PLOTS) {
    const bRng = rootRng.fork(`bldg-${plot.id}`);
    const built = buildHollowBuilding(plot, staticBatcher, physics, bRng, lightAnchors);
    const propBuilt = built.propBatch.buildGroups(matLib.materials, { castShadow: false, receiveShadow: true });
    const housePropsGroup = new THREE.Group();
    housePropsGroup.add(propBuilt.solidGroup, propBuilt.roofGroup);
    interiorRoot.add(housePropsGroup);
    interiorLodEntries.push({
      id: built.id,
      name: built.name,
      cx: built.cx,
      cz: built.cz,
      rotY: plot.rotY,
      baseY: plot.baseY || 0,
      d: plot.d,
      group: housePropsGroup,
      dispose: propBuilt.dispose,
    });
  }
  scene.add(interiorRoot);

  // 5. 雄狮喷泉、市集摊位、演武场、月井凉亭、全城街灯绿植、实例化卫兵市民与盘旋狮鹫
  const lifeRefs = buildPropsAndLife(staticBatcher, physics, scene, rootRng.fork('props-life'), lightAnchors);

  // 6. 将全城静态几何按 160m 区块合并并挂载（结构组 + 独立可掀顶屋顶组）
  const mergedCity = staticBatcher.buildGroups(matLib.materials, { castShadow: true, receiveShadow: true });
  mergedCity.roofGroup.visible = !roofCutaway;
  scene.add(mergedCity.solidGroup);
  scene.add(mergedCity.roofGroup);

  // 7. 天穹着色器、昼夜循环与 14 盏动态点光源池
  const atmosphere = createAtmosphereSystem(scene, matLib.materials, waterRefs);

  cityState = {
    seed: currentSeed,
    physics,
    lightAnchors,
    interiorLodEntries,
    totalEnterableCount: interiorLodEntries.length + 3, // 54 栋普通空心屋 + 大教堂 + 暴风要塞 + 巫师圣所
    roofGroup: mergedCity.roofGroup,
    atmosphere,
    landmarkRefs,
    lifeRefs,
    dispose() {
      scene.remove(mergedCity.solidGroup, mergedCity.roofGroup, interiorRoot);
      mergedCity.dispose();
      for (const item of interiorLodEntries) item.dispose();
      waterRefs.dispose();
      fortRefs.dispose();
      landmarkRefs.dispose();
      lifeRefs.dispose();
      atmosphere.dispose();
    },
  };

  document.getElementById('hud-seed-tag').textContent = `种子 #${currentSeed}`;
  document.getElementById('seed-input').value = String(currentSeed);
}

// ── UI 绑定与交互逻辑 ──
const elDistrict = document.getElementById('hud-district');
const elIndoor = document.getElementById('hud-indoor');
const elFps = document.getElementById('stat-fps');
const elMs = document.getElementById('stat-ms');
const elDc = document.getElementById('stat-dc');
const elTris = document.getElementById('stat-tris');
const elLod = document.getElementById('stat-lod');
const elLights = document.getElementById('stat-lights');
const elTimeSlider = document.getElementById('time-slider');
const elTimeLabel = document.getElementById('time-label');
const elCrosshair = document.getElementById('crosshair');

function formatClockLabel(hour) {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  let phase = '星夜月明';
  if (h >= 5 && h < 8) phase = '晨曦破晓';
  else if (h >= 8 && h < 12) phase = '晴朗上午';
  else if (h >= 12 && h < 16) phase = '璀璨正午';
  else if (h >= 16 && h < 19) phase = '暮色黄昏';
  else if (h >= 19 && h < 21) phase = '华灯初上';
  return `${hh}:${mm} · ${phase}`;
}

function syncModeButtons(activeMode) {
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === activeMode);
  });
}

document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    controls.setMode(btn.dataset.mode);
    syncModeButtons(controls.state.mode);
  });
});

function toggleRoofCutaway(forceValue) {
  roofCutaway = typeof forceValue === 'boolean' ? forceValue : !roofCutaway;
  if (cityState) {
    cityState.roofGroup.visible = !roofCutaway;
  }
  const btn = document.getElementById('btn-cutaway');
  btn.classList.toggle('active', roofCutaway);
  btn.textContent = roofCutaway ? '恢复全城屋顶 (R)' : '掀顶剖视内景 (R)';
}

document.getElementById('btn-cutaway').addEventListener('click', () => toggleRoofCutaway());

// 一键走进最近一栋空心建筑门口并朝向门洞内景（方便快速验收任意民居商铺！）
function enterNearestHollowBuilding() {
  if (!cityState) return;
  let best = null;
  let bestDist = Infinity;
  for (const b of cityState.interiorLodEntries) {
    const d = Math.hypot(b.cx - controls.state.x, b.cz - controls.state.z);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  if (!best) return;
  // 传送到建筑正门内侧一层中央，面朝室内楼梯与陈设
  const cos = Math.cos(best.rotY);
  const sin = Math.sin(best.rotY);
  const frontDist = best.d * 0.5 - 1.6;
  const wx = best.cx + frontDist * sin;
  const wz = best.cz + frontDist * cos;
  controls.setMode('walk');
  syncModeButtons('walk');
  controls.teleportTo({
    x: wx,
    y: best.baseY + 0.2,
    z: wz,
    yaw: best.rotY,
    pitch: -0.03,
  });
}

document.getElementById('btn-nearest-house').addEventListener('click', enterNearestHollowBuilding);

elTimeSlider.addEventListener('input', (e) => {
  timeOfDay = parseFloat(e.target.value);
  elTimeLabel.textContent = formatClockLabel(timeOfDay);
  document.querySelectorAll('.time-btn').forEach((b) => b.classList.remove('active'));
});

document.querySelectorAll('.time-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    timeOfDay = parseFloat(btn.dataset.hour);
    elTimeSlider.value = String(timeOfDay);
    elTimeLabel.textContent = formatClockLabel(timeOfDay);
    document.querySelectorAll('.time-btn').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.getElementById('btn-time-flow').addEventListener('click', (e) => {
  autoTimeFlow = !autoTimeFlow;
  e.currentTarget.textContent = autoTimeFlow ? '自动流转：开启' : '自动流转：暂停';
  e.currentTarget.classList.toggle('active', autoTimeFlow);
});

document.getElementById('btn-audio').addEventListener('click', (e) => {
  const on = audio.toggle();
  e.currentTarget.textContent = on ? '圣钟环境音：开启' : '圣钟环境音：关闭';
  e.currentTarget.classList.toggle('active', on);
});

// 地标快速传送按钮网格
const wpGrid = document.getElementById('waypoint-grid');
for (const wp of TELEPORT_WAYPOINTS) {
  const btn = document.createElement('button');
  btn.className = 'wp-btn';
  btn.textContent = wp.label;
  btn.title = wp.sub;
  btn.addEventListener('click', () => {
    if (controls.state.mode === 'tour') {
      controls.setMode('walk');
      syncModeButtons('walk');
    }
    controls.teleportTo(wp);
  });
  wpGrid.appendChild(btn);
}

// 种子重建交互
document.getElementById('btn-rebuild').addEventListener('click', () => {
  const raw = document.getElementById('seed-input').value;
  buildStormwindCity(raw);
});

document.getElementById('btn-random-seed').addEventListener('click', () => {
  const rndSeed = Math.floor(10000000 + Math.random() * 89999999);
  buildStormwindCity(rndSeed);
});

// 面板收起与全局快捷键
const drawerBody = document.getElementById('drawer-body');
const btnCollapse = document.getElementById('btn-collapse');
btnCollapse.addEventListener('click', () => {
  const hidden = drawerBody.classList.toggle('hidden');
  btnCollapse.textContent = hidden ? '展开' : '收起';
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.code === 'Digit1') { controls.setMode('walk'); syncModeButtons('walk'); }
  else if (e.code === 'Digit2' || e.code === 'KeyF') {
    const next = controls.state.mode === 'fly' ? 'walk' : 'fly';
    controls.setMode(next);
    syncModeButtons(next);
  } else if (e.code === 'Digit3' || e.code === 'KeyO') {
    const next = controls.state.mode === 'orbit' ? 'walk' : 'orbit';
    controls.setMode(next);
    syncModeButtons(next);
  } else if (e.code === 'Digit4' || e.code === 'KeyT') {
    const next = controls.state.mode === 'tour' ? 'walk' : 'tour';
    controls.setMode(next);
    syncModeButtons(next);
  } else if (e.code === 'KeyR') {
    toggleRoofCutaway();
  } else if (e.code === 'KeyH') {
    uiHidden = !uiHidden;
    for (const id of ['hud-location', 'hud-telemetry', 'control-drawer', 'controls-hint']) {
      document.getElementById(id).classList.toggle('hidden', uiHidden);
    }
  }
});

// 小地图点击瞬移
const minimap = createMinimap(document.getElementById('minimap-canvas'), (wx, wz) => {
  if (!cityState) return;
  const safeY = Math.max(cityState.physics.querySupportY(wx, wz, 12.0), 0.15);
  if (controls.state.mode === 'tour') {
    controls.setMode('walk');
    syncModeButtons('walk');
  }
  controls.teleportTo({ x: wx, y: safeY + 0.1, z: wz });
});

// 窗口尺寸自适应
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ── 启动筑城与主渲染循环 ──
buildStormwindCity(currentSeed);
elTimeLabel.textContent = formatClockLabel(timeOfDay);

requestAnimationFrame(() => {
  const overlay = document.getElementById('loading-overlay');
  overlay.classList.add('fade-out');
  setTimeout(() => overlay.classList.add('hidden'), 500);
});

let prevTime = performance.now();
let elapsed = 0;
let fpsFrames = 0;
let fpsAccum = 0;
let currentFps = 60;
let currentMs = 16.6;
let visibleInteriorCount = 0;

function animate(now) {
  requestAnimationFrame(animate);

  const rawDt = (now - prevTime) / 1000;
  prevTime = now;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  elapsed += dt;

  // 昼夜自动缓速推进（开启时约每 6 分钟完整一昼夜，既能感受光影流转又不突兀）
  if (autoTimeFlow) {
    timeOfDay = (timeOfDay + dt * 0.065) % 24;
    if (fpsFrames % 12 === 0) {
      elTimeSlider.value = timeOfDay.toFixed(2);
      elTimeLabel.textContent = formatClockLabel(timeOfDay);
    }
  }

  // 查询当前室内外空间状态
  const indoorHit = cityState.physics.findIndoorZoneAt(
    controls.state.x,
    controls.state.y + 0.8,
    controls.state.z,
  );
  const isIndoors = Boolean(indoorHit);

  // 更新角色控制与物理步进
  controls.update(dt, elapsed, cityState.physics, () => audio.playFootstep(isIndoors));
  audio.update(dt);

  // 室内家具距离 LOD 剔除（常规模式 82m 内可见，掀顶剖视或俯瞰模式扩大至 185m 展现全城上百间家具内景！）
  const lodDist = (roofCutaway || controls.state.mode === 'orbit') ? 185 : 82;
  const lodDistSq = lodDist * lodDist;
  let visCount = 3; // 三大常驻地标内景
  const camX = camera.position.x;
  const camZ = camera.position.z;
  for (let i = 0; i < cityState.interiorLodEntries.length; i++) {
    const item = cityState.interiorLodEntries[i];
    const dx = item.cx - camX;
    const dz = item.cz - camZ;
    const vis = dx * dx + dz * dz <= lodDistSq;
    item.group.visible = vis;
    if (vis) visCount++;
  }
  visibleInteriorCount = visCount;

  // 更新天穹昼夜、水面着色器、动态光源池、地标旋转机关与巡逻卫兵狮鹫
  cityState.atmosphere.update(timeOfDay, elapsed, camera.position, cityState.lightAnchors, isIndoors);
  cityState.landmarkRefs.update(elapsed, cityState.atmosphere.nightFactor);
  cityState.lifeRefs.update(elapsed);

  renderer.render(scene, camera);

  // 更新 HUD 统计与小地图雷达
  fpsFrames++;
  fpsAccum += rawDt * 1000;
  if (fpsAccum >= 350) {
    currentFps = Math.round((fpsFrames * 1000) / fpsAccum);
    currentMs = fpsAccum / fpsFrames;
    fpsFrames = 0;
    fpsAccum = 0;

    elFps.textContent = String(currentFps);
    elMs.textContent = `${currentMs.toFixed(1)} ms`;
    elDc.textContent = String(renderer.info.render.calls);
    elTris.textContent = (renderer.info.render.triangles / 1000).toFixed(1) + 'k';
    elLod.textContent = `${visibleInteriorCount} / ${cityState.totalEnterableCount}`;
    elLights.textContent = `${cityState.atmosphere.activeLightsCount} / 14`;

    elDistrict.textContent = getDistrictNameAt(controls.state.x, controls.state.z);
    if (indoorHit) {
      elIndoor.textContent = `室内穿行：${indoorHit.zone.name} · ${indoorHit.floorTag}（${indoorHit.zone.bizLabel}）`;
      elIndoor.classList.remove('hidden');
    } else {
      elIndoor.classList.add('hidden');
    }
    elCrosshair.classList.toggle('hidden', !controls.state.pointerLocked);
  }

  minimap.render(controls.state.x, controls.state.z, controls.state.yaw, isIndoors);
}

requestAnimationFrame(animate);

// 暴露测试与诊断接口，便于浏览器自动化脚本核验帧率、碰撞、室内穿行与确定性种子
window.__STORMWIND__ = {
  get stats() {
    return {
      fps: currentFps,
      frameMs: Number(currentMs.toFixed(2)),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      visibleInteriors: visibleInteriorCount,
      totalEnterable: cityState?.totalEnterableCount ?? 0,
      activeLights: cityState?.atmosphere.activeLightsCount ?? 0,
      seed: currentSeed,
      mode: controls.state.mode,
      roofCutaway,
      timeOfDay: Number(timeOfDay.toFixed(2)),
      pos: {
        x: Number(controls.state.x.toFixed(2)),
        y: Number(controls.state.y.toFixed(2)),
        z: Number(controls.state.z.toFixed(2)),
      },
      district: getDistrictNameAt(controls.state.x, controls.state.z),
      indoor: cityState?.physics.findIndoorZoneAt(controls.state.x, controls.state.y + 0.8, controls.state.z)?.zone.name ?? null,
      floorTag: cityState?.physics.findIndoorZoneAt(controls.state.x, controls.state.y + 0.8, controls.state.z)?.floorTag ?? null,
    };
  },
  setTime(h) {
    autoTimeFlow = false;
    timeOfDay = h;
    elTimeSlider.value = String(h);
    elTimeLabel.textContent = formatClockLabel(h);
  },
  setMode(m) {
    controls.setMode(m);
    syncModeButtons(m);
  },
  toggleRoofCutaway,
  teleportTo: (wp) => controls.teleportTo(wp),
  enterNearestHollowBuilding,
  rebuild: (seed) => buildStormwindCity(seed),
  getBuildings: () => HOLLOW_BUILDING_PLOTS,
};
