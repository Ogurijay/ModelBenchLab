// 大气散射 LUT + 体积云天穹 + 环境立方体（海面反射 / 船体 IBL 共用）
import * as THREE from 'three';
import { Pass, FS_VERT, TRI } from '../core/util.js';

const ATMO = /* glsl */ `
const float PI = 3.14159265;
const float RE = 6360e3, RA = 6420e3;
const vec3 BR = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const vec3 BO = vec3(0.65e-6, 1.881e-6, 0.085e-6);
vec2 rsi(vec3 ro, vec3 rd, float r){ float b=dot(ro,rd), c=dot(ro,ro)-r*r, h=b*b-c; if(h<0.) return vec2(1e9,-1e9); h=sqrt(h); return vec2(-b-h,-b+h); }
vec3 dens(float h){ return vec3(exp(-h/8000.), exp(-h/1200.), max(0., 1.-abs(h-25000.)/15000.)); }
vec3 odTo(vec3 p, vec3 l){ float t=rsi(p,l,RA).y; float ds=t/6.; vec3 od=vec3(0.); for(int i=0;i<6;i++){ vec3 q=p+l*(float(i)+.5)*ds; od+=dens(length(q)-RE)*ds; } return od; }
vec3 scatter(vec3 rd, vec3 l, float I, float bm){
  vec3 ro = vec3(0., RE+20., 0.); float t1 = rsi(ro,rd,RA).y;
  vec3 od = vec3(0.), sR = vec3(0.), sM = vec3(0.); float tp = 0.;
  for(int i=0;i<16;i++){
    float tn = t1*pow((float(i)+1.)/16., 2.); float ds = tn-tp; vec3 p = ro+rd*(tp+ds*.5); tp = tn;
    vec3 d = dens(length(p)-RE)*ds; od += d;
    vec2 g = rsi(p,l,RE); if(g.x>0. && g.y>g.x) continue; // 地影
    vec3 ol = odTo(p,l);
    vec3 att = exp(-(BR*(od.x+ol.x) + bm*1.1*(od.y+ol.y) + BO*(od.z+ol.z)));
    sR += d.x*att; sM += d.y*att;
  }
  float mu = dot(rd,l), g = 0.76;
  float pR = 3./(16.*PI)*(1.+mu*mu);
  float pM = 3./(8.*PI)*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu, 1.5));
  return I*(sR*BR*pR*1.35 + sM*bm*pM);
}`;

const LUT_FRAG = /* glsl */ `
uniform vec3 uSunDir, uMoonDir; uniform float uSunI, uMoonI, uHaze;
varying vec2 vUv;
${ATMO}
void main(){
  float az = (vUv.x-.5)*2.*PI; float el = vUv.y*vUv.y*.5*PI;
  vec3 rd = vec3(cos(el)*cos(az), sin(el), cos(el)*sin(az));
  float bm = 4e-6*uHaze;
  vec3 c = scatter(rd, uSunDir, uSunI, bm) + scatter(rd, uMoonDir, uMoonI, bm);
  c += vec3(0.0009, 0.0013, 0.0026); // 夜空气辉
  gl_FragColor = vec4(c, 1.);
}`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  gl_Position = vec4(position.xy, 1., 1.);
  vec4 vp = inverse(projectionMatrix)*vec4(position.xy, 1., 1.);
  vDir = transpose(mat3(viewMatrix))*(vp.xyz/vp.w);
}`;

const SKY_FRAG = /* glsl */ `
uniform sampler2D uLut, uNoise;
uniform vec3 uSunDir, uMoonDir, uLightDir, uLightCol, uSunDisk, uMoonCol, uFlashDir, uAmbTop, uAmbBot;
uniform float uCover, uDensity, uDark, uFlash, uNight, uFogK, uTime;
uniform vec2 uCloudOff;
varying vec3 vDir;
const float PI = 3.14159265;
const float RP = 180000., HB = 1300., HT = 3400.;

vec3 lut(vec3 d){
  float el = asin(clamp(d.y, 0., 1.));
  return texture2D(uLut, vec2(atan(d.z,d.x)/(2.*PI)+.5, sqrt(el/(.5*PI)))).rgb;
}
float shell(vec3 rd, float h){ float b = RP*rd.y; return -b + sqrt(b*b + 2.*RP*h + h*h); }
float hg(float mu, float g){ float g2=g*g; return (1.-g2)/pow(1.+g2-2.*g*mu, 1.5); }

float cdens(vec3 p, bool fine, out float hN){
  float alt = length(p + vec3(0.,RP,0.)) - RP;
  hN = (alt-HB)/(HT-HB);
  if(hN<0. || hN>1.) return 0.;
  vec2 q = p.xz*0.000045 + uCloudOff;
  float base = texture2D(uNoise, q).r*0.62 + texture2D(uNoise, q*3.1 + vec2(.37,.11) + uCloudOff*.6).a*0.38;
  float prof = smoothstep(0., .12, hN)*smoothstep(1., mix(.3, .7, uCover), hN);
  float th = mix(0.74, 0.16, uCover);
  float d = clamp((base*prof - th)*4.6, 0., 1.)*smoothstep(0., .08, uCover);
  if(fine && d>0.){
    float w = texture2D(uNoise, p.xz*0.00048 + vec2(alt*0.00027) + uCloudOff*5.).g;
    d = clamp(d - (1.-w)*0.42*(1.-d), 0., 1.);
  }
  return d*uDensity;
}

vec4 clouds(vec3 rd, float dither){
  if(rd.y < 0.004 || uCover < 0.01) return vec4(0.,0.,0.,1.);
  float t0 = shell(rd,HB), t1 = shell(rd,HT);
  float ds = (t1-t0)/float(CLOUD_STEPS);
  float t = t0 + ds*dither; vec3 col = vec3(0.); float T = 1.;
  float mu = dot(rd, uLightDir);
  float ph = mix(hg(mu,-0.2), hg(mu,0.72), 0.55);
  float fl = uFlash*pow(max(dot(normalize(rd.xz+1e-4), uFlashDir.xz), 0.), 3.);
  for(int i=0;i<CLOUD_STEPS;i++){
    vec3 p = rd*t; float hN; float d = cdens(p, true, hN);
    if(d > 1e-5){
      float od = 0., ls = 110., hh; vec3 lp = p;
      for(int j=0;j<LIGHT_STEPS;j++){ lp += uLightDir*ls; od += cdens(lp, false, hh)*ls; ls *= 1.9; }
      vec3 sun = uLightCol*(exp(-od) + 0.22*exp(-od*0.22))*ph*0.3;
      float occ = exp(-(d/uDensity)*(1.-hN)*(1.2 + 3.*uDark));
      float mott = texture2D(uNoise, p.xz*0.00011 + uCloudOff*1.4 + 0.5).a;
      vec3 amb = mix(uAmbBot, uAmbTop, hN)*mix(0.35, 1., occ)*mix(1., 0.3 + 1.5*mott*mott, uCover*uCover);
      vec3 S = sun + amb + vec3(0.75,0.82,1.)*fl*7.*(0.3+0.7*occ);
      float dT = exp(-d*ds);
      col += T*(1.-dT)*S; T *= dT;
      if(T < 0.02){ T = 0.; break; }
    }
    t += ds;
  }
  return vec4(col, T);
}

float h31(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }

void main(){
  vec3 rd = normalize(vDir);
  vec3 up = normalize(vec3(rd.x, max(rd.y, 0.), rd.z));
  vec3 col = lut(up);
  float dither = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

  #ifdef DISKS
  // 星空
  if(uNight > 0.01 && rd.y > 0.){
    vec3 sp = rd*240.; vec3 ci = floor(sp); float h = h31(ci);
    if(h > 0.986){
      vec3 c = ci + 0.25 + 0.5*vec3(h31(ci+1.3), h31(ci+2.7), h31(ci+4.1));
      float d = length(sp - c);
      float tw = 0.7 + 0.3*sin(uTime*(2.+h*5.) + h*90.);
      col += uNight*mix(vec3(1.,.85,.7), vec3(.75,.85,1.), h31(ci+9.))*smoothstep(0.3, 0., d)*(0.15 + (h-0.986)*150.)*tw*smoothstep(0., .15, rd.y);
    }
  }
  // 日面
  float ms = dot(rd, uSunDir);
  col += uSunDisk*smoothstep(0.99994, 0.99998, ms);
  // 月面
  float mm = dot(rd, uMoonDir);
  if(mm > 0.9998){
    float r = acos(min(mm,1.))/0.0185;
    vec3 mx = normalize(cross(uMoonDir, vec3(0.,1.,0.))), my = cross(mx, uMoonDir);
    vec2 mp = vec2(dot(rd,mx), dot(rd,my))/0.0185;
    float maria = texture2D(uNoise, mp*0.09 + 0.3).r;
    float limb = sqrt(max(1.-r*r, 0.));
    col = mix(col, uMoonCol*(0.55 + 0.45*limb)*(0.6 + 0.6*smoothstep(0.35, 0.7, maria)), smoothstep(1., 0.94, r));
  }
  #endif

  vec4 cl = clouds(rd, dither);
  // 地平线方向的雾霾色
  float occl = smoothstep(0.45, 0.95, uCover);
  vec3 hz = lut(normalize(vec3(rd.x, 0.02, rd.z)))*mix(1., 0.012, occl) + uAmbBot*occl*1.4;
  float cdist = shell(up, HB);
  float cf = exp(-cdist*2.8e-5*(1. + uFogK*8000.));
  cl.rgb = mix(hz*(1.-cl.a), cl.rgb, cf);
  col = col*cl.a + cl.rgb;

  float path = 130./max(rd.y, 0.012);
  float fogA = 1.-exp(-uFogK*path);
  col = mix(col, hz, fogA);
  col = mix(col, hz, smoothstep(0.0, -0.03, rd.y));
  gl_FragColor = vec4(col, 1.);
}`;

export class Sky {
  constructor(renderer, noise) {
    this.renderer = renderer;
    const U = (v) => ({ value: v });
    this.lutRT = new THREE.WebGLRenderTarget(256, 128, {
      type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.uniforms = {
      uLut: U(this.lutRT.texture), uNoise: U(noise),
      uSunDir: U(new THREE.Vector3(0, 1, 0)), uMoonDir: U(new THREE.Vector3(0, -1, 0)),
      uLightDir: U(new THREE.Vector3(0, 1, 0)), uLightCol: U(new THREE.Color()), uSunDisk: U(new THREE.Color()), uMoonCol: U(new THREE.Color()),
      uFlashDir: U(new THREE.Vector3(1, 0, 0)), uAmbTop: U(new THREE.Color()), uAmbBot: U(new THREE.Color()),
      uCover: U(0.3), uDensity: U(0.004), uDark: U(0), uFlash: U(0), uNight: U(0), uFogK: U(5e-5), uTime: U(0),
      uCloudOff: U(new THREE.Vector2()),
      uSunI: U(22), uMoonI: U(0.05), uHaze: U(1),
    };
    this.lutPass = new Pass(new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: FS_VERT, fragmentShader: LUT_FRAG, depthTest: false, depthWrite: false }));

    const mk = (steps, lsteps, disks) => new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      defines: Object.assign({ CLOUD_STEPS: steps, LIGHT_STEPS: lsteps }, disks ? { DISKS: 1 } : {}),
      depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth,
    });
    this.domeMat = mk(22, 4, true);
    this.dome = new THREE.Mesh(TRI, this.domeMat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 5;

    this.envScene = new THREE.Scene();
    const envMesh = new THREE.Mesh(TRI, mk(9, 3, false));
    envMesh.frustumCulled = false;
    this.envScene.add(envMesh);
    this.cubeSize = 128;
    this.cubeRT = new THREE.WebGLCubeRenderTarget(this.cubeSize, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    this.cubeCam = new THREE.CubeCamera(0.1, 10, this.cubeRT);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envMap = null;
    this._frame = 0;
    this._pmremT = 1e9;
  }

  setQuality(q) {
    const steps = q === 'low' ? 12 : q === 'medium' ? 16 : 22;
    this.domeMat.defines.CLOUD_STEPS = steps;
    this.domeMat.defines.LIGHT_STEPS = q === 'low' ? 3 : 4;
    this.domeMat.needsUpdate = true;
  }

  /** 更新 LUT / 环境立方体 / PMREM（后两者节流）。返回是否刷新了 PMREM。 */
  update(dt, force = false) {
    const r = this.renderer;
    this.lutPass.render(r, this.lutRT);
    this._frame++;
    if (force || this._frame % 3 === 0 || this.uniforms.uFlash.value > 0.02) this.cubeCam.update(r, this.envScene);
    this._pmremT += dt;
    if (force || this._pmremT > 0.6) {
      this._pmremT = 0;
      const next = this.pmrem.fromCubemap(this.cubeRT.texture);
      if (this.envMap) this.envMap.dispose();
      this.envMap = next;
      return true;
    }
    return false;
  }
}

// ---------- CPU 端同一套大气模型：给方向光、雾色、云环境光取值 ----------
const RE = 6360e3, RA = 6420e3;
const BR = [5.8e-6, 13.5e-6, 33.1e-6], BO = [0.65e-6, 1.881e-6, 0.085e-6];
function rsi(ox, oy, oz, dx, dy, dz, r) {
  const b = ox * dx + oy * dy + oz * dz, c = ox * ox + oy * oy + oz * oz - r * r;
  let h = b * b - c;
  if (h < 0) return [1e9, -1e9];
  h = Math.sqrt(h);
  return [-b - h, -b + h];
}
function odTo(px, py, pz, l, out) {
  const t = rsi(px, py, pz, l[0], l[1], l[2], RA)[1], ds = t / 6;
  out[0] = out[1] = out[2] = 0;
  for (let i = 0; i < 6; i++) {
    const s = (i + 0.5) * ds, x = px + l[0] * s, y = py + l[1] * s, z = pz + l[2] * s;
    const h = Math.hypot(x, y, z) - RE;
    out[0] += Math.exp(-h / 8000) * ds; out[1] += Math.exp(-h / 1200) * ds; out[2] += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * ds;
  }
  return out;
}
const _od = [0, 0, 0];
/** 光源方向 l 的大气透过率（海平面） */
export function transmittance(l, haze) {
  const bm = 4e-6 * haze * 1.1;
  const o = odTo(0, RE + 20, 0, l, _od);
  return [0, 1, 2].map((c) => Math.exp(-(BR[c] * o[0] + bm * o[1] + BO[c] * o[2])));
}
/** 方向 rd 的天空单次散射辐亮度 */
export function skyRadiance(rd, l, I, haze) {
  const bm = 4e-6 * haze;
  const oy = RE + 20;
  const t1 = rsi(0, oy, 0, rd[0], rd[1], rd[2], RA)[1];
  const od = [0, 0, 0], sR = [0, 0, 0], sM = [0, 0, 0];
  let tp = 0;
  for (let i = 0; i < 16; i++) {
    const tn = t1 * ((i + 1) / 16) ** 2, ds = tn - tp, s = tp + ds * 0.5;
    tp = tn;
    const x = rd[0] * s, y = oy + rd[1] * s, z = rd[2] * s;
    const h = Math.hypot(x, y, z) - RE;
    const d0 = Math.exp(-h / 8000) * ds, d1 = Math.exp(-h / 1200) * ds, d2 = Math.max(0, 1 - Math.abs(h - 25000) / 15000) * ds;
    od[0] += d0; od[1] += d1; od[2] += d2;
    const g = rsi(x, y, z, l[0], l[1], l[2], RE);
    if (g[0] > 0 && g[1] > g[0]) continue;
    const ol = odTo(x, y, z, l, _od);
    for (let c = 0; c < 3; c++) {
      const att = Math.exp(-(BR[c] * (od[0] + ol[0]) + bm * 1.1 * (od[1] + ol[1]) + BO[c] * (od[2] + ol[2])));
      sR[c] += d0 * att; sM[c] += d1 * att;
    }
  }
  const mu = rd[0] * l[0] + rd[1] * l[1] + rd[2] * l[2], g = 0.76;
  const pR = (3 / (16 * Math.PI)) * (1 + mu * mu);
  const pM = ((3 / (8 * Math.PI)) * ((1 - g * g) * (1 + mu * mu))) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
  return [0, 1, 2].map((c) => I * (sR[c] * BR[c] * pR * 1.35 + sM[c] * bm * pM));
}
