import * as THREE from 'three';

const MAX_IMPULSES = 8;

const SIM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const SIM_FRAG = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPrevTex;
uniform vec2 uSimCenter;
uniform vec2 uDeltaUv;
uniform float uSimSize;
uniform float uTexelUv;
uniform float uDt;
uniform vec2 uWindVec;

uniform int uImpulseCount;
uniform vec4 uImpulses[${MAX_IMPULSES}];     // x, z, radius, heightImpulse
uniform vec4 uImpulseExtra[${MAX_IMPULSES}]; // vx, vz, foamInject, biolumInject

void main() {
  // 随滑动窗口平移采样上一帧 + 边界平滑衰减
  vec2 prevUv = vUv + uDeltaUv;
  vec2 prevUvL = prevUv - vec2(uTexelUv, 0.0);
  vec2 prevUvR = prevUv + vec2(uTexelUv, 0.0);
  vec2 prevUvD = prevUv - vec2(0.0, uTexelUv);
  vec2 prevUvU = prevUv + vec2(0.0, uTexelUv);

  // 窗口边缘 8% 区域平滑归零，杜绝边界反射伪影
  vec2 edgeDist = min(vUv, 1.0 - vUv);
  float borderMask = smoothstep(0.01, 0.085, min(edgeDist.x, edgeDist.y));
  float inBounds = step(0.002, prevUv.x) * step(prevUv.x, 0.998)
                 * step(0.002, prevUv.y) * step(prevUv.y, 0.998);

  vec4 c0 = texture2D(uPrevTex, clamp(prevUv, 0.001, 0.999)) * inBounds;
  float hL = texture2D(uPrevTex, clamp(prevUvL, 0.001, 0.999)).r * inBounds;
  float hR = texture2D(uPrevTex, clamp(prevUvR, 0.001, 0.999)).r * inBounds;
  float hD = texture2D(uPrevTex, clamp(prevUvD, 0.001, 0.999)).r * inBounds;
  float hU = texture2D(uPrevTex, clamp(prevUvU, 0.001, 0.999)).r * inBounds;

  float hCurr = c0.r;
  float hPrev = c0.g;

  // 二维显式阻尼波动方程 (CFL 稳定系数 c^2 = 0.27 < 0.5)
  float laplacian = (hL + hR + hD + hU - 4.0 * hCurr);
  float hNext = (2.0 * hCurr - hPrev + 0.275 * laplacian) * 0.986;

  // 泡沫随表面风速轻微平流与指数消散（产生真实收束的船尾拖尾海沫）
  vec2 foamAdvUv = clamp(prevUv - (uWindVec * 0.28 * uDt) / uSimSize, 0.001, 0.999);
  vec4 advSample = texture2D(uPrevTex, foamAdvUv) * inBounds;
  float foam = mix(c0.b, advSample.b, 0.60) * exp(-uDt * 0.96);
  float biolum = mix(c0.a, advSample.a, 0.55) * exp(-uDt * 0.82);

  // 世界坐标还原，注入船首排开波、螺旋桨尾流、鼠标划水与浮体落水冲量
  vec2 worldXZ = uSimCenter + (vUv - 0.5) * uSimSize;

  for (int i = 0; i < ${MAX_IMPULSES}; i++) {
    if (i >= uImpulseCount) break;
    vec4 imp = uImpulses[i];
    vec4 ext = uImpulseExtra[i];
    vec2 diff = worldXZ - imp.xy;
    float r = max(imp.z, 0.25);
    float d2 = dot(diff, diff) / (r * r);
    if (d2 < 6.5) {
      float gauss = exp(-d2 * 1.45);
      // 运动物体偶极排浪项：前方推起首波，后方形成凹槽从而自然展开为 Kelvin V 字尾迹
      float speed = length(ext.xy);
      float dipole = 0.0;
      if (speed > 0.25) {
        vec2 moveDir = ext.xy / speed;
        dipole = dot(diff / r, moveDir) * gauss * 1.35;
      }
      hNext += (imp.w * gauss + abs(imp.w) * dipole * 0.55);
      foam = clamp(foam + ext.z * gauss, 0.0, 1.35);
      biolum = clamp(biolum + ext.w * gauss, 0.0, 1.5);
    }
  }

  hNext = clamp(hNext, -1.35, 1.35) * borderMask;
  hCurr = clamp(hCurr, -1.35, 1.35) * borderMask;
  foam *= borderMask;
  biolum *= borderMask;

  gl_FragColor = vec4(hNext, hCurr, foam, biolum);
}
`;

export class WakeRippleSim {
  constructor(renderer, size = 512, worldSpan = 180.0) {
    this.renderer = renderer;
    this.size = size;
    this.worldSpan = worldSpan;
    this.texelWorld = worldSpan / size;
    this.supported = false;

    this.center = new THREE.Vector2(0, 0);
    this._impulses = [];

    // 兜底空纹理（当环境极端缺少浮点 FBO 支持时使用）
    const emptyBytes = new Uint8Array([0, 0, 0, 0]);
    this.fallbackTexture = new THREE.DataTexture(emptyBytes, 1, 1, THREE.RGBAFormat);
    this.fallbackTexture.needsUpdate = true;

    this._initTargets();
  }

  _initTargets() {
    const gl = this.renderer.getContext();
    const isWebGL2 = this.renderer.capabilities.isWebGL2;
    if (!isWebGL2) return;

    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    const hasHalfLinear =
      gl.getExtension('OES_texture_half_float_linear') ||
      gl.getExtension('OES_texture_float_linear') ||
      isWebGL2;

    const rtOpts = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: hasHalfLinear ? THREE.LinearFilter : THREE.NearestFilter,
      magFilter: hasHalfLinear ? THREE.LinearFilter : THREE.NearestFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.rtA = new THREE.WebGLRenderTarget(this.size, this.size, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(this.size, this.size, rtOpts);

    // 校验 Framebuffer 完整性
    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.rtA);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    this.renderer.setRenderTarget(prevTarget);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      this.rtA.dispose();
      this.rtB.dispose();
      this.supported = false;
      return;
    }

    this.supported = true;

    this.uniforms = {
      uPrevTex: { value: this.rtA.texture },
      uSimCenter: { value: this.center.clone() },
      uDeltaUv: { value: new THREE.Vector2(0, 0) },
      uSimSize: { value: this.worldSpan },
      uTexelUv: { value: 1.0 / this.size },
      uDt: { value: 0.016 },
      uWindVec: { value: new THREE.Vector2(5, 3) },
      uImpulseCount: { value: 0 },
      uImpulses: {
        value: Array.from({ length: MAX_IMPULSES }, () => new THREE.Vector4()),
      },
      uImpulseExtra: {
        value: Array.from({ length: MAX_IMPULSES }, () => new THREE.Vector4()),
      },
    };

    this.simMaterial = new THREE.ShaderMaterial({
      vertexShader: SIM_VERT,
      fragmentShader: SIM_FRAG,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
    });

    this.simScene = new THREE.Scene();
    this.simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.simMaterial);
    quad.frustumCulled = false;
    this.simScene.add(quad);

    // 清空两个缓冲目标
    const oldClearColor = this.renderer.getClearColor(new THREE.Color());
    const oldClearAlpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0.0);
    this.renderer.setRenderTarget(this.rtA);
    this.renderer.clear(true, false, false);
    this.renderer.setRenderTarget(this.rtB);
    this.renderer.clear(true, false, false);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setClearColor(oldClearColor, oldClearAlpha);
  }

  /**
   * 添加一处水面动力学扰动（船首尾浪、鼠标划水、浮物入水、雨滴）
   */
  addImpulse({
    x,
    z,
    radius = 1.6,
    strength = -0.22,
    vx = 0,
    vz = 0,
    foam = 0.35,
    biolum = 0.45,
  }) {
    if (!this.supported) return;
    if (this._impulses.length >= MAX_IMPULSES) {
      // 保留前两个船体主尾迹槽位，替换最旧的次要冲量
      this._impulses.splice(2, 1);
    }
    this._impulses.push({ x, z, radius, strength, vx, vz, foam, biolum });
  }

  update(dt, focusX, focusZ, windVx = 4.0, windVz = 2.5) {
    if (!this.supported) {
      this._impulses.length = 0;
      return;
    }

    const clampedDt = Math.min(0.05, Math.max(0.004, dt));

    // 对齐纹素整数倍平移窗口中心，避免重采样模糊耗散
    const snappedX = Math.round(focusX / this.texelWorld) * this.texelWorld;
    const snappedZ = Math.round(focusZ / this.texelWorld) * this.texelWorld;

    const dx = snappedX - this.center.x;
    const dz = snappedZ - this.center.y;
    this.center.set(snappedX, snappedZ);

    this.uniforms.uSimCenter.value.copy(this.center);
    this.uniforms.uDeltaUv.value.set(dx / this.worldSpan, dz / this.worldSpan);
    this.uniforms.uDt.value = clampedDt;
    this.uniforms.uWindVec.value.set(windVx, windVz);

    const count = Math.min(MAX_IMPULSES, this._impulses.length);
    this.uniforms.uImpulseCount.value = count;
    for (let i = 0; i < count; i++) {
      const imp = this._impulses[i];
      this.uniforms.uImpulses.value[i].set(imp.x, imp.z, imp.radius, imp.strength);
      this.uniforms.uImpulseExtra.value[i].set(imp.vx, imp.vz, imp.foam, imp.biolum);
    }

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;

    // Step 1: 带窗口平移与外部冲量
    this.uniforms.uPrevTex.value = this.rtA.texture;
    this.renderer.setRenderTarget(this.rtB);
    this.renderer.render(this.simScene, this.simCamera);

    // Step 2: 纯传播子步，提升波速与尾迹平滑度（零冲量、零窗口偏移、零额外时间衰减）
    this.uniforms.uDeltaUv.value.set(0, 0);
    this.uniforms.uImpulseCount.value = 0;
    this.uniforms.uDt.value = 0.0;
    this.uniforms.uPrevTex.value = this.rtB.texture;
    this.renderer.setRenderTarget(this.rtA);
    this.renderer.render(this.simScene, this.simCamera);

    this.renderer.autoClear = prevAutoClear;
    this.renderer.setRenderTarget(prevTarget);

    this._impulses.length = 0;
  }

  get texture() {
    return this.supported ? this.rtA.texture : this.fallbackTexture;
  }
}
