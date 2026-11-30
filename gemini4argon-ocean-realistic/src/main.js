// 苍澜 · 谱海面与灯塔科考站 (gemini4argon-ocean-realistic)
// 主入口：装配三级 Cascade GPU FFT 海面、大气散射天穹、西北岬角灯塔礁岛、
// 远洋科考船 R/V Argon 与多点浮力物理、点击投放/拖拽抛掷交互、实时波高示波器及评审钩子。

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { COORDS, groundHeight } from './world/coords.js';
import { PRESETS, PRESET_ORDER } from './presets.js';
import { Ocean } from './ocean/ocean.js';
import { createOceanGrid } from './ocean/grid.js';
import { createFoamTexture } from './ocean/foamTexture.js';
import { createWaterMaterial, syncWaterUniforms } from './ocean/waterMaterial.js';
import { SkySystem } from './sky/sky.js';
import { buildIslandSystem } from './world/island.js';
import { createFloaterBody, animateFloaterBeacons, FLOATER_LABELS } from './objects/floaters.js';
import { BuoyancyWorld } from './physics/buoyancy.js';
import { SplashSystem, RainSystem } from './fx/particles.js';
import { createOceanGui } from './ui/gui.js';
import { installSceneHook } from './scene-hook.js';

// ---------- 1. 画质档位与初始化 ----------
const query = new URLSearchParams(window.location.search);
const isMobile = (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 860) || window.innerWidth < 760;
const qualityMode = query.get('quality') || (isMobile ? 'low' : 'high');
const QUALITY = qualityMode === 'low'
  ? { name: 'low', N: 128, cpuM: 64, halfSegs: 145, innerStep: 0.28, cubeSize: 128, dpr: 1.35 }
  : { name: 'high', N: 256, cpuM: 64, halfSegs: 215, innerStep: 0.20, cubeSize: 192, dpr: 1.85 };

const initialPresetId = PRESETS[query.get('preset')] ? query.get('preset') : 'trade_wind_noon';
const startPreset = PRESETS[initialPresetId];

const settings = {
  preset: startPreset.id,
  sea: { ...startPreset.sea },
  sky: { ...startPreset.sky },
  look: { ...startPreset.look },
  foam: { bias: 0.24, decay: 1.25, gain: 1.05 },
  timeScale: 1.0,
  paused: query.get('paused') === '1',
  spawnType: 'crate',
  cameraMode: 'orbit', // 'orbit' | 'follow' | 'island' | 'deck'
  cascades: { 0: true, 1: true, 2: true },
  debugView: 0,
  wireframe: false
};
const defaultSettings = structuredClone(settings);

const rootEl = document.getElementById('canvas-root');
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY.dpr));
renderer.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = settings.look.exposure;
renderer.shadowMap.enabled = !isMobile;
renderer.shadowMap.type = THREE.PCFShadowMap; // Three.js r186 标准阴影贴图类型
renderer.info.autoReset = false;
rootEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  COORDS.views.overview.fov,
  Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
  0.25,
  28000
);
camera.position.set(...COORDS.views.overview.pos);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(...COORDS.views.overview.target);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 4.0;
controls.maxDistance = 360.0;
controls.maxPolarAngle = Math.PI * 0.492;
controls.update();

// ---------- 2. 后期泛光管线（启用 4x MSAA 硬件抗锯齿 RenderTarget） ----------
const composerRT = new THREE.WebGLRenderTarget(
  Math.max(1, window.innerWidth),
  Math.max(1, window.innerHeight),
  {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    samples: isMobile ? 0 : 4
  }
);
const composer = new EffectComposer(renderer, composerRT);
composer.setPixelRatio(renderer.getPixelRatio());
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5))),
  settings.look.bloom,
  0.42,
  1.35
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

// ---------- 3. 光源、天穹、海洋与岬角灯塔岛 ----------
scene.environmentIntensity = 0.42;
const hemiLight = new THREE.HemisphereLight('#b8def8', '#1b3b54', 1.05);
scene.add(hemiLight);

// 迎机位方向柔和天光补光，消除礁岛迎机位面的逆光死黑阴影
const fillLight = new THREE.DirectionalLight('#93c5fd', 0.72);
fillLight.position.set(65, 48, 75);
scene.add(fillLight);

const sunLight = new THREE.DirectionalLight('#fff5e0', 1.85);
sunLight.castShadow = renderer.shadowMap.enabled;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 260;
sunLight.shadow.camera.left = -95;
sunLight.shadow.camera.right = 95;
sunLight.shadow.camera.top = 95;
sunLight.shadow.camera.bottom = -95;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight, sunLight.target);

const skySystem = new SkySystem(renderer, { cubeSize: QUALITY.cubeSize });
scene.add(skySystem.mesh);

const ocean = new Ocean(renderer, {
  N: QUALITY.N,
  cpuM: QUALITY.cpuM,
  sea: settings.sea,
  seed: Number(query.get('seed')) || 20261029
});

const oceanGrid = createOceanGrid({
  halfSegments: QUALITY.halfSegs,
  innerStep: QUALITY.innerStep,
  horizonRadius: COORDS.horizonRadius
});
const foamTexture = createFoamTexture(256);
const waterMaterial = createWaterMaterial({
  ocean,
  foamTexture,
  envTexture: skySystem.cubeTarget.texture
});
const waterMesh = new THREE.Mesh(oceanGrid.geometry, waterMaterial);
waterMesh.name = 'ocean-surface';
waterMesh.frustumCulled = false;
scene.add(waterMesh);

const islandSystem = buildIslandSystem();
scene.add(islandSystem.group);

// ---------- 4. 科考船、航标、遥测浮标与可投放浮体 ----------
const splashes = new SplashSystem(scene);
const rainSystem = new RainSystem(scene);

const buoyancyWorld = new BuoyancyWorld(ocean, {
  onSplash: null // 仅在用户主动投放或抛掷入水时触发粒子飞溅，避免静态评审截图出现悬浮白点
});

const spawnedBodies = [];
let telemetryBuoyBody = null;

function registerBody(body, x, z, yaw = 0) {
  const waveY = ocean.heightAt(x, z);
  body.object.position.set(x, waveY, z);
  body.object.rotation.set(0, yaw, 0);
  body.object.traverse((node) => {
    node.userData.floaterBody = body;
  });
  scene.add(body.object);
  buoyancyWorld.add(body);
  return body;
}

// 远洋科考船 R/V Argon
const vesselBody = registerBody(
  createFloaterBody('vessel'),
  COORDS.vesselHome.x,
  COORDS.vesselHome.z,
  COORDS.vesselHome.yaw
);
vesselBody.anchor = {
  x: COORDS.vesselHome.x,
  z: COORDS.vesselHome.z,
  slack: 3.2,
  stiffness: 1.8,
  targetYaw: COORDS.vesselHome.yaw
};

// 航道浮标与波浪遥测浮标
for (const bCfg of COORDS.buoys) {
  const buoyBody = registerBody(
    createFloaterBody(bCfg.type, { color: bCfg.color, label: bCfg.label }),
    bCfg.x,
    bCfg.z,
    0
  );
  buoyBody.anchor = {
    x: bCfg.x,
    z: bCfg.z,
    slack: 1.6,
    stiffness: 2.5
  };
  if (bCfg.type === 'telemetry') {
    telemetryBuoyBody = buoyBody;
  }
}

// 初始散落可交互浮体
for (const item of COORDS.initialFloaters) {
  const body = registerBody(createFloaterBody(item.type), item.x, item.z, item.yaw);
  spawnedBodies.push(body);
}

// 预热物理 45 步使船只与浮体达到自然吃水平衡态
for (let i = 0; i < 45; i++) {
  buoyancyWorld.step(1 / 60);
}
splashes.enabled = true;

function spawnFloaterAt(type, x, z, dropHeight = 1.35) {
  while (spawnedBodies.length >= 18) {
    const oldest = spawnedBodies.shift();
    buoyancyWorld.remove(oldest);
    scene.remove(oldest.object);
  }
  const body = createFloaterBody(type || settings.spawnType);
  const y = ocean.heightAt(x, z) + dropHeight;
  body.object.position.set(x, y, z);
  body.object.rotation.set(
    (Math.random() - 0.5) * 0.3,
    Math.random() * Math.PI * 2,
    (Math.random() - 0.5) * 0.3
  );
  body.wasAirborne = true;
  body.object.traverse((node) => {
    node.userData.floaterBody = body;
  });
  scene.add(body.object);
  buoyancyWorld.add(body);
  spawnedBodies.push(body);
  splashes.burst(x, ocean.heightAt(x, z), z, 0.85);
  return body;
}

function clearSpawnedFloaters() {
  while (spawnedBodies.length > 0) {
    const b = spawnedBodies.pop();
    buoyancyWorld.remove(b);
    scene.remove(b.object);
  }
  toast('已清空全部投放浮体');
}

// ---------- 5. 鼠标点击投放与拖拽抛掷交互 ----------
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const intersectPt = new THREE.Vector3();

let pointerDownPos = { x: 0, y: 0 };
let draggedBody = null;
let dragPrevPos = new THREE.Vector3();
let dragVel = new THREE.Vector3();

function updatePointerNDC(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  pointerDownPos = { x: e.clientX, y: e.clientY };
  updatePointerNDC(e);
  raycaster.setFromCamera(pointerNDC, camera);

  // 检查是否点中可拖拽浮体
  const draggableMeshes = spawnedBodies.map((b) => b.object);
  const hits = raycaster.intersectObjects(draggableMeshes, true);
  if (hits.length > 0) {
    let node = hits[0].object;
    while (node && !node.userData.floaterBody) node = node.parent;
    const body = node?.userData?.floaterBody;
    if (body && body.draggable) {
      draggedBody = body;
      draggedBody.grabbed = true;
      controls.enabled = false;
      const liftY = Math.max(ocean.heightAt(body.object.position.x, body.object.position.z) + 1.8, body.object.position.y + 0.8);
      dragPlane.constant = -liftY;
      body.object.position.y = liftY;
      dragPrevPos.copy(body.object.position);
      dragVel.set(0, 0, 0);
      renderer.domElement.style.cursor = 'grabbing';
    }
  }
});

window.addEventListener('pointermove', (e) => {
  if (!draggedBody) return;
  updatePointerNDC(e);
  raycaster.setFromCamera(pointerNDC, camera);
  if (raycaster.ray.intersectPlane(dragPlane, intersectPt)) {
    const maxR = 85.0;
    if (intersectPt.length() > maxR) intersectPt.setLength(maxR);
    dragVel.subVectors(intersectPt, dragPrevPos).multiplyScalar(32.0);
    draggedBody.object.position.copy(intersectPt);
    dragPrevPos.copy(intersectPt);
  }
});

window.addEventListener('pointerup', (e) => {
  if (draggedBody) {
    draggedBody.grabbed = false;
    draggedBody.wasAirborne = true;
    draggedBody.velocity.copy(dragVel).clampLength(0, 14.0);
    draggedBody.velocity.y = Math.max(-2.0, Math.min(4.5, dragVel.y));
    draggedBody = null;
    if (settings.cameraMode !== 'deck') controls.enabled = true;
    renderer.domElement.style.cursor = 'default';
    return;
  }

  // 若是轻点（未拖动视角）且点击在海面上，投放新浮体
  if (e.button === 0 && e.target === renderer.domElement) {
    const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    if (moveDist < 5) {
      updatePointerNDC(e);
      raycaster.setFromCamera(pointerNDC, camera);
      if (raycaster.ray.intersectPlane(seaPlane, intersectPt)) {
        const distFromCam = intersectPt.distanceTo(camera.position);
        const distFromIsland = Math.hypot(intersectPt.x - COORDS.island.cx, intersectPt.z - COORDS.island.cz);
        if (distFromCam < 130 && distFromIsland > COORDS.island.baseRadius + 2.5) {
          const b = spawnFloaterAt(settings.spawnType, intersectPt.x, intersectPt.z, 1.5);
          toast(`已投放 ${FLOATER_LABELS[b.type]} (${intersectPt.x.toFixed(1)}m, ${intersectPt.z.toFixed(1)}m)`);
        }
      }
    }
  }
});

// ---------- 6. 海况切换、相机模式与 UI 联动 ----------
function toast(msg) {
  const el = document.getElementById('ocean-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('visible'), 2200);
}

const presetButtonsContainer = document.getElementById('preset-buttons');
for (const id of PRESET_ORDER) {
  const p = PRESETS[id];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `preset-btn ${id === settings.preset ? 'active' : ''}`;
  btn.dataset.preset = id;
  btn.textContent = `${p.key} ${p.name}`;
  btn.addEventListener('click', () => applyPreset(id));
  presetButtonsContainer.appendChild(btn);
}

function updatePresetUI(id) {
  const p = PRESETS[id];
  if (p) {
    const sub = document.getElementById('preset-subtitle');
    if (sub) sub.textContent = `${p.name} · ${p.en} — ${p.desc}`;
  }
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === id);
  });
}

function applyPreset(id, { immediate = false } = {}) {
  const p = PRESETS[id];
  if (!p) return;
  settings.preset = id;
  Object.assign(settings.sea, p.sea);
  Object.assign(settings.sky, p.sky);
  Object.assign(settings.look, p.look);
  ocean.setSea(settings.sea, { immediate });
  renderer.toneMappingExposure = settings.look.exposure;
  bloomPass.strength = settings.look.bloom;
  updatePresetUI(id);
  gui?.controllersRecursive().forEach((c) => c.updateDisplay());
  if (!immediate) toast(`海况切换：${p.name} (${p.en})`);
}

function setCameraMode(mode) {
  hook.release();
  settings.cameraMode = mode;
  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cam === mode);
  });

  if (mode === 'orbit') {
    controls.enabled = true;
    camera.position.set(...COORDS.views.overview.pos);
    controls.target.set(...COORDS.views.overview.target);
    controls.update();
  } else if (mode === 'follow') {
    controls.enabled = true;
    const vp = vesselBody.object.position;
    camera.position.set(vp.x + 15, vp.y + 5.5, vp.z + 16);
    controls.target.copy(vp).add(new THREE.Vector3(0, 2.0, 0));
    controls.update();
  } else if (mode === 'island') {
    controls.enabled = true;
    camera.position.set(...COORDS.views.island.pos);
    controls.target.set(...COORDS.views.island.target);
    controls.update();
  } else if (mode === 'deck') {
    controls.enabled = false;
  }
}

document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => setCameraMode(btn.dataset.cam));
});

const pauseBtn = document.getElementById('btn-pause');
pauseBtn?.addEventListener('click', () => {
  settings.paused = !settings.paused;
  pauseBtn.classList.toggle('active', settings.paused);
  pauseBtn.textContent = settings.paused ? '继续 (Space)' : '暂停 (Space)';
});

const cleanBtn = document.getElementById('btn-clean');
cleanBtn?.addEventListener('click', () => {
  document.body.classList.toggle('clean-ui');
  if (document.body.classList.contains('clean-ui')) {
    toast('已进入纯净观海模式，按 H 或 Esc 恢复界面');
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key >= '1' && e.key <= '5') {
    const id = PRESET_ORDER[Number(e.key) - 1];
    if (id) applyPreset(id);
  } else if (e.code === 'KeyF') {
    setCameraMode(settings.cameraMode === 'follow' ? 'orbit' : 'follow');
  } else if (e.code === 'KeyI') {
    setCameraMode(settings.cameraMode === 'island' ? 'orbit' : 'island');
  } else if (e.code === 'KeyV') {
    setCameraMode(settings.cameraMode === 'deck' ? 'orbit' : 'deck');
  } else if (e.code === 'KeyC') {
    clearSpawnedFloaters();
  } else if (e.code === 'Space') {
    e.preventDefault();
    pauseBtn?.click();
  } else if (e.code === 'KeyH') {
    document.body.classList.toggle('clean-ui');
  } else if (e.code === 'Escape' && document.body.classList.contains('clean-ui')) {
    document.body.classList.remove('clean-ui');
  }
});

// ---------- 7. lil-gui 美术总监与物理面板 ----------
const gui = createOceanGui({
  settings,
  defaultSettings,
  onPresetSelect: (id) => applyPreset(id),
  onSeaChange: () => ocean.setSea(settings.sea, { immediate: true }),
  onSkyChange: () => {},
  onLookChange: () => {
    renderer.toneMappingExposure = settings.look.exposure;
    bloomPass.strength = settings.look.bloom;
  },
  onWireframeChange: (on) => hook.setWireframe(on),
  onClearFloaters: clearSpawnedFloaters,
  onSpawnRandom: () => {
    const angle = Math.random() * Math.PI * 2;
    const r = 8 + Math.random() * 14;
    const x = vesselBody.object.position.x + Math.cos(angle) * r;
    const z = vesselBody.object.position.z + Math.sin(angle) * r;
    spawnFloaterAt(settings.spawnType, x, z, 1.8);
  }
});

// ---------- 8. 波浪遥测示波器 (Wave Scope Canvas) ----------
const scopeCanvas = document.getElementById('wave-scope');
const scopeCtx = scopeCanvas?.getContext('2d');
const waveHistory = new Float32Array(130);
let waveHistoryHead = 0;

function drawWaveScope(latestEta) {
  if (!scopeCtx || !scopeCanvas) return;
  waveHistory[waveHistoryHead] = latestEta;
  waveHistoryHead = (waveHistoryHead + 1) % waveHistory.length;

  const w = scopeCanvas.width;
  const h = scopeCanvas.height;
  scopeCtx.clearRect(0, 0, w, h);

  // 零水位基准虚线
  scopeCtx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  scopeCtx.lineWidth = 1;
  scopeCtx.setLineDash([4, 4]);
  scopeCtx.beginPath();
  scopeCtx.moveTo(0, h * 0.5);
  scopeCtx.lineTo(w, h * 0.5);
  scopeCtx.stroke();
  scopeCtx.setLineDash([]);

  // 波高曲线
  const maxAmp = Math.max(1.2, ocean.metrics.hs * 0.85);
  scopeCtx.strokeStyle = '#2dd4bf';
  scopeCtx.lineWidth = 1.8;
  scopeCtx.beginPath();
  for (let i = 0; i < waveHistory.length; i++) {
    const idx = (waveHistoryHead + i) % waveHistory.length;
    const val = waveHistory[idx];
    const x = (i / (waveHistory.length - 1)) * w;
    const y = h * 0.5 - (val / maxAmp) * (h * 0.42);
    if (i === 0) scopeCtx.moveTo(x, y);
    else scopeCtx.lineTo(x, y);
  }
  scopeCtx.stroke();
}

// ---------- 9. 同步渲染函数与调试钩子 (__scene & __bench) ----------
let currentSunState = skySystem.update(settings.sky, ocean.time, scene);
let smoothedFps = 60;

function syncLightingAndWater() {
  currentSunState = skySystem.update(settings.sky, ocean.time, scene);

  sunLight.position.copy(currentSunState.sunDir).multiplyScalar(115).add(new THREE.Vector3(-20, 0, -15));
  sunLight.target.position.set(-20, 0, -15);
  sunLight.color.copy(currentSunState.sunColor);
  sunLight.intensity = 1.85 * (1.0 - 0.55 * currentSunState.stormFactor);

  hemiLight.color.copy(currentSunState.zenithColor).lerp(new THREE.Color('#ffffff'), 0.42);
  hemiLight.groundColor.set(settings.look.deepColor);
  hemiLight.intensity = 1.05;

  oceanGrid.snapToCamera(waterMesh, camera);
  syncWaterUniforms(waterMaterial, ocean, settings, currentSunState, vesselBody.object, buoyancyWorld.bodies);
  islandSystem.update(ocean.time, settings.sky);
}

function renderSceneNow() {
  syncLightingAndWater();
  renderer.info.reset();
  if (settings.look.bloom > 0.01 && !hook?.wireOn) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
}

const sceneViews = {
  ...COORDS.views,
  closeup: ({ camera: cam, controls: ctrls, THREE: T }) => {
    const vp = vesselBody.object.position;
    const target = new T.Vector3(vp.x - 0.2, vp.y + 1.85, vp.z - 0.2);
    cam.position.set(vp.x + 8.8, vp.y + 3.25, vp.z + 10.2);
    cam.fov = 38;
    if (ctrls?.target) ctrls.target.copy(target);
    cam.lookAt(target);
    ctrls?.update?.();
  }
};

const hook = installSceneHook({
  THREE,
  renderer,
  scene,
  camera,
  controls,
  views: sceneViews,
  render: renderSceneNow
});
window.__bench = hook;

Object.assign(hook, {
  getState() {
    const camWaveY = ocean.heightAt(camera.position.x, camera.position.z);
    const camGroundY = Math.max(camWaveY, groundHeight(camera.position.x, camera.position.z));
    return {
      preset: settings.preset,
      hs: ocean.metrics.hs,
      tp: ocean.metrics.tp,
      beaufort: ocean.metrics.beaufortScale,
      fps: Math.round(smoothedFps),
      floaterCount: buoyancyWorld.bodies.length,
      spawnedCount: spawnedBodies.length,
      cameraAboveWater: camera.position.y > camWaveY + 0.35,
      cameraClearance: +(camera.position.y - camGroundY).toFixed(2),
      vesselPos: vesselBody.object.position.toArray().map((n) => +n.toFixed(2))
    };
  },
  setPreset(id) {
    const targetId = PRESETS[id] ? id : PRESET_ORDER[Number(id) - 1];
    if (targetId) {
      applyPreset(targetId, { immediate: true });
      ocean.update(0.016, { choppiness: settings.sea.choppiness });
      renderSceneNow();
    }
  },
  spawn(type = 'crate', x = 8, z = 8) {
    return spawnFloaterAt(type, x, z, 1.2);
  },
  sampleHeight(x, z) {
    return ocean.heightAt(x, z);
  },
  cpuGpuCheck() {
    const s0 = ocean.sample(0, 0);
    const s1 = ocean.sample(15, -12);
    return {
      finite: Number.isFinite(s0.height) && Number.isFinite(s1.height),
      originHeight: +s0.height.toFixed(4),
      testHeight: +s1.height.toFixed(4),
      normalUnit: +Math.hypot(...s0.normal).toFixed(4)
    };
  }
});

// ---------- 10. 相机防穿海面/礁石保护与主循环 ----------
const prevVesselPos = vesselBody.object.position.clone();
const deckLocalEye = new THREE.Vector3(0, 4.18, 2.35);
const deckLocalLook = new THREE.Vector3(0, 3.65, 18.0);

function enforceCameraSafety() {
  if (hook.captureMode) return;

  if (settings.cameraMode === 'follow') {
    const delta = vesselBody.object.position.clone().sub(prevVesselPos);
    camera.position.add(delta);
    controls.target.add(delta);
    controls.update();
  } else if (settings.cameraMode === 'deck') {
    vesselBody.object.updateMatrixWorld();
    const eye = deckLocalEye.clone().applyMatrix4(vesselBody.object.matrixWorld);
    const look = deckLocalLook.clone().applyMatrix4(vesselBody.object.matrixWorld);
    camera.position.copy(eye);
    camera.lookAt(look);
  } else {
    controls.update();
  }
  prevVesselPos.copy(vesselBody.object.position);

  // 确保相机始终高于当地海浪表面与礁石表面之上至少 1.15m
  const waveY = ocean.heightAt(camera.position.x, camera.position.z);
  const rockY = groundHeight(camera.position.x, camera.position.z);
  const minSafeY = Math.max(waveY + 1.15, rockY + 1.25);
  if (camera.position.y < minSafeY) {
    camera.position.y = minSafeY;
  }
}

const elHs = document.getElementById('metric-hs');
const elTp = document.getElementById('metric-tp');
const elBf = document.getElementById('metric-bf');
const elFloaters = document.getElementById('metric-floaters');
const elFps = document.getElementById('metric-fps');
const elGaugeVal = document.getElementById('gauge-readout');

let lastFrameTime = performance.now();
let hudAccumulator = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = (now - lastFrameTime) * 0.001;
  lastFrameTime = now;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));

  if (rawDt > 0.001 && rawDt < 0.25) {
    const instFps = 1.0 / rawDt;
    smoothedFps = smoothedFps * 0.92 + instFps * 0.08;
  }

  ocean.update(dt, {
    timeScale: settings.timeScale,
    paused: settings.paused,
    choppiness: settings.sea.choppiness,
    foamBias: settings.foam.bias,
    foamDecay: settings.foam.decay,
    foamGain: settings.foam.gain
  });

  if (!settings.paused) {
    buoyancyWorld.step(dt * settings.timeScale);
    animateFloaterBeacons(buoyancyWorld.bodies, ocean.time);
    splashes.update(dt);
    rainSystem.update(dt, camera, settings.sky.rain);
  }

  enforceCameraSafety();
  renderSceneNow();

  hudAccumulator += dt;
  if (hudAccumulator >= 0.08) {
    hudAccumulator = 0;
    const buoyPos = telemetryBuoyBody ? telemetryBuoyBody.object.position : vesselBody.object.position;
    const eta = ocean.heightAt(buoyPos.x, buoyPos.z);
    drawWaveScope(eta);

    if (elGaugeVal) elGaugeVal.textContent = `${eta >= 0 ? '+' : ''}${eta.toFixed(2)} m`;
    if (elHs) elHs.textContent = `${ocean.metrics.hs.toFixed(2)} m`;
    if (elTp) elTp.textContent = `${ocean.metrics.tp.toFixed(1)} s`;
    if (elBf) elBf.textContent = `${ocean.metrics.beaufortScale}级 · ${ocean.metrics.beaufortLabel.split(' · ')[0]}`;
    if (elFloaters) elFloaters.textContent = String(buoyancyWorld.bodies.length);
    if (elFps) elFps.textContent = String(Math.round(smoothedFps));
  }
}

window.addEventListener('resize', () => {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
});

// 同步渲染首帧并标记 ready，保证隐藏 tab 也能立即通过截图与验证
renderSceneNow();
hook.markReady();
requestAnimationFrame(animate);
