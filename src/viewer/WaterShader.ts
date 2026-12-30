import * as THREE from "three";

export interface GerstnerWaterRig {
  material: THREE.ShaderMaterial;
  setStorm(storm: boolean): void;
  setHighQuality(high: boolean): void;
  update(dt: number, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer, reflectTarget: THREE.Object3D | null): void;
  dispose(): void;
}

/**
 * Custom river water shader with:
 * - Animated multi-directional Gerstner waves & analytic surface normals
 * - Underwater Voronoi-style animated caustics
 * - Shoreline & bridge-pier animated foam highlights
 * - Optional lightweight 256x256 planar reflection pass (Perf: High) with HDRI Fresnel fallback (Lite)
 */
export function createGerstnerWater(waterY = 1.65, pierPositions: Array<{ x: number; z: number }> = []): GerstnerWaterRig {
  const rt = new THREE.WebGLRenderTarget(256, 256, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  const reflectCam = new THREE.PerspectiveCamera();
  const reflectScene = new THREE.Scene();

  const p0 = pierPositions[0] ?? { x: -20, z: 44 };
  const p1 = pierPositions[1] ?? { x: -42.6, z: -14 };
  const p2 = pierPositions[2] ?? { x: 48, z: 136 };

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uTime: { value: 0 },
      uWaterY: { value: waterY },
      uStorm: { value: 0 },
      uUsePlanar: { value: 0 },
      tReflect: { value: rt.texture },
      uSunDir: { value: new THREE.Vector3(92, 108, 72).normalize() },
      uShallowColor: { value: new THREE.Color(0x2ec4d6) },
      uDeepColor: { value: new THREE.Color(0x0c5970) },
      uSkyColor: { value: new THREE.Color(0x9bd2f0) },
      uPier0: { value: new THREE.Vector2(p0.x, p0.z) },
      uPier1: { value: new THREE.Vector2(p1.x, p1.z) },
      uPier2: { value: new THREE.Vector2(p2.x, p2.z) },
      uFogColor: { value: new THREE.Color(0xcde0e4) },
      uFogDensity: { value: 0.00155 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec4 vScreenPos;
      varying float vWaveCrest;

      void gerstner(vec2 dir, float amp, float freq, float speed, vec3 p, inout vec3 disp, inout vec3 tang, inout vec3 binorm) {
        float k = 6.28318 * freq;
        float ph = k * dot(dir, p.xz) + uTime * speed;
        float s = sin(ph); float c = cos(ph);
        disp.x += dir.x * (amp * 0.45 * c);
        disp.y += amp * s;
        disp.z += dir.y * (amp * 0.45 * c);
        tang += vec3(-dir.x * dir.x * k * amp * s, dir.x * k * amp * c, -dir.x * dir.y * k * amp * s);
        binorm += vec3(-dir.x * dir.y * k * amp * s, dir.y * k * amp * c, -dir.y * dir.y * k * amp * s);
      }

      void main() {
        vec4 wp0 = modelMatrix * vec4(position, 1.0);
        vec3 disp = vec3(0.0);
        vec3 tang = vec3(1.0, 0.0, 0.0);
        vec3 binorm = vec3(0.0, 0.0, 1.0);
        gerstner(normalize(vec2(0.85, 0.52)), 0.065, 0.16, 1.55, wp0.xyz, disp, tang, binorm);
        gerstner(normalize(vec2(-0.42, 0.91)), 0.045, 0.24, 1.95, wp0.xyz, disp, tang, binorm);
        gerstner(normalize(vec2(0.20, -0.98)), 0.030, 0.36, 2.35, wp0.xyz, disp, tang, binorm);
        vec4 wp = vec4(wp0.xyz + disp, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(cross(binorm, tang));
        vWaveCrest = clamp(disp.y * 7.5 + 0.3, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
        vScreenPos = gl_Position;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uStorm;
      uniform float uUsePlanar;
      uniform sampler2D tReflect;
      uniform vec3 uSunDir;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyColor;
      uniform vec2 uPier0; uniform vec2 uPier1; uniform vec2 uPier2;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec4 vScreenPos;
      varying float vWaveCrest;

      float caustic(vec2 p, float t) {
        vec2 a = p * 0.65 + vec2(t * 0.32, -t * 0.21);
        vec2 b = p * 0.85 + vec2(-t * 0.27, t * 0.35);
        float c1 = sin(a.x + sin(a.y * 1.3 + t)) * cos(a.y - cos(a.x * 1.1));
        float c2 = sin(b.y + sin(b.x * 1.2 - t * 0.8)) * cos(b.x + cos(b.y * 1.4));
        return pow(clamp(0.5 + 0.5 * (c1 * 0.5 + c2 * 0.5), 0.0, 1.0), 4.0);
      }

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);

        // Shallow/deep turquoise tint + animated underwater caustics
        vec3 baseCol = mix(uDeepColor, uShallowColor, 0.55 + 0.35 * vWaveCrest);
        float cVal = caustic(vWorldPos.xz, uTime) * mix(0.55, 0.16, uStorm);
        baseCol += vec3(0.45, 0.92, 0.96) * cVal;

        // Planar reflection (Perf: High) or analytic HDRI sky Fresnel fallback (Lite)
        vec3 reflCol = uSkyColor;
        if (uUsePlanar > 0.5) {
          vec2 uv = (vScreenPos.xy / max(0.001, vScreenPos.w)) * 0.5 + 0.5;
          uv = clamp(vec2(uv.x, 1.0 - uv.y) + N.xz * 0.025, 0.01, 0.99);
          vec3 pSample = texture2D(tReflect, uv).rgb;
          reflCol = mix(uSkyColor, pSample, 0.55);
        }
        vec3 col = mix(baseCol, reflCol, clamp(0.22 + fres * 0.62, 0.0, 0.82));

        // Crisp sun specular sparkle
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(0.0, dot(N, H)), 64.0) * mix(0.95, 0.25, uStorm);
        col += vec3(1.0, 0.96, 0.85) * spec;

        // Animated shoreline crest foam + bridge-pier foam rings
        float dP = min(length(vWorldPos.xz - uPier0), min(length(vWorldPos.xz - uPier1), length(vWorldPos.xz - uPier2)));
        float pierFoam = (1.0 - smoothstep(2.2, 5.2, dP)) * (0.55 + 0.45 * sin(dP * 3.8 - uTime * 3.0));
        float crestFoam = smoothstep(0.76, 0.98, vWaveCrest) * 0.42;
        float foam = clamp(pierFoam + crestFoam, 0.0, 1.0);
        col = mix(col, vec3(0.93, 0.98, 1.0), foam * 0.72);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, 0.88 + foam * 0.08);
      }
    `,
  });

  let highQuality = true;
  let frameTick = 0;

  return {
    material,
    setStorm(storm: boolean) {
      material.uniforms.uStorm.value = storm ? 1.0 : 0.0;
      material.uniforms.uSkyColor.value.setHex(storm ? 0x41526b : 0x9bd2f0);
      material.uniforms.uFogColor.value.setHex(storm ? 0x3a435e : 0xcde0e4);
      material.uniforms.uFogDensity.value = storm ? 0.0046 : 0.00155;
    },
    setHighQuality(high: boolean) {
      highQuality = high;
      if (!high) material.uniforms.uUsePlanar.value = 0.0;
    },
    update(dt: number, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer, reflectTarget: THREE.Object3D | null) {
      material.uniforms.uTime.value += dt;
      if (!highQuality || !reflectTarget) {
        material.uniforms.uUsePlanar.value = 0.0;
        return;
      }
      // Update lightweight planar reflection every 3rd frame (< 2 extra draw calls!)
      if ((frameTick++ % 3) !== 0) return;
      reflectCam.copy(camera);
      reflectCam.position.y = waterY * 2 - camera.position.y;
      reflectCam.lookAt(camera.position.x + Math.sin(camera.rotation.y) * -20, waterY, camera.position.z + Math.cos(camera.rotation.y) * -20);
      reflectCam.updateMatrixWorld();

      if (reflectTarget.parent !== reflectScene) {
        // Render sky-only reflection silhouette cleanly via a cloned lightweight dome if available
        reflectScene.clear();
        const sky = reflectTarget.getObjectByName("sky_dome");
        if (sky) reflectScene.add(sky.clone(true));
      }
      const prevTarget = renderer.getRenderTarget();
      const prevShadow = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(reflectScene, reflectCam);
      renderer.setRenderTarget(prevTarget);
      renderer.shadowMap.autoUpdate = prevShadow;
      material.uniforms.uUsePlanar.value = 1.0;
    },
    dispose() {
      rt.dispose();
      material.dispose();
    },
  };
}
