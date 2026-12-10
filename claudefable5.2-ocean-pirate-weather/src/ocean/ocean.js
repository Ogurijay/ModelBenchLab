// 海面网格 + 水体着色 + 物体反射/折射辅助通道 + 尾流泡沫图
import * as THREE from 'three';
import { Pass, FS_VERT, clamp } from '../core/util.js';
import { CASCADES } from './waves.js';

// ---------- 同心方环网格：近处均匀致密，向外按等比放大到 ~25 km ----------
function buildGrid(M, m0, reach = 62000) {
  let lo = 1.001, hi = 1.2;
  const total = (g) => { let s = 0, st = 1; for (let i = 0; i < M - m0; i++) { st *= g; s += st; } return s + m0; };
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (total(mid) < reach) lo = mid; else hi = mid; }
  const g = (lo + hi) / 2;
  const R = new Float64Array(M + 1);
  let step = 1;
  for (let m = 1; m <= M; m++) { if (m > m0) step *= g; R[m] = R[m - 1] + step; }
  const N = 2 * M + 1;
  const pos = new Float32Array(N * N * 3);
  let p = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = i - M, b = j - M, m = Math.max(Math.abs(a), Math.abs(b));
    let x = 0, z = 0, sp = 1;
    if (m > 0) { const s = R[m] / m; x = a * s; z = b * s; sp = Math.max(s, R[m] - R[m - 1]); }
    pos[p++] = x; pos[p++] = sp; pos[p++] = z;
  }
  const idx = new Uint32Array((N - 1) * (N - 1) * 6);
  let q = 0;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    // 对角线朝向中心对称，避免方向性伪影
    if ((i < M) === (j < M)) { idx[q++] = a; idx[q++] = c; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; }
    else { idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

const VERT = /* glsl */ `
uniform sampler2D uDisp0, uDisp1, uDisp2;
uniform vec4 uL, uTexel, uCFa, uCFb;
uniform vec2 uCenter;
uniform float uScale, uChop;
varying vec2 vLoc; varying vec3 vWorld;
void main(){
  vec2 loc = position.xz*uScale; float sp = position.y*uScale;
  // 按局部网格间距做带限采样：顶点只承载网格表示得了的波，其余细节交给片元法线
  vec3 lod = log2(max(vec3(1.6*sp)/uTexel.xyz, vec3(1.)));
  vec3 w = 1. - smoothstep(vec3(5.), vec3(6.8), lod);
  vec3 D = textureLod(uDisp0, loc/uL.x + uCFa.xy, lod.x).xyz*w.x
         + textureLod(uDisp1, loc/uL.y + uCFa.zw, lod.y).xyz*w.y
         + textureLod(uDisp2, loc/uL.z + uCFb.xy, lod.z).xyz*w.z;
  vec3 wp = vec3(uCenter.x + loc.x + uChop*D.x, D.y, uCenter.y + loc.y + uChop*D.z);
  vLoc = loc; vWorld = wp;
  gl_Position = projectionMatrix*viewMatrix*vec4(wp, 1.);
}`;

const FRAG = /* glsl */ `
uniform sampler2D uDisp0, uDisp1, uDisp2, uGrad0, uGrad1, uGrad2, uGrad3;
uniform sampler2D uFoam, uNoise, uRefl, uRefr, uRefrDepth, uWake;
uniform samplerCube uEnv;
uniform vec4 uL, uTexel, uVar, uCFa, uCFb;
uniform vec2 uCenter, uRes, uNearFar, uGustOff, uWakeC;
uniform float uChop, uTime, uFogK, uFoamThr, uFoamAmt, uHs, uRain, uGust, uWakeS, uReflMix, uEnvLodMax;
uniform vec3 uSunDir, uSunCol, uSkyAmb, uWaterCol, uSssCol, uAbsorb, uFlashCol;
varying vec2 vLoc; varying vec3 vWorld;
const float PI = 3.14159265;

float linZ(float d){ float n=uNearFar.x, f=uNearFar.y; return 2.*n*f/(f+n-(2.*d-1.)*(f-n)); }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }

// 雨滴涟漪：随机元胞中扩散的衰减环
vec2 ripples(vec2 p, float t){
  vec2 acc = vec2(0.);
  for(int k=0;k<2;k++){
    vec2 q = p*(k==0?1.25:2.3) + float(k)*17.3;
    vec2 c = floor(q), f = fract(q);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 o = vec2(float(i),float(j)); vec2 id = c+o; float h = h21(id);
      vec2 dl = f - (o + vec2(h21(id+3.1), h21(id+7.7)));
      float d = length(dl); float ph = fract(t*(.8+.6*h) + h*13.);
      float r = ph*0.95;
      float ring = sin((d-r)*46.)*smoothstep(.085,0.,abs(d-r))*(1.-ph)*(1.-ph);
      acc += ring*dl/max(d,1e-3);
    }
  }
  return acc;
}

void main(){
  vec3 Vv = cameraPosition - vWorld; float dist = length(Vv); vec3 V = Vv/dist;
  vec2 wxz = uCenter + vLoc;
  vec2 ddx = dFdx(vLoc), ddy = dFdy(vLoc); float fa = length(ddx), fb = length(ddy);
  float fp = max(max(fa,fb)*0.125, min(fa,fb)); // 各向异性过滤后的等效像素足迹（米）

  // 阵风斑块（猫爪纹）：调制短波与毛细波
  float gn = texture2D(uNoise, wxz*0.0008 + uGustOff).r;
  float gust = mix(1., 0.25 + 1.5*smoothstep(0.3, 0.72, gn), uGust);

  vec2 uv0 = vLoc/uL.x + uCFa.xy, uv1 = vLoc/uL.y + uCFa.zw, uv2 = vLoc/uL.z + uCFb.xy, uv3 = vLoc/uL.w + uCFb.zw;
  vec4 g0 = texture2D(uGrad0, uv0), g1 = texture2D(uGrad1, uv1);
  vec4 g2 = texture2D(uGrad2, uv2)*gust, g3 = texture2D(uGrad3, uv3)*gust;
  float dxz = texture2D(uDisp0, uv0).a + texture2D(uDisp1, uv1).a + texture2D(uDisp2, uv2).a*gust;
  vec4 g = g0 + g1 + g2;
  vec2 slope = g.xy + g3.xy;

  // 尾流图
  vec2 wuv = (vWorld.xz - uWakeC)/uWakeS + .5;
  float wk = 0.;
  if(wuv.x>0.01 && wuv.y>0.01 && wuv.x<0.99 && wuv.y<0.99) wk = texture2D(uWake, wuv).r;
  vec2 tn = texture2D(uNoise, wxz*0.21 + vec2(uTime*0.05, -uTime*0.04)).ra - 0.5;
  slope += tn*min(wk, 1.)*0.55;
  if(uRain > 0.01 && dist < 70.) slope += ripples(wxz, uTime)*uRain*0.4*(1.-smoothstep(35., 70., dist));

  // 含水平位移的精确法线与雅可比
  float jxx = 1.+uChop*g.z, jzz = 1.+uChop*g.w, jxz = uChop*dxz;
  float J = jxx*jzz - jxz*jxz;
  vec3 N = normalize(vec3(-slope.x*jzz + slope.y*jxz, max(J, 0.08), -slope.y*jxx + slope.x*jxz));

  // 被 mip 过滤掉的斜率方差 → 粗糙度（远处的碎光带由此而来）
  vec4 lod = log2(max(vec4(fp)/uTexel, vec4(1.)));
  vec4 lost = clamp((lod - 0.5)/5., 0., 1.);
  float var = dot(lost, uVar*vec4(1., 1., gust*gust, gust*gust)) + 0.0006 + uRain*0.003;
  float sig = sqrt(var);
  float alpha = clamp(1.414*sig, 0.03, 0.55);

  vec3 skyAmb = textureLod(uEnv, vec3(0., 1., 0.), uEnvLodMax - 1.).rgb*1.1; // 与天空同源的环境光
  float NdV = max(dot(N, V), 0.001);
  float fres = 0.02 + 0.98*pow(1.-NdV, 5.*exp(-2.69*sig))/(1.+22.7*pow(sig, 1.5));

  // 天空反射（云与大气来自同一张环境立方体）
  vec3 R = reflect(-V, N); R.y = abs(R.y); R = normalize(R + vec3(0., sig*0.8, 0.));
  float elod = clamp(uEnvLodMax + log2(alpha), 0., uEnvLodMax - 1.);
  vec3 refl = textureLod(uEnv, R, elod).rgb;

  // 物体平面反射（船体、帆、灯火）
  vec2 suv = gl_FragCoord.xy/uRes;
  vec2 nd = (viewMatrix*vec4(N.x, N.y - 1., N.z, 0.)).xy;
  vec4 orf = texture2D(uRefl, vec2(suv.x, 1.-suv.y) + clamp(nd*vec2(0.12, 0.3), -0.07, 0.07));
  refl = mix(refl, orf.rgb, orf.a*uReflMix*(1.-smoothstep(0.14, 0.42, alpha)));

  // 太阳/月亮镜面高光（GGX）
  vec3 L = uSunDir; vec3 H = normalize(V + L);
  float NdH = max(dot(N,H), 0.), NdL = max(dot(N,L), 0.), VdH = max(dot(V,H), 0.);
  float a2 = alpha*alpha, dd = NdH*NdH*(a2-1.)+1.;
  float Dg = a2/(PI*dd*dd);
  float Fh = 0.02 + 0.98*pow(1.-VdH, 5.);
  float vis = 0.25/(mix(NdL,1.,alpha)*mix(NdV,1.,alpha) + 0.02);
  vec3 spec = uSunCol*min(Dg*Fh*vis*NdL, 40.);

  // 水体散射 + 浪尖次表面透光
  float sunUp = max(L.y, 0.);
  vec3 Ed = uSunCol*sunUp + skyAmb*PI;
  vec3 scat = uWaterCol*Ed;
  vec3 Lh = normalize(vec3(L.x, 0.15, L.z));
  float towards = pow(max(dot(-V, Lh), 0.), 3.);
  float crest = clamp(vWorld.y/(0.6*uHs + 0.25), -0.5, 1.5)*0.5 + 0.5;
  float thin = clamp(1.-N.y, 0., 1.)*3.;
  scat += uSssCol*uSunCol*(towards*crest*(0.4 + thin))*0.035;

  // 水下物体折射 + 按水深吸收
  float zW = linZ(gl_FragCoord.z);
  float z0 = linZ(texture2D(uRefrDepth, suv).r);
  vec2 ruv = suv + nd*0.07;
  float z1 = linZ(texture2D(uRefrDepth, ruv).r);
  if(z1 < zW){ ruv = suv; z1 = z0; }
  vec4 oc = texture2D(uRefr, ruv);
  float thick = max(z1 - zW, 0.);
  vec3 Tr = exp(-uAbsorb*thick*3.0)*0.55; // 光程：入水 + 出水；水下物体受光更弱
  float edge = z0 > zW ? 1. - smoothstep(0., 0.75, z0 - zW) : 0.;

  // 泡沫：持久雅可比泡沫 + 瞬时破碎 + 尾流 + 物体接触线
  float fP = texture2D(uFoam, uv0).r;
  float fI = smoothstep(uFoamThr + 0.05, uFoamThr - 0.4, J);
  float f = (fP*0.9 + fI*0.7)*uFoamAmt + wk + edge*0.5;
  vec2 fl = vec2(uTime*0.010, uTime*0.006);
  float bub = texture2D(uNoise, wxz*0.043 + fl).g*0.55 + texture2D(uNoise, wxz*0.19 - fl*2.).b*0.3 + texture2D(uNoise, wxz*0.011).a*0.15;
  float fc = clamp(f, 0., 1.);
  float th = mix(0.95, 0.2, fc);
  float fm = smoothstep(th, th + 0.15, bub)*min(f*4., 1.);
  fm = mix(fm, fc*0.7, smoothstep(0.15, 1.0, fp));
  vec3 foamCol = 0.6*(skyAmb + uSunCol*(0.15 + 0.85*NdL)/PI);

  scat += uSssCol*(skyAmb + uSunCol*sunUp/PI)*0.03*clamp(f, 0., 1.); // 泡沫下的掺气水
  vec3 body = mix(scat, oc.rgb*Tr + scat*(1.-Tr), oc.a*step(zW, z1));

  // 波谷被邻近波峰遮挡的天光更少：简易环境遮蔽，让大浪的起伏读得出来
  float ao = clamp(0.5 + vWorld.y/(uHs*0.9 + 0.3), 0., 1.);
  body *= mix(0.68, 1.15, ao); refl *= mix(0.82, 1.06, ao);
  vec3 col = mix(body, refl, fres) + spec*(1.-fm);
  col = mix(col, foamCol, fm);
  col += uFlashCol*(0.03 + fres*0.6);

  float fog = 1.-exp(-dist*uFogK);
  vec3 fcol = textureLod(uEnv, normalize(vec3(-V.x, 0.04, -V.z)), uEnvLodMax - 2.5).rgb;
  col = mix(col, fcol, fog);
  gl_FragColor = vec4(col, 1.);
}`;

const WAKE_FRAG = /* glsl */ `
uniform sampler2D uPrev, uNoise;
uniform vec2 uShift, uCenter; uniform float uDecay, uExtent, uTexel;
uniform vec4 uStamps[24];
varying vec2 vUv;
void main(){
  vec2 p = vUv + uShift; float prev = 0.;
  if(p.x>0. && p.y>0. && p.x<1. && p.y<1.){
    vec2 e = vec2(uTexel, 0.);
    prev = texture2D(uPrev,p).r*0.6 + (texture2D(uPrev,p+e).r + texture2D(uPrev,p-e).r + texture2D(uPrev,p+e.yx).r + texture2D(uPrev,p-e.yx).r)*0.1;
  }
  prev *= uDecay;
  vec2 w = (vUv-0.5)*uExtent; float add = 0.;
  for(int i=0;i<24;i++){
    vec4 s = uStamps[i];
    if(s.z > 0.){ float d = length(w - s.xy)/s.z; add += s.w*exp(-d*d*2.5); }
  }
  add *= 0.55 + 0.9*texture2D(uNoise, (w+uCenter)*0.11).g;
  gl_FragColor = vec4(min(prev + add, 1.6), 0., 0., 1.);
}`;

class Wake {
  constructor(noise, size = 512, extent = 320) {
    this.size = size; this.extent = extent;
    const mk = () => new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.a = mk(); this.b = mk();
    this.center = new THREE.Vector2();
    this.stamps = Array.from({ length: 24 }, () => new THREE.Vector4());
    this.n = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uPrev: { value: null }, uNoise: { value: noise }, uShift: { value: new THREE.Vector2() }, uCenter: { value: new THREE.Vector2() },
        uDecay: { value: 1 }, uExtent: { value: extent }, uTexel: { value: 1 / size }, uStamps: { value: this.stamps },
      },
      vertexShader: FS_VERT, fragmentShader: WAKE_FRAG, depthTest: false, depthWrite: false,
    });
    this.pass = new Pass(this.mat);
    this.texture = this.a.texture;
  }
  /** 世界坐标处加一团泡沫（本帧生效） */
  stamp(x, z, radius, strength) {
    if (this.n >= 24 || strength <= 0) return;
    this.stamps[this.n++].set(x, z, radius, strength);
  }
  update(renderer, dt, fx, fz, life) {
    const tex = this.extent / this.size;
    const cx = Math.round(fx / tex) * tex, cz = Math.round(fz / tex) * tex;
    const u = this.mat.uniforms;
    u.uShift.value.set((cx - this.center.x) / this.extent, (cz - this.center.y) / this.extent);
    this.center.set(cx, cz);
    u.uCenter.value.set(cx, cz);
    for (let i = 0; i < 24; i++) {
      const s = this.stamps[i];
      if (i < this.n) { s.x -= cx; s.y -= cz; } else s.set(0, 0, 0, 0);
    }
    this.n = 0;
    u.uDecay.value = Math.exp(-dt / life);
    u.uPrev.value = this.a.texture;
    this.pass.render(renderer, this.b);
    const t = this.a; this.a = this.b; this.b = t;
    this.texture = this.a.texture;
  }
}

const QUALITY = { low: [200, 64], medium: [272, 96], high: [336, 128] };

export class Ocean {
  constructor(renderer, cascades, noise, quality = 'high') {
    this.cascades = cascades;
    this.wake = new Wake(noise);
    const L = CASCADES.map((c) => c.L);
    const U = (v) => ({ value: v });
    this.uniforms = {
      uDisp0: U(cascades.disp[0]), uDisp1: U(cascades.disp[1]), uDisp2: U(cascades.disp[2]),
      uGrad0: U(cascades.grad[0]), uGrad1: U(cascades.grad[1]), uGrad2: U(cascades.grad[2]), uGrad3: U(cascades.grad[3]),
      uFoam: U(null), uNoise: U(noise), uRefl: U(null), uRefr: U(null), uRefrDepth: U(null), uWake: U(null), uEnv: U(null),
      uL: U(new THREE.Vector4(...L)), uTexel: U(new THREE.Vector4(...L.map((l) => l / cascades.size))),
      uVar: U(new THREE.Vector4()), uCFa: U(new THREE.Vector4()), uCFb: U(new THREE.Vector4()),
      uCenter: U(new THREE.Vector2()), uRes: U(new THREE.Vector2(1, 1)), uNearFar: U(new THREE.Vector2(0.3, 40000)),
      uGustOff: U(new THREE.Vector2()), uWakeC: U(new THREE.Vector2()),
      uScale: U(0.4), uChop: U(1), uTime: U(0), uFogK: U(5e-5), uFoamThr: U(0.5), uFoamAmt: U(1), uHs: U(1), uRain: U(0),
      uGust: U(0.6), uWakeS: U(this.wake.extent), uReflMix: U(1), uEnvLodMax: U(7),
      uSunDir: U(new THREE.Vector3(0, 1, 0)), uSunCol: U(new THREE.Color(1, 1, 1)), uSkyAmb: U(new THREE.Color(0.3, 0.4, 0.6)),
      uWaterCol: U(new THREE.Color(0.003, 0.013, 0.027)), uSssCol: U(new THREE.Color(0.05, 0.75, 0.6)),
      uAbsorb: U(new THREE.Vector3(0.45, 0.1, 0.07)), uFlashCol: U(new THREE.Color(0, 0, 0)),
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 2;
    this.setQuality(quality);

    // 辅助通道：镜像相机渲染物体反射；主相机渲染水下折射色+深度
    this.reflCam = new THREE.PerspectiveCamera();
    this.reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.refrRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.refrRT.depthTexture = new THREE.DepthTexture(4, 4);
    this.clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.3)];
    this._noClip = [];
    this._m = new THREE.Matrix4(); this._s = new THREE.Matrix4(); this._f = new THREE.Matrix4().makeScale(1, -1, 1);
    this._clear = new THREE.Color(0, 0, 0);
    this._old = new THREE.Color();
  }

  setQuality(q) {
    const [M, m0] = QUALITY[q] || QUALITY.high;
    this.mesh.geometry.dispose();
    this.mesh.geometry = buildGrid(M, m0);
    this.quality = q;
  }

  setSize(w, h) {
    this.uniforms.uRes.value.set(w, h);
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    this.reflRT.setSize(hw, hh);
    this.refrRT.setSize(hw, hh);
  }

  /** 每帧：跟随相机并把各级贴片的中心相位（双精度取小数）传给着色器，远离原点也不丢精度 */
  follow(camera) {
    const u = this.uniforms;
    const sc = 0.3 * Math.pow(2, Math.round(Math.log2(clamp(0.22 + camera.position.y * 0.012, 0.3, 2.4) / 0.3) * 2) / 2);
    const snap = sc * 2;
    const cx = Math.round(camera.position.x / snap) * snap, cz = Math.round(camera.position.z / snap) * snap;
    u.uScale.value = sc;
    u.uCenter.value.set(cx, cz);
    const fr = (v, L) => { const t = v / L; return t - Math.floor(t); };
    u.uCFa.value.set(fr(cx, CASCADES[0].L), fr(cz, CASCADES[0].L), fr(cx, CASCADES[1].L), fr(cz, CASCADES[1].L));
    u.uCFb.value.set(fr(cx, CASCADES[2].L), fr(cz, CASCADES[2].L), fr(cx, CASCADES[3].L), fr(cz, CASCADES[3].L));
    u.uNearFar.value.set(camera.near, camera.far);
    u.uFoam.value = this.cascades.foam;
    u.uWake.value = this.wake.texture;
    u.uWakeC.value.copy(this.wake.center);
  }

  /** 反射 + 折射辅助通道。hidden 中的对象（海面、天空、粒子）在这两个通道里隐藏。 */
  renderAux(renderer, scene, camera, hidden, refY) {
    const vis = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    renderer.getClearColor(this._old);
    const oldA = renderer.getClearAlpha();
    renderer.setClearColor(this._clear, 0);

    // 反射：M'' = S·M·F（S 关于 y=refY 镜像，F 翻转相机空间 y，保持右手系），采样时翻转 v
    this._s.makeScale(1, -1, 1); this._s.elements[13] = 2 * refY;
    this._m.copy(camera.matrixWorld).premultiply(this._s).multiply(this._f);
    const rc = this.reflCam;
    this._m.decompose(rc.position, rc.quaternion, rc.scale);
    rc.projectionMatrix.copy(camera.projectionMatrix);
    rc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    rc.updateMatrixWorld(true);
    this.clip[0].constant = -refY + 0.3;
    renderer.clippingPlanes = this.clip;
    renderer.setRenderTarget(this.reflRT);
    renderer.render(scene, rc);
    renderer.clippingPlanes = this._noClip;

    renderer.setRenderTarget(this.refrRT);
    renderer.render(scene, camera);

    renderer.setClearColor(this._old, oldA);
    hidden.forEach((o, i) => (o.visible = vis[i]));
    this.uniforms.uRefl.value = this.reflRT.texture;
    this.uniforms.uRefr.value = this.refrRT.texture;
    this.uniforms.uRefrDepth.value = this.refrRT.depthTexture;
  }
}
