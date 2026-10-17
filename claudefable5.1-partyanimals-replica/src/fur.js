// 毛绒着色:shell 壳层。基础网格沿法线复制 N 层,片元按物体空间三维格点哈希挖出毛丝,根部变暗模拟自遮蔽。
import * as THREE from 'three';

const VERT = /* glsl */`
attribute float aShell;
varying float vShell;
varying vec3 vN;
varying vec3 vPosL;
varying vec3 vWorld;
uniform float uLen;
uniform float uTime;
uniform float uWobble;
void main() {
  vShell = aShell;
  vec3 n = normalize(normal);
  vec3 nW = normalize(mat3(modelMatrix) * n);
  vec3 pW = (modelMatrix * vec4(position, 1.0)).xyz;
  float s = aShell;
  // 毛丝沿法线伸出,越到梢部越被重力拉下来;受击时整体抖动
  pW += nW * uLen * s;
  pW += vec3(0.0, -1.0, 0.0) * uLen * s * s * 0.5;
  pW += vec3(sin(uTime * 37.0 + pW.y * 9.0), 0.0, cos(uTime * 31.0 + pW.x * 7.0)) * uWobble * s * 0.03;
  vN = nW;
  vPosL = position;
  vWorld = pW;
  gl_Position = projectionMatrix * viewMatrix * vec4(pW, 1.0);
}`;

const FRAG = /* glsl */`
precision highp float;
varying float vShell;
varying vec3 vN;
varying vec3 vPosL;
varying vec3 vWorld;
uniform vec3 uColor;
uniform vec3 uBelly;
uniform vec3 uBellyDir;
uniform float uBellyAmt;
uniform float uDensity;
uniform vec3 uLightDir;
uniform vec3 uSky;
uniform vec3 uGroundCol;
uniform float uFlash;
uniform vec3 uTint;
uniform float uTintAmt;
uniform float uFrozen;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  if (vShell > 0.0) {
    vec3 q = vPosL * uDensity;
    vec3 cell = floor(q);
    float h = 0.35 + 0.65 * hash(cell);          // 这根毛的长度
    vec3 f = fract(q) - 0.5;
    float d = length(f) * 1.6;                   // 到毛丝中心的距离
    float thick = 0.55 * (1.0 - vShell / h);     // 越靠梢越细
    if (vShell > h || d > thick) discard;
  }
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  float belly = smoothstep(0.15, 0.75, dot(normalize(vPosL), normalize(uBellyDir))) * uBellyAmt;
  vec3 base = mix(uColor, uBelly, belly);
  base = mix(base, uTint, uTintAmt);
  // 根部自遮蔽
  float ao = mix(0.5, 1.0, pow(vShell, 0.7));
  float ndl = max(dot(N, uLightDir), 0.0);
  float wrap = max(dot(N, uLightDir) * 0.5 + 0.5, 0.0);
  vec3 hemi = mix(uGroundCol, uSky, N.y * 0.5 + 0.5);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.45;
  vec3 light = hemi * 0.55 + vec3(1.0, 0.96, 0.9) * (ndl * 0.95 + wrap * 0.25) + vec3(rim);
  vec3 col = base * light * ao;
  col = mix(col, vec3(1.0, 0.35, 0.3), uFlash);
  col = mix(col, vec3(0.6, 0.85, 1.0), uFrozen * 0.7);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const furShared = {
  lightDir: new THREE.Vector3(0.5, 0.8, 0.3).normalize(),
  sky: new THREE.Color(0.65, 0.78, 1.0),
  ground: new THREE.Color(0.35, 0.3, 0.26),
  time: { value: 0 },
};

// 把基础几何复制成 N 层壳,附带 aShell 属性
export function shellGeometry(base, shells) {
  const g = base.index ? base.toNonIndexed() : base;
  const pos = g.attributes.position.array;
  const nor = g.attributes.normal.array;
  const n = pos.length / 3;
  const P = new Float32Array(pos.length * shells);
  const Nn = new Float32Array(nor.length * shells);
  const S = new Float32Array(n * shells);
  for (let s = 0; s < shells; s++) {
    P.set(pos, s * pos.length);
    Nn.set(nor, s * nor.length);
    const v = shells === 1 ? 0 : s / (shells - 1);
    S.fill(v, s * n, (s + 1) * n);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  out.setAttribute('aShell', new THREE.BufferAttribute(S, 1));
  out.boundingSphere = base.boundingSphere || (base.computeBoundingSphere(), base.boundingSphere);
  out.boundingSphere = out.boundingSphere.clone();
  out.boundingSphere.radius += 0.1;
  return out;
}

export function makeFurMaterial({ color, belly, bellyDir = [0, -0.4, 1], bellyAmt = 0, length = 0.06, density = 90 }) {
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uLen: { value: length },
      uTime: furShared.time,
      uWobble: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uBelly: { value: new THREE.Color(belly ?? color) },
      uBellyDir: { value: new THREE.Vector3(...bellyDir) },
      uBellyAmt: { value: bellyAmt },
      uDensity: { value: density },
      uLightDir: { value: furShared.lightDir },
      uSky: { value: furShared.sky },
      uGroundCol: { value: furShared.ground },
      uFlash: { value: 0 },
      uTint: { value: new THREE.Color(0xffffff) },
      uTintAmt: { value: 0 },
      uFrozen: { value: 0 },
    },
    side: THREE.FrontSide,
  });
  m.toneMapped = true;
  return m;
}

// 生成一个毛绒网格。quality.shells 决定层数
export function furMesh(baseGeo, matOpts, shells = 8) {
  const geo = shellGeometry(baseGeo, shells);
  const mat = makeFurMaterial(matOpts);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.frustumCulled = true;
  return mesh;
}
