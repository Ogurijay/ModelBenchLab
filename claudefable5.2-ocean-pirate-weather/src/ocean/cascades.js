// 把波库烘焙成四张周期位移/导数贴片（MRT），并在最大贴片上累积雅可比泡沫。
import * as THREE from 'three';
import { Pass, FS_VERT, FS_VERT_RAW } from '../core/util.js';
import { CASCADES, MAXN } from './waves.js';

const CASCADE_FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uWaves; uniform int uRow; uniform int uCount;
in vec2 vUv;
layout(location=0) out vec4 o0; // Dx, h, Dz, dDx/dz
layout(location=1) out vec4 o1; // dh/dx, dh/dz, dDx/dx, dDz/dz
void main(){
  vec3 D = vec3(0.); float Dxz = 0.; vec4 Gd = vec4(0.);
  for(int i=0;i<uCount;i++){
    vec4 a = texelFetch(uWaves, ivec2(i,uRow), 0);
    vec4 b = texelFetch(uWaves, ivec2(i,uRow+1), 0);
    float th = 6.28318530718*(a.x*vUv.x + a.y*vUv.y) + a.w;
    float s = sin(th)*a.z, c = cos(th)*a.z;
    D += vec3(-b.z*s, c, -b.w*s);
    Gd.xy -= s*b.xy;
    Gd.z -= b.z*b.x*c;
    Gd.w -= b.w*b.y*c;
    Dxz -= b.z*b.y*c;
  }
  o0 = vec4(D, Dxz); o1 = Gd;
}`;

const FOAM_FRAG = /* glsl */ `
uniform sampler2D uPrev, uG0, uG1, uD0, uD1;
uniform float uChop, uThr, uDecay, uGain, uRatio;
varying vec2 vUv;
void main(){
  vec4 g0 = texture2D(uG0, vUv), g1 = texture2D(uG1, vUv*uRatio);
  float dxz = texture2D(uD0, vUv).a + texture2D(uD1, vUv*uRatio).a;
  float jxx = 1.+uChop*(g0.z+g1.z), jzz = 1.+uChop*(g0.w+g1.w), jxz = uChop*dxz;
  float J = jxx*jzz - jxz*jxz;
  float prev = texture2D(uPrev, vUv).r*uDecay;
  float inj = clamp((uThr - J)*uGain, 0., 1.);
  gl_FragColor = vec4(max(prev, inj), J, 0., 1.);
}`;

export class Cascades {
  constructor(renderer, bank, size = 256) {
    this.bank = bank;
    this.size = size;
    this.waveTex = new THREE.DataTexture(bank.data, MAXN, 8, THREE.RGBAFormat, THREE.FloatType);
    this.waveTex.minFilter = this.waveTex.magFilter = THREE.NearestFilter;
    this.waveTex.needsUpdate = true;

    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mk = (s, count) => {
      const rt = new THREE.WebGLRenderTarget(s, s, {
        count, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
      });
      for (const t of rt.textures) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = true; t.anisotropy = aniso;
      }
      return rt;
    };
    this.rts = CASCADES.map(() => mk(size, 2));
    this.disp = this.rts.map((r) => r.textures[0]);
    this.grad = this.rts.map((r) => r.textures[1]);

    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uWaves: { value: this.waveTex }, uRow: { value: 0 }, uCount: { value: 0 } },
      vertexShader: 'precision highp float;\n' + FS_VERT_RAW,
      fragmentShader: CASCADE_FRAG,
      depthTest: false, depthWrite: false,
    });
    this.pass = new Pass(this.mat);

    this.foamA = mk(512, 1);
    this.foamB = mk(512, 1);
    this.foamMat = new THREE.ShaderMaterial({
      uniforms: {
        uPrev: { value: null }, uG0: { value: this.grad[0] }, uG1: { value: this.grad[1] },
        uD0: { value: this.disp[0] }, uD1: { value: this.disp[1] },
        uChop: { value: 1 }, uThr: { value: 0.5 }, uDecay: { value: 0.98 }, uGain: { value: 7 },
        uRatio: { value: CASCADES[0].L / CASCADES[1].L },
      },
      vertexShader: FS_VERT, fragmentShader: FOAM_FRAG, depthTest: false, depthWrite: false,
    });
    this.foamPass = new Pass(this.foamMat);
    this.foam = this.foamA.texture;
  }

  update(renderer, dt, p) {
    this.waveTex.needsUpdate = true;
    const u = this.mat.uniforms;
    for (let c = 0; c < 4; c++) {
      u.uRow.value = c * 2;
      u.uCount.value = this.bank.counts[c];
      this.pass.render(renderer, this.rts[c]);
    }
    const f = this.foamMat.uniforms;
    f.uPrev.value = this.foamA.texture;
    f.uChop.value = p.chop;
    f.uThr.value = p.foamThr;
    f.uDecay.value = Math.exp(-dt / p.foamLife);
    this.foamPass.render(renderer, this.foamB);
    const t = this.foamA; this.foamA = this.foamB; this.foamB = t;
    this.foam = this.foamA.texture;
  }
}
