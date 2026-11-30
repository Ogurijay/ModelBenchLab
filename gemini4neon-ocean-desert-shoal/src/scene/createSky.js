// 次世代 WebGPU / TSL 物理天空穹顶、动态光照、scene.fogNode 统一大气透视与 PMREM 环境反射烘焙
import * as THREE from 'three/webgpu';
import { cameraPosition, output, positionWorld, uniform, vec4 } from 'three/tsl';
import { createSkyNodeLibrary, createSkyNodeMaterial } from '../shaders/skyNodeMaterial.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createSkySystem(scene, renderer) {
  // TSL 统一物理大气 Uniform 节点（天空、海面、沙漠、礁石、粒子 100% 共享）
  const skyUniforms = {
    uTime: uniform(0.0),
    uSunDir: uniform(new THREE.Vector3(0.37, 0.41, -0.83).normalize()),
    uSunColor: uniform(new THREE.Color(1.0, 0.85, 0.62)),
    uSkyZenithColor: uniform(new THREE.Color(0.032, 0.16, 0.50)),
    uSkyHorizonColor: uniform(new THREE.Color(0.60, 0.72, 0.82)),
    uGroundBounceColor: uniform(new THREE.Color(0.42, 0.27, 0.14)),
    uSunIntensity: uniform(1.85),
    uCloudCoverage: uniform(0.42),
    uHazeDensity: uniform(0.68),
    uNightFactor: uniform(0.0),
  };

  const skyLib = createSkyNodeLibrary(skyUniforms);

  // 全局线性物理大气透视雾（自动应用到所有 fog: true 的 PBR 材质：沙漠、砂岩、古船、木桩、草丛、浮标等！）
  scene.fogNode = vec4(skyLib.applyAerialPerspective(output.rgb, positionWorld, cameraPosition), output.a);

  // 主场景天穹球体
  const skyGeo = new THREE.SphereGeometry(3400, 48, 32);
  const skyMat = createSkyNodeMaterial(skyLib);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  // 主太阳阴影方向光（2048x2048 高精度柔和阴影）
  const sunLight = new THREE.DirectionalLight(0xffe6c0, 3.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 420;
  const shadowExtent = 145;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.04;
  sunLight.target.position.set(0, 0, -25);
  scene.add(sunLight);
  scene.add(sunLight.target);

  // 半球环境光（天顶澄蓝 <-> 沙漠暖沙漫反射）
  const hemiLight = new THREE.HemisphereLight(0x7cb2f2, 0x9c6e3f, 0.72);
  scene.add(hemiLight);

  // 离屏 PMREM 动态天空环境反射烘焙器
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat);
  envScene.add(envSkyMesh);

  let envRT = null;
  let lastEnvKey = '';

  function bakeEnvironment(force = false) {
    const u = skyUniforms;
    const key = `${u.uSunDir.value.x.toFixed(2)}_${u.uSunDir.value.y.toFixed(2)}_${u.uSunDir.value.z.toFixed(2)}_${u.uCloudCoverage.value.toFixed(2)}_${u.uHazeDensity.value.toFixed(2)}`;
    if (!force && key === lastEnvKey) return;
    lastEnvKey = key;

    const nextRT = pmremGenerator.fromScene(envScene, 0.03, 0.1, 100);
    if (envRT) envRT.dispose();
    envRT = nextRT;
    scene.environment = envRT.texture;
  }

  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();

  function updateAtmosphere(state) {
    const elevDeg = state.sunElevation;
    const azimDeg = state.sunAzimuth;
    const elevRad = THREE.MathUtils.degToRad(elevDeg);
    const azimRad = THREE.MathUtils.degToRad(azimDeg);

    const cosE = Math.cos(elevRad);
    const sx = Math.sin(azimRad) * cosE;
    const sy = Math.sin(elevRad);
    const sz = Math.cos(azimRad) * cosE;
    skyUniforms.uSunDir.value.set(sx, sy, sz).normalize();

    const dayT = smoothstep(-2.0, 26.0, elevDeg);
    const sunsetT = smoothstep(-3.0, 7.0, elevDeg) * (1.0 - smoothstep(10.0, 32.0, elevDeg));
    const nightT = 1.0 - smoothstep(-3.5, 4.5, elevDeg);

    skyUniforms.uNightFactor.value = nightT;
    skyUniforms.uCloudCoverage.value = state.cloudCoverage;
    skyUniforms.uHazeDensity.value = state.hazeDensity ?? 0.68;

    const noonSun = new THREE.Color(1.0, 0.96, 0.90);
    const goldenSun = new THREE.Color(1.0, 0.78, 0.46);
    const lowSun = new THREE.Color(1.0, 0.44, 0.17);
    tmpColorA.copy(lowSun).lerp(goldenSun, smoothstep(0.0, 15.0, elevDeg));
    tmpColorA.lerp(noonSun, smoothstep(18.0, 48.0, elevDeg));
    skyUniforms.uSunColor.value.copy(tmpColorA);

    const noonZenith = new THREE.Color(0.022, 0.155, 0.56);
    const goldenZenith = new THREE.Color(0.030, 0.155, 0.50);
    const sunsetZenith = new THREE.Color(0.040, 0.092, 0.28);
    const nightZenith = new THREE.Color(0.005, 0.014, 0.042);

    tmpColorB.copy(sunsetZenith).lerp(goldenZenith, smoothstep(4.0, 17.0, elevDeg));
    tmpColorB.lerp(noonZenith, smoothstep(24.0, 52.0, elevDeg));
    tmpColorB.lerp(nightZenith, nightT);
    skyUniforms.uSkyZenithColor.value.copy(tmpColorB);

    const noonHoriz = new THREE.Color(0.36, 0.66, 0.92);
    const goldenHoriz = new THREE.Color(0.58, 0.71, 0.82);
    const sunsetHoriz = new THREE.Color(0.96, 0.43, 0.21);
    const nightHoriz = new THREE.Color(0.024, 0.048, 0.095);

    const horizCol = new THREE.Color().copy(sunsetHoriz).lerp(goldenHoriz, smoothstep(3.5, 16.0, elevDeg));
    horizCol.lerp(noonHoriz, smoothstep(24.0, 50.0, elevDeg));
    horizCol.lerp(nightHoriz, nightT);
    skyUniforms.uSkyHorizonColor.value.copy(horizCol);

    skyUniforms.uGroundBounceColor.value
      .setRGB(0.42, 0.27, 0.14)
      .lerp(new THREE.Color(0.015, 0.02, 0.03), nightT);

    const sunIntensity = THREE.MathUtils.lerp(0.28, 1.98, dayT) + sunsetT * 0.30;
    skyUniforms.uSunIntensity.value = sunIntensity;

    if (nightT < 0.72) {
      sunLight.position.copy(skyUniforms.uSunDir.value).multiplyScalar(195);
      sunLight.position.z -= 20;
      sunLight.color.copy(skyUniforms.uSunColor.value);
      sunLight.intensity = THREE.MathUtils.lerp(0.45, 3.65, smoothstep(0.0, 30.0, elevDeg)) * (1.0 - nightT * 0.85);
    } else {
      const moonDir = new THREE.Vector3(-sx, Math.max(0.26, -sy + 0.32), -sz).normalize();
      sunLight.position.copy(moonDir).multiplyScalar(195);
      sunLight.position.z -= 20;
      sunLight.color.setRGB(0.56, 0.74, 1.0);
      sunLight.intensity = 0.82;
    }

    hemiLight.color.copy(skyUniforms.uSkyZenithColor.value).lerp(skyUniforms.uSkyHorizonColor.value, 0.50);
    hemiLight.groundColor.copy(skyUniforms.uGroundBounceColor.value).multiplyScalar(1.22);
    hemiLight.intensity = THREE.MathUtils.lerp(0.74, 0.28, nightT);

    renderer.toneMappingExposure = state.exposure ?? 1.04;
    bakeEnvironment(false);
  }

  function updateFrame(time, camera) {
    skyUniforms.uTime.value = time;
    skyMesh.position.copy(camera.position);
  }

  return {
    skyUniforms,
    skyLib,
    skyMesh,
    sunLight,
    hemiLight,
    updateAtmosphere,
    updateFrame,
    bakeEnvironment,
    dispose() {
      skyGeo.dispose();
      skyMat.dispose();
      if (envRT) envRT.dispose();
      pmremGenerator.dispose();
    },
  };
}
