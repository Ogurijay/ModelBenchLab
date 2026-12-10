// 雨幕（实例化条纹，绕相机循环的体积）、浪花/烟雾粒子池、分叉闪电
import * as THREE from 'three';
import { mulberry } from '../core/util.js';

export class Rain {
  constructor(count = 22000) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const seed = new Float32Array(count * 4);
    const r = mulberry(5);
    for (let i = 0; i < count * 4; i++) seed[i] = r();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    this.count = count;
    this.box = new THREE.Vector3(44, 30, 44);
    this.off = new THREE.Vector3();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uBox: { value: this.box }, uOff: { value: this.off }, uVel: { value: new THREE.Vector3(0, -9, 0) },
        uColor: { value: new THREE.Color(1, 1, 1) }, uAlpha: { value: 0.3 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform vec3 uBox, uOff, uVel;
        varying float vA; varying float vX;
        void main(){
          vec3 p = aSeed.xyz*uBox + uOff;
          p = mod(p - cameraPosition + uBox*.5, uBox) + cameraPosition - uBox*.5;
          vec3 dir = normalize(uVel);
          vec3 side = normalize(cross(dir, cameraPosition - p));
          float len = length(uVel)*0.028*(0.6 + 0.8*aSeed.w);
          vec3 wp = p + dir*position.y*len + side*position.x*0.014;
          float d = length(p - cameraPosition);
          vA = (1.-smoothstep(uBox.x*.32, uBox.x*.5, d))*smoothstep(1.5, 6., d)*(0.5+0.5*aSeed.w);
          vX = position.x*2.;
          gl_Position = projectionMatrix*viewMatrix*vec4(wp, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAlpha; varying float vA; varying float vX;
        void main(){ gl_FragColor = vec4(uColor, vA*uAlpha*(1.-abs(vX))); }`,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.geometry = g;
  }
  update(dt, intensity, windX, windZ, wind, color) {
    const v = this.material.uniforms.uVel.value;
    v.set(windX * wind * 0.75, -(8 + 5 * intensity), windZ * wind * 0.75);
    this.off.addScaledVector(v, dt);
    this.off.set(this.off.x % this.box.x, this.off.y % this.box.y, this.off.z % this.box.z);
    this.geometry.instanceCount = Math.floor(this.count * Math.min(1, intensity * intensity * 1.1));
    this.mesh.visible = intensity > 0.01;
    this.material.uniforms.uColor.value.setRGB(color[0], color[1], color[2]);
    this.material.uniforms.uAlpha.value = 0.3 + 0.25 * intensity;
  }
}

export class Spray {
  constructor(max = 3000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.dat = new Float32Array(max * 3); // size, alpha, shade
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); // 剩余
    this.span = new Float32Array(max);
    this.prm = new Float32Array(max * 4); // size0, grow, grav, drag
    this.a0 = new Float32Array(max);
    this.head = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aDat', new THREE.BufferAttribute(this.dat, 3).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uLight: { value: new THREE.Color(1, 1, 1) }, uPx: { value: 800 } },
      vertexShader: /* glsl */ `
        attribute vec3 aDat; uniform float uPx; varying vec2 vD;
        void main(){ vec4 mv = viewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv;
          gl_PointSize = min(aDat.x*uPx/max(-mv.z, 0.1), 220.); vD = aDat.yz; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; varying vec2 vD;
        void main(){ vec2 c = gl_PointCoord-.5; float r = dot(c,c)*4.; if(r>1.) discard;
          float a = (1.-r); a *= a*vD.x;
          gl_FragColor = vec4(vD.y < 0. ? vec3(1.,.72,.38)*(-vD.y) : uLight*vD.y, a); }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    this.geometry = g;
  }
  emit(x, y, z, vx, vy, vz, o = {}) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = this.span[i] = o.life ?? 1.2;
    this.prm[i * 4] = o.size ?? 0.35; this.prm[i * 4 + 1] = o.grow ?? 0.6; this.prm[i * 4 + 2] = o.grav ?? 9.8; this.prm[i * 4 + 3] = o.drag ?? 0.6;
    this.dat[i * 3 + 1] = o.alpha ?? 0.5; this.dat[i * 3 + 2] = o.shade ?? 1;
    this.dat[i * 3] = this.prm[i * 4];
    this.a0[i] = o.alpha ?? 0.5;
  }
  /** 一团水花 */
  burst(x, y, z, n, speed, up, o = {}, bx = 0, bz = 0) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, s = speed * (0.3 + 0.7 * Math.random());
      this.emit(x + (Math.random() - 0.5) * (o.spread ?? 0.6), y, z + (Math.random() - 0.5) * (o.spread ?? 0.6),
        Math.cos(a) * s + bx, up * (0.4 + 0.6 * Math.random()), Math.sin(a) * s + bz, o);
    }
  }
  update(dt, light) {
    const { pos, vel, life, span, prm, dat, a0 } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const j = i * 3;
      if (life[i] <= 0) { dat[j + 1] = 0; continue; }
      const dr = Math.exp(-prm[i * 4 + 3] * dt);
      vel[j] *= dr; vel[j + 2] *= dr; vel[j + 1] = vel[j + 1] * dr - prm[i * 4 + 2] * dt;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      const t = 1 - life[i] / span[i];
      dat[j] = prm[i * 4] * (1 + prm[i * 4 + 1] * t * 3);
      dat[j + 1] = a0[i] * Math.min(1, t * 12) * (1 - t) * (1 - t);
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aDat.needsUpdate = true;
    this.material.uniforms.uLight.value.setRGB(light[0], light[1], light[2]);
  }
}

export class Lightning {
  constructor() {
    this.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(60, 70, 95), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    this.t = 0; this.dur = 0;
  }
  /** 在相机方位 az、距离 dist 处生成一道自云底劈向海面的分叉闪电 */
  strike(cam, az, dist, dur) {
    const top = new THREE.Vector3(cam.x + Math.cos(az) * dist, 1300 + Math.random() * 300, cam.z + Math.sin(az) * dist);
    const end = new THREE.Vector3(top.x + (Math.random() - 0.5) * 500, 0, top.z + (Math.random() - 0.5) * 500);
    const verts = [];
    const view = new THREE.Vector3(), side = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    const seg = (p, q, w) => {
      view.set(cam.x - p.x, cam.y - p.y, cam.z - p.z);
      side.subVectors(q, p).cross(view).normalize().multiplyScalar(w);
      a.copy(p).add(side); b.copy(p).sub(side);
      const c = q.clone().add(side), d = q.clone().sub(side);
      verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, c.x, c.y, c.z, b.x, b.y, b.z, d.x, d.y, d.z);
    };
    const bolt = (p0, p1, w, depth) => {
      const n = Math.max(6, Math.floor(p0.distanceTo(p1) / 45));
      let prev = p0.clone();
      const jit = p0.distanceTo(p1) * 0.05;
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const p = p0.clone().lerp(p1, t);
        if (i < n) p.add(new THREE.Vector3((Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit * 0.4, (Math.random() - 0.5) * jit));
        seg(prev, p, w * (1 - 0.5 * t));
        if (depth < 2 && Math.random() < 0.16) {
          const e = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 520, -(120 + Math.random() * 420), (Math.random() - 0.5) * 520));
          bolt(p, e, w * 0.45, depth + 1);
        }
        prev = p;
      }
    };
    bolt(top, end, dist * 0.0022 + 1.2, 0);
    this.mesh.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.mesh.geometry = g;
    this.t = 0; this.dur = dur;
    this.mesh.visible = true;
    return end;
  }
  update(dt, flash) {
    if (!this.mesh.visible) return;
    this.t += dt;
    this.material.opacity = Math.min(1, flash * 1.4);
    if (this.t > this.dur) this.mesh.visible = false;
  }
}
