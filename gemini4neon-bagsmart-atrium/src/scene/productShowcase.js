import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Manages the 4 solid Blender PBR BAGSMART .glb models with:
 * - Custom scanline materialization shader (seamless particle -> solid transition)
 * - Live colorway switching mapped onto primary_fabric / secondary_fabric / strap_webbing / brand_accent
 * - Procedural fallback geometry if a GLB is unavailable
 */
export class ProductShowcase {
  constructor(scene, products) {
    this.scene = scene;
    this.products = products;
    this.models = new Map();
    this.shaderUniforms = [];

    this.activeIndex = 0;
    this.materialize = 0.0;
    this.targetMaterialize = 0.0;
    this.globalOpacity = 1.0;
    this.targetGlobalOpacity = 1.0;

    this.scanUniforms = {
      uMaterialize: { value: 0.0 },
      uTime: { value: 0.0 },
      uScanColor: { value: new THREE.Color(0x00d2b4) },
      uGlobalOpacity: { value: 1.0 },
    };

    this.group = new THREE.Group();
    this.group.position.set(0, 0.36, 0);
    this.scene.add(this.group);

    this._buildFallbackModels();
  }

  _injectScanlineShader(material) {
    if (material.userData.scanInjected) return;
    material.userData.scanInjected = true;
    material.transparent = true;
    material.side = THREE.DoubleSide;

    const uniformsRef = this.scanUniforms;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMaterialize = uniformsRef.uMaterialize;
      shader.uniforms.uTime = uniformsRef.uTime;
      shader.uniforms.uScanColor = uniformsRef.uScanColor;
      shader.uniforms.uGlobalOpacity = uniformsRef.uGlobalOpacity;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vLocalScanPos;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vLocalScanPos = position;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uMaterialize;
          uniform float uTime;
          uniform vec3 uScanColor;
          uniform float uGlobalOpacity;
          varying vec3 vLocalScanPos;
          `
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          // Vertical holographic crystallization sweep from bottom (-1.35) to top (+1.45)
          float scanLineY = mix(-1.42, 1.48, uMaterialize);
          float jitter = sin(vLocalScanPos.x * 16.0 + uTime * 2.4) * 0.035 + cos(vLocalScanPos.z * 14.0 - uTime * 1.9) * 0.025;
          float delta = (vLocalScanPos.y + jitter) - scanLineY;

          if (uMaterialize < 0.02 || delta > 0.04) {
            discard;
          }

          float edgeGlow = exp(-pow(delta / 0.075, 2.0)) * smoothstep(0.0, 0.08, uMaterialize) * smoothstep(1.0, 0.92, uMaterialize);
          gl_FragColor.rgb += uScanColor * edgeGlow * 0.88;
          gl_FragColor.a *= smoothstep(0.04, -0.04, delta) * uGlobalOpacity;
          #include <dithering_fragment>
          `
        );
    };
    material.needsUpdate = true;
  }

  _buildFallbackModels() {
    // Clean stylized fallback silhouettes replaced immediately when Blender GLBs load
    for (let idx = 0; idx < this.products.length; idx++) {
      const prod = this.products[idx];
      const holder = new THREE.Group();
      holder.visible = idx === 0;

      const matPrimary = new THREE.MeshStandardMaterial({
        name: 'primary_fabric',
        color: prod.colors[0].primary,
        roughness: 0.74,
        metalness: 0.04,
      });
      const matSecondary = new THREE.MeshStandardMaterial({
        name: 'secondary_fabric',
        color: prod.colors[0].secondary,
        roughness: 0.78,
        metalness: 0.03,
      });
      const matMetal = new THREE.MeshStandardMaterial({
        name: 'hardware_metal',
        color: 0x9aa4ae,
        roughness: 0.28,
        metalness: 0.88,
      });
      this._injectScanlineShader(matPrimary);
      this._injectScanlineShader(matSecondary);
      this._injectScanlineShader(matMetal);

      const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.7, 0.72), matPrimary);
      holder.add(body);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.05, 0.22), matSecondary);
      pocket.position.set(0, -0.18, 0.42);
      holder.add(pocket);
      const hardware = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 12, 24), matMetal);
      hardware.position.set(0, 0.92, 0);
      holder.add(hardware);

      this.models.set(prod.id, { group: holder, isFallback: true });
      this.group.add(holder);
    }
  }

  async loadModels(onProgress) {
    const loader = new GLTFLoader();
    let loaded = 0;
    const total = this.products.length;

    await Promise.all(
      this.products.map(async (prod, idx) => {
        try {
          const gltf = await loader.loadAsync(prod.modelUrl);
          const model = gltf.scene;

          // Normalize scale & center just in case, keeping alignment with .points.bin
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          model.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => {
                if (!m) return;
                const lname = (m.name || '').toLowerCase();
                if (lname.includes('metal')) {
                  m.roughness = 0.26;
                  m.metalness = 0.88;
                  m.envMapIntensity = 1.25;
                } else {
                  // Realistic matte woven nylon / quilted textile look — avoids plastic glare or cold highlight washout
                  m.roughness = Math.max(m.roughness ?? 0.82, 0.82);
                  m.metalness = Math.min(m.metalness ?? 0.02, 0.03);
                  m.envMapIntensity = 0.34;
                }
                this._injectScanlineShader(m);
              });
            }
          });

          const prev = this.models.get(prod.id);
          if (prev) {
            this.group.remove(prev.group);
          }

          model.visible = idx === this.activeIndex;
          this.models.set(prod.id, { group: model, isFallback: false, size, center });
          this.group.add(model);

          // Apply initial colorway
          this.applyColorway(prod.id, prod.colors[0]);
        } catch {
          // Keep fallback mesh
        } finally {
          loaded += 1;
          if (onProgress) onProgress(loaded / total);
        }
      })
    );
  }

  setActiveProduct(index, colorway) {
    this.activeIndex = index;
    const activeId = this.products[index].id;
    for (const [id, entry] of this.models.entries()) {
      entry.group.visible = id === activeId;
    }
    this.scanUniforms.uScanColor.value.set(this.products[index].particleAccent || '#00d2b4');
    if (colorway) {
      this.applyColorway(activeId, colorway);
    }
  }

  applyColorway(productId, colorway) {
    if (!colorway) return;
    const entry = this.models.get(productId);
    if (!entry) return;

    entry.group.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        const name = (m.name || '').toLowerCase();
        if (name.includes('primary') && colorway.primary) {
          m.color.set(colorway.primary);
        } else if (name.includes('secondary') && colorway.secondary) {
          m.color.set(colorway.secondary);
        } else if ((name.includes('strap') || name.includes('webbing') || name.includes('rope')) && colorway.strap) {
          m.color.set(colorway.strap);
        } else if (name.includes('accent') && colorway.accent) {
          m.color.set(colorway.accent);
        }
      });
    });
  }

  setMaterializeTarget(val) {
    this.targetMaterialize = Math.max(0, Math.min(1, val));
  }

  setVisibleOpacity(val) {
    this.targetGlobalOpacity = val;
  }

  update(time, dt, rotX, rotY, bobY) {
    this.scanUniforms.uTime.value = time;

    this.materialize += (this.targetMaterialize - this.materialize) * Math.min(1, dt * 4.2);
    this.scanUniforms.uMaterialize.value = this.materialize;

    this.globalOpacity += (this.targetGlobalOpacity - this.globalOpacity) * Math.min(1, dt * 4.5);
    this.scanUniforms.uGlobalOpacity.value = this.globalOpacity;

    this.group.visible = this.materialize > 0.015 && this.globalOpacity > 0.01;
    this.group.position.y = 0.36 + bobY;
    this.group.rotation.x = rotX;
    this.group.rotation.y = rotY;
  }
}
