import * as THREE from "three";

export interface GpuParticleRig {
  points: THREE.Points;
  update(dt: number, focusPos: THREE.Vector3, stormActive: boolean): void;
  dispose(): void;
}

/**
 * Single-draw-call GPU vertex-animated atmospheric particle system:
 * - Clear weather: sunlit drifting forest pollen & golden dust motes
 * - Dusk Rainstorm: glowing warm fireflies (emissive > 1.0 triggers Selective Bloom!)
 */
export function createGpuParticles(count = 220): GpuParticleRig {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 140;
    positions[i * 3 + 1] = 1.2 + Math.random() * 14;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    seeds[i * 3] = Math.random() * Math.PI * 2;
    seeds[i * 3 + 1] = 0.5 + Math.random() * 1.4;
    seeds[i * 3 + 2] = 0.65 + Math.random() * 0.9;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uStorm: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uStorm;
      uniform vec3 uCenter;
      varying float vPulse;
      void main() {
        float t = uTime * aSeed.y;
        vec3 p = position;
        p.x = mod(p.x + sin(t * 0.45 + aSeed.x) * 3.5 - uCenter.x + 70.0, 140.0) - 70.0 + uCenter.x;
        p.z = mod(p.z + cos(t * 0.38 + aSeed.x) * 3.5 - uCenter.z + 70.0, 140.0) - 70.0 + uCenter.z;
        p.y = max(1.0, p.y + sin(t * 0.9 + aSeed.x) * 1.4 + uCenter.y * 0.18);
        vPulse = mix(0.42 + 0.38 * sin(t * 1.1 + aSeed.x), 0.25 + 0.75 * pow(max(0.0, sin(t * 2.4 + aSeed.x)), 3.0), uStorm);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (mix(2.6, 4.4, uStorm) * aSeed.z) * (140.0 / max(8.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uStorm;
      varying float vPulse;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.05, d);
        vec3 pollen = vec3(0.95, 0.88, 0.62) * 0.62;
        vec3 firefly = vec3(1.55, 1.38, 0.42); // > 1.0 triggers selective bloom!
        vec3 col = mix(pollen, firefly, uStorm);
        gl_FragColor = vec4(col, glow * vPulse * mix(0.55, 0.92, uStorm));
      }
    `,
  });

  const points = new THREE.Points(geo, material);
  points.name = "gpu_pollen_fireflies";
  points.frustumCulled = false;

  return {
    points,
    update(dt: number, focusPos: THREE.Vector3, stormActive: boolean) {
      material.uniforms.uTime.value += dt;
      material.uniforms.uStorm.value = stormActive ? 1.0 : 0.0;
      material.uniforms.uCenter.value.copy(focusPos);
    },
    dispose() {
      points.removeFromParent();
      geo.dispose();
      material.dispose();
    },
  };
}
