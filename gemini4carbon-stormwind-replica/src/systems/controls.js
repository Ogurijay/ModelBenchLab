import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PLAYER_EYE_HEIGHT } from '../core/physics.js';

// 暴风城四合一相机与运动控制系统：
// 1. walk: 第一人称漫游（PointerLock 鼠标锁定 + 未锁定时按住左键拖拽转向双兼容！重力/跳跃/自动上台阶/运河游泳）
// 2. fly : 狮鹫自由飞行（全向无碰撞翱翔 + 金翼皇家狮鹫坐骑第一人称前视头羽，亦可按 G 隐藏坐骑纯航拍）
// 3. orbit: 全景俯瞰视角（OrbitControls 环绕缩放平移，配合 R 键一键掀顶剖视全城室内）
// 4. tour : 史诗航拍自动巡游（沿闭合样条曲线穿梭英雄谷、贸易区、大教堂、暴风要塞、大熔炉、巫师圣所与港口战舰）

const TOUR_WAYPOINTS = [
  { pos: [0, 14, 212], look: [0, 8, 145] },
  { pos: [0, 11, 152], look: [0, 6, 95] },
  { pos: [22, 16, 96], look: [-8, 3, 88] },
  { pos: [14, 22, 30], look: [0, 16, -38] },
  { pos: [-26, 26, -6], look: [0, 14, -42] },
  { pos: [88, 26, -38], look: [188, 18, -38] },
  { pos: [152, 22, -26], look: [196, 14, -38] },
  { pos: [108, 22, -108], look: [95, 6, -135] },
  { pos: [-72, 28, 66], look: [-96, 16, 88] },
  { pos: [-175, 24, -22], look: [-244, -2, -62] },
  { pos: [-185, 22, 72], look: [-168, 5, 71] },
];

export function createControlSystem(camera, domElement, scene) {
  const orbit = new OrbitControls(camera, domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.07;
  orbit.maxPolarAngle = Math.PI * 0.49;
  orbit.minDistance = 12;
  orbit.maxDistance = 380;
  orbit.enabled = false;

  // 巡游闭合样条曲线
  const posCurve = new THREE.CatmullRomCurve3(
    TOUR_WAYPOINTS.map((w) => new THREE.Vector3(...w.pos)),
    true,
  );
  const lookCurve = new THREE.CatmullRomCurve3(
    TOUR_WAYPOINTS.map((w) => new THREE.Vector3(...w.look)),
    true,
  );

  // 皇家狮鹫第一人称骑乘前视模型（飞行模式可见）
  const gryphonMount = new THREE.Group();
  const gGoldMat = new THREE.MeshStandardMaterial({ color: 0xdca43a, roughness: 0.6 });
  const gWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e4, roughness: 0.65 });
  const gArmorMat = new THREE.MeshStandardMaterial({ color: 0x1d4ea3, roughness: 0.4, metalness: 0.5 });

  const headMesh = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 6), gWhiteMat);
  headMesh.rotation.x = -Math.PI * 0.42;
  headMesh.position.set(0, -0.52, -1.08);
  const crestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.45), gArmorMat);
  crestMesh.position.set(0, -0.42, -0.92);
  const wingL = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.07, 0.68), gGoldMat);
  const wingR = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.07, 0.68), gGoldMat);
  wingL.position.set(-1.15, -0.48, -0.68);
  wingR.position.set(1.15, -0.48, -0.68);
  gryphonMount.add(headMesh, crestMesh, wingL, wingR);
  gryphonMount.visible = false;
  camera.add(gryphonMount);
  scene.add(camera);

  const state = {
    mode: 'walk', // 'walk' | 'fly' | 'orbit' | 'tour'
    x: 0,
    y: 0.26,
    z: 186,
    vy: 0,
    yaw: 0, // 0 朝向 -Z（正北望向暴风城正门！）
    pitch: 0.05,
    grounded: true,
    inWater: false,
    walkBobPhase: 0,
    tourProgress: 0,
    pointerLocked: false,
    showMount: false,
  };

  const keys = new Set();
  let jumpQueued = false;
  let draggingLook = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  const onKeyDown = (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    keys.add(e.code);
    if (e.code === 'Space') {
      jumpQueued = true;
    } else if (e.code === 'KeyG') {
      state.showMount = !state.showMount;
    }
  };
  const onKeyUp = (e) => {
    keys.delete(e.code);
  };

  const onMouseDown = (e) => {
    if (state.mode !== 'walk' && state.mode !== 'fly') return;
    if (e.button === 0 && !document.pointerLockElement) {
      draggingLook = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
  };

  const onMouseUp = () => {
    draggingLook = false;
  };

  const onMouseMove = (e) => {
    if (state.mode !== 'walk' && state.mode !== 'fly') return;
    if (document.pointerLockElement === domElement) {
      state.yaw -= e.movementX * 0.0022;
      state.pitch = Math.max(-1.42, Math.min(1.42, state.pitch - e.movementY * 0.0022));
    } else if (draggingLook) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      state.yaw -= dx * 0.0032;
      state.pitch = Math.max(-1.42, Math.min(1.42, state.pitch - dy * 0.0032));
    }
  };

  const onPointerLockChange = () => {
    state.pointerLocked = document.pointerLockElement === domElement;
  };

  const onDblClick = () => {
    if ((state.mode === 'walk' || state.mode === 'fly') && document.pointerLockElement !== domElement) {
      domElement.requestPointerLock?.();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  domElement.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  domElement.addEventListener('dblclick', onDblClick);

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const tourPos = new THREE.Vector3();
  const tourLook = new THREE.Vector3();

  function setMode(newMode) {
    if (state.mode === newMode) return;
    const prev = state.mode;
    state.mode = newMode;

    if (newMode === 'orbit') {
      if (document.pointerLockElement === domElement) document.exitPointerLock?.();
      gryphonMount.visible = false;
      orbit.enabled = true;
      orbit.target.set(state.x * 0.6, 4.0, state.z * 0.6);
      camera.position.set(state.x * 0.6 + 68, 92, state.z * 0.6 + 96);
      orbit.update();
    } else if (newMode === 'tour') {
      if (document.pointerLockElement === domElement) document.exitPointerLock?.();
      orbit.enabled = false;
      gryphonMount.visible = false;
    } else if (newMode === 'fly') {
      orbit.enabled = false;
      if (prev === 'walk') state.y = Math.max(state.y + 8.0, 14.0);
      gryphonMount.visible = state.showMount;
    } else {
      // walk
      orbit.enabled = false;
      gryphonMount.visible = false;
      state.vy = 0;
    }
  }

  function teleportTo(wp) {
    state.x = wp.x;
    state.y = wp.y;
    state.z = wp.z;
    state.vy = 0;
    state.grounded = true;
    if (typeof wp.yaw === 'number') state.yaw = wp.yaw;
    if (typeof wp.pitch === 'number') state.pitch = wp.pitch;
    if (state.mode === 'orbit') {
      orbit.target.set(wp.x, wp.y + 2, wp.z);
      camera.position.set(wp.x + 48, wp.y + 62, wp.z + 64);
      orbit.update();
    } else if (state.mode === 'tour') {
      setMode('walk');
    }
  }

  return {
    state,
    orbit,
    setMode,
    teleportTo,
    requestLock() {
      if (state.mode === 'walk' || state.mode === 'fly') {
        domElement.requestPointerLock?.();
      }
    },

    update(dt, elapsedTime, physics, onFootstep) {
      const forwardInput = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const strafeInput = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');

      if (state.mode === 'walk') {
        const speed = sprinting ? 11.8 : 6.8;
        const sinY = Math.sin(state.yaw);
        const cosY = Math.cos(state.yaw);

        let dirX = -sinY * forwardInput + cosY * strafeInput;
        let dirZ = -cosY * forwardInput - sinY * strafeInput;
        const len = Math.hypot(dirX, dirZ);
        if (len > 1e-4) {
          dirX = (dirX / len) * speed;
          dirZ = (dirZ / len) * speed;
        }

        const prevBob = Math.sin(state.walkBobPhase);
        physics.stepPlayer(state, dirX, dirZ, jumpQueued, dt);
        jumpQueued = false;

        let bobOffset = 0;
        if (len > 0.1 && state.grounded && !state.inWater) {
          state.walkBobPhase += dt * (sprinting ? 14.0 : 9.5);
          const curBob = Math.sin(state.walkBobPhase);
          bobOffset = curBob * 0.042;
          if (prevBob < 0 && curBob >= 0 && onFootstep) onFootstep();
        }

        camera.position.set(state.x, state.y + PLAYER_EYE_HEIGHT + bobOffset, state.z);
        euler.set(state.pitch, state.yaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(euler);
      } else if (state.mode === 'fly') {
        jumpQueued = false;
        const flySpeed = sprinting ? 34.0 : 18.0;
        const upInput = (keys.has('Space') || keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') || keys.has('KeyC') ? 1 : 0);

        euler.set(state.pitch, state.yaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(euler);

        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        state.x += (fwd.x * forwardInput + right.x * strafeInput) * flySpeed * dt;
        state.y += (fwd.y * forwardInput + upInput) * flySpeed * dt;
        state.z += (fwd.z * forwardInput + right.z * strafeInput) * flySpeed * dt;
        state.x = Math.max(-310, Math.min(250, state.x));
        state.z = Math.max(-220, Math.min(265, state.z));
        state.y = Math.max(-2.5, Math.min(145, state.y));

        camera.position.set(state.x, state.y, state.z);

        // 狮鹫双翼动态扇动
        gryphonMount.visible = state.showMount;
        const flap = Math.sin(elapsedTime * (sprinting ? 8.5 : 5.4)) * 0.34;
        wingL.rotation.z = flap;
        wingR.rotation.z = -flap;
      } else if (state.mode === 'orbit') {
        jumpQueued = false;
        orbit.update();
        state.x = orbit.target.x;
        state.y = Math.max(0, orbit.target.y);
        state.z = orbit.target.z;
      } else if (state.mode === 'tour') {
        jumpQueued = false;
        state.tourProgress = (state.tourProgress + dt * 0.022) % 1.0;
        posCurve.getPointAt(state.tourProgress, tourPos);
        lookCurve.getPointAt(state.tourProgress, tourLook);
        camera.position.copy(tourPos);
        camera.lookAt(tourLook);
        state.x = tourPos.x;
        state.y = tourPos.y;
        state.z = tourPos.z;
      }
    },

    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      domElement.removeEventListener('dblclick', onDblClick);
      orbit.dispose();
      gGoldMat.dispose();
      gWhiteMat.dispose();
      gArmorMat.dispose();
    },
  };
}
