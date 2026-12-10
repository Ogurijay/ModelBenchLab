// HDR 主缓冲（4×MSAA）→ 双重 Kawase 泛光 → ACES 色调映射 / 调色 / 暗角 / 颗粒 → 屏幕
import * as THREE from 'three';
import { Pass, FS_VERT } from '../core/util.js';

const PRE = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThr; varying vec2 vUv;
void main(){
  vec3 c = (texture2D(tSrc, vUv+uTexel*vec2(-.5,-.5)).rgb + texture2D(tSrc, vUv+uTexel*vec2(.5,-.5)).rgb
          + texture2D(tSrc, vUv+uTexel*vec2(-.5,.5)).rgb + texture2D(tSrc, vUv+uTexel*vec2(.5,.5)).rgb)*.25;
  c = min(c, vec3(24.));
  float l = max(c.r, max(c.g, c.b)), knee = uThr*0.6;
  float s = clamp(l - uThr + knee, 0., 2.*knee); s = s*s/(4.*knee + 1e-4);
  gl_FragColor = vec4(c*max(s, l-uThr)/max(l, 1e-4), 1.);
}`;
const DOWN = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb*4.;
  c += texture2D(tSrc, vUv-uTexel).rgb + texture2D(tSrc, vUv+uTexel).rgb
     + texture2D(tSrc, vUv+vec2(uTexel.x,-uTexel.y)).rgb + texture2D(tSrc, vUv-vec2(uTexel.x,-uTexel.y)).rgb;
  gl_FragColor = vec4(c/8., 1.);
}`;
const UP = /* glsl */ `
uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec2 h = uTexel*.5;
  vec3 c = texture2D(tSrc, vUv+vec2(-h.x*2.,0.)).rgb + texture2D(tSrc, vUv+vec2(h.x*2.,0.)).rgb
         + texture2D(tSrc, vUv+vec2(0.,h.y*2.)).rgb + texture2D(tSrc, vUv+vec2(0.,-h.y*2.)).rgb
         + (texture2D(tSrc, vUv+vec2(-h.x,h.y)).rgb + texture2D(tSrc, vUv+vec2(h.x,h.y)).rgb
          + texture2D(tSrc, vUv+vec2(h.x,-h.y)).rgb + texture2D(tSrc, vUv+vec2(-h.x,-h.y)).rgb)*2.;
  gl_FragColor = vec4(c/12. + texture2D(tAdd, vUv).rgb, 1.);
}`;
const FINAL = /* glsl */ `
uniform sampler2D tMain, tBloom;
uniform float uExposure, uBloom, uSat, uVig, uTime, uFlash;
uniform vec3 uTint;
varying vec2 vUv;
vec3 rrt(vec3 v){ vec3 a = v*(v+0.0245786)-0.000090537; vec3 b = v*(0.983729*v+0.4329510)+0.238081; return a/b; }
vec3 aces(vec3 c){
  const mat3 I = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
  const mat3 O = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
  return clamp(O*rrt(I*c), 0., 1.);
}
float h12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
void main(){
  vec3 c = texture2D(tMain, vUv).rgb + texture2D(tBloom, vUv).rgb*uBloom;
  c *= uExposure*(1. + uFlash*0.35);
  c *= uTint;
  vec2 q = vUv-.5; c *= 1. - uVig*dot(q,q)*1.6;
  c = aces(c/0.6);
  float l = dot(c, vec3(.2126,.7152,.0722));
  c = mix(vec3(l), c, uSat);
  c = mix(c*12.92, 1.055*pow(max(c, vec3(1e-5)), vec3(1./2.4))-0.055, step(0.0031308, c));
  c += (h12(gl_FragCoord.xy + fract(uTime)*91.7)-.5)*(1.6/255.);
  gl_FragColor = vec4(c, 1.);
}`;

const mat = (frag, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false });

export class Post {
  constructor(renderer, samples = 4) {
    this.renderer = renderer;
    this.levels = 5;
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const mk = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.down = Array.from({ length: this.levels }, mk);
    this.up = Array.from({ length: this.levels - 1 }, mk);
    this.pre = new Pass(mat(PRE, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 2.6 } }));
    this.dn = new Pass(mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }));
    this.upP = new Pass(mat(UP, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } }));
    this.final = new Pass(mat(FINAL, {
      tMain: { value: null }, tBloom: { value: null }, uExposure: { value: 1 }, uBloom: { value: 0.09 }, uSat: { value: 1 },
      uVig: { value: 0.55 }, uTime: { value: 0 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) },
    }));
  }
  setSize(w, h) {
    this.main.setSize(w, h);
    let x = w, y = h;
    for (let i = 0; i < this.levels; i++) {
      x = Math.max(2, x >> 1); y = Math.max(2, y >> 1);
      this.down[i].setSize(x, y);
      if (i < this.levels - 1) this.up[i].setSize(x, y);
    }
  }
  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    let u = this.pre.material.uniforms;
    u.tSrc.value = this.main.texture; u.uTexel.value.set(1 / this.main.width, 1 / this.main.height);
    this.pre.render(r, this.down[0]);
    u = this.dn.material.uniforms;
    for (let i = 1; i < this.levels; i++) {
      u.tSrc.value = this.down[i - 1].texture; u.uTexel.value.set(1 / this.down[i - 1].width, 1 / this.down[i - 1].height);
      this.dn.render(r, this.down[i]);
    }
    u = this.upP.material.uniforms;
    let src = this.down[this.levels - 1];
    for (let i = this.levels - 2; i >= 0; i--) {
      u.tSrc.value = src.texture; u.tAdd.value = this.down[i].texture; u.uTexel.value.set(1 / src.width, 1 / src.height);
      this.upP.render(r, this.up[i]);
      src = this.up[i];
    }
    u = this.final.material.uniforms;
    u.tMain.value = this.main.texture; u.tBloom.value = this.up[0].texture;
    this.final.render(r, null);
  }
}
