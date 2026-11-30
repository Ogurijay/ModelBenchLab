import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {
  createConcreteTextures,
  createLedMatrixTexture,
  createMistTexture,
  createWindowGoboTexture,
} from './textures.js';

/**
 * BAGSMART Obsidian Atelier — Full Bricelab Spatial Rendering Pipeline
 *
 * Implements the exact 4-phase spatial architecture pipeline:
 *  1. Preloader Dot-Matrix Space: shader dot-matrix floor + major architectural bay grid lines +
 *     dark wireframe ceiling + cold/warm ground spotlight bloom + drifting low-freq fog.
 *  2. Hold-to-Enter Staged Blueprint Reveal:
 *     - 0..45% charge: overhead canopy & pool plinth crisp ice-blue wireframes + 5 vertical water threads
 *     - 45..95% charge: radial expansion of stepped terraces, columns, beams + 18,000-pt juniper point cloud
 *     - Entry release: spherical Emissive Materialization Wave sweeps outward (cyan-white HDR flash across floor
 *       bay lines, tree canopy, and concrete architecture) crystallizing solid PBR surfaces.
 *  3. Photoreal Atrium Pipeline:
 *     - Real LTC RectAreaLights (RectAreaLightUniformsLib) for glossy grazing reflections on wet floor & columns
 *     - Oblique clerestory window Gobo SpotLight casting sharp architectural mullion bars onto concrete walls
 *     - Real Planar Reflector inside the central black mirror pool reflecting the floating bag, LED matrix & columns
 *     - 5 vertical pulsing water/light threads (4 corners + center) dropping into concentric ripples & mist
 *  4. /atelier Reverse Dissolve Wave:
 *     - Spherical ice-blue dissolve wave strips PBR surfaces back into CAD wireframes -> wireframes fade ->
 *       dot-matrix floor/ceiling + interactive 18,000-pt LiDAR juniper tree (responds to cursor hover with glow & scatter).
 */
export class AtelierAtrium {
  constructor(scene) {
    this.scene = scene;
    RectAreaLightUniformsLib.init();

    this.root = new THREE.Group();
    this.solidGroup = new THREE.Group();
    this.coreWireGroup = new THREE.Group(); // Canopy + pool (reveals 0..45% hold)
    this.outerWireGroup = new THREE.Group(); // Columns + beams + terraces (reveals 45..95% hold)
    this.gridGroup = new THREE.Group(); // Preloader & /atelier dot-matrix floor + ceiling
    this.treePointsGroup = new THREE.Group(); // 18,000-pt juniper point cloud (visible in charge & /atelier)

    this.root.add(this.solidGroup);
    this.root.add(this.coreWireGroup);
    this.root.add(this.outerWireGroup);
    this.root.add(this.gridGroup);
    this.root.add(this.treePointsGroup);
    this.scene.add(this.root);

    // Unified spatial materialization uniforms injected into EVERY solid PBR surface
    this.spatialUniforms = {
      uRevealRadius: { value: -2.0 }, // <0 = hidden, 0..24 = spherical wave sweep
      uWaveWidth: { value: 1.85 },
      uWaveGlow: { value: 1.0 },
      uTime: { value: 0.0 },
    };

    // State targets driven by StageEngine
    this.phase = 'preloader'; // 'preloader' | 'atrium' | 'atelier'
    this.holdCharge = 0.0;
    this.revealRadius = -2.0;
    this.targetRevealRadius = -2.0;
    this.waveFlash = 0.0;

    this.coreWireOpacity = 0.0;
    this.outerWireOpacity = 0.0;
    this.gridOpacity = 1.0;
    this.treePointOpacity = 0.0;

    this.mistSprites = [];
    this.architecturalBoxes = [];
    this.treeSolid = null;
    this.poolReflector = null;
    this.goboLight = null;

    this._buildDotMatrixSpace();
    this._buildArchitecture();
    this._buildReflectingPool();
    this._buildVitrineCeiling();
    this._buildLtcAndGoboLights();
    this._buildVolumetricBeams();
    this._buildAtmosphere();
    this._buildBlueprintWireframes();
    this._buildFallbackTree();
  }

  /**
   * Injects the spherical Emissive Materialization / Dissolve Wave shader into any PBR material
   */
  _injectSpatialWave(material) {
    if (!material || material.userData.spatialWaveInjected) return material;
    material.userData.spatialWaveInjected = true;
    const uRef = this.spatialUniforms;

    material.onBeforeCompile = (shader) => {
      shader.uniforms.uRevealRadius = uRef.uRevealRadius;
      shader.uniforms.uWaveWidth = uRef.uWaveWidth;
      shader.uniforms.uWaveGlow = uRef.uWaveGlow;
      shader.uniforms.uSpatialTime = uRef.uTime;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vSpatialWorldPos;
          `
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vSpatialWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uRevealRadius;
          uniform float uWaveWidth;
          uniform float uWaveGlow;
          uniform float uSpatialTime;
          varying vec3 vSpatialWorldPos;
          `
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          // Spherical distance from atrium vitrine center with subtle organic turbulence
          vec3 sp = vSpatialWorldPos - vec3(0.0, 0.2, 0.0);
          float noiseWarp = sin(sp.x * 1.4 + uSpatialTime * 1.2) * cos(sp.z * 1.3 - uSpatialTime) * 0.42
                          + sin(sp.y * 2.2) * 0.25;
          float dWave = length(sp * vec3(1.0, 0.82, 0.92)) + noiseWarp;

          if (dWave > uRevealRadius) {
            discard;
          }

          // Bright cyan-white HDR Emissive Materialization Wavefront (exact Bricelab entry/exit look!)
          float edgeDist = uRevealRadius - dWave;
          float frontBand = exp(-pow(edgeDist / max(uWaveWidth, 0.25), 2.0));
          float activeWave = smoothstep(0.0, 0.8, uRevealRadius) * smoothstep(23.5, 19.5, uRevealRadius);
          vec3 waveCol = mix(vec3(0.45, 0.86, 1.0), vec3(0.88, 0.98, 1.0), frontBand);
          gl_FragColor.rgb += waveCol * frontBand * activeWave * uWaveGlow * 2.4;
          #include <dithering_fragment>
          `
        );
    };
    material.needsUpdate = true;
    return material;
  }

  _buildDotMatrixSpace() {
    // 1. Preloader & /atelier Dot-Matrix Ground + Major Architectural Bay Grid Lines + Laser Entry Flash
    this.gridFloorUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uCharge: { value: 0.0 },
      uBayLaser: { value: 0.0 }, // Explodes bright cyan-white along floor lines on materialization!
      uPointerWorld: { value: new THREE.Vector3(0, -2.33, 0) },
    };

    const floorGridMat = new THREE.ShaderMaterial({
      uniforms: this.gridFloorUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vWp;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform float uCharge;
        uniform float uBayLaser;
        uniform vec3 uPointerWorld;
        varying vec3 vWp;

        void main() {
          vec2 p = vWp.xz;
          float distC = length(p);
          float fade = smoothstep(22.0, 3.5, distC);

          // Fine square dot-matrix grid (aligned to architectural scale)
          vec2 cell = fract(p * 3.0) - 0.5;
          float dotMask = smoothstep(0.11, 0.04, max(abs(cell.x), abs(cell.y)));

          // Major architectural bay perspective divider lines
          vec2 bay = abs(fract(p * 0.42 - 0.5) - 0.5) / 0.014;
          float bayLine = 1.0 - min(min(bay.x, bay.y), 1.0);

          // Central spotlight glow patch under the floating cube/pool (brightens during hold-charge)
          float centerSpot = exp(-distC * distC * (0.095 - uCharge * 0.035)) * (0.28 + uCharge * 0.72);
          float cursorSpot = exp(-pow(length(p - uPointerWorld.xz), 2.0) * 0.25) * 0.35;

          // Cyan-white laser surge along bay lines during the materialization wave
          float laserPulse = bayLine * uBayLaser * smoothstep(20.0, 1.2, distC) * 2.2;

          vec3 baseCol = mix(vec3(0.48, 0.68, 0.86), vec3(0.86, 0.96, 1.0), centerSpot + uCharge * 0.4);
          vec3 warmTouch = vec3(0.85, 0.65, 0.45) * exp(-pow(length(p - vec2(-3.2, 2.8)), 2.0) * 0.08) * 0.25;

          float baseVis = (dotMask * (0.24 + centerSpot * 0.65 + cursorSpot) + bayLine * (0.28 + uCharge * 0.45)) * fade * uOpacity;
          vec3 col = baseCol * (baseVis + laserPulse) + warmTouch * fade * uOpacity;
          float alpha = clamp(baseVis + laserPulse, 0.0, 1.0);

          if (alpha < 0.005) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const floorGrid = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), floorGridMat);
    floorGrid.rotation.x = -Math.PI / 2;
    floorGrid.position.y = -2.325;
    this.gridGroup.add(floorGrid);

    // 2. Subtle Dark Dot-Matrix + Wireframe Ceiling Plane (visible in Preloader & /atelier)
    this.gridCeilUniforms = {
      uOpacity: { value: 0.85 },
      uCharge: { value: 0.0 },
    };
    const ceilGridMat = new THREE.ShaderMaterial({
      uniforms: this.gridCeilUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vWp;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform float uCharge;
        varying vec3 vWp;
        void main() {
          vec2 p = vWp.xz;
          float fade = smoothstep(20.0, 2.0, length(p));
          vec2 cell = fract(p * 2.5) - 0.5;
          float dots = smoothstep(0.09, 0.03, max(abs(cell.x), abs(cell.y)));
          vec2 lines = abs(fract(p * 0.5 - 0.5) - 0.5) / 0.012;
          float lineMask = 1.0 - min(min(lines.x, lines.y), 1.0);
          float a = (dots * 0.16 + lineMask * (0.14 + uCharge * 0.25)) * fade * uOpacity;
          if (a < 0.004) discard;
          gl_FragColor = vec4(0.55, 0.78, 0.96, a);
        }
      `,
    });
    const ceilGrid = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), ceilGridMat);
    ceilGrid.rotation.x = Math.PI / 2;
    ceilGrid.position.y = 5.2;
    this.gridGroup.add(ceilGrid);
  }

  _buildArchitecture() {
    const concrete = createConcreteTextures(512);
    concrete.map.repeat.set(2.5, 2.5);
    concrete.roughnessMap.repeat.set(2.5, 2.5);
    concrete.bumpMap.repeat.set(2.5, 2.5);

    const floorConcrete = {
      map: concrete.map.clone(),
      roughnessMap: concrete.roughnessMap.clone(),
      bumpMap: concrete.bumpMap.clone(),
    };
    floorConcrete.map.needsUpdate = true;
    floorConcrete.roughnessMap.needsUpdate = true;
    floorConcrete.bumpMap.needsUpdate = true;
    floorConcrete.map.repeat.set(5, 5);
    floorConcrete.roughnessMap.repeat.set(5, 5);
    floorConcrete.bumpMap.repeat.set(5, 5);

    const wallMat = this._injectSpatialWave(
      new THREE.MeshStandardMaterial({
        map: concrete.map,
        roughnessMap: concrete.roughnessMap,
        bumpMap: concrete.bumpMap,
        bumpScale: 0.045,
        color: 0x2c323b,
        roughness: 0.82,
        metalness: 0.08,
      })
    );

    // Wet dark basalt floor tuned to catch LTC RectAreaLight streaks
    const darkStoneMat = this._injectSpatialWave(
      new THREE.MeshStandardMaterial({
        map: floorConcrete.map,
        roughnessMap: floorConcrete.roughnessMap,
        bumpMap: floorConcrete.bumpMap,
        bumpScale: 0.028,
        color: 0x161a20,
        roughness: 0.26,
        metalness: 0.22,
      })
    );

    const titaniumMat = this._injectSpatialWave(
      new THREE.MeshStandardMaterial({
        color: 0x1f252d,
        roughness: 0.3,
        metalness: 0.85,
      })
    );

    // Wet dark basalt floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), darkStoneMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.35;
    floor.receiveShadow = true;
    this.solidGroup.add(floor);

    // Stepped brutalist planter terraces (left & right)
    for (let i = 0; i < 3; i++) {
      const stepL = new THREE.Mesh(new THREE.BoxGeometry(5.6 - i * 0.48, 0.24, 15.5), wallMat);
      stepL.position.set(-7.5 - i * 0.24, -2.23 + i * 0.24, -1.5);
      stepL.receiveShadow = true;
      this.solidGroup.add(stepL);
      this.architecturalBoxes.push({ pos: [-7.5 - i * 0.24, -2.23 + i * 0.24, -1.5], size: [5.6 - i * 0.48, 0.24, 15.5], tier: 'outer' });
    }
    const stepR = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.26, 13.0), wallMat);
    stepR.position.set(7.4, -2.22, -1.2);
    stepR.receiveShadow = true;
    this.solidGroup.add(stepR);
    this.architecturalBoxes.push({ pos: [7.4, -2.22, -1.2], size: [4.2, 0.26, 13.0], tier: 'outer' });

    // Monumental brutalist columns framing the atrium
    const columnSpecs = [
      [-5.6, 2.8, -4.4, 1.38, 11.5, 1.38],
      [5.4, 2.8, -4.4, 1.48, 11.5, 1.48],
      [-7.8, 2.8, 1.4, 1.28, 11.5, 1.28],
      [7.6, 2.8, 1.6, 1.58, 11.5, 1.58],
      [-2.3, 3.2, -9.2, 1.62, 12.0, 1.62],
      [3.9, 3.2, -9.2, 1.62, 12.0, 1.62],
    ];

    for (const [x, y, z, w, h, d] of columnSpecs) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      col.position.set(x, y, z);
      col.castShadow = true;
      col.receiveShadow = true;
      this.solidGroup.add(col);
      this.architecturalBoxes.push({ pos: [x, y, z], size: [w, h, d], tier: 'outer' });

      // Warm amber architectural base wash strip
      const baseGlow = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.08, 0.07, d + 0.08),
        this._injectSpatialWave(
          new THREE.MeshBasicMaterial({
            color: 0xeb9e52,
            transparent: true,
            opacity: 0.55,
          })
        )
      );
      baseGlow.position.set(x, -2.31, z);
      this.solidGroup.add(baseGlow);
    }

    // Horizontal mezzanine concrete beams
    const beamSpecs = [
      [0, 5.1, -4.4, 17, 0.9, 1.42],
      [6.4, 1.85, -1.5, 1.15, 0.74, 14],
      [-6.8, 3.85, -1.5, 1.05, 0.76, 14],
      [0, 7.6, -7.8, 22, 1.1, 1.8],
      [0, 1.75, -9.6, 20, 0.68, 0.92],
    ];
    for (const [x, y, z, w, h, d] of beamSpecs) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      beam.position.set(x, y, z);
      beam.receiveShadow = true;
      this.solidGroup.add(beam);
      this.architecturalBoxes.push({ pos: [x, y, z], size: [w, h, d], tier: 'outer' });
    }

    // Deep rear monolithic wall (catches oblique Gobo window shadows!)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(30, 16, 1.2), wallMat);
    backWall.position.set(0, 4.5, -13.2);
    backWall.receiveShadow = true;
    this.solidGroup.add(backWall);

    // High-left clerestory skylight lattice
    const skylightGroup = new THREE.Group();
    skylightGroup.position.set(-6.2, 6.8, -3.5);
    skylightGroup.rotation.z = -0.52;
    for (let i = -3; i <= 3; i++) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 10), titaniumMat);
      mullion.position.set(i * 0.95, 0, 0);
      skylightGroup.add(mullion);
    }
    for (let j = -4; j <= 4; j++) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.14, 0.12), titaniumMat);
      cross.position.set(0, 0, j * 1.15);
      skylightGroup.add(cross);
    }
    const skyGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(6.0, 9.8),
      this._injectSpatialWave(
        new THREE.MeshBasicMaterial({
          color: 0x76b4e6,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
        })
      )
    );
    skyGlass.rotation.x = Math.PI / 2;
    skyGlass.position.y = 0.08;
    skylightGroup.add(skyGlass);
    this.solidGroup.add(skylightGroup);

    // Dark architectural low foliage clusters along right & left planters
    const foliageMat = this._injectSpatialWave(
      new THREE.MeshStandardMaterial({
        color: 0x1b2b1a,
        roughness: 0.9,
        metalness: 0.02,
      })
    );
    const bushPositions = [
      [5.4, -2.05, 1.2, 0.72],
      [6.1, -2.0, 0.4, 0.58],
      [4.9, -2.1, 2.0, 0.46],
      [-5.3, -2.05, -2.8, 0.55],
      [-4.6, -2.12, -3.3, 0.42],
    ];
    for (const [bx, by, bz, r] of bushPositions) {
      const cluster = new THREE.Group();
      cluster.position.set(bx, by, bz);
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r * (0.45 + (k % 3) * 0.14), 1), foliageMat);
        puff.position.set(Math.cos(ang) * r * 0.5, (k % 2) * 0.14, Math.sin(ang) * r * 0.45);
        puff.scale.set(1.25, 0.65, 1.1);
        cluster.add(puff);
      }
      this.solidGroup.add(cluster);
    }
  }

  _buildReflectingPool() {
    const rimMat = this._injectSpatialWave(
      new THREE.MeshStandardMaterial({
        color: 0x12161c,
        roughness: 0.24,
        metalness: 0.4,
      })
    );

    const outerStep = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 5.6), rimMat);
    outerStep.position.set(0, -2.26, 0);
    outerStep.receiveShadow = true;
    this.solidGroup.add(outerStep);

    const innerRim = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.24, 4.65), rimMat);
    innerRim.position.set(0, -2.19, 0);
    innerRim.receiveShadow = true;
    this.solidGroup.add(innerRim);
    this.architecturalBoxes.push({ pos: [0, -2.19, 0], size: [4.65, 0.24, 4.65], tier: 'core' });

    // 1. REAL Planar Mirror Reflector inside the central black pool
    // Upgraded brightness & custom concentric ripple UV distortion so the floating bag, voxels & LED matrix clearly reflect!
    const mirrorGeo = new THREE.PlaneGeometry(4.32, 4.32);
    this.poolReflector = new Reflector(mirrorGeo, {
      clipBias: 0.003,
      textureWidth: 768,
      textureHeight: 768,
      color: 0x6f8ca6,
    });
    this.poolReflector.rotation.x = -Math.PI / 2;
    this.poolReflector.position.set(0, -2.062, 0);

    // Inject live concentric water ripple refraction + obsidian pool edge vignette directly into the Reflector shader
    const reflMat = this.poolReflector.material;
    reflMat.uniforms.uRippleTime = { value: 0 };
    this.reflectorTimeUniform = reflMat.uniforms.uRippleTime;
    reflMat.vertexShader = /* glsl */ `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec2 vPoolUv;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vPoolUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;
    reflMat.fragmentShader = /* glsl */ `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform float uRippleTime;
      varying vec4 vUv;
      varying vec2 vPoolUv;

      void main() {
        vec2 projUv = vUv.xy / max(vUv.w, 0.0001);
        vec2 p = (vPoolUv - 0.5) * 2.0;
        float dist = length(p);
        float ripple = sin(dist * 34.0 - uRippleTime * 3.0) * exp(-dist * 1.45);
        vec2 distort = normalize(p + vec2(0.0001)) * ripple * 0.011;

        vec4 base = texture2D(tDiffuse, clamp(projUv + distort, 0.002, 0.998));
        // Clear dark obsidian mirror grading so floating bag (voxels & solid PBR) + LED matrix reflect crisply
        vec3 reflected = base.rgb * mix(vec3(0.42, 0.54, 0.68), vec3(0.88, 0.94, 1.0), 0.45);
        // Subtle specular sheen along concentric wave crests
        float crest = smoothstep(0.55, 0.98, abs(ripple)) * smoothstep(0.95, 0.05, dist);
        reflected += vec3(0.38, 0.64, 0.86) * crest * 0.16;
        // Dark wet basin edge attenuation
        float edgeDim = smoothstep(1.05, 0.45, max(abs(p.x), abs(p.y)));
        reflected *= mix(0.35, 1.0, edgeDim);

        gl_FragColor = vec4(reflected, 1.0);
      }
    `;
    reflMat.needsUpdate = true;
    this.solidGroup.add(this.poolReflector);

    // 2. Ultra-clean additive concentric ripple crest & Fresnel glint layer floating 4mm above the real mirror
    // (Additive blending so it NEVER occludes or washes out the real planar reflection below!)
    this.waterUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uAccent: { value: new THREE.Color(0x00d2b4) },
      uKeyLight: { value: new THREE.Color(0x88c6f2) },
    };

    const rippleOverlayMat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uAccent;
        uniform vec3 uKeyLight;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p);

          float rCenter = sin(d * 38.0 - uTime * 3.1) * exp(-d * 1.85);
          float rHarmonic = sin(d * 66.0 - uTime * 4.4 + 1.2) * exp(-d * 2.8) * 0.45;
          float wave = rCenter + rHarmonic;

          vec3 N = normalize(vec3(p.x * wave * 0.48, 1.0, p.y * wave * 0.48));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);

          vec3 L1 = normalize(vec3(-0.38, 0.92, 0.22));
          vec3 H1 = normalize(L1 + V);
          float spec = pow(max(dot(N, H1), 0.0), 80.0);

          float ringBright = smoothstep(0.55, 0.98, abs(rCenter)) * smoothstep(0.95, 0.04, d);
          float edge = smoothstep(1.0, 0.86, max(abs(p.x), abs(p.y)));

          vec3 sheen = uKeyLight * (fresnel * 0.16 + spec * 0.58) + mix(uKeyLight, uAccent, 0.32) * ringBright * 0.24;
          gl_FragColor = vec4(sheen * edge * uOpacity, 1.0);
        }
      `,
    });

    const rippleSurface = new THREE.Mesh(new THREE.PlaneGeometry(4.35, 4.35), rippleOverlayMat);
    rippleSurface.rotation.x = -Math.PI / 2;
    rippleSurface.position.set(0, -2.056, 0);
    this.solidGroup.add(rippleSurface);
  }

  _buildVitrineCeiling() {
    const vitrineGroup = new THREE.Group();
    vitrineGroup.position.set(0, 2.52, 0);

    const frameMat = this._injectSpatialWave(
      new THREE.MeshStandardMaterial({
        color: 0x1a1e24,
        roughness: 0.58,
        metalness: 0.42,
      })
    );

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.88, 3.85), frameMat);
    canopy.position.y = 0.44;
    vitrineGroup.add(canopy);
    this.architecturalBoxes.push({ pos: [0, 2.96, 0], size: [3.85, 0.88, 3.85], tier: 'core' });

    const ledTex = createLedMatrixTexture(512);
    const ledMat = this._injectSpatialWave(
      new THREE.MeshBasicMaterial({
        map: ledTex,
        color: 0xe6f4ff,
        transparent: true,
        opacity: 0.96,
      })
    );
    const ledPlate = new THREE.Mesh(new THREE.PlaneGeometry(3.48, 3.48), ledMat);
    ledPlate.rotation.x = Math.PI / 2;
    ledPlate.position.y = -0.01;
    vitrineGroup.add(ledPlate);

    this.solidGroup.add(vitrineGroup);

    // 5 vertical flowing water/light threads (4 corners + center axis — iconic Bricelab vitrine water veil!)
    this.threadUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
    };
    const threadMat = new THREE.ShaderMaterial({
      uniforms: this.threadUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float fall = fract(vUv.y * 2.5 + uTime * 0.55);
          float pulse = exp(-pow((fall - 0.5) * 5.0, 2.0));
          float ends = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
          float a = (0.16 + pulse * 0.52) * ends * uOpacity;
          gl_FragColor = vec4(0.68, 0.9, 1.0, a);
        }
      `,
    });

    const threadCoords = [
      [-1.88, -1.88],
      [1.88, -1.88],
      [-1.88, 1.88],
      [1.88, 1.88],
      [0.0, 0.0],
    ];
    for (const [tx, tz] of threadCoords) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 4.58, 6), threadMat);
      cyl.position.set(tx, 0.23, tz);
      this.root.add(cyl);
    }
  }

  _buildLtcAndGoboLights() {
    // 1. REAL LTC Area Light under the perforated LED ceiling (exact equivalent to Atrium.ltc)
    const ledAreaLight = new THREE.RectAreaLight(0xd9efff, 3.6, 3.4, 3.4);
    ledAreaLight.position.set(0, 2.48, 0);
    ledAreaLight.lookAt(0, -2.35, 0);
    this.solidGroup.add(ledAreaLight);

    // 2. Warm Amber LTC grazing wall-wash lights at left & right column bases
    const warmAreaL = new THREE.RectAreaLight(0xeb9b4e, 3.2, 4.8, 1.4);
    warmAreaL.position.set(-5.4, -1.75, -2.2);
    warmAreaL.lookAt(0, -1.4, -1.5);
    this.solidGroup.add(warmAreaL);

    const warmAreaR = new THREE.RectAreaLight(0xe08e44, 2.8, 4.8, 1.4);
    warmAreaR.position.set(5.4, -1.75, -1.8);
    warmAreaR.lookAt(0, -1.4, -1.2);
    this.solidGroup.add(warmAreaR);

    // 3. Oblique Clerestory Window Gobo Projection SpotLight (projects real window bars onto concrete walls & pillars!)
    const goboTex = createWindowGoboTexture(512);
    this.goboLight = new THREE.SpotLight(0x98d0fa, 85, 32, Math.PI * 0.28, 0.35, 1.25);
    this.goboLight.position.set(-7.4, 7.6, 1.8);
    this.goboLight.target.position.set(1.2, -0.4, -8.5);
    this.goboLight.map = goboTex;
    this.solidGroup.add(this.goboLight);
    this.solidGroup.add(this.goboLight.target);
  }

  _buildVolumetricBeams() {
    this.beamUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(0x7cc0f2) },
    };

    const beamMat = new THREE.ShaderMaterial({
      uniforms: this.beamUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float across = pow(max(sin(vUv.x * 3.14159), 0.0), 1.8);
          float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
          float bands = 0.65 + 0.35 * sin(vUv.x * 16.0 + uTime * 0.25);
          float alpha = across * along * bands * 0.088 * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    const beamConfigs = [
      { pos: [-3.2, 2.2, -2.8], rot: [0.08, 0.18, -0.58], scale: [4.4, 13.5, 1] },
      { pos: [-1.4, 2.6, -4.2], rot: [0.12, 0.1, -0.56], scale: [3.2, 12.5, 1] },
      { pos: [0.0, 0.4, 0.0], rot: [0, 0, 0], scale: [3.2, 5.2, 1] },
    ];
    for (const cfg of beamConfigs) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), beamMat);
      plane.position.set(...cfg.pos);
      plane.rotation.set(...cfg.rot);
      plane.scale.set(...cfg.scale);
      this.root.add(plane);
    }
  }

  _buildAtmosphere() {
    // 1. Low-lying surface mist above the black mirror pool
    const mistTex = createMistTexture(256);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.SpriteMaterial({
        map: mistTex,
        color: 0x9ec6e4,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      mat.userData.baseOpacity = 0.17 + (i % 3) * 0.045;
      const sprite = new THREE.Sprite(mat);
      const angle = (i / 10) * Math.PI * 2;
      const radius = 0.35 + (i % 3) * 0.68;
      sprite.position.set(Math.cos(angle) * radius, -1.78 + (i % 2) * 0.16, Math.sin(angle) * radius);
      sprite.scale.set(2.9 + (i % 3) * 0.7, 1.25 + (i % 2) * 0.3, 1);
      sprite.userData = {
        baseX: sprite.position.x,
        baseZ: sprite.position.z,
        phase: i * 0.9,
        speed: 0.22 + (i % 4) * 0.06,
      };
      this.mistSprites.push(sprite);
      this.root.add(sprite);
    }

    // 2. Ambient floating dust & starlight motes (always active from Preloader -> Atrium -> Atelier)
    const dustCount = 460;
    const dustPos = new Float32Array(dustCount * 3);
    const dustSeed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 16;
      dustPos[i * 3 + 1] = -2.1 + Math.random() * 8.5;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 14;
      dustSeed[i] = Math.random() * 6.283;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 1));

    this.dustUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    };
    const dustMat = new THREE.ShaderMaterial({
      uniforms: this.dustUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.35 + aSeed) * 0.28;
          p.y += cos(uTime * 0.25 + aSeed * 1.3) * 0.22;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (11.0 * uPixelRatio) / max(-mv.z, 1.5);
          vAlpha = 0.2 + 0.28 * sin(uTime * 0.9 + aSeed * 2.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d) * vAlpha;
          gl_FragColor = vec4(0.76, 0.9, 1.0, a);
        }
      `,
    });
    this.root.add(new THREE.Points(dustGeo, dustMat));
  }

  _buildBlueprintWireframes() {
    this.coreWireMat = new THREE.LineBasicMaterial({
      color: 0x8be2ff,
      transparent: true,
      opacity: 0.0,
    });
    this.outerWireMat = new THREE.LineBasicMaterial({
      color: 0x5da9d6,
      transparent: true,
      opacity: 0.0,
    });

    for (const box of this.architecturalBoxes) {
      const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(...box.size));
      const isCore = box.tier === 'core';
      const line = new THREE.LineSegments(edges, isCore ? this.coreWireMat : this.outerWireMat);
      line.position.set(...box.pos);
      if (isCore) this.coreWireGroup.add(line);
      else this.outerWireGroup.add(line);
    }
  }

  _buildFallbackTree() {
    const treeGroup = new THREE.Group();
    treeGroup.position.set(-4.35, -2.32, -0.65);

    const barkMat = this._injectSpatialWave(
      new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.92, metalness: 0.02 })
    );
    const leafMat = this._injectSpatialWave(
      new THREE.MeshStandardMaterial({ color: 0x18261b, roughness: 0.88, metalness: 0.02 })
    );

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.35, 1.15, 0.12),
      new THREE.Vector3(0.28, 2.4, -0.08),
      new THREE.Vector3(-0.12, 3.65, 0.18),
      new THREE.Vector3(0.55, 4.75, 0.05),
    ]);
    treeGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.16, 8, false), barkMat));
    this.treeSolid = treeGroup;
    this.solidGroup.add(treeGroup);
  }

  async loadTreeAssets(modelUrl = './models/atrium_tree.glb', pointsUrl = './models/atrium_tree.points.bin') {
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync(modelUrl);
      const model = gltf.scene;
      model.position.set(-4.35, -2.32, -0.65);
      model.rotation.y = 0.28;
      model.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            m.roughness = Math.max(m.roughness ?? 0.85, 0.8);
            this._injectSpatialWave(m);
          });
        }
      });
      if (this.treeSolid) this.solidGroup.remove(this.treeSolid);
      this.treeSolid = model;
      this.solidGroup.add(model);
    } catch {
      // Keep fallback
    }

    // Load 18,000-pt juniper point cloud with interactive cursor fluorescence in /atelier
    this.treePointUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uPointerWorld: { value: new THREE.Vector3(99, 99, 99) },
      uPointerActive: { value: 0.0 },
    };

    try {
      const resp = await fetch(pointsUrl);
      if (!resp.ok) throw new Error('missing tree points');
      const buf = await resp.arrayBuffer();
      const data = new Float32Array(buf);
      const count = Math.floor(data.length / 7);
      const positions = new Float32Array(count * 3);
      const features = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = data[i * 7];
        positions[i * 3 + 1] = data[i * 7 + 1];
        positions[i * 3 + 2] = data[i * 7 + 2];
        features[i] = data[i * 7 + 6];
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aFeature', new THREE.BufferAttribute(features, 1));

      const mat = new THREE.ShaderMaterial({
        uniforms: this.treePointUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aFeature;
          uniform float uTime;
          uniform float uPixelRatio;
          uniform vec3 uPointerWorld;
          uniform float uPointerActive;
          varying float vGlow;
          varying float vHover;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            // Interactive cursor perturbation & fluorescent response on the LiDAR canopy!
            vec3 toCursor = wp.xyz - uPointerWorld;
            float dist = length(toCursor);
            float hover = smoothstep(1.65, 0.0, dist) * uPointerActive;
            if (hover > 0.001) {
              vec3 push = normalize(toCursor + vec3(0.001)) * (hover * 0.24);
              push.y += sin(uTime * 4.0 + wp.x * 5.0) * hover * 0.08;
              wp.xyz += push;
            }
            vHover = hover;
            vGlow = smoothstep(-2.0, 4.2, wp.y);
            vec4 mv = viewMatrix * wp;
            gl_Position = projectionMatrix * mv;
            gl_PointSize = ((7.0 + vGlow * 4.2 + hover * 9.5) * uPixelRatio) / max(-mv.z, 1.4);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying float vGlow;
          varying float vHover;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            vec3 c1 = vec3(0.5, 0.68, 0.85);
            vec3 c2 = vec3(0.84, 0.96, 1.0);
            vec3 cHover = vec3(0.0, 0.96, 0.82);
            vec3 col = mix(mix(c1, c2, vGlow), cHover * 1.4, vHover);
            float a = smoothstep(0.5, 0.08, d) * (0.45 + vGlow * 0.42 + vHover * 0.55) * uOpacity;
            gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
          }
        `,
      });
      const pts = new THREE.Points(geo, mat);
      pts.position.set(-4.35, -2.32, -0.65);
      pts.rotation.y = 0.28;
      this.treePointsGroup.add(pts);
    } catch {
      // ignore
    }
  }

  setPhase(phase) {
    if (this.phase === phase) return;
    const prev = this.phase;
    this.phase = phase;

    if (phase === 'preloader') {
      this.targetRevealRadius = -2.0;
    } else if (phase === 'atrium') {
      this.targetRevealRadius = 24.0;
      if (prev === 'preloader') {
        // Kick off dramatic cyan-white entry materialization wave from center
        this.revealRadius = 0.2;
        this.waveFlash = 1.0;
      } else if (prev === 'atelier') {
        this.revealRadius = 0.4;
        this.waveFlash = 0.7;
      }
    } else if (phase === 'atelier') {
      // Reverse spherical dissolve wave back to dot-matrix + LiDAR tree
      this.targetRevealRadius = -1.5;
      this.revealRadius = Math.min(this.revealRadius, 18.0);
      this.waveFlash = 0.75;
    }
  }

  setHoldCharge(charge) {
    this.holdCharge = Math.max(0, Math.min(1, charge));
  }

  setPointerWorld(worldPos, active) {
    if (worldPos && active) {
      this.gridFloorUniforms.uPointerWorld.value.lerp(worldPos, 0.22);
      if (this.treePointUniforms) {
        this.treePointUniforms.uPointerWorld.value.lerp(worldPos, 0.25);
        this.treePointUniforms.uPointerActive.value += (1.0 - this.treePointUniforms.uPointerActive.value) * 0.2;
      }
    } else if (this.treePointUniforms) {
      this.treePointUniforms.uPointerActive.value *= 0.88;
    }
  }

  getWaveFlash() {
    return this.waveFlash;
  }

  update(time, dt) {
    this.spatialUniforms.uTime.value = time;
    this.dustUniforms.uTime.value = time;
    this.waterUniforms.uTime.value = time;
    if (this.reflectorTimeUniform) this.reflectorTimeUniform.value = time;
    this.beamUniforms.uTime.value = time;
    this.threadUniforms.uTime.value = time;
    this.gridFloorUniforms.uTime.value = time;
    if (this.treePointUniforms) this.treePointUniforms.uTime.value = time;

    // 1. Advance spherical materialization/dissolve wave radius
    const waveSpeed = this.phase === 'atrium' ? 13.5 : 10.5;
    this.spatialUniforms.uWaveGlow.value = this.phase === 'atelier' ? 1.75 : 1.15;
    if (this.revealRadius < this.targetRevealRadius) {
      this.revealRadius = Math.min(this.targetRevealRadius, this.revealRadius + dt * waveSpeed);
    } else if (this.revealRadius > this.targetRevealRadius) {
      this.revealRadius = Math.max(this.targetRevealRadius, this.revealRadius - dt * waveSpeed);
    }
    this.spatialUniforms.uRevealRadius.value = this.revealRadius;

    // Decay transient post-FX materialization flash
    this.waveFlash = Math.max(0, this.waveFlash - dt * 0.95);

    // Compute normalized solid factor (0 = pure grid/LiDAR, 1 = full photoreal atrium)
    const solidRatio = THREE.MathUtils.clamp((this.revealRadius - 1.5) / 14.0, 0, 1);
    const waveInFlight =
      this.revealRadius > 0.1 && this.revealRadius < 20.0
        ? Math.sin(THREE.MathUtils.clamp(this.revealRadius / 20.0, 0, 1) * Math.PI)
        : 0.0;

    // 2. Staged blueprint wireframe & point-cloud opacities matching Bricelab's exact choreography
    let targetCoreWire = 0;
    let targetOuterWire = 0;
    let targetGrid = 0;
    let targetTreePts = 0;
    let targetThreads = 0;

    if (this.phase === 'preloader') {
      targetGrid = 1.0;
      targetCoreWire = THREE.MathUtils.smoothstep(this.holdCharge, 0.06, 0.48) * 0.78;
      targetOuterWire = THREE.MathUtils.smoothstep(this.holdCharge, 0.42, 0.92) * 0.55;
      targetTreePts = THREE.MathUtils.smoothstep(this.holdCharge, 0.48, 0.95) * 0.88;
      targetThreads = THREE.MathUtils.smoothstep(this.holdCharge, 0.18, 0.55) * 0.85;
    } else if (this.phase === 'atrium') {
      targetGrid = waveInFlight * 0.85;
      targetCoreWire = waveInFlight * 0.7;
      targetOuterWire = waveInFlight * 0.65;
      targetTreePts = waveInFlight * 0.9;
      targetThreads = 0.78;
    } else {
      // /atelier: during dissolve show CAD wireframes briefly -> then settle into pure dot-matrix + LiDAR tree!
      targetGrid = 0.82;
      targetCoreWire = waveInFlight * 0.75;
      targetOuterWire = waveInFlight * 0.85 + 0.08;
      targetTreePts = 1.0;
      targetThreads = 0.18;
    }

    const k = Math.min(1, dt * 6.5);
    this.coreWireOpacity += (targetCoreWire - this.coreWireOpacity) * k;
    this.outerWireOpacity += (targetOuterWire - this.outerWireOpacity) * k;
    this.gridOpacity += (targetGrid - this.gridOpacity) * k;
    this.treePointOpacity += (targetTreePts - this.treePointOpacity) * k;

    this.coreWireMat.opacity = this.coreWireOpacity;
    this.outerWireMat.opacity = this.outerWireOpacity;
    this.coreWireGroup.visible = this.coreWireOpacity > 0.01;
    this.outerWireGroup.visible = this.outerWireOpacity > 0.01;

    this.gridFloorUniforms.uOpacity.value = this.gridOpacity;
    this.gridFloorUniforms.uCharge.value = this.phase === 'preloader' ? this.holdCharge : 0.25;
    this.gridFloorUniforms.uBayLaser.value = waveInFlight * 1.15;
    this.gridCeilUniforms.uOpacity.value = this.gridOpacity * 0.78;
    this.gridCeilUniforms.uCharge.value = this.holdCharge;
    this.gridGroup.visible = this.gridOpacity > 0.01 || waveInFlight > 0.01;

    if (this.treePointUniforms) {
      this.treePointUniforms.uOpacity.value = this.treePointOpacity;
    }
    this.treePointsGroup.visible = this.treePointOpacity > 0.01;

    this.solidGroup.visible = this.revealRadius > -0.2;
    if (this.poolReflector) {
      this.poolReflector.visible = solidRatio > 0.18;
    }
    this.waterUniforms.uOpacity.value = solidRatio;
    this.beamUniforms.uOpacity.value = solidRatio * 0.95 + (this.phase === 'preloader' ? this.holdCharge * 0.4 : 0);
    this.threadUniforms.uOpacity.value += (targetThreads - this.threadUniforms.uOpacity.value) * k;

    for (const sp of this.mistSprites) {
      const { baseX, baseZ, phase, speed } = sp.userData;
      sp.position.x = baseX + Math.sin(time * speed + phase) * 0.32;
      sp.position.z = baseZ + Math.cos(time * speed * 0.8 + phase) * 0.28;
      sp.material.opacity = sp.material.userData.baseOpacity * solidRatio;
    }
  }
}
