import * as THREE from 'three';
import { Pass, FS_VERT } from './util.js';

// 可平铺噪声图集（GPU 一次性生成）
// R: Perlin fbm（云体/阵风） G: Worley fbm（泡沫气泡/云侵蚀） B: 高频 Worley  A: 另一组 Perlin fbm
const FRAG = /* glsl */ `
varying vec2 vUv;
float h12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 h22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float gn(vec2 p, float per, float seed){
  vec2 i=floor(p), f=fract(p); vec2 u=f*f*f*(f*(f*6.-15.)+10.);
  #define GR(o) dot(h22(mod(i+o,per)+seed)*2.-1., f-o)
  float a=GR(vec2(0,0)), b=GR(vec2(1,0)), c=GR(vec2(0,1)), d=GR(vec2(1,1));
  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}
float fbm(vec2 uv, float per, float seed){
  float s=0., a=.5, n=0.;
  for(int k=0;k<6;k++){ s+=a*gn(uv*per,per,seed); n+=a; a*=.52; per*=2.; }
  return clamp(.5+.5*s/n*1.9,0.,1.);
}
float worley(vec2 uv, float per, float seed){
  vec2 p=uv*per, i=floor(p), f=fract(p); float d=1.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 o=vec2(x,y); vec2 c=h22(mod(i+o,per)+seed); d=min(d,length(o+c-f));
  }
  return clamp(1.-d,0.,1.);
}
void main(){
  float r=fbm(vUv,4.,11.);
  float g=worley(vUv,6.,3.)*.55+worley(vUv,12.,5.)*.3+worley(vUv,24.,7.)*.15;
  float b=worley(vUv,20.,9.)*.6+worley(vUv,40.,13.)*.4;
  float a=fbm(vUv,7.,29.);
  gl_FragColor=vec4(r,g,b,a);
}`;

export function createNoiseTexture(renderer, size = 512) {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    depthBuffer: false,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
  });
  rt.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const pass = new Pass(new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false }));
  pass.render(renderer, rt);
  renderer.setRenderTarget(null);
  pass.material.dispose();
  return rt.texture;
}
