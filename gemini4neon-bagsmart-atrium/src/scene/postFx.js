import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Bricelab-inspired Cinematic Post-Processing Pass:
 * - Restrained dynamic film grain
 * - Subtle edge chromatic aberration (boosted slightly during materialization wave & fast cursor energy)
 * - Architectural dark vignette
 */
export function createCinematicPostPass() {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uAberration: { value: 0.0012 },
      uGrain: { value: 0.032 },
      uVignette: { value: 0.38 },
      uWaveFlash: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uAberration;
      uniform float uGrain;
      uniform float uVignette;
      uniform float uWaveFlash;
      varying vec2 vUv;

      float rand(vec2 co) {
        return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main() {
        vec2 centered = vUv - 0.5;
        float dist = length(centered);

        // Edge-weighted chromatic aberration
        float ca = (uAberration + uWaveFlash * 0.0045) * pow(dist, 1.6);
        vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

        float r = texture2D(tDiffuse, vUv + dir * ca).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - dir * ca).b;
        vec3 col = vec3(r, g, b);

        // Subtle cyan-white bloom pulse during spatial materialization wave
        col += vec3(0.45, 0.78, 0.96) * uWaveFlash * 0.09;

        // Cinematic dark vignette
        float vig = smoothstep(0.95, 0.32, dist);
        col *= mix(1.0 - uVignette, 1.0, vig);

        // Subtle animated 35mm film grain
        float grain = (rand(vUv * 512.0 + fract(uTime * 17.3)) - 0.5) * uGrain;
        col += grain;

        gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
      }
    `,
  });
}
