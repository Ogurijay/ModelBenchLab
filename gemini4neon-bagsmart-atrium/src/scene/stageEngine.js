import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createAtelierEnvironment } from './textures.js';
import { AtelierAtrium } from './atrium.js';
import { GpuVoxelBagSystem } from './gpuParticles.js';
import { ProductShowcase } from './productShowcase.js';
import { createCinematicPostPass } from './postFx.js';

/**
 * Master Three.js WebGL2 Stage Engine — Full Bricelab Physics & Spatial Pipeline
 * Orchestrates:
 * - Preloader 3D dot-matrix space -> 1.65s Hold-to-Enter staged blueprint reveal -> Cyan-White Emissive Materialization Wave
 * - GPU Ping-Pong FBO 28,224 3D normal-lit micro-voxels with directional cursor swipe wake, overshoot bulge & force-field aura
 * - Real Planar Reflector pool + LTC RectAreaLights + oblique Clerestory Gobo window shadows
 * - Seamless scanline materialization into solid Blender PBR BAGSMART bags (01 PARTICLE / 02 HYBRID / 03 SOLID 3D)
 * - /atelier reverse dissolve wave + gravity particle collapse onto water pool + interactive cursor-reactive LiDAR tree canopy
 */
export class StageEngine {
  constructor(container, products, callbacks = {}) {
    this.container = container;
    this.products = products;
    this.callbacks = callbacks;

    this.route = 'preloader'; // 'preloader' | 'home' | 'product' | 'atelier'
    this.activeIndex = 0;
    this.renderMode = 'hologram'; // 'hologram' | 'hybrid' | 'solid'
    this.atelierScroll = 0;

    // Pointer & inspection state
    this.pointerNDC = new THREE.Vector2(0, 0);
    this.smoothPointer = new THREE.Vector2(0, 0);
    this.pointerActive = false;
    this.isDragging = false;
    this.dragStart = { x: 0, y: 0 };
    this.inspectRotY = 0;
    this.inspectRotX = 0;
    this.targetInspectRotY = 0;
    this.targetInspectRotX = 0;
    this.holdCharge = 0;

    this.raycaster = new THREE.Raycaster();
    this.interactionPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 2.33);
    this.treePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.65);
    this.rayHit = new THREE.Vector3();
    this.floorHit = new THREE.Vector3();
    this.treeHit = new THREE.Vector3();

    this.anchorWorld = new THREE.Vector3();
    this.anchorProjected = new THREE.Vector3();

    this.clock = new THREE.Clock();
    this.rafId = null;

    this._initRenderer();
    this._initCameraAndLights();
    this._initPostProcessing();
    this._initSubsystems();
    this._bindEvents();
    this._startLoop();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040609);
    this.scene.fog = new THREE.FogExp2(0x05080c, 0.048);
    this.scene.environment = createAtelierEnvironment(this.renderer);
  }

  _initCameraAndLights() {
    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 80);
    this.camera.position.set(0, 0.95, 9.8);
    this.currentLookAt = new THREE.Vector3(0, 0.25, 0);

    // Architectural hemisphere balance (cool sky / warm floor bounce)
    const hemi = new THREE.HemisphereLight(0x98bee0, 0x3b2c20, 0.6);
    this.scene.add(hemi);

    // High-left cool daylight key light
    const keyLight = new THREE.SpotLight(0xaad2f2, 24, 28, Math.PI * 0.32, 0.72, 1.5);
    keyLight.position.set(-6.0, 7.2, 4.4);
    keyLight.target.position.set(0, 0.25, 0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);
    this.scene.add(keyLight.target);

    // Overhead vitrine studio downlight (neutral warm-white core for faithful bag colors)
    const vitrineLight = new THREE.SpotLight(0xfff4e8, 16, 15, Math.PI * 0.36, 0.78, 1.4);
    vitrineLight.position.set(0, 2.45, 0.5);
    vitrineLight.target.position.set(0, 0.0, 0);
    this.scene.add(vitrineLight);
    this.scene.add(vitrineLight.target);

    // Warm amber column base accents
    const warmL = new THREE.PointLight(0xe5974e, 14, 13, 1.8);
    warmL.position.set(-5.2, -1.5, -2.5);
    this.scene.add(warmL);

    const warmR = new THREE.PointLight(0xdc8e48, 12, 13, 1.8);
    warmR.position.set(5.1, -1.5, -2.2);
    this.scene.add(warmR);

    // Neutral warm-white studio key sculpt light so Mocha/Oat/Ivory fabrics render naturally
    const rimLight = new THREE.DirectionalLight(0xfff0df, 1.12);
    rimLight.position.set(3.8, 2.2, 5.8);
    this.scene.add(rimLight);

    // Subtle BAGSMART teal backlight rim
    const tealRim = new THREE.PointLight(0x00d2b4, 5.8, 11, 1.7);
    tealRim.position.set(2.4, 1.1, -3.2);
    this.scene.add(tealRim);
  }

  _initPostProcessing() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.32, // lets Emissive Materialization Wave & incandescent velocity shards bloom dramatically
      0.52,
      0.92  // keeps matte light bag fabrics crisp and un-blown
    );
    this.composer.addPass(this.bloomPass);

    this.cinematicPass = createCinematicPostPass();
    this.composer.addPass(this.cinematicPass);
    this.composer.addPass(new OutputPass());
  }

  _initSubsystems() {
    this.atrium = new AtelierAtrium(this.scene);
    this.particles = new GpuVoxelBagSystem(this.renderer, this.scene, this.products);
    this.showcase = new ProductShowcase(this.scene, this.products);
  }

  async preloadAll(onProgress) {
    let pPoints = 0;
    let pModels = 0;
    const emit = () => {
      if (onProgress) onProgress(Math.min(1, pPoints * 0.55 + pModels * 0.45));
    };

    await Promise.all([
      this.particles.loadPointClouds((v) => {
        pPoints = v;
        emit();
      }),
      this.showcase.loadModels((v) => {
        pModels = v;
        emit();
      }),
      this.atrium.loadTreeAssets(),
    ]);
    if (onProgress) onProgress(1);
  }

  setRoute(route) {
    this.route = route;
    if (route === 'preloader') {
      this.atrium.setPhase('preloader');
      this.particles.setRevealed(false);
      this.particles.setCollapsed(true);
      this.showcase.setVisibleOpacity(0.0);
    } else if (route === 'atelier') {
      // Exact Bricelab /about transition:
      // 1) Central particles release spring & gravity-collapse into a pool mist disc
      // 2) Reverse spherical dissolve wave strips concrete back into CAD wireframes -> dot-matrix + LiDAR tree
      this.atrium.setPhase('atelier');
      this.particles.setRevealed(true);
      this.particles.setCollapsed(true);
      this.showcase.setVisibleOpacity(0.0);
      this.showcase.globalOpacity = 0.0;
      this.showcase.group.visible = false;
    } else {
      // 'home' or 'product'
      this.atrium.setPhase('atrium');
      this.particles.setRevealed(true);
      this.particles.setCollapsed(false);
      this.showcase.setVisibleOpacity(1.0);
    }
  }

  setActiveProduct(index, colorway) {
    this.activeIndex = index;
    this.particles.morphTo(index, colorway);
    this.showcase.setActiveProduct(index, colorway);
    this.targetInspectRotY *= 0.25;
    this.targetInspectRotX = 0;
  }

  setColorway(index, colorway) {
    const prod = this.products[index];
    if (!prod) return;
    this.showcase.applyColorway(prod.id, colorway);
    if (index === this.activeIndex) {
      this.particles.setColorway(colorway);
    }
  }

  setRenderMode(mode) {
    this.renderMode = mode;
    const target = mode === 'solid' ? 1.0 : mode === 'hybrid' ? 0.54 : 0.0;
    this.particles.setMaterializeTarget(target);
    this.showcase.setMaterializeTarget(target);
  }

  setHoldCharge(val) {
    this.holdCharge = val;
    this.atrium.setHoldCharge(val);
    this.particles.setHoldCharge(val);
  }

  setAtelierScroll(norm) {
    this.atelierScroll = Math.max(0, Math.min(1, norm));
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
    });

    window.addEventListener('pointermove', (e) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -(e.clientY / window.innerHeight) * 2 + 1;
      this.pointerNDC.set(nx, ny);
      this.pointerActive = true;

      if (this.callbacks.onPointerCoords) {
        this.callbacks.onPointerCoords(nx, ny);
      }

      // Only allow 360° solid bag drag inspection in solid/hybrid modes;
      // in hologram mode, mouse drags sweep through particles with pure Bricelab physics (no OrbitControls)
      if (this.isDragging && this.route === 'home' && this.renderMode !== 'hologram') {
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        this.dragStart.x = e.clientX;
        this.dragStart.y = e.clientY;
        this.targetInspectRotY += dx * 0.0085;
        this.targetInspectRotX = Math.max(-0.55, Math.min(0.55, this.targetInspectRotX + dy * 0.006));
      }
    });

    window.addEventListener('pointerleave', () => {
      this.pointerActive = false;
      this.isDragging = false;
    });

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      if (this.route !== 'home') return;
      if (this.renderMode !== 'hologram') {
        this.isDragging = true;
        this.dragStart.x = e.clientX;
        this.dragStart.y = e.clientY;
      }
    });

    window.addEventListener('pointerup', () => {
      this.isDragging = false;
    });
  }

  _updateCamera(time, dt) {
    this.smoothPointer.lerp(this.pointerNDC, Math.min(1, dt * 4.0));

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (this.route === 'preloader') {
      // Preloader 3D dot-matrix camera with damped pitch/yaw parallax & hold-charge forward pull
      const push = this.holdCharge * 2.55;
      desiredPos.set(
        this.smoothPointer.x * 0.65,
        0.92 - this.holdCharge * 0.36 + this.smoothPointer.y * 0.38,
        9.6 - push
      );
      desiredLook.set(
        this.smoothPointer.x * 0.25,
        0.25 + this.smoothPointer.y * 0.18,
        0
      );
    } else if (this.route === 'atelier') {
      // Shift left to hero the LiDAR juniper tree; scrolling pushes camera forward & orbits smoothly up through the canopy
      const s = this.atelierScroll;
      const orbitAngle = s * 0.32;
      desiredPos.set(
        -0.85 - Math.sin(orbitAngle) * 1.45 + this.smoothPointer.x * 0.36,
        -0.05 + s * 1.65 + this.smoothPointer.y * 0.24,
        7.6 - s * 2.15
      );
      desiredLook.set(
        -3.2 + s * 0.35,
        0.55 + s * 2.35,
        -0.85
      );
    } else if (this.route === 'product') {
      desiredPos.set(-0.6 + this.smoothPointer.x * 0.22, 0.6, 5.4);
      desiredLook.set(0.35, 0.38, 0);
    } else {
      // Home Atrium: restrained ~2.5-3° smooth damped parallax preserving architectural framing
      const isNarrow = window.innerWidth < 768;
      const baseZ = isNarrow ? 7.6 : 6.95;
      desiredPos.set(
        this.smoothPointer.x * 0.44,
        0.52 + this.smoothPointer.y * 0.26,
        baseZ
      );
      desiredLook.set(
        this.smoothPointer.x * 0.1,
        0.38 + this.smoothPointer.y * 0.06,
        0
      );
    }

    const lerpAmt = Math.min(1, dt * 3.4);
    this.camera.position.lerp(desiredPos, lerpAmt);
    this.currentLookAt.lerp(desiredLook, lerpAmt);
    this.camera.lookAt(this.currentLookAt);
  }

  _updateInteraction(time, dt) {
    if (!this.isDragging) {
      if (this.renderMode === 'hologram') {
        this.targetInspectRotY *= Math.pow(0.18, dt);
        this.targetInspectRotX *= Math.pow(0.18, dt);
      } else {
        this.targetInspectRotX *= Math.pow(0.4, dt);
      }
    }

    this.inspectRotY += (this.targetInspectRotY - this.inspectRotY) * Math.min(1, dt * 6.5);
    this.inspectRotX += (this.targetInspectRotX - this.inspectRotX) * Math.min(1, dt * 6.5);

    const idleYaw = this.renderMode === 'solid' && this.isDragging ? 0 : Math.sin(time * 0.4) * 0.22;
    const rotY = idleYaw + this.inspectRotY + this.smoothPointer.x * 0.1;
    const rotX = this.inspectRotX - this.smoothPointer.y * 0.06;
    const bobY = Math.sin(time * 1.15) * 0.075;

    // 1. Raycast pointer into 3D space depending on active route
    if (this.pointerActive) {
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);

      if (this.route === 'home') {
        this.interactionPlane.setFromNormalAndCoplanarPoint(
          new THREE.Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion),
          new THREE.Vector3(0, 0.36 + bobY, 0)
        );
        const hit = this.raycaster.ray.intersectPlane(this.interactionPlane, this.rayHit);
        this.particles.setPointerWorld(hit, !!hit, dt, this.camera.quaternion);
      } else {
        this.particles.setPointerWorld(null, false, dt, this.camera.quaternion);
      }

      if (this.route === 'preloader') {
        const fHit = this.raycaster.ray.intersectPlane(this.floorPlane, this.floorHit);
        this.atrium.setPointerWorld(fHit, !!fHit);
      } else if (this.route === 'atelier') {
        const tHit = this.raycaster.ray.intersectPlane(this.treePlane, this.treeHit);
        this.atrium.setPointerWorld(tHit, !!tHit);
      } else {
        this.atrium.setPointerWorld(null, false);
      }
    } else {
      this.particles.setPointerWorld(null, false, dt, this.camera.quaternion);
      this.atrium.setPointerWorld(null, false);
    }

    this.particles.update(time, dt, rotX, rotY, bobY);
    this.showcase.update(time, dt, rotX, rotY, bobY);

    // 2. Project 3D anchor point on active bag surface -> 2D screen coordinates for the 45° HUD leader line
    if (this.route === 'home' && this.callbacks.onAnchorProject) {
      const prod = this.products[this.activeIndex];
      const [ax, ay, az] = prod.anchorOffset || [0.28, 0.18, 0.36];
      this.anchorWorld.set(ax, ay, az);
      this.anchorWorld.applyEuler(new THREE.Euler(rotX, rotY, 0));
      this.anchorWorld.y += 0.36 + bobY;

      this.anchorProjected.copy(this.anchorWorld).project(this.camera);
      const sx = (this.anchorProjected.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-this.anchorProjected.y * 0.5 + 0.5) * window.innerHeight;
      this.callbacks.onAnchorProject(sx, sy);
    }
  }

  _startLoop() {
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(this.clock.getDelta(), 0.04);
      const time = this.clock.elapsedTime;

      this._updateCamera(time, dt);
      this.atrium.update(time, dt);
      this._updateInteraction(time, dt);

      if (this.cinematicPass) {
        this.cinematicPass.uniforms.uTime.value = time;
        this.cinematicPass.uniforms.uWaveFlash.value = this.atrium.getWaveFlash();
      }

      this.composer.render();
    };
    tick();
  }
}
