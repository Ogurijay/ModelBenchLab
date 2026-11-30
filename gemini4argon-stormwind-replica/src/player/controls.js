import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DISTRICTS, ELEV } from '../world/coords.js';

const EYE_HEIGHT = 1.72;

// Closed Catmull-Rom spline waypoints for the Cinematic Gryphon Auto-Tour
const TOUR_WAYPOINTS = [
  { pos: [0, 14, 192], look: [0, 6, 132], label: '巡游航段 1/9 · 英雄谷远征军八英雄巨像与连拱石桥' },
  { pos: [0, 16, 122], look: [0, 8, 72], label: '巡游航段 2/9 · 穿过暴风城双塔正门与高悬铁闸' },
  { pos: [18, 15, 76], look: [0, 4, 62], label: '巡游航段 3/9 · 贸易区中央雄狮喷泉与繁华街市' },
  { pos: [-56, 22, 82], look: [-94, 10, 65], label: '巡游航段 4/9 · 法师区紫罗兰尖顶与巫师圣所浮空环' },
  { pos: [-142, 26, -42], look: [-188, 6, -68], label: '巡游航段 5/9 · 雄狮安息地与暴风城港口联盟三桅战舰' },
  { pos: [-24, 24, -18], look: [-24, 14, -76], label: '巡游航段 6/9 · 大教堂广场与62米圣光大教堂哥特尖塔' },
  { pos: [66, 30, -108], look: [96, 16, -164], label: '巡游航段 7/9 · 皇家大台阶与暴风要塞王座厅' },
  { pos: [82, 22, -12], look: [102, 6, -45], label: '巡游航段 8/9 · 矮人区赤铜工坊、大熔炉与矿道地铁' },
  { pos: [84, 20, 88], look: [98, 4, 58], label: '巡游航段 9/9 · 旧城区猪与哨子酒馆与环城运河石桥' },
];

export class PlayerController {
  constructor(camera, domElement, collisionWorld) {
    this.camera = camera;
    this.domElement = domElement;
    this.collision = collisionWorld;

    this.mode = 'walk'; // 'walk' | 'fly' | 'overview' | 'tour'
    this.state = {
      x: 0,
      y: 0.6,
      z: 162, // Start on the Valley of Heroes Grand Bridge facing the Hero Statues & Main Gate!
      vy: 0,
      yaw: 0, // 0 faces -Z (North, straight into Stormwind Gate!)
      pitch: 0.06,
      onGround: true,
      inWater: false,
    };

    this.keys = new Set();
    this.isPointerLocked = false;
    this.isDraggingLook = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.bobTime = 0;

    // OrbitControls for panoramic overview mode
    this.orbit = new OrbitControls(camera, domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.06;
    this.orbit.maxPolarAngle = Math.PI * 0.48;
    this.orbit.minDistance = 8;
    this.orbit.maxDistance = 360;
    this.orbit.enabled = false;

    // Tour spline curves
    this.tourPosCurve = new THREE.CatmullRomCurve3(
      TOUR_WAYPOINTS.map((w) => new THREE.Vector3(...w.pos)),
      true
    );
    this.tourLookCurve = new THREE.CatmullRomCurve3(
      TOUR_WAYPOINTS.map((w) => new THREE.Vector3(...w.look)),
      true
    );
    this.tourProgress = 0;
    this.tourDuration = 72.0; // seconds per full loop

    this._bindEvents();
    this.syncCamera();
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      this.keys.add(e.code);
      if (e.code === 'Space' && this.mode === 'walk' && this.state.onGround) {
        this.state.vy = 8.4;
        this.state.onGround = false;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    document.addEventListener('pointerlockchange', () => {
      this.isPointerLocked = document.pointerLockElement === this.domElement;
    });

    this.domElement.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (this.mode === 'walk' || this.mode === 'fly') {
        this.isDraggingLook = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });

    this.domElement.addEventListener('dblclick', () => {
      if ((this.mode === 'walk' || this.mode === 'fly') && this.domElement.requestPointerLock) {
        try {
          this.domElement.requestPointerLock();
        } catch {
          // Ignore pointer lock rejection in headless browsers
        }
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDraggingLook = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.mode !== 'walk' && this.mode !== 'fly') return;
      let dx = 0;
      let dy = 0;
      if (this.isPointerLocked) {
        dx = e.movementX || 0;
        dy = e.movementY || 0;
      } else if (this.isDraggingLook) {
        dx = e.clientX - this.lastMouseX;
        dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else {
        return;
      }

      const sensitivity = 0.0024;
      this.state.yaw -= dx * sensitivity;
      this.state.pitch = Math.max(
        -Math.PI * 0.44,
        Math.min(Math.PI * 0.44, this.state.pitch - dy * sensitivity)
      );
    });
  }

  setMode(newMode) {
    if (this.mode === newMode) return;
    const prevMode = this.mode;
    this.mode = newMode;

    if (newMode === 'overview') {
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch {}
      }
      this.orbit.enabled = true;
      if (prevMode === 'walk' || prevMode === 'fly') {
        this.orbit.target.set(this.state.x, this.state.y + 4, this.state.z - 12);
        this.camera.position.set(this.state.x + 36, this.state.y + 44, this.state.z + 48);
        this.orbit.update();
      }
    } else {
      this.orbit.enabled = false;
      if (newMode === 'fly') {
        this.state.y = Math.max(this.state.y + 2.5, 6.0);
        this.state.vy = 0;
      } else if (newMode === 'walk') {
        const floorY = this.collision.getSupportHeight(this.state.x, this.state.z, this.state.y, 2.0);
        this.state.y = floorY;
        this.state.vy = 0;
        this.state.onGround = true;
      }
      this.syncCamera();
    }
  }

  teleport(x, y, z, yaw = this.state.yaw, pitch = 0.04) {
    this.state.x = x;
    this.state.z = z;
    const floorY = this.collision.getSupportHeight(x, z, y + 0.5, 1.2);
    this.state.y = Math.max(y, floorY);
    this.state.vy = 0;
    this.state.yaw = yaw;
    this.state.pitch = pitch;
    this.state.onGround = true;

    if (this.mode === 'overview') {
      this.orbit.target.set(x, this.state.y + 4, z);
      this.camera.position.set(x + 32, this.state.y + 38, z + 42);
      this.orbit.update();
    } else {
      this.syncCamera();
    }
  }

  teleportToDistrict(districtId) {
    const d = DISTRICTS.find((item) => item.id === districtId) || DISTRICTS[0];
    if (this.mode === 'overview' && d.overview) {
      this.orbit.target.set(...d.overview.target);
      this.camera.position.set(...d.overview.pos);
      this.orbit.update();
      this.state.x = d.spawn.x;
      this.state.y = d.spawn.y;
      this.state.z = d.spawn.z;
    } else {
      this.setMode('walk');
      this.teleport(d.spawn.x, d.spawn.y, d.spawn.z, d.spawn.yaw, d.spawn.pitch);
    }
  }

  getTourLabel() {
    if (this.mode !== 'tour') return '';
    const idx = Math.floor(this.tourProgress * TOUR_WAYPOINTS.length) % TOUR_WAYPOINTS.length;
    return TOUR_WAYPOINTS[idx].label;
  }

  update(dt) {
    const clampedDt = Math.min(dt, 0.08);

    if (this.mode === 'overview') {
      this.orbit.update();
      // Keep orbit camera above local ground/water
      const minCamY = Math.max(ELEV.WATER + 1.5, 2.0);
      if (this.camera.position.y < minCamY) {
        this.camera.position.y = minCamY;
      }
      return;
    }

    if (this.mode === 'tour') {
      this.tourProgress = (this.tourProgress + clampedDt / this.tourDuration) % 1.0;
      const pos = this.tourPosCurve.getPointAt(this.tourProgress);
      const look = this.tourLookCurve.getPointAt(this.tourProgress);
      this.camera.position.copy(pos);
      this.camera.lookAt(look);
      this.state.x = pos.x;
      this.state.y = pos.y;
      this.state.z = pos.z;
      return;
    }

    // Forward & Right vectors in XZ plane for yaw (yaw=0 points toward -Z North)
    const forwardX = -Math.sin(this.state.yaw);
    const forwardZ = -Math.cos(this.state.yaw);
    const rightX = Math.cos(this.state.yaw);
    const rightZ = -Math.sin(this.state.yaw);

    let moveForward = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    const isSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    if (this.mode === 'fly') {
      const flySpeed = isSprint ? 26.0 : 14.0;
      const cosPitch = Math.cos(this.state.pitch);
      const sinPitch = Math.sin(this.state.pitch);
      const dirX = forwardX * cosPitch * moveForward + rightX * moveRight;
      const dirZ = forwardZ * cosPitch * moveForward + rightZ * moveRight;
      let dirY = sinPitch * moveForward;
      if (this.keys.has('Space')) dirY += 0.85;
      if (this.keys.has('KeyC') || this.keys.has('ControlLeft')) dirY -= 0.85;

      this.state.x += dirX * flySpeed * clampedDt;
      this.state.y = Math.max(ELEV.WATER + 0.6, this.state.y + dirY * flySpeed * clampedDt);
      this.state.z += dirZ * flySpeed * clampedDt;
      this.syncCamera();
      return;
    }

    // Walk mode
    const len = Math.hypot(moveForward, moveRight);
    const speed = isSprint ? 10.6 : 6.4;
    let vx = 0;
    let vz = 0;
    if (len > 1e-4) {
      vx = ((forwardX * moveForward + rightX * moveRight) / len) * speed;
      vz = ((forwardZ * moveForward + rightZ * moveRight) / len) * speed;
      if (this.state.onGround) {
        this.bobTime += clampedDt * (isSprint ? 13.0 : 9.0);
      }
    }

    this.collision.movePlayer(
      this.state,
      vx * clampedDt,
      vz * clampedDt,
      clampedDt
    );

    this.syncCamera();
  }

  syncCamera() {
    if (this.mode === 'overview' || this.mode === 'tour') return;
    const bobOffset =
      this.mode === 'walk' && this.state.onGround
        ? Math.sin(this.bobTime) * 0.035
        : 0;
    this.camera.position.set(
      this.state.x,
      this.state.y + EYE_HEIGHT + bobOffset,
      this.state.z
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.state.yaw;
    this.camera.rotation.x = this.state.pitch;
    this.camera.rotation.z = 0;
  }
}
