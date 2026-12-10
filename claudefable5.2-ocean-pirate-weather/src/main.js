// 怒海行舟 · CORSAIR TIDE — 入口：装配各系统、主循环、相机与交互
import * as THREE from 'three';
import { clamp, damp, TAU } from './core/util.js';
import { createNoiseTexture } from './core/noise.js';
import { WaveBank } from './ocean/waves.js';
import { Cascades } from './ocean/cascades.js';
import { Ocean } from './ocean/ocean.js';
import { Sky } from './sky/sky.js';
import { Weather } from './weather/weather.js';
import { Rain, Spray, Lightning } from './fx/particles.js';
import { Post } from './fx/post.js';
import { PirateShip, zOf } from './ship/ship.js';
import { Flotsam } from './objects/flotsam.js';
import { materials } from './objects/props.js';
import { SoundScape } from './audio.js';
import { UI } from './ui.js';

const canvas = document.getElementById('scene');
const errors = [];
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  document.querySelector('.ld-sub').textContent = '此浏览器无法创建 WebGL 2 上下文';
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.NoToneMapping;
renderer.debug.onShaderError = (gl, program, vs, fs) => {
  const msg = (gl.getShaderInfoLog(vs) || '') + (gl.getShaderInfoLog(fs) || '') + (gl.getProgramInfoLog(program) || '');
  errors.push(msg); console.error('[shader]', msg);
};

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0.0005);
const camera = new THREE.PerspectiveCamera(48, 1, 0.3, 40000);

// ---------- 系统 ----------
const noise = createNoiseTexture(renderer);
const weather = new Weather();
const bank = new WaveBank();
const cascades = new Cascades(renderer, bank, 256);
const ocean = new Ocean(renderer, cascades, noise, 'high');
const sky = new Sky(renderer, noise);
const post = new Post(renderer, 4);
const rain = new Rain();
const spray = new Spray();
const lightning = new Lightning();
const sound = new SoundScape();
const ship = new PirateShip();
scene.add(ocean.mesh, sky.dome, ship.group, rain.mesh, spray.points, lightning.mesh);
const flotsam = new Flotsam(scene);
const hidden = [ocean.mesh, sky.dome, rain.mesh, spray.points, lightning.mesh];

const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 260 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12;
const flashLight = new THREE.DirectionalLight(0xffffff, 0);
scene.add(sun, sun.target, flashLight, flashLight.target);

// 炮弹池
const balls = Array.from({ length: 14 }, () => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), materials().iron);
  m.visible = false; scene.add(m);
  return { mesh: m, vel: new THREE.Vector3(), live: false };
});
const timers = [];
const after = (t, fn) => timers.push({ t, fn });

// ---------- 初始状态 ----------
let simTime = 0, acc = 0;
const STEP = 1 / 60;
weather.compute(0);
{
  const w = weather.d.windTo, hd = Math.atan2(w[0], w[1]) + 0.45;
  ship.body.quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, hd);
  ship.body.vel.set(Math.sin(hd) * 2, 0, Math.cos(hd) * 2);
  bank.update(0, waveParams());
  flotsam.scatter(0, 0, bank);
}
function waveParams() {
  const c = weather.cur, d = weather.d;
  return { wind: weather.seaWind, windDir: d.windAngle, swell: c.swell, swellDir: d.swellAngle, waveScale: c.waveScale, chop: c.chop };
}

// ---------- 相机 ----------
const cam = { mode: 'orbit', yaw: 0, pitch: 0.13, dist: 74, cy: 0, cp: 0.13, cd: 74, lookYaw: 0, lookPitch: -0.05, cine: false };
{
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(ship.body.quat);
  cam.yaw = cam.cy = Math.atan2(f.x, f.z) + 0.72;
}
const focus = new THREE.Vector3(0, 7, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
function updateCamera(dt) {
  const sp = ship.body.pos;
  focus.x = sp.x; focus.z = sp.z;
  focus.y = damp(focus.y, sp.y * 0.6 + 7.5, 0.6, dt);
  if (cam.mode === 'orbit' || cam.mode === 'skim') {
    if (cam.cine) cam.yaw += dt * 0.055;
    cam.cy = damp(cam.cy, cam.yaw, 0.12, dt); cam.cp = damp(cam.cp, cam.pitch, 0.12, dt); cam.cd = damp(cam.cd, cam.dist, 0.18, dt);
    const skim = cam.mode === 'skim', p = skim ? 0 : cam.cp, d = skim ? Math.min(cam.cd, 90) : cam.cd;
    camera.position.set(focus.x + d * Math.cos(p) * Math.sin(cam.cy), focus.y + d * Math.sin(p), focus.z + d * Math.cos(p) * Math.cos(cam.cy));
    const h = bank.height(camera.position.x, camera.position.z);
    camera.position.y = skim ? h + 1.5 : Math.max(camera.position.y, h + 1.3);
    camera.up.set(0, 1, 0);
    camera.lookAt(focus);
  } else {
    const a = ship.anchors[cam.mode];
    camera.position.copy(a).applyQuaternion(ship.body.quat).add(sp);
    _e.set(cam.lookPitch, Math.PI + cam.lookYaw, 0);
    camera.quaternion.copy(ship.body.quat).multiply(_q.setFromEuler(_e));
  }
  camera.updateMatrixWorld(true);
}
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag'); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  if (cam.mode === 'orbit' || cam.mode === 'skim') { cam.yaw -= dx * 0.005; cam.pitch = clamp(cam.pitch + dy * 0.004, -0.04, 1.35); }
  else { cam.lookYaw -= dx * 0.004; cam.lookPitch = clamp(cam.lookPitch - dy * 0.004, -1.2, 1.2); }
});
const endDrag = () => { drag = null; canvas.classList.remove('drag'); };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (cam.mode === 'orbit' || cam.mode === 'skim') cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.001), 16, 520);
  else { camera.fov = clamp(camera.fov + e.deltaY * 0.02, 28, 80); camera.updateProjectionMatrix(); }
}, { passive: false });

// 屏幕射线与波面求交（沿射线迭代逼近）
function pickWater(cx, cy, out) {
  const r = canvas.getBoundingClientRect();
  _v.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
  if (_v.y > -0.01) return false;
  let t = -camera.position.y / _v.y;
  for (let i = 0; i < 10; i++) {
    out.copy(camera.position).addScaledVector(_v, t);
    t += (out.y - bank.height(out.x, out.z)) / -_v.y * 0.8;
  }
  out.copy(camera.position).addScaledVector(_v, t);
  return t > 0 && t < 900;
}
canvas.addEventListener('dblclick', (e) => {
  if (pickWater(e.clientX, e.clientY, _v2)) { const n = flotsam.drop(_v2.x, _v2.z, _v2.y + 8); ui.toast(`投放 · ${n}`); }
});

// ---------- 交互动作 ----------
const app = {
  weather, ship, bank, sound,
  setCam(mode) { cam.mode = mode; cam.lookYaw = 0; cam.lookPitch = mode === 'mast' ? -0.62 : -0.08; const fov = mode === 'mast' ? 64 : mode === 'deck' ? 58 : 48; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); } },
  toggleCine() { cam.cine = !cam.cine; return cam.cine; },
  setQuality(q) { quality = q; ocean.setQuality(q); sky.setQuality(q); resize(); },
  shipBearing() { const f = _v.set(0, 0, 1).applyQuaternion(ship.body.quat); return (Math.atan2(f.x, -f.z) * 180) / Math.PI; },
  drop() {
    const b = ship.body, f = _v.set(0, 0, 1).applyQuaternion(b.quat);
    const side = (Math.random() < 0.5 ? -1 : 1) * (15 + Math.random() * 16), al = -8 + Math.random() * 30;
    const x = b.pos.x + f.x * al + f.z * side, z = b.pos.z + f.z * al - f.x * side;
    const n = flotsam.drop(x, z, bank.height(x, z) + 9);
    ui.toast(`投放 · ${n}`);
  },
  fire() {
    const b = ship.body;
    _v.copy(camera.position).sub(b.pos).applyQuaternion(_q.copy(b.quat).invert());
    const sgn = _v.x >= 0 ? 1 : -1;
    ship.gunPorts.forEach((g, i) => after(i * 0.13 + Math.random() * 0.05, () => {
      const p = new THREE.Vector3(sgn * g.x, g.y, g.z).applyQuaternion(b.quat).add(b.pos);
      const d = new THREE.Vector3(sgn, 0.1 + Math.random() * 0.05, (Math.random() - 0.5) * 0.06).normalize().applyQuaternion(b.quat);
      spray.emit(p.x + d.x * 0.6, p.y + d.y * 0.6, p.z + d.z * 0.6, d.x * 8, d.y * 8, d.z * 8, { size: 2.2, life: 0.1, alpha: 1, shade: -22 / weather.d.exposure, grav: 0, grow: 0.5 });
      for (let k = 0; k < 22; k++) {
        const s = 3 + Math.random() * 20;
        spray.emit(p.x + d.x, p.y + d.y, p.z + d.z, d.x * s + (Math.random() - 0.5) * 2 + b.vel.x, d.y * s + Math.random() * 1.5, d.z * s + (Math.random() - 0.5) * 2 + b.vel.z,
          { size: 0.6 + Math.random() * 0.9, life: 2.4 + Math.random() * 2.4, alpha: 0.34, shade: 0.2 + Math.random() * 0.16, grav: -0.5, drag: 1.5 + Math.random(), grow: 1.8 });
      }
      const ball = balls.find((o) => !o.live);
      if (ball) { ball.live = true; ball.mesh.visible = true; ball.mesh.position.copy(p); ball.vel.copy(d).multiplyScalar(92).add(b.vel); }
      b.ang.addScaledVector(_v.set(0, 0, 1).applyQuaternion(b.quat), sgn * 0.012);
      sound.cannon();
    }));
    ui.toast(sgn > 0 ? '左舷齐射！' : '右舷齐射！');
  },
  bolt() {
    camera.getWorldDirection(_v);
    weather.strike(Math.atan2(_v.z, _v.x) + (Math.random() - 0.5) * 0.7, 600 + Math.random() * 900);
  },
};
weather.onStrike = (s) => {
  lightning.strike(camera.position, s.az, s.dist, s.dur);
  sound.thunder(s.dist);
};
const ui = new UI(app);

// ---------- 尺寸 ----------
let quality = 'high';
const RES = { low: 0.7, medium: 0.85, high: 1 };
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5) * RES[quality]);
  renderer.setSize(w, h, false);
  const dw = canvas.width, dh = canvas.height;
  post.setSize(dw, dh); ocean.setSize(dw, dh);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- 主循环 ----------
const C3 = (c, a) => c.setRGB(a[0], a[1], a[2]);
let bowCool = 0, first = true;
function frame(dt) {
  dt = Math.min(dt, 0.05);
  simTime += dt;
  weather.update(dt);
  const C = weather.cur, W = weather.d, wx = W.windTo[0], wz = W.windTo[1];
  bank.update(simTime, waveParams());

  // 物理（固定步长）
  acc += dt;
  let n = 0;
  _v2.set(wx * C.wind, 0, wz * C.wind);
  while (acc >= STEP && n < 3) {
    ship.control(STEP, wx, wz, C.wind, simTime);
    ship.body.step(STEP, bank, bank.nLong, 2);
    flotsam.step(STEP, bank, _v2, ship);
    acc -= STEP; n++;
  }
  if (n === 3) acc = 0;
  ship.update(dt, simTime, wx, wz, C.wind, W.night, W.dark);
  flotsam.sync(dt, ship, bank, spray, ocean.wake);

  // 定时事件、炮弹
  for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { timers[i].fn(); timers.splice(i, 1); } }
  for (const b of balls) {
    if (!b.live) continue;
    b.vel.y -= 9.81 * dt; b.mesh.position.addScaledVector(b.vel, dt);
    const p = b.mesh.position;
    if (p.y < bank.height(p.x, p.z)) {
      b.live = false; b.mesh.visible = false;
      spray.burst(p.x, p.y + 0.3, p.z, 46, 4.5, 13, { size: 0.7, life: 1.7, alpha: 0.6, spread: 1.2 });
      ocean.wake.stamp(p.x, p.z, 3.2, 1.2);
      sound.splash(1.5);
    }
  }
  // 艏浪飞沫
  bowCool -= dt;
  const sb = ship.body;
  if (sb.slam > 0.2 && bowCool <= 0) {
    bowCool = 0.25;
    _v.set(0, 0.6, zOf(0.96)).applyQuaternion(sb.quat).add(sb.pos);
    spray.burst(_v.x, _v.y, _v.z, Math.min(60, 14 + sb.slam * 50) | 0, 4.5, 4 + sb.slam * 7, { size: 0.6, life: 1.4, alpha: 0.42, spread: 3.2, drag: 0.9 }, sb.vel.x + wx * C.wind * 0.3, sb.vel.z + wz * C.wind * 0.3);
  }
  // 大风浪尖的飞沫
  if (C.wind > 13) {
    let k = (C.wind - 13) * dt * 5 + Math.random();
    for (; k >= 1; k--) {
      const a = Math.random() * TAU, r = 8 + Math.random() * 75;
      const x = focus.x + Math.cos(a) * r, z = focus.z + Math.sin(a) * r, h = bank.height(x, z);
      if (h < bank.hs * 0.22) continue;
      spray.emit(x, h + 0.2, z, wx * C.wind * 0.55, 0.8 + Math.random(), wz * C.wind * 0.55, { size: 0.7, life: 1.2, alpha: 0.16, grav: 1.5, drag: 0.15, grow: 1.4 });
    }
  }

  updateCamera(dt);

  // GPU 模拟
  ship.stampWake(ocean.wake, dt);
  ocean.wake.update(renderer, dt, sb.pos.x, sb.pos.z, 9);
  cascades.update(renderer, dt, { chop: C.chop, foamThr: W.foamThr, foamLife: W.foamLife });

  // 天空
  const flash = weather.flash;
  const su = sky.uniforms;
  su.uSunDir.value.fromArray(W.sun); su.uMoonDir.value.fromArray(W.moon); su.uLightDir.value.fromArray(W.lightDir);
  C3(su.uLightCol.value, W.lightRaw); C3(su.uSunDisk.value, W.sunDisk); C3(su.uMoonCol.value, W.moonDisk);
  C3(su.uAmbTop.value, W.ambTop); C3(su.uAmbBot.value, W.ambBot);
  su.uFlashDir.value.fromArray(weather.flashDir);
  su.uCover.value = C.cover; su.uDensity.value = W.cloudDensity; su.uDark.value = W.dark; su.uFlash.value = flash;
  su.uNight.value = W.night; su.uFogK.value = W.fogK; su.uTime.value = simTime; su.uHaze.value = W.haze;
  su.uCloudOff.value.fromArray(weather.cloudOff);
  if (sky.update(dt, first)) scene.environment = sky.envMap.texture;

  // 灯光与雾
  sun.color.setRGB(W.lightCol[0], W.lightCol[1], W.lightCol[2]);
  sun.target.position.copy(sb.pos);
  sun.position.set(sb.pos.x + W.lightDir[0] * 130, sb.pos.y + W.lightDir[1] * 130, sb.pos.z + W.lightDir[2] * 130);
  flashLight.intensity = flash;
  flashLight.color.setRGB(6, 7, 9);
  flashLight.target.position.copy(sb.pos);
  flashLight.position.set(sb.pos.x + weather.flashDir[0] * 80, sb.pos.y + 70, sb.pos.z + weather.flashDir[2] * 80);
  C3(scene.fog.color, W.fogCol);
  scene.fog.density = Math.sqrt(W.fogK / 120);

  // 海面
  const ou = ocean.uniforms;
  ou.uSunDir.value.fromArray(W.lightDir); C3(ou.uSunCol.value, W.lightCol); C3(ou.uSkyAmb.value, W.skyAmb);
  C3(ou.uWaterCol.value, W.waterCol); C3(ou.uSssCol.value, W.sssCol); ou.uAbsorb.value.fromArray(W.absorb);
  ou.uFogK.value = W.fogK; ou.uFoamThr.value = W.foamThr; ou.uFoamAmt.value = W.foamAmt; ou.uHs.value = bank.hs;
  ou.uRain.value = C.rain; ou.uChop.value = C.chop; ou.uTime.value = simTime;
  ou.uVar.value.fromArray(bank.variance); ou.uGustOff.value.fromArray(weather.gustOff);
  ou.uEnv.value = sky.cubeRT.texture; ou.uEnvLodMax.value = Math.log2(sky.cubeSize);
  ou.uFlashCol.value.setRGB(0.6 * flash, 0.7 * flash, 0.95 * flash);
  ocean.follow(camera);

  // 粒子
  const amb = W.skyAmb, lc = W.lightCol;
  const fc = W.fogCol;
  rain.update(dt, C.rain, wx, wz, C.wind, [fc[0] * 1.7 + flash, fc[1] * 1.7 + flash, fc[2] * 1.7 + flash * 1.2]);
  spray.update(dt, [0.9 * (amb[0] + lc[0] * 0.26) + flash, 0.9 * (amb[1] + lc[1] * 0.26) + flash, 0.9 * (amb[2] + lc[2] * 0.26) + flash]);
  spray.material.uniforms.uPx.value = canvas.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
  lightning.update(dt, flash);
  sound.update(dt, C.wind, C.rain, bank.hs);

  ship.sailU.uSunV.value.fromArray(W.lightDir).transformDirection(camera.matrixWorldInverse);
  C3(ship.sailU.uSunC.value, W.lightCol);
  // 渲染：阴影 + 反射/折射辅助通道 → 主通道 → 后期
  renderer.shadowMap.needsUpdate = true;
  ocean.renderAux(renderer, scene, camera, hidden, bank.height(sb.pos.x, sb.pos.z) * 0.5);
  const pu = post.final.material.uniforms;
  pu.uExposure.value = W.exposure; pu.uSat.value = W.saturation; C3(pu.uTint.value, W.tint); pu.uFlash.value = flash; pu.uTime.value = simTime;
  post.render(scene, camera);

  if (first) { first = false; document.getElementById('loading').classList.add('done'); }
}

let last = performance.now(), lastTick = 0, paused = false;
function tick(now) {
  const real = Math.min((now - last) / 1000, 0.25);
  last = now; lastTick = now;
  if (!paused) frame(real);
  ui.update(real, real);
}
function loop(now) { tick(now); requestAnimationFrame(loop); }
requestAnimationFrame(loop);
// 标签页不可见时 rAF 停摆：仅在测试开启 keepAlive 时由定时器兜底推进
setInterval(() => { if (bench.keepAlive && performance.now() - lastTick > 300) tick(performance.now()); }, 250);

// 无头测试接口
const bench = (window.__bench = {
  ready: true, keepAlive: false, errors, renderer, scene, camera, weather, ship, flotsam, bank, ocean, sky, post, cam, app,
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) frame(dt); },
  pause(v = true) { paused = v; },
  shot(type = 'image/jpeg', q = 0.86) { frame(0); return canvas.toDataURL(type, q); },
  state() {
    const b = ship.body;
    return {
      time: simTime, preset: weather.preset, wind: weather.cur.wind, seaWind: weather.seaWind, hs: bank.hs, waves: bank.counts.slice(),
      ship: { pos: b.pos.toArray().map((v) => +v.toFixed(2)), speed: +ship.speed.toFixed(2), heel: +ship.heel.toFixed(3), sub: +b.sub.toFixed(3), sailSet: +ship.sailSet.toFixed(2) },
      flotsam: flotsam.items.map((i) => +i.body.pos.y.toFixed(2)),
      calls: renderer.info.render.calls, tris: renderer.info.render.triangles, errors: errors.length,
    };
  },
});
