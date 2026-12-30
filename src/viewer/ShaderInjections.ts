import * as THREE from "three";

/** Shared shader uniforms updated once per frame across injected materials (zero per-object churn). */
export const SHARED_VISUAL_UNIFORMS = {
  uTime: { value: 0 },
  uWindStrength: { value: 0.16 },
  uRimColor: { value: new THREE.Color(0xffe0a3) },
  uRimStrength: { value: 0.28 },
  uSunDir: { value: new THREE.Vector3(92, 108, 72).normalize() },
  uSssStrength: { value: 0.26 },
};

export function updateSharedVisualUniforms(dt: number, stormActive: boolean): void {
  SHARED_VISUAL_UNIFORMS.uTime.value += dt;
  const targetWind = stormActive ? 0.34 : 0.14;
  SHARED_VISUAL_UNIFORMS.uWindStrength.value += (targetWind - SHARED_VISUAL_UNIFORMS.uWindStrength.value) * Math.min(1, dt * 2.5);
  SHARED_VISUAL_UNIFORMS.uRimColor.value.setHex(stormActive ? 0x9ac8ff : 0xffe0a3);
  SHARED_VISUAL_UNIFORMS.uRimStrength.value = stormActive ? 0.36 : 0.24;
  SHARED_VISUAL_UNIFORMS.uSssStrength.value = stormActive ? 0.10 : 0.28;
}

/** Injects subtle Fresnel rim highlighting so vehicles, wildlife, cargo & checkposts pop against dark pines. */
export function applyFresnelRim(mat: THREE.MeshStandardMaterial, scale = 1.0): void {
  if (mat.userData.fresnelInjected) return;
  mat.userData.fresnelInjected = true;
  mat.customProgramCacheKey = () => `pf_rim_${scale.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = SHARED_VISUAL_UNIFORMS.uRimColor;
    shader.uniforms.uRimStrength = SHARED_VISUAL_UNIFORMS.uRimStrength;
    shader.uniforms.uRimScale = { value: scale };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimScale;`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float pfNdotV = max(0.0, dot(normalize(normal), normalize(vViewPosition)));
        float pfFres = pow(1.0 - pfNdotV, 3.0) * uRimStrength * uRimScale;
        totalEmissiveRadiance += uRimColor * pfFres;`,
      );
  };
  mat.needsUpdate = true;
}

/** Injects GPU vertex wind sway + backlit green Subsurface Scattering (SSS) onto instanced foliage. */
export function applyFoliageWindAndSss(mat: THREE.MeshStandardMaterial, amp = 1.0): void {
  if (mat.userData.foliageInjected) return;
  mat.userData.foliageInjected = true;
  mat.customProgramCacheKey = () => `pf_foliage_${amp.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = SHARED_VISUAL_UNIFORMS.uTime;
    shader.uniforms.uWindStrength = SHARED_VISUAL_UNIFORMS.uWindStrength;
    shader.uniforms.uSunDir = SHARED_VISUAL_UNIFORMS.uSunDir;
    shader.uniforms.uSssStrength = SHARED_VISUAL_UNIFORMS.uSssStrength;
    shader.uniforms.uWindAmp = { value: amp };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\nuniform float uWindStrength;\nuniform float uWindAmp;\nvarying float vPfCrown;`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vPfCrown = clamp(position.y * 0.25, 0.0, 1.0);
        float pfPhase = uTime * 1.9 + position.x * 0.6;
        #ifdef USE_INSTANCING
          pfPhase += instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
        #endif
        float pfSway = max(0.0, position.y) * 0.095 * uWindStrength * uWindAmp;
        transformed.x += sin(pfPhase) * pfSway;
        transformed.z += cos(pfPhase * 0.82) * pfSway * 0.72;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uSunDir;\nuniform float uSssStrength;\nvarying float vPfCrown;`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec3 pfSunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
        float pfBack = pow(max(0.0, dot(normalize(-vViewPosition), pfSunV)), 2.6);
        totalEmissiveRadiance += vec3(0.46, 0.74, 0.20) * pfBack * uSssStrength * (0.4 + 0.6 * vPfCrown);`,
      );
  };
  mat.needsUpdate = true;
}

/** Injects multi-scale procedural FBM variation into terrain grass/dirt/rock shaders (eliminates flat tiling). */
export function applyTerrainFbmDetail(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.fbmInjected) return;
  mat.userData.fbmInjected = true;
  mat.customProgramCacheKey = () => "pf_terrain_fbm_v1";
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vPfWorldPos;`)
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\nvPfWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vPfWorldPos;
        float pfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float pfNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(pfHash(i), pfHash(i + vec2(1.0, 0.0)), f.x),
                     mix(pfHash(i + vec2(0.0, 1.0)), pfHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float pfFbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 3; i++) { v += a * pfNoise(p); p *= 2.07; a *= 0.5; }
          return v;
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float pfMacro = pfFbm(vPfWorldPos.xz * 0.032);
        float pfMicro = pfFbm(vPfWorldPos.xz * 0.24);
        float pfTint = 0.86 + pfMacro * 0.20 + (pfMicro - 0.5) * 0.14;
        diffuseColor.rgb *= pfTint;`,
      );
  };
  mat.needsUpdate = true;
}
