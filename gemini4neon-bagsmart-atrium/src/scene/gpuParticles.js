import * as THREE from 'three';

const TEX_SIZE = 168; // 168 * 168 = 28,224 GPU-simulated 3D instanced micro-voxels
const PARTICLE_COUNT = TEX_SIZE * TEX_SIZE;

/**
 * Fallback procedural bag point cloud in case a .points.bin is unavailable
 */
function generateFallbackRaw(id) {
  const arr = new Float32Array(PARTICLE_COUNT * 7);
  let seed = id.charCodeAt(0) * 9973 + id.length * 131;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const u = rand() * Math.PI * 2;
    const v = Math.acos(2 * rand() - 1);
    const r = 0.85;
    const nx = Math.sin(v) * Math.cos(u);
    const ny = Math.cos(v);
    const nz = Math.sin(v) * Math.sin(u);
    const o = i * 7;
    arr[o] = nx * r;
    arr[o + 1] = ny * r;
    arr[o + 2] = nz * r;
    arr[o + 3] = nx;
    arr[o + 4] = ny;
    arr[o + 5] = nz;
    arr[o + 6] = 0.35;
  }
  return arr;
}

/**
 * True GPU Ping-Pong FBO Physics Engine + 28,224 3D Normal-Lit Instanced Micro-Voxels
 * Replicates bricelab.dev signature interactive sculpture physics:
 *  - Real Position + Velocity FBO ping-pong integration every frame
 *  - Directional cursor velocity impulse -> carves wake furrow, flings glowing shards, creates far-side elastic overshoot bulge
 *  - Slow cursor hover -> radial dent + cyan-white cursor force-field aura & conical trail
 *  - Rest-position Hooke spring + damping recovery (~1.2s organic rebound)
 *  - 3D normal-lit instanced micro-voxels (chamfered octahedron/cube shards) with real key/rim shading & velocity incandescence
 *  - Gravity collapse into a flat mist disc over the water pool when switching to /atelier
 *  - Vertical scanline collapse into solid Blender PBR BAGSMART models when materializing
 */
export class GpuVoxelBagSystem {
  constructor(renderer, scene, products) {
    this.renderer = renderer;
    this.scene = scene;
    this.products = products;
    this.texSize = TEX_SIZE;
    this.count = PARTICLE_COUNT;

    this.activeIndex = 0;
    this.materialize = 0.0;
    this.targetMaterialize = 0.0;
    this.collapse = 0.0; // 1.0 when /atelier triggers gravity collapse onto pool
    this.targetCollapse = 0.0;
    this.reveal = 0.0; // 0 in preloader, 1 in atrium
    this.targetReveal = 0.0;
    this.morphBurst = 0.0;
    this.holdCharge = 0.0;

    this.currentTint = new THREE.Color(products[0].colors[0].particle || products[0].particleTint);
    this.targetTint = this.currentTint.clone();
    this.currentAccent = new THREE.Color(products[0].particleAccent || '#00d2b4');
    this.targetAccent = this.currentAccent.clone();

    this.pointerLocal = new THREE.Vector3(99, 99, 99);
    this.prevPointerLocal = new THREE.Vector3(99, 99, 99);
    this.pointerVelLocal = new THREE.Vector3(0, 0, 0);
    this.pointerActive = 0;

    this.targetTextures = new Map();
    this.normalTextures = new Map();

    this.group = new THREE.Group();
    this.group.position.set(0, 0.36, 0);
    this.scene.add(this.group);

    this._initFBOs();
    this._initSimShaders();
    this._initInstancedMesh();
    this._initCursorAura();

    // Populate initial fallback textures so first frame is immediately valid
    for (const prod of products) {
      this._buildDataTextures(prod.id, generateFallbackRaw(prod.id));
    }
    this._setTargetDataset(0, true);
  }

  _getFloatType() {
    const gl = this.renderer.getContext();
    const isWebGL2 = this.renderer.capabilities.isWebGL2;
    if (isWebGL2 && gl.getExtension('EXT_color_buffer_float')) {
      return THREE.FloatType;
    }
    if (gl.getExtension('EXT_color_buffer_half_float') || isWebGL2) {
      return THREE.HalfFloatType;
    }
    return THREE.HalfFloatType;
  }

  _createRT(type) {
    return new THREE.WebGLRenderTarget(this.texSize, this.texSize, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
  }

  _initFBOs() {
    this.floatType = this._getFloatType();
    this.posRT = [this._createRT(this.floatType), this._createRT(this.floatType)];
    this.velRT = [this._createRT(this.floatType), this._createRT(this.floatType)];
    this.ping = 0;

    this.simScene = new THREE.Scene();
    this.simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.simQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.simScene.add(this.simQuad);
  }

  _buildDataTextures(id, rawFloat7) {
    const srcCount = Math.floor(rawFloat7.length / 7);
    const posData = new Float32Array(this.count * 4);
    const normData = new Float32Array(this.count * 4);

    for (let i = 0; i < this.count; i++) {
      const si = (i % srcCount) * 7;
      const o = i * 4;
      posData[o] = rawFloat7[si];
      posData[o + 1] = rawFloat7[si + 1];
      posData[o + 2] = rawFloat7[si + 2];
      posData[o + 3] = rawFloat7[si + 6]; // feature weight (0..1)

      normData[o] = rawFloat7[si + 3];
      normData[o + 1] = rawFloat7[si + 4];
      normData[o + 2] = rawFloat7[si + 5];
      normData[o + 3] = ((i * 2654435761) >>> 0) / 4294967296; // deterministic seed
    }

    const posTex = new THREE.DataTexture(posData, this.texSize, this.texSize, THREE.RGBAFormat, THREE.FloatType);
    posTex.minFilter = THREE.NearestFilter;
    posTex.magFilter = THREE.NearestFilter;
    posTex.needsUpdate = true;

    const normTex = new THREE.DataTexture(normData, this.texSize, this.texSize, THREE.RGBAFormat, THREE.FloatType);
    normTex.minFilter = THREE.NearestFilter;
    normTex.magFilter = THREE.NearestFilter;
    normTex.needsUpdate = true;

    const oldPos = this.targetTextures.get(id);
    if (oldPos) oldPos.dispose();
    const oldNorm = this.normalTextures.get(id);
    if (oldNorm) oldNorm.dispose();

    this.targetTextures.set(id, posTex);
    this.normalTextures.set(id, normTex);
  }

  _initSimShaders() {
    const passthroughVert = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;

    // Seed FBO with initial target positions
    this.initPosMat = new THREE.ShaderMaterial({
      uniforms: { uInitTex: { value: null } },
      vertexShader: passthroughVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D uInitTex;
        varying vec2 vUv;
        void main() {
          vec4 t = texture2D(uInitTex, vUv);
          // Start collapsed softly above the pool before preloader entry
          gl_FragColor = vec4(t.x * 1.4, -2.05 + t.w * 0.25, t.z * 1.4, t.w);
        }
      `,
    });

    this.initVelMat = new THREE.ShaderMaterial({
      vertexShader: passthroughVert,
      fragmentShader: /* glsl */ `
        void main() {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
        }
      `,
    });

    // Velocity integration shader: Hooke spring + damping + Curl swirl + directional cursor velocity impulse + /atelier gravity collapse
    this.velUniforms = {
      uPosTex: { value: null },
      uVelTex: { value: null },
      uTargetTex: { value: null },
      uNormTex: { value: null },
      uDt: { value: 0.016 },
      uTime: { value: 0.0 },
      uMousePos: { value: new THREE.Vector3(99, 99, 99) },
      uMouseVel: { value: new THREE.Vector3(0, 0, 0) },
      uMouseActive: { value: 0.0 },
      uMorphBurst: { value: 0.0 },
      uCollapse: { value: 0.0 },
      uReveal: { value: 0.0 },
      uMaterialize: { value: 0.0 },
    };

    this.velMat = new THREE.ShaderMaterial({
      uniforms: this.velUniforms,
      vertexShader: passthroughVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPosTex;
        uniform sampler2D uVelTex;
        uniform sampler2D uTargetTex;
        uniform sampler2D uNormTex;
        uniform float uDt;
        uniform float uTime;
        uniform vec3 uMousePos;
        uniform vec3 uMouseVel;
        uniform float uMouseActive;
        uniform float uMorphBurst;
        uniform float uCollapse;
        uniform float uReveal;
        uniform float uMaterialize;
        varying vec2 vUv;

        vec3 curlNoise(vec3 p, float t) {
          vec3 q = p * 2.15 + vec3(t * 0.42, -t * 0.31, t * 0.27);
          return vec3(
            sin(q.y * 1.8 + cos(q.z * 1.6)),
            cos(q.z * 1.7 + sin(q.x * 1.9)),
            sin(q.x * 1.6 - cos(q.y * 1.8))
          );
        }

        void main() {
          vec4 posData = texture2D(uPosTex, vUv);
          vec4 velData = texture2D(uVelTex, vUv);
          vec4 targetData = texture2D(uTargetTex, vUv);
          vec4 normData = texture2D(uNormTex, vUv);

          vec3 pos = posData.xyz;
          vec3 vel = velData.xyz;
          float heat = velData.w;
          vec3 target = targetData.xyz;
          float seed = normData.w;

          float dt = clamp(uDt, 0.004, 0.032);

          if (uCollapse > 0.5 || uReveal < 0.05) {
            // /atelier or preloader: release spring -> gravity collapse into a shimmering mist disc above the pool
            vec3 poolTarget = vec3(
              target.x * 1.55 + sin(seed * 24.0 + uTime * 0.35) * 0.35,
              -2.26 + abs(sin(seed * 41.0 + uTime * 0.6)) * 0.14,
              target.z * 1.55 + cos(seed * 19.0 - uTime * 0.3) * 0.35
            );
            vec3 force = (poolTarget - pos) * (3.2 + seed * 1.8);
            force.y -= 2.4 * smoothstep(-2.15, -0.5, pos.y);
            vel += force * dt;
            vel *= exp(-dt * 2.8);
            heat = max(0.0, heat - dt * 1.8);
          } else {
            // Active Atrium: Hooke spring toward exact Blender bag surface with elastic overshoot
            float stiffness = mix(17.5, 29.0, uMaterialize) * (0.82 + seed * 0.36);
            float damp = mix(4.1, 6.2, uMaterialize);

            vec3 toTarget = target - pos;
            vec3 force = toTarget * stiffness;

            // Subtle living curl micro-drift in hologram state
            vec3 cNoise = curlNoise(pos + seed * 3.1, uTime);
            force += cNoise * (0.48 * (1.0 - uMaterialize * 0.85));

            // Product switch morph swirl impulse
            if (uMorphBurst > 0.01) {
              vec3 tang = normalize(cross(pos + vec3(0.001, 0.0, 0.0), vec3(0.0, 1.0, 0.15)) + vec3(0.001));
              force += (cNoise * 16.0 + tang * 14.0 + normalize(pos + vec3(0.001)) * 7.5) * uMorphBurst * (0.65 + seed * 0.7);
              heat = max(heat, uMorphBurst * 0.85);
            }

            // Signature Bricelab Cursor Physics:
            // Fast swipe -> directional furrow & trailing splash + far-side elastic overshoot bulge
            // Slow hover -> local radial repulsion dent + force-field aura trail
            if (uMouseActive > 0.01 && uMaterialize < 0.88) {
              vec3 diff = pos - uMousePos;
              float distXY = length(diff.xy);
              float dist3D = length(diff * vec3(1.0, 1.0, 0.62));
              float speed = length(uMouseVel);

              float radius = mix(0.58, 0.92, clamp(speed * 0.16, 0.0, 1.0));
              float falloff = smoothstep(radius, 0.0, dist3D) * uMouseActive * (1.0 - uMaterialize * 0.65);

              if (falloff > 0.001) {
                vec3 radialDir = normalize(diff + vec3(0.0, 0.0, 0.25) + vec3(0.0001));
                // 1) Local radial repulsion dent
                float repulse = (14.0 + speed * 4.5) * falloff;
                force += radialDir * repulse;

                // 2) Directional velocity impulse (carves furrow & drags conical wake along swipe)
                vec3 swipeImpulse = uMouseVel * (5.2 * falloff * (0.7 + seed * 0.65));
                // Perpendicular splash curl for organic wake scattering
                vec3 wakeCurl = cross(radialDir, vec3(0.0, 0.0, 1.0)) * (speed * 2.1 * falloff * (seed - 0.5));
                force += swipeImpulse + wakeCurl;

                // 3) Restrained metallic glint on fast-displaced shards (keeps individual 3D facets crisp, never whiteout!)
                heat = clamp(heat + falloff * (0.16 + clamp(speed, 0.0, 8.0) * 0.055), 0.0, 0.85);
              }

              // Subtle momentum propagation wave through the back side (elastic bulge)
              float wakeReach = smoothstep(1.35, 0.25, distXY) * clamp(speed * 0.15, 0.0, 1.0) * uMouseActive;
              force += uMouseVel * (0.55 * wakeReach * (1.0 - uMaterialize * 0.7));
            }

            vel += force * dt;
            vel *= exp(-dt * damp);
            // Clamp extreme velocity to keep simulation rock-solid
            float vLen = length(vel);
            if (vLen > 12.0) vel *= (12.0 / vLen);

            heat = clamp(heat + smoothstep(2.2, 6.5, vLen) * dt * 1.1 - dt * 2.4, 0.0, 0.85);
          }

          gl_FragColor = vec4(vel, heat);
        }
      `,
    });

    // Position integration shader
    this.posUniforms = {
      uPosTex: { value: null },
      uVelTex: { value: null },
      uTargetTex: { value: null },
      uDt: { value: 0.016 },
    };

    this.posMat = new THREE.ShaderMaterial({
      uniforms: this.posUniforms,
      vertexShader: passthroughVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPosTex;
        uniform sampler2D uVelTex;
        uniform sampler2D uTargetTex;
        uniform float uDt;
        varying vec2 vUv;
        void main() {
          vec4 p = texture2D(uPosTex, vUv);
          vec4 v = texture2D(uVelTex, vUv);
          vec4 t = texture2D(uTargetTex, vUv);
          float dt = clamp(uDt, 0.004, 0.032);
          vec3 nextPos = p.xyz + v.xyz * dt;
          // Floor plane collision above reflecting pool
          if (nextPos.y < -2.32) {
            nextPos.y = -2.32;
          }
          gl_FragColor = vec4(nextPos, t.w);
        }
      `,
    });
  }

  _initInstancedMesh() {
    // 3D beveled micro-voxel / metallic shard geometry (8 faces, real 3D normals -> crisp highlight & shadow!)
    const baseGeo = new THREE.OctahedronGeometry(0.0175, 0);
    // Slightly flatten into sleek architectural shard proportion
    baseGeo.scale(1.12, 0.88, 1.05);

    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;
    instGeo.attributes.normal = baseGeo.attributes.normal;
    instGeo.instanceCount = this.count;

    const uvs = new Float32Array(this.count * 2);
    const randAxes = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      const x = i % this.texSize;
      const y = Math.floor(i / this.texSize);
      uvs[i * 2] = (x + 0.5) / this.texSize;
      uvs[i * 2 + 1] = (y + 0.5) / this.texSize;

      randAxes[i * 3] = Math.random() * 6.283;
      randAxes[i * 3 + 1] = 0.62 + Math.random() * 0.85; // scale jitter
      randAxes[i * 3 + 2] = Math.random() * 6.283;
    }
    instGeo.setAttribute('aSimUv', new THREE.InstancedBufferAttribute(uvs, 2));
    instGeo.setAttribute('aJitter', new THREE.InstancedBufferAttribute(randAxes, 3));

    this.renderUniforms = {
      uPosTex: { value: null },
      uVelTex: { value: null },
      uNormTex: { value: null },
      uTime: { value: 0 },
      uMaterialize: { value: 0 },
      uCollapse: { value: 0 },
      uReveal: { value: 0 },
      uTint: { value: this.currentTint.clone() },
      uAccent: { value: this.currentAccent.clone() },
      uKeyDir: { value: new THREE.Vector3(-0.55, 0.72, 0.42).normalize() },
      uRimDir: { value: new THREE.Vector3(0.62, 0.28, 0.72).normalize() },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.renderUniforms,
      transparent: true,
      depthWrite: true,
      vertexShader: /* glsl */ `
        attribute vec2 aSimUv;
        attribute vec3 aJitter;

        uniform sampler2D uPosTex;
        uniform sampler2D uVelTex;
        uniform sampler2D uNormTex;
        uniform float uTime;
        uniform float uMaterialize;
        uniform float uCollapse;
        uniform float uReveal;

        varying vec3 vWorldNormal;
        varying vec3 vSurfNormal;
        varying vec3 vViewDir;
        varying float vFeature;
        varying float vHeat;
        varying float vScanBand;
        varying float vAlpha;

        mat3 rotY(float a) {
          float c = cos(a), s = sin(a);
          return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
        }
        mat3 rotX(float a) {
          float c = cos(a), s = sin(a);
          return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
        }

        void main() {
          vec4 simPos = texture2D(uPosTex, aSimUv);
          vec4 simVel = texture2D(uVelTex, aSimUv);
          vec4 simNorm = texture2D(uNormTex, aSimUv);

          vec3 center = simPos.xyz;
          float feat = simPos.w;
          vec3 vel = simVel.xyz;
          float speed = length(vel);
          float heat = simVel.w;

          // Scanline wave coordination with solid Blender PBR bag
          float scanY = mix(-1.42, 1.48, uMaterialize);
          float distToScan = center.y - scanY;
          float scanBand = exp(-distToScan * distToScan * 24.0)
            * smoothstep(0.0, 0.08, uMaterialize)
            * smoothstep(1.0, 0.92, uMaterialize);
          float belowScan = smoothstep(0.14, -0.18, distToScan) * smoothstep(0.02, 0.14, uMaterialize);

          // Voxel scale: shrink cleanly away below scanline when materialized into solid PBR bag
          float solidKeep = mix(1.0, (0.0 + feat * 0.22) * (1.0 - smoothstep(0.68, 0.98, uMaterialize)), belowScan);
          float collapseScale = mix(1.0, 0.65, uCollapse);
          float scale = aJitter.y * mix(0.72, 1.28, feat) * (1.0 + clamp(speed * 0.14, 0.0, 0.75) + scanBand * 0.85);
          scale *= solidKeep * collapseScale * smoothstep(0.02, 0.35, uReveal);

          // Dynamic tumble rotation driven by particle velocity & organic seed
          float spinA = aJitter.x + uTime * (0.35 + speed * 1.4);
          float spinB = aJitter.z + uTime * (0.25 + speed * 1.1);
          mat3 R = rotY(spinA) * rotX(spinB);

          vec3 localPos = (R * position) * scale;
          vec3 localNorm = normalize(R * normal);

          vec3 worldLocal = center + localPos;
          vec4 wp = modelMatrix * vec4(worldLocal, 1.0);
          vec4 mv = viewMatrix * wp;
          gl_Position = projectionMatrix * mv;

          vWorldNormal = normalize(mat3(modelMatrix) * localNorm);
          vSurfNormal = normalize(mat3(modelMatrix) * (simNorm.xyz + vec3(0.0001)));
          vViewDir = normalize(cameraPosition - wp.xyz);
          vFeature = feat;
          vHeat = heat;
          vScanBand = scanBand;
          vAlpha = clamp((solidKeep + scanBand * 1.2) * smoothstep(0.02, 0.22, uReveal), 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint;
        uniform vec3 uAccent;
        uniform vec3 uKeyDir;
        uniform vec3 uRimDir;

        varying vec3 vWorldNormal;
        varying vec3 vSurfNormal;
        varying vec3 vViewDir;
        varying float vFeature;
        varying float vHeat;
        varying float vScanBand;
        varying float vAlpha;

        void main() {
          if (vAlpha < 0.04) discard;

          // Blend micro-facet voxel normal with macro bag surface normal -> authentic Bricelab sculpted 3D voxel lighting!
          vec3 N = normalize(mix(vSurfNormal, vWorldNormal, 0.62));
          vec3 V = normalize(vViewDir);

          float NdotL = max(dot(N, uKeyDir), 0.0);
          float NdotRim = max(dot(N, uRimDir), 0.0);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);

          // Crisp specular metallic glint on each individual 3D shard facet
          vec3 H = normalize(uKeyDir + V);
          float spec = pow(max(dot(vWorldNormal, H), 0.0), 32.0);

          // High-contrast sculptural shading: deep slate shadow vs crisp lit facets (matches bricelab BTQ sphere!)
          vec3 shadowCol = vec3(0.035, 0.055, 0.095);
          vec3 midCol = mix(vec3(0.24, 0.36, 0.50), uTint * 0.72, 0.52);
          vec3 litCol = mix(uTint * 0.88, vec3(0.86, 0.92, 0.98), 0.45);

          vec3 col = mix(shadowCol, midCol, smoothstep(0.06, 0.62, NdotL));
          col = mix(col, litCol, smoothstep(0.54, 0.98, NdotL) + spec * 0.52);

          // Subtle warm-amber underside bounce from atrium column uplights
          float downLight = max(-N.y, 0.0);
          col += vec3(0.38, 0.24, 0.12) * downLight * 0.18;

          // Architectural feature highlights (zippers, seams, quilted ridges)
          col += mix(vec3(0.62, 0.80, 0.94), uAccent, 0.42) * smoothstep(0.76, 1.0, vFeature) * (0.22 + NdotRim * 0.24);
          col += vec3(0.45, 0.68, 0.88) * fresnel * 0.22;

          // Controlled silver-cyan highlight on fast-swiped shards (keeps facets crisp without Bloom whiteout!)
          vec3 swipeHighlight = mix(vec3(0.76, 0.92, 1.0), uAccent, 0.35);
          col = mix(col, swipeHighlight * (0.78 + NdotL * 0.35), clamp(vHeat * 0.62, 0.0, 0.75));
          // Scanline materialization wave still gets crisp HDR rim flash
          col += mix(vec3(0.82, 0.96, 1.0), uAccent, 0.45) * vScanBand * 0.92;

          gl_FragColor = vec4(col, vAlpha);
        }
      `,
    });

    this.mesh = new THREE.Mesh(instGeo, mat);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  _initCursorAura() {
    // Bricelab-style subtle local cyan-white force-field aura + micro-grid reticle where cursor touches particle surface
    this.auraUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uAccent: { value: new THREE.Color(0x64f0dc) },
    };

    const auraMat = new THREE.ShaderMaterial({
      uniforms: this.auraUniforms,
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
        uniform vec3 uAccent;
        varying vec2 vUv;

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p);
          if (d > 1.0) discard;

          float softGlow = exp(-d * d * 4.5) * 0.38;
          float ring = exp(-pow((d - 0.56) * 14.0, 2.0)) * 0.52;

          // Micro force-field grid inside the cursor halo
          vec2 g = abs(fract((p * 6.0) - 0.5) - 0.5) / 0.06;
          float gridLine = 1.0 - min(min(g.x, g.y), 1.0);
          float gridMask = smoothstep(0.85, 0.15, d) * gridLine * 0.32;

          vec3 col = mix(vec3(0.75, 0.94, 1.0), uAccent, 0.55);
          float a = (softGlow + ring + gridMask) * uOpacity;
          gl_FragColor = vec4(col, a);
        }
      `,
    });

    this.cursorAura = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), auraMat);
    this.cursorAura.renderOrder = 10;
    this.group.add(this.cursorAura);
  }

  _runPass(material, targetRT) {
    this.simQuad.material = material;
    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(targetRT);
    this.renderer.render(this.simScene, this.simCamera);
    this.renderer.setRenderTarget(prevTarget);
  }

  _setTargetDataset(index, resetPositions = false) {
    const prod = this.products[index];
    const posTex = this.targetTextures.get(prod.id);
    const normTex = this.normalTextures.get(prod.id);
    if (!posTex || !normTex) return;

    this.velUniforms.uTargetTex.value = posTex;
    this.velUniforms.uNormTex.value = normTex;
    this.posUniforms.uTargetTex.value = posTex;
    this.renderUniforms.uNormTex.value = normTex;

    if (resetPositions) {
      this.initPosMat.uniforms.uInitTex.value = posTex;
      this._runPass(this.initPosMat, this.posRT[0]);
      this._runPass(this.initPosMat, this.posRT[1]);
      this._runPass(this.initVelMat, this.velRT[0]);
      this._runPass(this.initVelMat, this.velRT[1]);
    }
  }

  async loadPointClouds(onProgress) {
    let loaded = 0;
    const total = this.products.length;

    await Promise.all(
      this.products.map(async (prod, idx) => {
        try {
          const resp = await fetch(prod.pointsUrl);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const buf = await resp.arrayBuffer();
          const raw = new Float32Array(buf);
          if (Math.floor(raw.length / 7) < 100) throw new Error('Invalid point buffer');
          this._buildDataTextures(prod.id, raw);
          if (idx === this.activeIndex) {
            this._setTargetDataset(idx, false);
          }
        } catch {
          // Keep procedural fallback silently
        } finally {
          loaded += 1;
          if (onProgress) onProgress(loaded / total);
        }
      })
    );
  }

  morphTo(index, colorway) {
    const changed = index !== this.activeIndex;
    this.activeIndex = index;
    this._setTargetDataset(index, false);
    if (changed) {
      this.morphBurst = 1.0;
    }
    const prod = this.products[index];
    this.targetAccent.set(prod.particleAccent || '#00d2b4');
    if (colorway && colorway.particle) {
      this.targetTint.set(colorway.particle);
    } else {
      this.targetTint.set(prod.particleTint);
    }
  }

  setColorway(colorway) {
    if (!colorway) return;
    if (colorway.particle) this.targetTint.set(colorway.particle);
    if (colorway.accent) this.targetAccent.set(colorway.accent);
  }

  setMaterializeTarget(val) {
    this.targetMaterialize = Math.max(0, Math.min(1, val));
  }

  setCollapsed(collapsed) {
    this.targetCollapse = collapsed ? 1.0 : 0.0;
  }

  setRevealed(revealed) {
    this.targetReveal = revealed ? 1.0 : 0.0;
  }

  setHoldCharge(val) {
    this.holdCharge = val;
  }

  setPointerWorld(worldPos, active, dt, cameraQuat) {
    if (active && worldPos) {
      const local = this.group.worldToLocal(worldPos.clone());
      if (this.pointerActive < 0.05) {
        this.prevPointerLocal.copy(local);
        this.pointerLocal.copy(local);
        this.pointerVelLocal.set(0, 0, 0);
      } else {
        const safeDt = Math.max(dt, 0.008);
        const instantVel = local.clone().sub(this.prevPointerLocal).divideScalar(safeDt);
        instantVel.clampLength(0, 18);
        this.pointerVelLocal.lerp(instantVel, 0.45);
        this.prevPointerLocal.copy(this.pointerLocal);
        this.pointerLocal.lerp(local, 0.65);
      }
      this.pointerActive = Math.min(1.0, this.pointerActive + dt * 10.0);

      // Position & billboard the local cursor force-field aura right on the bag surface
      const nearBag = local.length() < 1.65 && this.materialize < 0.72 && this.collapse < 0.2 && this.reveal > 0.4;
      this.cursorAura.position.copy(this.pointerLocal);
      if (cameraQuat) {
        this.cursorAura.quaternion.copy(this.group.quaternion).invert().multiply(cameraQuat);
      }
      const targetAura = nearBag ? (0.48 + Math.min(0.45, this.pointerVelLocal.length() * 0.06)) : 0.0;
      this.auraUniforms.uOpacity.value += (targetAura - this.auraUniforms.uOpacity.value) * Math.min(1, dt * 10);
    } else {
      this.pointerActive = Math.max(0.0, this.pointerActive - dt * 5.0);
      this.pointerVelLocal.multiplyScalar(0.82);
      this.auraUniforms.uOpacity.value *= 0.85;
    }
  }

  update(time, dt, rotX, rotY, bobY) {
    this.materialize += (this.targetMaterialize - this.materialize) * Math.min(1, dt * 4.2);
    this.collapse += (this.targetCollapse - this.collapse) * Math.min(1, dt * 4.5);
    this.reveal += (this.targetReveal - this.reveal) * Math.min(1, dt * 3.2);
    this.morphBurst = Math.max(0, this.morphBurst - dt * 2.2);

    this.currentTint.lerp(this.targetTint, Math.min(1, dt * 5.0));
    this.currentAccent.lerp(this.targetAccent, Math.min(1, dt * 5.0));

    // 1. Ping-Pong GPU Physics Integration (Velocity -> Position)
    const readIdx = this.ping;
    const writeIdx = 1 - this.ping;

    this.velUniforms.uPosTex.value = this.posRT[readIdx].texture;
    this.velUniforms.uVelTex.value = this.velRT[readIdx].texture;
    this.velUniforms.uDt.value = dt;
    this.velUniforms.uTime.value = time;
    this.velUniforms.uMousePos.value.copy(this.pointerLocal);
    this.velUniforms.uMouseVel.value.copy(this.pointerVelLocal);
    this.velUniforms.uMouseActive.value = this.pointerActive;
    this.velUniforms.uMorphBurst.value = this.morphBurst;
    this.velUniforms.uCollapse.value = this.collapse;
    this.velUniforms.uReveal.value = this.reveal;
    this.velUniforms.uMaterialize.value = this.materialize;
    this._runPass(this.velMat, this.velRT[writeIdx]);

    this.posUniforms.uPosTex.value = this.posRT[readIdx].texture;
    this.posUniforms.uVelTex.value = this.velRT[writeIdx].texture;
    this.posUniforms.uDt.value = dt;
    this._runPass(this.posMat, this.posRT[writeIdx]);

    this.ping = writeIdx;

    // 2. Bind latest FBO textures to 28,224 3D instanced micro-voxels
    this.renderUniforms.uPosTex.value = this.posRT[writeIdx].texture;
    this.renderUniforms.uVelTex.value = this.velRT[writeIdx].texture;
    this.renderUniforms.uTime.value = time;
    this.renderUniforms.uMaterialize.value = this.materialize;
    this.renderUniforms.uCollapse.value = this.collapse;
    this.renderUniforms.uReveal.value = this.reveal;
    this.renderUniforms.uTint.value.copy(this.currentTint);
    this.renderUniforms.uAccent.value.copy(this.currentAccent);

    this.auraUniforms.uTime.value = time;
    this.auraUniforms.uAccent.value.copy(this.currentAccent);

    this.group.position.y = 0.36 + bobY * (1.0 - this.collapse);
    this.group.rotation.x = rotX * (1.0 - this.collapse);
    this.group.rotation.y = rotY * (1.0 - this.collapse);
    this.group.visible = this.reveal > 0.01;
  }
}
