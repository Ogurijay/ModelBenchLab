import * as THREE from 'three';
import { ISLAND_CENTER, getSeabedHeight } from '../config/presets.js';

function createLighthouseStripeTexture() {
  const w = 64;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const band = Math.floor(v * 6.0) % 2;
    for (let x = 0; x < w; x++) {
      const grit = 0.93 + 0.07 * Math.sin(x * 1.7 + y * 0.9);
      const isRed = band === 0;
      const r = (isRed ? 206 : 240) * grit;
      const g = (isRed ? 44 : 242) * grit;
      const b = (isRed ? 38 : 245) * grit;
      const idx = (y * w + x) * 4;
      data[idx] = Math.min(255, r);
      data[idx + 1] = Math.min(255, g);
      data[idx + 2] = Math.min(255, b);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 海床礁盘、玄武岩灯塔岛、栈桥与旋转体积光束灯塔系统
 * - 水下区域投射实时双层阳光折射焦散
 * - 潮间带岩石随波浪有效波高呈现湿润深色低粗糙度反光带
 */
export class SeabedIsland {
  constructor(scene, maps) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.lighthouseTopPos = new THREE.Vector3();
    this.beamDir = new THREE.Vector3(1, 0, 0);
    this.beamAngle = 0.6;
    this.lighthousePower = 0.0;

    this._buildTerrainAndSeabed(maps.causticsMap);
    this._buildLighthouseAndPier();
  }

  _buildTerrainAndSeabed(causticsMap) {
    // 广域海床与海岬网格 (1280m x 1280m 确保水下潜航任意朝向均有海床与折射焦散覆盖)
    const span = 1280;
    const segs = 220;
    const geo = new THREE.PlaneGeometry(span, span, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const cx = -40;
    const cz = -40;

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      let h = getSeabedHeight(wx, wz);

      // 为露出水面的海岬叠加层状玄武岩陡坎与乱石肌理（保留灯塔基座平整）
      const distIsland = Math.hypot(wx - ISLAND_CENTER.x, wz - ISLAND_CENTER.z);
      if (h > -5.0 && distIsland > 7.8) {
        const crag =
          0.75 * Math.sin(wx * 0.36 + wz * 0.29) * Math.cos(wx * 0.24 - wz * 0.41) +
          0.38 * Math.sin(wx * 0.95 - wz * 0.82);
        const topFlatten = THREE.MathUtils.smoothstep(distIsland, 7.8, 15.5);
        h += crag * topFlatten;
      }

      pos.setXYZ(i, wx, h, wz);
    }
    geo.computeVertexNormals();

    this.seabedUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.4, -0.8) },
      uCausticsMap: { value: causticsMap },
      uWaveRunup: { value: 1.35 },
      uCameraUnderwater: { value: 0.0 },
      uNightFactor: { value: 0.0 },
    };

    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0.04,
    });

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.seabedUniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;
           uniform float uTime;
           uniform vec3 uSunDir;
           uniform sampler2D uCausticsMap;
           uniform float uWaveRunup;
           uniform float uCameraUnderwater;
           uniform float uNightFactor;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float h = vTerrainWorldPos.y;
           float slope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
           float grain = 0.5 + 0.5 * sin(vTerrainWorldPos.x * 1.9 + sin(vTerrainWorldPos.z * 1.6) * 2.1);
           float strata = 0.5 + 0.5 * sin(h * 2.8 + vTerrainWorldPos.x * 0.18);

           vec3 basaltCol = mix(vec3(0.14, 0.15, 0.17), vec3(0.25, 0.26, 0.28), strata * 0.65 + grain * 0.35);
           vec3 sandCol = mix(vec3(0.54, 0.49, 0.39), vec3(0.64, 0.59, 0.48), grain);
           vec3 mossCol = mix(vec3(0.16, 0.27, 0.14), vec3(0.25, 0.34, 0.17), grain);

           // 低坡度浅滩与海湾沉积海沙；陡坡露头玄武岩；高台覆海岛草甸
           float isSand = (1.0 - smoothstep(0.14, 0.36, slope)) * (1.0 - smoothstep(-14.0, 2.6, h));
           float isGrass = (1.0 - smoothstep(0.18, 0.40, slope)) * smoothstep(5.8, 9.6, h);

           vec3 baseTerrain = mix(basaltCol, sandCol, isSand);
           baseTerrain = mix(baseTerrain, mossCol, isGrass);

           // 潮间带海水浸润变暗增亮带
           float wetFactor = 1.0 - smoothstep(-0.3, uWaveRunup, h);
           baseTerrain *= mix(1.0, 0.46, wetFactor);
           diffuseColor.rgb = baseTerrain;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           float wetRough = 1.0 - smoothstep(-0.2, uWaveRunup, vTerrainWorldPos.y);
           roughnessFactor = mix(0.88, 0.16, wetRough);`
        )
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
           // 水下表面叠加动态阳光折射焦散与水下比尔消光雾
           if (vTerrainWorldPos.y < 0.15) {
             float uwDepth = max(0.0, -vTerrainWorldPos.y);
             vec2 cUv1 = vTerrainWorldPos.xz * 0.19 + vec2(uTime * 0.035, -uTime * 0.024);
             vec2 cUv2 = vTerrainWorldPos.xz * 0.13 - vec2(uTime * 0.022, uTime * 0.029);
             vec3 c1 = texture2D(uCausticsMap, cUv1).rgb;
             vec3 c2 = texture2D(uCausticsMap, cUv2).rgb;
             float sunUp = clamp(uSunDir.y * 2.5, 0.0, 1.0) * (1.0 - uNightFactor);
             vec3 caus = (c1 + c2) * 0.45 * exp(-uwDepth * 0.085) * sunUp * max(vTerrainWorldNormal.y, 0.15);
             gl_FragColor.rgb += caus;

             if (uCameraUnderwater > 0.5) {
               float camDist = length(vTerrainWorldPos - cameraPosition);
               vec3 uwFog = mix(vec3(0.010, 0.125, 0.205), vec3(0.002, 0.016, 0.035), uNightFactor);
               gl_FragColor.rgb = mix(gl_FragColor.rgb, uwFog, 1.0 - exp(-camDist * 0.020));
             }
           }`
        );
    };

    const terrainMesh = new THREE.Mesh(geo, mat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = true;
    this.group.add(terrainMesh);
  }

  _buildLighthouseAndPier() {
    const ix = ISLAND_CENTER.x;
    const iz = ISLAND_CENTER.z;
    const groundY = getSeabedHeight(ix, iz);

    const lhGroup = new THREE.Group();
    lhGroup.position.set(ix, groundY - 0.35, iz);
    this.group.add(lhGroup);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6e737b, roughness: 0.85 });
    const stripeMat = new THREE.MeshStandardMaterial({
      map: createLighthouseStripeTexture(),
      roughness: 0.52,
      metalness: 0.06,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x1e242b,
      roughness: 0.42,
      metalness: 0.78,
    });
    const roofRedMat = new THREE.MeshStandardMaterial({
      color: 0xb62822,
      roughness: 0.38,
      metalness: 0.35,
    });

    // 八角花岗岩基座
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 5.1, 3.6, 8), stoneMat);
    plinth.position.y = 1.8;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    lhGroup.add(plinth);

    // 红白相间锥形灯塔塔身（协调海岬高度比例）
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 3.35, 15.5, 24), stripeMat);
    tower.position.y = 3.6 + 7.75;
    tower.castShadow = true;
    tower.receiveShadow = true;
    lhGroup.add(tower);

    // 塔顶观景挑台与铸铁护栏
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.25, 0.95, 24), darkIronMat);
    gallery.position.y = 19.35;
    gallery.castShadow = true;
    lhGroup.add(gallery);

    const railRing = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.07, 8, 28), darkIronMat);
    railRing.rotation.x = Math.PI / 2;
    railRing.position.y = 20.35;
    lhGroup.add(railRing);

    // 玻璃灯笼室
    this.lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfff3cc,
      emissive: 0xffb844,
      emissiveIntensity: 0.4,
      roughness: 0.12,
      transparent: true,
      opacity: 0.88,
    });
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.72, 2.8, 16), this.lanternGlassMat);
    lantern.position.y = 21.15;
    lhGroup.add(lantern);

    // 穹顶与避雷针
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.9, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), roofRedMat);
    dome.position.y = 22.5;
    lhGroup.add(dome);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 2.4, 8), darkIronMat);
    spire.position.y = 25.1;
    lhGroup.add(spire);

    this.lighthouseTopPos.set(ix, groundY - 0.35 + 21.15, iz);

    // 海岸礁石群点缀，打破光滑岸线轮廓
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.82 });
    const boulderCoords = [
      [-26, 22, 3.8, 2.1, 3.2],
      [-18, 31, 2.9, 1.6, 2.5],
      [24, 25, 3.4, 1.8, 2.8],
      [31, -14, 4.2, 2.3, 3.5],
      [-33, -12, 4.6, 2.4, 3.9],
      [14, 34, 2.5, 1.4, 2.4],
    ];
    for (const [bx, bz, sx, sy, sz] of boulderCoords) {
      const wx = ix + bx;
      const wz = iz + bz;
      const by = getSeabedHeight(wx, wz);
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(wx, by + sy * 0.25, wz);
      rock.scale.set(sx, sy, sz);
      rock.rotation.set(bx * 0.1, bz * 0.2, 0.15);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
    }

    // 守塔人石屋与暖色窗灯
    const cottage = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 3.8, 5.2),
      new THREE.MeshStandardMaterial({ color: 0xd9d5cc, roughness: 0.78 })
    );
    cottage.position.set(6.8, 1.7, 3.2);
    cottage.rotation.y = 0.42;
    cottage.castShadow = true;
    cottage.receiveShadow = true;
    lhGroup.add(cottage);

    const cottageRoof = new THREE.Mesh(new THREE.ConeGeometry(5.1, 2.3, 4), roofRedMat);
    cottageRoof.position.set(6.8, 4.75, 3.2);
    cottageRoof.rotation.y = 0.42 + Math.PI * 0.25;
    cottageRoof.castShadow = true;
    lhGroup.add(cottageRoof);

    this.windowMat = new THREE.MeshBasicMaterial({ color: 0xffc96b });
    const winMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.95), this.windowMat);
    winMesh.position.set(9.1, 2.0, 4.65);
    winMesh.rotation.y = 0.42 + Math.PI * 0.5;
    lhGroup.add(winMesh);

    // 东南海湾木石栈桥（提供水尺与海浪拍桩视觉参照）
    const pierDir = new THREE.Vector2(0.76, 0.65).normalize();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5d4632, roughness: 0.84 });
    const pierStartR = 30.0;
    const pierLen = 22.0;
    const midX = ix + pierDir.x * (pierStartR + pierLen * 0.5);
    const midZ = iz + pierDir.y * (pierStartR + pierLen * 0.5);

    const pierGroup = new THREE.Group();
    pierGroup.position.set(midX, 1.85, midZ);
    pierGroup.rotation.y = Math.atan2(pierDir.x, pierDir.y);
    this.group.add(pierGroup);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.32, pierLen), woodMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    pierGroup.add(deck);

    for (let zOff = -pierLen * 0.45; zOff <= pierLen * 0.46; zOff += 3.6) {
      for (const xOff of [-1.35, 1.35]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 7.5, 8), woodMat);
        post.position.set(xOff, -2.8, zOff);
        post.castShadow = true;
        pierGroup.add(post);
      }
    }

    // 灯塔旋转菲涅尔聚光体积光锥（双向对射光束，在晨昏/浓雾/雷暴/星夜亮起）
    this.beamPivot = new THREE.Group();
    this.beamPivot.position.copy(this.lighthouseTopPos);
    this.group.add(this.beamPivot);

    const coneLen = 185.0;
    const coneGeo = new THREE.ConeGeometry(22.0, coneLen, 28, 1, true);
    coneGeo.translate(0, -coneLen * 0.5, 0);
    coneGeo.rotateX(-Math.PI / 2); // 沿 +Z 发射

    this.beamUniforms = {
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(1.0, 0.82, 0.45) },
    };

    const beamMat = new THREE.ShaderMaterial({
      uniforms: this.beamUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vLocalPos = position;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec3 vLocalPos;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float distFrac = clamp(abs(vLocalPos.z) / 185.0, 0.0, 1.0);
          float axialFade = pow(1.0 - distFrac, 1.85) * smoothstep(0.0, 0.04, distFrac);
          float edgeSoft = pow(abs(dot(vNormalView, vViewDir)), 1.9);
          float alpha = uOpacity * axialFade * edgeSoft;
          gl_FragColor = vec4(uColor * alpha * 1.8, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const beamA = new THREE.Mesh(coneGeo, beamMat);
    beamA.rotation.x = 0.048; // 微向下倾照亮海面浪脊
    this.beamPivot.add(beamA);

    const beamB = new THREE.Mesh(coneGeo, beamMat);
    beamB.rotation.y = Math.PI;
    beamB.rotation.x = 0.048;
    this.beamPivot.add(beamB);

    this.beaconLight = new THREE.PointLight(0xffbe55, 0, 160, 1.6);
    this.beaconLight.position.copy(this.lighthouseTopPos);
    this.group.add(this.beaconLight);
  }

  update({ dt, time, sunDir, fogDensity, stormDarkness, significantWaveHeight, isUnderwater }) {
    this.beamAngle = (this.beamAngle + dt * 0.68) % (Math.PI * 2.0);
    this.beamPivot.rotation.y = this.beamAngle;
    this.beamDir.set(Math.sin(this.beamAngle), -0.05, Math.cos(this.beamAngle)).normalize();

    // 低日照、浓雾、雷暴或黑夜自动点亮灯塔航标光束
    const lowSun = 1.0 - THREE.MathUtils.smoothstep(sunDir.y, -0.02, 0.17);
    const weatherNeed = Math.max(lowSun, fogDensity * 0.92, stormDarkness * 0.95);
    this.lighthousePower = weatherNeed;

    this.beamUniforms.uOpacity.value = weatherNeed * (0.14 + 0.22 * fogDensity + 0.10 * stormDarkness);
    this.beamPivot.visible = weatherNeed > 0.02;
    this.lanternGlassMat.emissiveIntensity = 0.25 + weatherNeed * 3.2;
    this.beaconLight.intensity = weatherNeed * 28.0;
    this.windowMat.color.setScalar(0.35 + weatherNeed * 0.95).multiply(new THREE.Color(1.0, 0.76, 0.38));

    this.seabedUniforms.uTime.value = time;
    this.seabedUniforms.uSunDir.value.copy(sunDir);
    this.seabedUniforms.uWaveRunup.value = Math.max(0.95, significantWaveHeight * 0.85);
    this.seabedUniforms.uCameraUnderwater.value = isUnderwater ? 1.0 : 0.0;
    this.seabedUniforms.uNightFactor.value = 1.0 - THREE.MathUtils.smoothstep(sunDir.y, -0.08, 0.05);
  }
}
