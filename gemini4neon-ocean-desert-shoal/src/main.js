// 沙海潮生 · 次世代 WebGPU / TSL 3-Cascade JONSWAP FFT + 实时 GPU 2D 物理波动方程交互海面主入口
import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA_PRESETS, DEFAULT_STATE, TIME_PRESETS } from './config.js';
import { getTerrainHeight } from './math/terrain.js';
import { createProceduralTexturePack } from './textures/proceduralTextures.js';
import { createSkySystem } from './scene/createSky.js';
import { createTerrainSystem } from './scene/createTerrain.js';
import { createOceanSystem } from './scene/createOcean.js';
import { createSplashParticleSystem } from './ocean/splashParticles.js';
import { createCoastalPropsSystem } from './scene/createProps.js';
import { createBuoyancySystem } from './scene/buoyancy.js';
import { createOceanAudio } from './audio/oceanAudio.js';
import { createUIControls } from './ui/controls.js';

const rootEl = document.getElementById('canvas-root');
const state = { ...DEFAULT_STATE };

async function boot() {
  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = state.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  rootEl.appendChild(renderer.domElement);

  await renderer.init();

  const isWebGPU = renderer.backend?.isWebGPUBackend === true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.35, 5200);
  const initialCam = CAMERA_PRESETS[0];
  camera.position.set(...initialCam.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.maxDistance = 420;
  controls.minDistance = 4.5;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(...initialCam.target);
  controls.update();

  // 烘焙高分辨率无缝程序化 PBR 物理贴图（多尺度流体湍流泡沫、焦散、分叉风纹、沉积岩砂岩、盐蚀老木板）
  const texPack = createProceduralTexturePack();

  // 装配场景子系统
  const skySystem = createSkySystem(scene, renderer);
  const terrainSystem = createTerrainSystem(scene, skySystem.skyUniforms, skySystem.skyLib, texPack);
  const oceanSystem = createOceanSystem(scene, renderer, skySystem.skyUniforms, skySystem.skyLib, texPack);
  const splashSystem = createSplashParticleSystem(scene, skySystem.skyUniforms);
  const propsSystem = createCoastalPropsSystem(scene, skySystem.skyUniforms, texPack);
  const buoyancySystem = createBuoyancySystem(scene, oceanSystem.sampleOceanCPU, texPack);
  const oceanAudio = createOceanAudio();

  // 更新左上角渲染后端与频谱/波动方程徽章
  const badgeEl = document.getElementById('stat-backend');
  const descEl = document.getElementById('stat-pipeline-desc');
  if (badgeEl) {
    badgeEl.textContent = isWebGPU ? 'WebGPU' : 'WebGL2';
    badgeEl.classList.toggle('webgl2', !isWebGPU);
  }
  if (descEl) {
    const kWaves = Math.round(oceanSystem.spectralEngine.totalWaveModes / 1000);
    const simN = oceanSystem.waveSim.gridN;
    descEl.textContent = `${isWebGPU ? 'WebGPU' : 'WebGL2'} · ${kWaves}K FFT + ${simN}² 实时水波 PDE · 单击海面激波`;
  }

  // 极克制写实镜头 Selective HDR Bloom（仅太阳圆盘与极少数刺眼波光点微微泛光，绝不糊白沫和沙滩）
  const renderPipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const scenePassColor = scenePass.getTextureNode('output');
  const bloomPass = bloom(scenePassColor, 0.08, 0.28, 1.85);
  renderPipeline.outputNode = scenePassColor.add(bloomPass);

  skySystem.updateAtmosphere(state);
  terrainSystem.updateState(state);
  oceanSystem.updateState(state);

  let simTime = 14.5;
  skySystem.updateFrame(simTime, camera);
  oceanSystem.updateFrame(0.016, simTime, state);

  // 丝滑机位飞跃过渡
  let camTransition = null;
  const startPos = new THREE.Vector3();
  const endPos = new THREE.Vector3();
  const startTarget = new THREE.Vector3();
  const endTarget = new THREE.Vector3();

  function flyToCameraPreset(index) {
    const preset = CAMERA_PRESETS[index];
    if (!preset) return;
    startPos.copy(camera.position);
    endPos.set(...preset.pos);
    startTarget.copy(controls.target);
    endTarget.set(...preset.target);
    camTransition = {
      elapsed: 0,
      duration: 1.05,
    };
  }

  controls.addEventListener('start', () => {
    camTransition = null;
  });

  // =========================================================================
  // 实时水波点击激波 / Alt 拖拽划水造浪 / Shift 点击投放浮体（与轨道旋转零冲突！）
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  function raycastOceanWater(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    waterPlane.constant = -state.tideLevel;
    if (!raycaster.ray.intersectPlane(waterPlane, hitPoint)) return null;

    // 检查命中点是否在实时波动方程覆盖范围内且确实位于海水中（而非干沙丘）
    const bedY = getTerrainHeight(hitPoint.x, hitPoint.z);
    if (state.tideLevel - bedY <= 0.03) return null;
    const b = oceanSystem.waveSim.bounds;
    if (hitPoint.x < b.minX + 3 || hitPoint.x > b.maxX - 3 || hitPoint.z < b.minZ + 3 || hitPoint.z > b.maxZ - 3) {
      return null;
    }
    return { x: hitPoint.x, z: hitPoint.z, bedY, depth: state.tideLevel - bedY };
  }

  function triggerWaterSplash(wx, wz, powerScale = 1.0, radiusMeters = 2.4, withParticles = true) {
    const strength = (state.ripplePower ?? 1.05) * powerScale;
    const ok = oceanSystem.addWaveImpulse(wx, wz, strength, radiusMeters);
    if (ok && withParticles) {
      const sample = oceanSystem.sampleOceanCPU(wx, wz, simTime, state);
      splashSystem.emitBurst(wx, sample.y, wz, Math.min(1.15, strength * 0.65), 16);
      oceanAudio.playSplashSound(Math.min(1.2, strength * 0.65));
    }
    return ok;
  }

  let pointerDownInfo = null;
  let isDrawingWake = false;
  let lastWakeX = 0;
  let lastWakeZ = 0;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;

    // 1. Shift + 左键点击海面：投放漂浮物并激起落水波纹与水花！
    if (e.shiftKey) {
      const hit = raycastOceanWater(e.clientX, e.clientY);
      if (hit && hit.depth > 0.2) {
        buoyancySystem.dropAt(hit.x, hit.z);
        triggerWaterSplash(hit.x, hit.z, 0.9, 2.3, true);
      }
      return;
    }

    // 2. 划水造浪模式开启 或 按住 Alt 拖动海面：进入连续划水画 Kelvin V 形尾波
    if (state.dragWakeMode || e.altKey) {
      const hit = raycastOceanWater(e.clientX, e.clientY);
      if (hit) {
        isDrawingWake = true;
        controls.enabled = false;
        lastWakeX = hit.x;
        lastWakeZ = hit.z;
        triggerWaterSplash(hit.x, hit.z, 0.72, 2.1, true);
      }
      return;
    }

    // 3. 默认模式：记录按下位置，若抬起时移动 < 6px 则判定为「单击海面激波」（绝不干扰左键拖动旋转视角！）
    pointerDownInfo = { x: e.clientX, y: e.clientY, time: performance.now() };
  });

  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!isDrawingWake) return;
    const hit = raycastOceanWater(e.clientX, e.clientY);
    if (!hit) return;
    const dist = Math.hypot(hit.x - lastWakeX, hit.z - lastWakeZ);
    if (dist >= 1.2) {
      lastWakeX = hit.x;
      lastWakeZ = hit.z;
      const hitPower = Math.min(1.15, 0.48 + dist * 0.08);
      oceanSystem.addWaveImpulse(hit.x, hit.z, (state.ripplePower ?? 1.25) * hitPower, 1.9);
      const sample = oceanSystem.sampleOceanCPU(hit.x, hit.z, simTime, state);
      splashSystem.emitBurst(hit.x, sample.y, hit.z, 0.55, 6);
    }
  });

  function endPointerInteraction(e) {
    if (isDrawingWake) {
      isDrawingWake = false;
      controls.enabled = !state.dragWakeMode;
      return;
    }
    if (pointerDownInfo && e.button === 0) {
      const moveDist = Math.hypot(e.clientX - pointerDownInfo.x, e.clientY - pointerDownInfo.y);
      const holdMs = performance.now() - pointerDownInfo.time;
      pointerDownInfo = null;
      if (moveDist < 6.5 && holdMs < 420) {
        const hit = raycastOceanWater(e.clientX, e.clientY);
        if (hit) {
          triggerWaterSplash(hit.x, hit.z, 1.0, 2.65, true);
        }
      }
    }
  }

  window.addEventListener('pointerup', endPointerInteraction);
  window.addEventListener('pointercancel', () => {
    isDrawingWake = false;
    pointerDownInfo = null;
    controls.enabled = !state.dragWakeMode;
  });

  // UI 绑定
  const ui = createUIControls(state, {
    onAtmosphereChange() {
      skySystem.updateAtmosphere(state);
    },
    onOceanChange() {
      terrainSystem.updateState(state);
      oceanSystem.updateState(state);
    },
    onSelectCamera(index) {
      flyToCameraPreset(index);
    },
    onToggleAudio() {
      const on = oceanAudio.toggle();
      state.audioEnabled = on;
      return on;
    },
    onDropBuoy() {
      const body = buoyancySystem.dropRandomInShoal();
      if (body) {
        triggerWaterSplash(body.x, body.z, 0.85, 2.2, true);
      }
    },
    onDragWakeModeChange(enabled) {
      controls.enabled = !enabled;
      renderer.domElement.style.cursor = enabled ? 'crosshair' : 'default';
    },
    onClearWaves() {
      oceanSystem.clearWaveSim();
    },
  });

  function clampCameraAboveSurface(t) {
    const cx = camera.position.x;
    const cz = camera.position.z;
    const terrainY = getTerrainHeight(cx, cz);
    const oceanSample = oceanSystem.sampleOceanCPU(cx, cz, t, state);
    const minSafeY = Math.max(terrainY + 1.05, oceanSample.y + 0.78);
    if (camera.position.y < minSafeY) {
      camera.position.y = minSafeY;
    }
    const tx = controls.target.x;
    const tz = controls.target.z;
    const targetGround = getTerrainHeight(tx, tz);
    if (controls.target.y < targetGround - 2.0) {
      controls.target.y = targetGround - 2.0;
    }
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -360, 360);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -320, 360);
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, minSafeY, 210);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 主渲染循环
  let lastNow = performance.now();
  let fpsAccum = 0;
  let fpsFrames = 0;
  let currentFps = 60;
  let telemetryTimer = 0;

  function animate(now) {
    requestAnimationFrame(animate);

    const rawDt = (now - lastNow) * 0.001;
    lastNow = now;
    const dt = Math.min(rawDt, 0.05);

    if (rawDt > 0.0001) {
      fpsAccum += 1.0 / rawDt;
      fpsFrames++;
    }
    telemetryTimer += rawDt;
    if (telemetryTimer >= 0.35 && fpsFrames > 0) {
      currentFps = fpsAccum / fpsFrames;
      fpsAccum = 0;
      fpsFrames = 0;
      telemetryTimer = 0;
      ui.updateTelemetry(currentFps, buoyancySystem.getCount());
    }

    if (!state.paused) {
      simTime += dt;
      if (state.autoTide) {
        state.tideLevel = 0.05 + 0.62 * Math.sin(simTime * 0.22);
        terrainSystem.updateState(state);
        oceanSystem.updateState(state);
      }
    }

    if (camTransition) {
      camTransition.elapsed += dt;
      const t = Math.min(1, camTransition.elapsed / camTransition.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(startPos, endPos, ease);
      controls.target.lerpVectors(startTarget, endTarget, ease);
      if (t >= 1) camTransition = null;
    }

    controls.update();
    clampCameraAboveSurface(simTime);

    skySystem.updateFrame(simTime, camera);
    if (!state.paused) {
      oceanSystem.updateFrame(dt, simTime, state);
      splashSystem.update(dt);
      buoyancySystem.update(dt, simTime, state);
    }
    propsSystem.update(simTime, state);
    oceanAudio.update(simTime, state, camera.position);

    renderPipeline.render();
  }

  requestAnimationFrame(animate);

  // 调试与测试钩子
  window.__OCEAN_APP__ = {
    state,
    backend: isWebGPU ? 'WebGPU' : 'WebGL2',
    fftModes: oceanSystem.spectralEngine.totalWaveModes,
    waveSimGrid: oceanSystem.waveSim.gridN,
    triggerRipple(wx, wz, power = 1.2, radius = 2.6) {
      return triggerWaterSplash(wx, wz, power, radius, true);
    },
    clearWaves() {
      oceanSystem.clearWaveSim();
    },
    setHeatmap(on) {
      state.showWaveHeatmap = Boolean(on);
      ui.syncInputsFromState();
      oceanSystem.updateState(state);
    },
    setCameraPreset(idx) {
      const preset = CAMERA_PRESETS[idx];
      if (!preset) return;
      camTransition = null;
      camera.position.set(...preset.pos);
      controls.target.set(...preset.target);
      controls.update();
      clampCameraAboveSurface(simTime);
      ui.setActiveCameraButton(idx);
    },
    setTimePreset(key) {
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
      ui.syncInputsFromState();
      skySystem.updateAtmosphere(state);
      terrainSystem.updateState(state);
      oceanSystem.updateState(state);
    },
    setTide(v) {
      state.tideLevel = v;
      ui.syncInputsFromState();
      terrainSystem.updateState(state);
      oceanSystem.updateState(state);
    },
    getStats() {
      return {
        backend: isWebGPU ? 'WebGPU' : 'WebGL2',
        fftModes: oceanSystem.spectralEngine.totalWaveModes,
        waveSimGrid: oceanSystem.waveSim.gridN,
        impulses: oceanSystem.waveSim.getImpulseCount(),
        fps: Math.round(currentFps),
        buoys: buoyancySystem.getCount(),
        simTime,
        cameraPos: camera.position.toArray(),
        target: controls.target.toArray(),
      };
    },
  };
}

boot().catch((err) => {
  console.error('WebGPU Ocean 初始化失败:', err);
});
