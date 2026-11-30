import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { OCEAN_PRESETS, ISLAND_CENTER } from './config/presets.js';
import { createProceduralOceanMaps } from './ocean/ProceduralMaps.js';
import { WaveSpectrum } from './ocean/WaveSpectrum.js';
import { WakeRippleSim } from './ocean/WakeRippleSim.js';
import { createOceanRadialGeometry } from './ocean/OceanGeometry.js';
import { createOceanMaterial } from './ocean/OceanMaterial.js';
import { SkyAtmosphere } from './world/SkyAtmosphere.js';
import { SeabedIsland } from './world/SeabedIsland.js';
import { ResearchVessel } from './world/ResearchVessel.js';
import { BuoyAndProps } from './world/BuoyAndProps.js';
import { WeatherFX } from './world/WeatherFX.js';
import { OceanAudio } from './audio/OceanAudio.js';
import { MaritimeHUD } from './ui/MaritimeHUD.js';

// ==================== 1. 初始化渲染器与 HDR 后处理管线 ====================
const canvas = document.getElementById('ocean-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  52,
  window.innerWidth / window.innerHeight,
  0.25,
  18000
);
camera.position.set(27, 9.8, 35);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.target.set(-14, 1.2, -14);
controls.minDistance = 4.0;
controls.maxDistance = 620.0;
controls.maxPolarAngle = Math.PI * 0.96; // 允许潜入水下仰视斯涅尔窗
controls.update();

// 4x MSAA HalfFloat HDR 合成缓冲
const composerRT = new THREE.WebGLRenderTarget(
  Math.max(1, Math.floor(window.innerWidth * renderer.getPixelRatio())),
  Math.max(1, Math.floor(window.innerHeight * renderer.getPixelRatio())),
  {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  }
);
const composer = new EffectComposer(renderer, composerRT);
composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
composer.setSize(window.innerWidth, window.innerHeight);

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.22, // strength: 仅高动态镜面碎金、闪电与夜光藻泛起柔和星芒
  0.48, // radius
  1.18  // threshold: 高于漫反射白沫，确保海沫纹理纤毫毕现
);
composer.addPass(bloomPass);

const outputPass = new OutputPass();
composer.addPass(outputPass);

// ==================== 2. 构建海洋核心状态与物理世界 ====================
const state = {
  ...OCEAN_PRESETS.calm,
  bloom: true,
  autopilot: true,
  clickSpawn: false,
  cameraMode: 'orbit',
};

const maps = createProceduralOceanMaps(renderer);
const waveSpectrum = new WaveSpectrum(20261111);
waveSpectrum.updateParams(state);

const wakeSim = new WakeRippleSim(renderer, 512, 180.0);
const sky = new SkyAtmosphere(scene);
const seabedIsland = new SeabedIsland(scene, maps);

const oceanGeometry = createOceanRadialGeometry(256, 320, 9200.0);
const oceanMaterial = createOceanMaterial({
  waveSpectrum,
  maps,
  wakeSim,
  sky,
});
const oceanMesh = new THREE.Mesh(oceanGeometry, oceanMaterial);
oceanMesh.frustumCulled = false;
oceanMesh.renderOrder = 2;
scene.add(oceanMesh);

const vessel = new ResearchVessel(scene);
const buoyAndProps = new BuoyAndProps(scene);
const weatherFX = new WeatherFX(scene);
const oceanAudio = new OceanAudio();

// 水下体积丁达尔光束群（仅相机位于水下且白昼时显现）
function createUnderwaterGodRays() {
  const group = new THREE.Group();
  const shaftGeo = new THREE.CylinderGeometry(0.45, 2.8, 22, 12, 1, true);
  const shaftUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
  };
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: shaftUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        float verticalFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
        float rim = pow(abs(dot(vNormalV, vViewDir)), 2.2);
        float shimmer = 0.65 + 0.35 * sin(vUv.x * 18.84 + uTime * 1.9);
        float a = uOpacity * verticalFade * rim * shimmer;
        gl_FragColor = vec4(vec3(0.18, 0.78, 0.92) * a, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(shaftGeo, shaftMat);
    const ang = (i / 9) * Math.PI * 2;
    const rad = 5.5 + (i % 3) * 4.2;
    m.position.set(Math.cos(ang) * rad, -8.5, Math.sin(ang) * rad);
    m.rotation.z = 0.22;
    m.rotation.x = -0.14;
    group.add(m);
  }
  group.visible = false;
  scene.add(group);
  return { group, uniforms: shaftUniforms };
}
const godRays = createUnderwaterGodRays();

// ==================== 3. 相机视角切换与输入交互绑定 ====================
const CAMERA_MODES = ['orbit', 'chase', 'bridge', 'lighthouse', 'underwater'];

function setCameraMode(mode) {
  state.cameraMode = mode;
  hud.setActiveCameraButton(mode);

  if (mode === 'orbit') {
    controls.enabled = true;
    camera.position.set(27, 9.8, 35);
    controls.target.set(-14, 1.2, -14);
    controls.update();
  } else if (mode === 'lighthouse') {
    controls.enabled = true;
    camera.position.set(ISLAND_CENTER.x + 68, 22.0, ISLAND_CENTER.z + 72);
    controls.target.set(ISLAND_CENTER.x + 6, 12.0, ISLAND_CENTER.z + 6);
    controls.update();
  } else if (mode === 'underwater') {
    controls.enabled = true;
    // 水下潜航仰视视角：无遮挡框入完整 48.6° 圆形斯涅尔全内反射天窗、丁达尔体积光柱与系泊浮标水下悬链
    camera.position.set(22.5, -6.2, -3.5);
    controls.target.set(9.5, 2.8, -9.0);
    controls.update();
  } else {
    controls.enabled = false;
  }
}

function spawnPropNearFocus() {
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();

  const base =
    state.cameraMode === 'chase' || state.cameraMode === 'bridge'
      ? vessel.group.position
      : controls.target;

  const sx = base.x + (Math.random() - 0.5) * 14;
  const sz = base.z + (Math.random() - 0.5) * 14;
  buoyAndProps.spawnProp(sx, sz, 5.2);
}

function triggerManualLightning() {
  weatherFX.triggerLightning(camera, wakeSim, (dist) => oceanAudio.playThunder(dist));
}

const hud = new MaritimeHUD({
  state,
  callbacks: {
    onParamsChanged: () => {
      waveSpectrum.updateParams(state);
    },
    onCameraMode: (mode) => setCameraMode(mode),
    onSpawnProp: () => spawnPropNearFocus(),
    onLightning: () => triggerManualLightning(),
    onReseed: () => waveSpectrum.reseed(),
    onToggleAudio: () => oceanAudio.toggle(),
    onToggleWireframe: (wf) => {
      oceanMaterial.wireframe = wf;
    },
  },
});
hud.applyPreset('calm');

// 键盘控制
const keys = {};
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  keys[e.code] = true;

  if (e.code === 'Digit1') hud.applyPreset('calm');
  else if (e.code === 'Digit2') hud.applyPreset('sunset');
  else if (e.code === 'Digit3') hud.applyPreset('tradewind');
  else if (e.code === 'Digit4') hud.applyPreset('fog');
  else if (e.code === 'Digit5') hud.applyPreset('storm');
  else if (e.code === 'Digit6') hud.applyPreset('biolum');
  else if (e.code === 'KeyH') hud.toggleHudVisibility();
  else if (e.code === 'KeyP') hud.toggleDrawer();
  else if (e.code === 'KeyL') triggerManualLightning();
  else if (e.code === 'KeyM') hud.updateAudioButton(oceanAudio.toggle());
  else if (e.code === 'KeyU') {
    setCameraMode(state.cameraMode === 'underwater' ? 'orbit' : 'underwater');
  } else if (e.code === 'KeyC') {
    const nextIdx = (CAMERA_MODES.indexOf(state.cameraMode) + 1) % CAMERA_MODES.length;
    setCameraMode(CAMERA_MODES[nextIdx]);
  } else if (e.code === 'Space') {
    e.preventDefault();
    spawnPropNearFocus();
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// 鼠标射线与海面交互（划水激起真实涟漪、点击投放浮体）
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPoint = new THREE.Vector3();
const prevRippleHit = new THREE.Vector3();
let hasPrevRipple = false;
let pointerDownPos = { x: 0, y: 0 };
let isPointerDown = false;

function raycastSeaPlane(clientX, clientY, outVec) {
  pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  return raycaster.ray.intersectPlane(seaPlane, outVec);
}

canvas.addEventListener('pointerdown', (e) => {
  isPointerDown = true;
  pointerDownPos.x = e.clientX;
  pointerDownPos.y = e.clientY;
  hasPrevRipple = false;

  if (e.altKey) {
    controls.enabled = false;
    if (raycastSeaPlane(e.clientX, e.clientY, hitPoint)) {
      wakeSim.addImpulse({
        x: hitPoint.x,
        z: hitPoint.z,
        radius: 1.5,
        strength: -0.36,
        foam: 0.48,
        biolum: 0.95,
      });
      prevRippleHit.copy(hitPoint);
      hasPrevRipple = true;
    }
  }
});

window.addEventListener('pointermove', (e) => {
  // 按住 Alt 拖曳或无相机旋转时在海面划出连续动态水波尾迹
  const allowTrail = (isPointerDown && e.altKey) || (!isPointerDown && e.shiftKey);
  if (!allowTrail) return;

  if (raycastSeaPlane(e.clientX, e.clientY, hitPoint)) {
    const distFromCam = hitPoint.distanceTo(camera.position);
    if (distFromCam < 160) {
      const vx = hasPrevRipple ? (hitPoint.x - prevRippleHit.x) * 18.0 : 0;
      const vz = hasPrevRipple ? (hitPoint.z - prevRippleHit.z) * 18.0 : 0;
      wakeSim.addImpulse({
        x: hitPoint.x,
        z: hitPoint.z,
        radius: 1.35,
        strength: -0.25,
        vx,
        vz,
        foam: 0.42,
        biolum: 1.1,
      });
      prevRippleHit.copy(hitPoint);
      hasPrevRipple = true;
    }
  }
});

window.addEventListener('pointerup', (e) => {
  if (
    controls.enabled === false &&
    (state.cameraMode === 'orbit' ||
      state.cameraMode === 'lighthouse' ||
      state.cameraMode === 'underwater')
  ) {
    controls.enabled = true;
  }

  if (isPointerDown) {
    const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    // 轻点海面（未拖动视角）：投放浮体或激起一圈清脆落水波纹
    if (moveDist < 5 && e.button === 0 && e.target === canvas) {
      if (raycastSeaPlane(e.clientX, e.clientY, hitPoint)) {
        if (hitPoint.distanceTo(camera.position) < 180) {
          if (state.clickSpawn) {
            buoyAndProps.spawnProp(hitPoint.x, hitPoint.z, 4.5);
          } else {
            wakeSim.addImpulse({
              x: hitPoint.x,
              z: hitPoint.z,
              radius: 1.75,
              strength: -0.45,
              foam: 0.55,
              biolum: 1.2,
            });
            weatherFX.emitSprayBurst(hitPoint.x, 0.2, hitPoint.z, 10, 0.6);
            oceanAudio.playSplash(0.35);
          }
        }
      }
    }
  }
  isPointerDown = false;
  hasPrevRipple = false;
});

// 自适应窗口缩放
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.resolution.set(w, h);
});

// ==================== 4. 主仿真与渲染循环 ====================
const timer = new THREE.Timer();
let elapsed = 0;
let fpsSmooth = 60;
const camSampleCache = {};
const chaseTargetPos = new THREE.Vector3();
const chaseLookPos = new THREE.Vector3();

function animate(timestamp) {
  requestAnimationFrame(animate);

  timer.update(timestamp);
  const rawDt = timer.getDelta();
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  elapsed += dt;

  const instFps = 1.0 / Math.max(rawDt, 1e-4);
  fpsSmooth = fpsSmooth * 0.92 + instFps * 0.08;

  const windRad = THREE.MathUtils.degToRad(state.windAngle);
  const windVx = Math.cos(windRad) * state.windSpeed;
  const windVz = Math.sin(windRad) * state.windSpeed;

  // 1. 更新科考船、系泊波高浮标与海面浮体多点阿基米德浮力
  vessel.update({
    dt,
    time: elapsed,
    keys,
    autopilot: state.autopilot,
    waveSpectrum,
    wakeSim,
    sunDir: sky.sunDir,
  });

  buoyAndProps.update({
    dt,
    time: elapsed,
    waveSpectrum,
    wakeSim,
    onSplash: (sx, sy, sz, impact) => {
      weatherFX.emitSprayBurst(sx, sy, sz, Math.ceil(10 + impact * 14), 0.7 + impact * 0.8);
      oceanAudio.playSplash(impact);
    },
  });

  // 2. 更新跟随相机模式 (Chase / Bridge / Orbit)
  if (state.cameraMode === 'chase') {
    const shipPos = vessel.group.position;
    const hdg = vessel.heading;
    chaseTargetPos.set(
      shipPos.x - Math.sin(hdg) * 26.0,
      shipPos.y + 8.2,
      shipPos.z - Math.cos(hdg) * 26.0
    );
    chaseLookPos.set(
      shipPos.x + Math.sin(hdg) * 10.0,
      shipPos.y + 2.4,
      shipPos.z + Math.cos(hdg) * 10.0
    );
    camera.position.lerp(chaseTargetPos, 1.0 - Math.exp(-dt * 4.5));
    camera.lookAt(chaseLookPos);
  } else if (state.cameraMode === 'bridge') {
    const pose = vessel.getBridgeCameraPose();
    camera.position.copy(pose.pos);
    camera.lookAt(pose.look);
  } else {
    controls.update();
  }

  // 检测相机当前是否潜入动态波面以下
  const camSeaSample = waveSpectrum.sampleWave(
    camera.position.x,
    camera.position.z,
    elapsed,
    camSampleCache
  );
  const isUnderwater = camera.position.y < camSeaSample.height - 0.06;

  // 3. 推进 GPU 512x512 滑动窗口尾迹涟漪与泡沫平流场
  const simFocusX =
    Math.hypot(
      camera.position.x - vessel.group.position.x,
      camera.position.z - vessel.group.position.z
    ) < 85.0
      ? (camera.position.x * 0.35 + vessel.group.position.x * 0.65)
      : camera.position.x;
  const simFocusZ =
    Math.hypot(
      camera.position.x - vessel.group.position.x,
      camera.position.z - vessel.group.position.z
    ) < 85.0
      ? (camera.position.z * 0.35 + vessel.group.position.z * 0.65)
      : camera.position.z;

  wakeSim.update(dt, simFocusX, simFocusZ, windVx, windVz);

  // 4. 更新大气天穹、暴雨飞沫、3D 分叉闪电与灯塔聚光
  weatherFX.update({
    dt,
    time: elapsed,
    camera,
    cameraPos: camera.position,
    windVx,
    windVz,
    rainIntensity: state.rainIntensity || 0,
    stormDarkness: state.stormDarkness || 0,
    sunDir: sky.sunDir,
    vessel,
    wakeSim,
    onThunder: (dist) => oceanAudio.playThunder(dist),
  });

  sky.update({
    time: elapsed,
    cameraPos: camera.position,
    sunElev: state.sunElev,
    sunAzimuth: state.sunAzimuth,
    windVx,
    windVz,
    cloudCover: state.cloudCover,
    fogDensity: state.fogDensity,
    stormDarkness: state.stormDarkness || 0,
    lightningFlash: weatherFX.lightningFlash,
    lightningPos: weatherFX.lightningPos,
    isUnderwater,
  });

  seabedIsland.update({
    dt,
    time: elapsed,
    sunDir: sky.sunDir,
    fogDensity: state.fogDensity,
    stormDarkness: state.stormDarkness || 0,
    significantWaveHeight: waveSpectrum.significantWaveHeight,
    isUnderwater,
  });

  // 水下体积丁达尔光柱同步
  if (isUnderwater && sky.sunDir.y > -0.02) {
    godRays.group.visible = true;
    godRays.group.position.set(camera.position.x, camSeaSample.height, camera.position.z);
    godRays.uniforms.uTime.value = elapsed;
    godRays.uniforms.uOpacity.value =
      0.16 * THREE.MathUtils.clamp(sky.sunDir.y * 2.5, 0.1, 1.0) * (1.0 - state.cloudCover * 0.55);
  } else {
    godRays.group.visible = false;
  }

  // 5. 海面无限径向网格跟随相机水平坐标并同步全部光学 Uniforms
  oceanMesh.position.set(camera.position.x, 0.0, camera.position.z);

  const u = oceanMaterial.uniforms;
  u.uTime.value = elapsed;
  u.uCameraPos.value.copy(camera.position);
  u.uWindVec.value.set(windVx, windVz);
  u.uWindSpeed.value = state.windSpeed;
  u.uSignificantWaveHeight.value = waveSpectrum.significantWaveHeight;
  u.uCapillaryStrength.value = state.capillary;
  u.uSssIntensity.value = state.sss;
  u.uFoamIntensity.value = state.foam;
  u.uBiolumIntensity.value = state.biolum;
  u.uCloudCover.value = state.cloudCover;
  u.uFogDensity.value = state.fogDensity;
  u.uStormDarkness.value = state.stormDarkness || 0;
  u.uLightningFlash.value = weatherFX.lightningFlash;
  u.uLightningPos.value.copy(weatherFX.lightningPos);

  u.uLighthousePos.value.copy(seabedIsland.lighthouseTopPos);
  u.uLighthouseBeamDir.value.copy(seabedIsland.beamDir);
  u.uLighthousePower.value = seabedIsland.lighthousePower;
  u.uWakeSimTex.value = wakeSim.texture;
  u.uSimCenter.value.copy(wakeSim.center);

  // 6. 更新程序化声景与 HUD 仪表盘
  oceanAudio.update({
    time: elapsed,
    windSpeed: state.windSpeed,
    shipSpeedKnots: vessel.getSpeedKnots(),
    isUnderwater,
  });

  hud.updateTelemetry({
    dt,
    fps: fpsSmooth,
    significantWaveHeight: waveSpectrum.significantWaveHeight,
    meanPeriod: waveSpectrum.meanPeriod,
    buoyElevation: buoyAndProps.buoyElevation,
    shipKnots: vessel.getSpeedKnots(),
    shipHeading: vessel.getHeadingDegrees(),
    localDepth: camSeaSample.depth,
    propsCount: buoyAndProps.props.length,
    isUnderwater,
  });

  bloomPass.enabled = !!state.bloom;
  composer.render();
}

animate();
