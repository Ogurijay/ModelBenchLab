// WebGL2 三级 Cascade Stockham FFT 海洋管线 + 雅可比行列式泡沫乒乓累积
import * as THREE from 'three';
import { REPEAT_PERIOD } from './spectrum.js';

const FULLSCREEN_VERT = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Pass 1: 频谱时间演化，同时输出 2 张 RGBA16F 纹理 (MRT):
// out0: xy = Dx + i Dy, zw = Dz + i dDy/dx
// out1: xy = dDy/dz + i dDx/dx, zw = dDz/dz + i dDx/dz
const EVOLVE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D uH0;
uniform sampler2D uOmega;
uniform float uN;
uniform float uL;
uniform float uTime;

layout(location = 0) out vec4 out0;
layout(location = 1) out vec4 out1;

vec2 cmul(vec2 a, vec2 b) {
  return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

void main() {
  ivec2 coord = ivec2(gl_FragCoord.xy);
  float halfN = 0.5 * uN;
  vec2 n = vec2(float(coord.x) - halfN, float(coord.y) - halfN);
  float dk = 6.28318530718 / uL;
  vec2 kVec = n * dk;
  float kLen = length(kVec);

  vec4 h0Data = texelFetch(uH0, coord, 0);
  float w = texelFetch(uOmega, coord, 0).r;
  float wt = w * uTime;
  vec2 expPos = vec2(cos(wt), sin(wt));
  vec2 expNeg = vec2(expPos.x, -expPos.y);

  // h~(k, t) = h0(k) e^{iwt} + h0^*(-k) e^{-iwt}
  vec2 hTilde = cmul(h0Data.xy, expPos) + cmul(h0Data.zw, expNeg);

  vec2 invK = kLen > 1e-6 ? (kVec / kLen) : vec2(0.0);

  vec2 minusIh = vec2(hTilde.y, -hTilde.x);
  vec2 plusIh  = vec2(-hTilde.y, hTilde.x);

  vec2 Dx = invK.x * minusIh;
  vec2 Dy = hTilde;
  vec2 Dz = invK.y * minusIh;

  vec2 dDy_dx = kVec.x * plusIh;
  vec2 dDy_dz = kVec.y * plusIh;
  vec2 dDx_dx = -kVec.x * invK.x * hTilde;
  vec2 dDz_dz = -kVec.y * invK.y * hTilde;
  vec2 dDx_dz = -kVec.y * invK.x * hTilde;

  // 将两路实数场 f, g 打包为 f + i*g:
  vec2 ch0 = Dx + vec2(-Dy.y, Dy.x);
  vec2 ch1 = Dz + vec2(-dDy_dx.y, dDy_dx.x);
  vec2 ch2 = dDy_dz + vec2(-dDx_dx.y, dDx_dx.x);
  vec2 ch3 = dDz_dz + vec2(-dDx_dz.y, dDx_dz.x);

  out0 = vec4(ch0, ch1);
  out1 = vec4(ch2, ch3);
}
`;

// Pass 2: Stockham 蝶形逆 FFT 单步 (支持水平/垂直两方向，双 MRT 同步变换)
const BUTTERFLY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uIn0;
uniform sampler2D uIn1;
uniform int uN;
uniform int uStage;
uniform int uDirection; // 0 = horizontal, 1 = vertical

layout(location = 0) out vec4 out0;
layout(location = 1) out vec4 out1;

vec2 cmul(vec2 a, vec2 b) {
  return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

void main() {
  ivec2 coord = ivec2(gl_FragCoord.xy);
  int idx = uDirection == 0 ? coord.x : coord.y;
  int halfN = uN >> 1;
  int m = 1 << uStage;
  int m2 = m << 1;

  int r = idx & (m2 - 1);
  int k = r & (m - 1);
  int group = idx >> (uStage + 1);
  int p = group * m + k;
  bool isTop = (r >= m);

  float angle = 3.14159265359 * float(k) / float(m);
  vec2 w = vec2(cos(angle), sin(angle));

  ivec2 c0 = uDirection == 0 ? ivec2(p, coord.y) : ivec2(coord.x, p);
  ivec2 c1 = uDirection == 0 ? ivec2(p + halfN, coord.y) : ivec2(coord.x, p + halfN);

  vec4 a0 = texelFetch(uIn0, c0, 0);
  vec4 b0 = texelFetch(uIn0, c1, 0);
  vec4 a1 = texelFetch(uIn1, c0, 0);
  vec4 b1 = texelFetch(uIn1, c1, 0);

  vec2 bw0_xy = cmul(b0.xy, w);
  vec2 bw0_zw = cmul(b0.zw, w);
  vec2 bw1_xy = cmul(b1.xy, w);
  vec2 bw1_zw = cmul(b1.zw, w);

  if (!isTop) {
    out0 = vec4(a0.xy + bw0_xy, a0.zw + bw0_zw);
    out1 = vec4(a1.xy + bw1_xy, a1.zw + bw1_zw);
  } else {
    out0 = vec4(a0.xy - bw0_xy, a0.zw - bw0_zw);
    out1 = vec4(a1.xy - bw1_xy, a1.zw - bw1_zw);
  }
}
`;

// Pass 3: 中心化符号修正 + 雅可比行列式泡沫乒乓累积
// 严格仅在波峰且雅可比 J < uFoamBias 时按 uDt 速率注入泡沫，杜绝全海面饱和泛白！
const COMBINE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D uFft0;
uniform sampler2D uFft1;
uniform sampler2D uPrevDisp;
uniform float uChoppiness;
uniform float uFoamBias;
uniform float uFoamDecay;
uniform float uFoamGain;
uniform float uDt;

layout(location = 0) out vec4 outDisp;
layout(location = 1) out vec4 outDeriv;

void main() {
  ivec2 coord = ivec2(gl_FragCoord.xy);
  float signFlip = ((coord.x + coord.y) & 1) == 1 ? -1.0 : 1.0;

  vec4 f0 = texelFetch(uFft0, coord, 0) * signFlip;
  vec4 f1 = texelFetch(uFft1, coord, 0) * signFlip;

  float Dx     = f0.x * uChoppiness;
  float Dy     = f0.y;
  float Dz     = f0.z * uChoppiness;
  float dDy_dx = f0.w;

  float dDy_dz = f1.x;
  float dDx_dx = f1.y * uChoppiness;
  float dDz_dz = f1.z * uChoppiness;
  float dDx_dz = f1.w * uChoppiness;

  // 雅可比行列式 J = (1 + dDx/dx)(1 + dDz/dz) - (dDx/dz)^2
  // 仅当波峰抬起 (Dy > 0.08) 且水平挤压翻卷 (J < uFoamBias) 时才产生浪冠破碎注入
  float J = (1.0 + dDx_dx) * (1.0 + dDz_dz) - dDx_dz * dDx_dz;
  float crestGate = smoothstep(0.05, 0.35, Dy);
  float injection = max(0.0, uFoamBias - J) * crestGate * uFoamGain;

  float prevFoam = texelFetch(uPrevDisp, coord, 0).w;
  float decayFactor = exp(-uDt / max(0.15, uFoamDecay));
  float foam = clamp(prevFoam * decayFactor + injection * uDt * 2.2, 0.0, 1.35);

  outDisp  = vec4(Dx, Dy, Dz, foam);
  outDeriv = vec4(dDy_dx, dDy_dz, dDx_dx, dDz_dz);
}
`;

function createDataTex2D(data, N, format, internalFormat) {
  const tex = new THREE.DataTexture(data, N, N, format, THREE.FloatType);
  tex.internalFormat = internalFormat;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createMRT(width, height, count, { mipmaps = false, filter = THREE.NearestFilter, wrap = THREE.ClampToEdgeWrapping, aniso = 1 } = {}) {
  const rt = new THREE.WebGLRenderTarget(width, height, {
    count,
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: mipmaps ? THREE.LinearMipmapLinearFilter : filter,
    magFilter: filter,
    wrapS: wrap,
    wrapT: wrap,
    generateMipmaps: mipmaps,
    depthBuffer: false,
    stencilBuffer: false
  });
  for (let i = 0; i < count; i++) {
    rt.textures[i].anisotropy = aniso;
  }
  return rt;
}

export class OceanGPU {
  constructor(renderer, cascades, { N = 256 } = {}) {
    this.renderer = renderer;
    this.N = N;
    this.stages = Math.round(Math.log2(N));

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 1);

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.BufferGeometry();
    quadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      -1, -1, 0,  1, -1, 0,  -1, 1, 0,
      -1,  1, 0,  1, -1, 0,   1, 1, 0
    ]), 3));

    this.evolveMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: EVOLVE_FRAG,
      uniforms: {
        uH0: { value: null },
        uOmega: { value: null },
        uN: { value: N },
        uL: { value: 240.0 },
        uTime: { value: 0.0 }
      },
      depthTest: false,
      depthWrite: false
    });

    this.butterflyMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BUTTERFLY_FRAG,
      uniforms: {
        uIn0: { value: null },
        uIn1: { value: null },
        uN: { value: N },
        uStage: { value: 0 },
        uDirection: { value: 0 }
      },
      depthTest: false,
      depthWrite: false
    });

    this.combineMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMBINE_FRAG,
      uniforms: {
        uFft0: { value: null },
        uFft1: { value: null },
        uPrevDisp: { value: null },
        uChoppiness: { value: 1.18 },
        uFoamBias: { value: 0.24 },
        uFoamDecay: { value: 1.15 },
        uFoamGain: { value: 1.0 },
        uDt: { value: 0.016 }
      },
      depthTest: false,
      depthWrite: false
    });

    this.quadMesh = new THREE.Mesh(quadGeo, this.evolveMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    this.ping = createMRT(N, N, 2);
    this.pong = createMRT(N, N, 2);

    this.cascadeStates = cascades.map((c) => {
      const h0Tex = createDataTex2D(c.h0, N, THREE.RGBAFormat, 'RGBA32F');
      const omegaTex = createDataTex2D(c.omega, N, THREE.RedFormat, 'R32F');
      const outA = createMRT(N, N, 2, {
        mipmaps: true,
        filter: THREE.LinearFilter,
        wrap: THREE.RepeatWrapping,
        aniso: maxAniso
      });
      const outB = createMRT(N, N, 2, {
        mipmaps: true,
        filter: THREE.LinearFilter,
        wrap: THREE.RepeatWrapping,
        aniso: maxAniso
      });
      return {
        L: c.L,
        h0Tex,
        omegaTex,
        outA,
        outB,
        front: outA,
        back: outB
      };
    });
  }

  updateCascadeData(cascades) {
    for (let i = 0; i < cascades.length; i++) {
      const st = this.cascadeStates[i];
      st.h0Tex.image.data.set(cascades[i].h0);
      st.h0Tex.needsUpdate = true;
      st.omegaTex.image.data.set(cascades[i].omega);
      st.omegaTex.needsUpdate = true;
    }
  }

  update(time, dt, { choppiness = 1.18, foamBias = 0.24, foamDecay = 1.15, foamGain = 1.0 } = {}) {
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    const tMod = ((time % REPEAT_PERIOD) + REPEAT_PERIOD) % REPEAT_PERIOD;
    // 为更高频的 Cascade 缩放 Choppiness，防止毛细级联过度挤压
    const chopFactors = [1.0, 0.58, 0.28];

    for (let c = 0; c < this.cascadeStates.length; c++) {
      const st = this.cascadeStates[c];

      this.quadMesh.material = this.evolveMat;
      this.evolveMat.uniforms.uH0.value = st.h0Tex;
      this.evolveMat.uniforms.uOmega.value = st.omegaTex;
      this.evolveMat.uniforms.uL.value = st.L;
      this.evolveMat.uniforms.uTime.value = tMod;
      renderer.setRenderTarget(this.ping);
      renderer.render(this.quadScene, this.quadCamera);

      this.quadMesh.material = this.butterflyMat;
      let src = this.ping;
      let dst = this.pong;

      for (let dir = 0; dir < 2; dir++) {
        this.butterflyMat.uniforms.uDirection.value = dir;
        for (let stage = 0; stage < this.stages; stage++) {
          this.butterflyMat.uniforms.uStage.value = stage;
          this.butterflyMat.uniforms.uIn0.value = src.textures[0];
          this.butterflyMat.uniforms.uIn1.value = src.textures[1];
          renderer.setRenderTarget(dst);
          renderer.render(this.quadScene, this.quadCamera);
          const tmp = src; src = dst; dst = tmp;
        }
      }

      this.quadMesh.material = this.combineMat;
      this.combineMat.uniforms.uFft0.value = src.textures[0];
      this.combineMat.uniforms.uFft1.value = src.textures[1];
      this.combineMat.uniforms.uPrevDisp.value = st.front.textures[0];
      this.combineMat.uniforms.uChoppiness.value = choppiness * (chopFactors[c] ?? 0.5);
      this.combineMat.uniforms.uFoamBias.value = foamBias;
      this.combineMat.uniforms.uFoamDecay.value = foamDecay;
      this.combineMat.uniforms.uFoamGain.value = foamGain;
      this.combineMat.uniforms.uDt.value = Math.min(0.05, Math.max(0.0, dt));

      renderer.setRenderTarget(st.back);
      renderer.render(this.quadScene, this.quadCamera);

      const tmpOut = st.front;
      st.front = st.back;
      st.back = tmpOut;
    }

    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
  }

  getDispTexture(c) {
    return this.cascadeStates[c].front.textures[0];
  }

  getDerivTexture(c) {
    return this.cascadeStates[c].front.textures[1];
  }
}
