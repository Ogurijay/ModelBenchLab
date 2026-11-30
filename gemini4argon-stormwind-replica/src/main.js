import * as THREE from 'three';
import './style.css';
import {
  DISTRICTS,
  BUILDING_LOTS,
  LANDMARKS,
  districtAt,
  findBuildingContaining,
  groundHeight,
} from './world/coords.js';
import { assembleStormwindWorld } from './world/assemble.js';
import {
  createSkyDome,
  DynamicLightPool,
  computeEnvironmentForHour,
} from './world/atmosphere.js';
import { PlayerController } from './player/controls.js';
import { StormwindHUD } from './ui/hud.js';

const urlParams = new URLSearchParams(window.location.search);

const appState = {
  hour: urlParams.has('hour') ? parseFloat(urlParams.get('hour')) : 13.5,
  autoTime: false,
  timeSpeed: 0.35, // hours per real second when autoTime is on
  weather: 'clear',
  exposure: 1.15,
  roofXray: urlParams.has('xray'),
  wireframe: false,
  uiHidden: false,
};

const canvasContainer = document.getElementById('canvas-root');
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = appState.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // r186 standard shadow map
canvasContainer.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const fog = new THREE.FogExp2(0x93c5fd, 0.0014);
scene.fog = fog;

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.2,
  900
);

// Sky Dome & Global Lighting
const { skyMesh, skyMat } = createSkyDome();
scene.add(skyMesh);

const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x786854, 1.15);
hemiLight.position.set(0, 120, 0);
scene.add(hemiLight);

// Ambient fill so building interiors are always readable during daytime
const ambientFill = new THREE.AmbientLight(0xfff5e6, 0.45);
scene.add(ambientFill);

const sunLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 280;
const shadowBound = 92;
sunLight.shadow.camera.left = -shadowBound;
sunLight.shadow.camera.right = shadowBound;
sunLight.shadow.camera.top = shadowBound;
sunLight.shadow.camera.bottom = -shadowBound;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
scene.add(sunLight.target);

// Assemble City Geometry, Hollow Buildings, Landmarks & Collision World
const roofGroup = new THREE.Group();
roofGroup.name = 'StormwindRoofs';
scene.add(roofGroup);

const world = assembleStormwindWorld({
  visual: true,
  scene,
  roofGroup,
});
roofGroup.visible = !appState.roofXray;

const lightPool = new DynamicLightPool(scene, world.lightRegistry, 16);
const player = new PlayerController(camera, renderer.domElement, world.collision);

if (urlParams.get('mode') === 'overview') {
  player.setMode('overview');
  player.teleportToDistrict('valley');
} else if (urlParams.get('mode') === 'tour') {
  player.setMode('tour');
}

function applyEnvironment(hour, weather) {
  const env = computeEnvironmentForHour(hour, weather);
  skyMat.uniforms.uSunDir.value.copy(env.sunDir);
  skyMat.uniforms.uZenithColor.value.copy(env.zenithColor);
  skyMat.uniforms.uHorizonColor.value.copy(env.horizonColor);
  skyMat.uniforms.uSunColor.value.copy(env.sunColor);
  skyMat.uniforms.uNightFactor.value = env.nightFactor;

  fog.color.copy(env.horizonColor);
  fog.density = env.fogDensity;

  if (world.waterMat) {
    world.waterMat.uniforms.uSunDir.value.copy(env.sunDir);
    world.waterMat.uniforms.uSunColor.value.copy(env.sunColor);
    world.waterMat.uniforms.uSkyColor.value.copy(env.horizonColor);
    world.waterMat.uniforms.uNightFactor.value = env.nightFactor;
  }

  sunLight.color.copy(env.sunColor);
  sunLight.intensity = env.sunIntensity;
  hemiLight.intensity = env.hemiIntensity;
  ambientFill.intensity = 0.42 + env.dayFactor * 0.18 + env.nightFactor * 0.12;

  // Boost emissive glow on lanterns, stained glass & hearths at night
  const mats = world.materials;
  if (mats) {
    mats.lanternGlow.emissiveIntensity = 1.1 + env.nightFactor * 2.2;
    mats.stainedGlass.emissiveIntensity = 0.45 + env.nightFactor * 1.15;
    mats.hearthFire.emissiveIntensity = 2.0 + env.nightFactor * 1.2;
  }

  return env;
}

function setRoofXray(val) {
  appState.roofXray = typeof val === 'boolean' ? val : !appState.roofXray;
  roofGroup.visible = !appState.roofXray;
}

function setWireframe(val) {
  appState.wireframe = typeof val === 'boolean' ? val : !appState.wireframe;
  if (!world.materials) return;
  for (const mat of Object.values(world.materials)) {
    if (mat && typeof mat === 'object' && 'wireframe' in mat) {
      mat.wireframe = appState.wireframe;
    }
  }
}

const hud = new StormwindHUD(appState, {
  onSelectDistrict: (id) => player.teleportToDistrict(id),
  onSelectMode: (mode) => player.setMode(mode),
  onSelectHour: (h) => {
    appState.hour = ((h % 24) + 24) % 24;
    applyEnvironment(appState.hour, appState.weather);
  },
  onToggleAutoTime: () => {
    appState.autoTime = !appState.autoTime;
  },
  onToggleRoofXray: (v) => setRoofXray(v),
  onToggleWireframe: (v) => setWireframe(v),
  onChangeWeather: (w) => {
    appState.weather = w;
    applyEnvironment(appState.hour, appState.weather);
  },
  onChangeExposure: (exp) => {
    appState.exposure = exp;
    renderer.toneMappingExposure = exp;
  },
  onTeleport: (x, y, z, yaw, pitch) => {
    if (player.mode === 'tour') player.setMode('walk');
    player.teleport(x, y, z, yaw, pitch);
  },
});

// Global hotkeys
window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  if (e.code >= 'Digit1' && e.code <= 'Digit9') {
    const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
    if (DISTRICTS[idx]) player.teleportToDistrict(DISTRICTS[idx].id);
  } else if (e.code === 'KeyV') {
    player.setMode(player.mode === 'overview' ? 'walk' : 'overview');
  } else if (e.code === 'KeyF') {
    player.setMode(player.mode === 'fly' ? 'walk' : 'fly');
  } else if (e.code === 'KeyT') {
    player.setMode(player.mode === 'tour' ? 'walk' : 'tour');
  } else if (e.code === 'KeyX') {
    setRoofXray();
  } else if (e.code === 'KeyR') {
    appState.autoTime = !appState.autoTime;
  } else if (e.code === 'KeyI') {
    hud.teleportRandomHouse(false);
  } else if (e.code === 'KeyG') {
    player.setMode('walk');
    player.teleport(-18, 11.3, 114, Math.PI * 0.5, -0.05);
  } else if (e.code === 'KeyH') {
    appState.uiHidden = !appState.uiHidden;
    const uiRoot = document.getElementById('ui-layer');
    if (uiRoot) uiRoot.style.display = appState.uiHidden ? 'none' : '';
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Animation & Render Loop
let lastTime = performance.now() * 0.001;
let elapsed = 0;
let frameCount = 0;
let fpsAccum = 0;
const perfStats = {
  fps: 60,
  drawCalls: 0,
  triangles: 0,
  colliders: world.collision.boxes.length + world.collision.ramps.length,
  activeLights: 16,
};

function updateInteriorLOD() {
  const camX = camera.position.x;
  const camZ = camera.position.z;
  const lodDistSq = appState.roofXray ? 260 * 260 : 58 * 58;
  for (let i = 0; i < world.interiorGroups.length; i++) {
    const item = world.interiorGroups[i];
    const dx = item.x - camX;
    const dz = item.z - camZ;
    item.group.visible = dx * dx + dz * dz <= lodDistSq;
  }
}

function updateAnimatedProps(time, dt) {
  const anim = world.animatedObjects;
  for (let i = 0; i < anim.ships.length; i++) {
    const ship = anim.ships[i];
    const ph = ship.userData.phase || 0;
    ship.rotation.z = Math.sin(time * 1.1 + ph) * 0.025;
    ship.rotation.x = Math.cos(time * 0.85 + ph) * 0.015;
    ship.position.y = -1.0 + Math.sin(time * 1.4 + ph) * 0.08;
  }
  for (let i = 0; i < anim.arcaneRings.length; i++) {
    const ring = anim.arcaneRings[i];
    ring.rotation.z = time * (i === 0 ? 0.55 : -0.42);
  }
  for (let i = 0; i < anim.floatingCrystals.length; i++) {
    const c = anim.floatingCrystals[i];
    c.rotation.y = time * 1.2;
    c.position.y = 3.2 + Math.sin(time * 2.2) * 0.28;
  }
  if (world.particleSystem) {
    world.particleSystem.update(dt);
  }
}

function stepSimulation(dt) {
  elapsed += dt;
  if (appState.autoTime) {
    appState.hour = (appState.hour + dt * appState.timeSpeed) % 24;
  }
  const env = applyEnvironment(appState.hour, appState.weather);

  skyMesh.position.copy(camera.position);
  skyMat.uniforms.uTime.value = elapsed;
  if (world.waterMat) {
    world.waterMat.uniforms.uTime.value = elapsed;
  }

  player.update(dt);

  // Follow player/camera with directional shadow frustum
  const focusX = player.state.x;
  const focusZ = player.state.z;
  sunLight.target.position.set(focusX, 0, focusZ);
  sunLight.position.set(
    focusX + env.sunDir.x * 115,
    Math.max(25, Math.abs(env.sunDir.y) * 115),
    focusZ + env.sunDir.z * 115
  );

  updateInteriorLOD();
  updateAnimatedProps(elapsed, dt);
  perfStats.activeLights = lightPool.update(elapsed, camera.position, env.nightFactor);

  renderer.render(scene, camera);

  perfStats.drawCalls = renderer.info.render.calls;
  perfStats.triangles = renderer.info.render.triangles;
  hud.update(player, perfStats);
}

function animate(nowMs) {
  requestAnimationFrame(animate);
  const now = nowMs * 0.001;
  const dt = Math.min(0.1, Math.max(0.001, now - lastTime));
  lastTime = now;

  frameCount++;
  fpsAccum += dt;
  if (fpsAccum >= 0.4) {
    perfStats.fps = Math.round(frameCount / fpsAccum);
    frameCount = 0;
    fpsAccum = 0;
  }

  stepSimulation(dt);
}

// Initial render & start loop
applyEnvironment(appState.hour, appState.weather);
stepSimulation(0.016);
requestAnimationFrame(animate);

// Expose Benchmark & Automation Hooks (`window.__BENCH__` and `window.__scene`)
const benchApi = {
  ready: true,
  getState() {
    const { x, y, z, yaw, pitch, onGround, inWater } = player.state;
    const dist = districtAt(x, z);
    const inside = findBuildingContaining(x, y, z);
    return {
      mode: player.mode,
      position: { x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2) },
      yaw: +yaw.toFixed(3),
      pitch: +pitch.toFixed(3),
      onGround,
      inWater,
      district: dist ? dist.id : 'trade',
      districtName: dist ? dist.name : '',
      insideBuilding: inside ? inside.lot.id : null,
      insideBuildingName: inside ? inside.lot.name : null,
      insideFloor: inside ? inside.floor : null,
      hour: +appState.hour.toFixed(2),
      roofXray: appState.roofXray,
      hollowBuildings: BUILDING_LOTS.length,
      enterableLandmarks: Object.keys(LANDMARKS).length,
      colliders: perfStats.colliders,
      activeLights: perfStats.activeLights,
      totalRegisteredLights: world.lightRegistry.length,
      drawCalls: perfStats.drawCalls,
      triangles: perfStats.triangles,
      fps: perfStats.fps,
    };
  },
  stats() {
    return this.getState();
  },
  teleport(x, y, z, yaw = 0, pitch = 0) {
    player.setMode('walk');
    player.teleport(x, y, z, yaw, pitch);
    stepSimulation(0.016);
    return this.getState();
  },
  teleportDistrict(id) {
    player.teleportToDistrict(id);
    stepSimulation(0.016);
    return this.getState();
  },
  teleportHouse(idOrIndex = 0, inside = true) {
    const lot =
      typeof idOrIndex === 'string'
        ? BUILDING_LOTS.find((b) => b.id === idOrIndex)
        : BUILDING_LOTS[idOrIndex % BUILDING_LOTS.length];
    if (!lot) return null;
    player.setMode('walk');
    if (inside) {
      player.teleport(lot.x, lot.y + 0.2, lot.z, lot.ry + Math.PI, 0);
    } else {
      player.teleport(lot.outsideEntryX, lot.y + 0.2, lot.outsideEntryZ, lot.ry, 0);
    }
    stepSimulation(0.016);
    return this.getState();
  },
  setMode(mode) {
    player.setMode(mode);
    stepSimulation(0.016);
    return this.getState();
  },
  setHour(h) {
    appState.hour = ((h % 24) + 24) % 24;
    stepSimulation(0.016);
    return this.getState();
  },
  setTime(h) {
    return this.setHour(h);
  },
  setXray(b) {
    setRoofXray(Boolean(b));
    stepSimulation(0.016);
    return this.getState();
  },
  setWireframe(b) {
    setWireframe(Boolean(b));
    stepSimulation(0.016);
    return this.getState();
  },
  key(code, down = true) {
    if (down) player.keys.add(code);
    else player.keys.delete(code);
  },
  step(dt = 0.016, steps = 1) {
    for (let i = 0; i < steps; i++) {
      stepSimulation(dt);
    }
    return this.getState();
  },
  probe(x, z) {
    return {
      groundY: groundHeight(x, z),
      supportY: world.collision.getSupportHeight(x, z, 0, 1.0),
      district: districtAt(x, z)?.id || null,
    };
  },
  setSize(w, h) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    stepSimulation(0.016);
  },
  renderNow() {
    renderer.render(scene, camera);
  },
};

window.__BENCH__ = benchApi;
window.__bench = benchApi;
window.__scene = {
  scene,
  camera,
  renderer,
  world,
  player,
  bench: benchApi,
};
