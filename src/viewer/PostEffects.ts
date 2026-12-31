import * as THREE from "three";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

const COLOR_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uStorm: { value: 0.0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uStorm;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;
      // Clear: warm golden toy-craft lift; Dusk Rainstorm: teal-amber cinematic contrast
      vec3 sunnyLift = col * vec3(1.03, 1.01, 0.96);
      vec3 stormGrade = mix(col * vec3(0.88, 0.96, 1.06), col * vec3(1.08, 0.98, 0.86), smoothstep(0.35, 0.85, dot(col, vec3(0.299, 0.587, 0.114))));
      col = mix(sunnyLift, stormGrade, uStorm);
      float vig = 1.0 - smoothstep(0.55, 1.25, length((vUv - 0.5) * vec2(1.4, 1.25)));
      col *= mix(1.0, 0.86 + 0.14 * vig, 0.35 + uStorm * 0.35);
      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

/**
 * Post-processing pipeline active strictly on Perf: High:
 * - Selective UnrealBloomPass (threshold 1.05: ONLY headlights, lightbars, bollards, beacons & fireflies)
 * - Subtle shallow BokehPass Depth of Field (strictly ON during Garage/Crane/Summary showcase, OFF while driving)
 * - Lightweight Color Grading ShaderPass + ACESFilmic OutputPass
 */
export class PostEffects {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly bokeh: BokehPass;
  private readonly grade: ShaderPass;
  private enabled = true;
  private showcaseDof = false;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    // Threshold 1.05 ensures matte terrain, roads, and sunlit trees NEVER bloom!
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.38, 1.05);
    this.composer.addPass(this.bloom);

    this.bokeh = new BokehPass(scene, camera, { focus: 6.0, aperture: 0.00018, maxblur: 0.0045 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);

    this.grade = new ShaderPass(COLOR_GRADE_SHADER);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  setEnabled(highQuality: boolean): void { this.enabled = highQuality; }

  setWeather(stormActive: boolean): void {
    this.grade.uniforms.uStorm.value = stormActive ? 1.0 : 0.0;
    this.bloom.strength = stormActive ? 0.38 : 0.24;
  }

  setShowcaseDof(active: boolean, focusDist = 6.0): void {
    this.showcaseDof = active;
    this.bokeh.enabled = this.enabled && active;
    const uni = (this.bokeh.uniforms as Record<string, { value: number }>);
    if (uni.focus) uni.focus.value = focusDist;
  }

  resize(width: number, height: number): void {
    this.composer.setSize(Math.max(2, width), Math.max(2, height));
    this.bloom.resolution.set(Math.max(2, width), Math.max(2, height));
  }

  render(): void {
    if (!this.enabled) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.bokeh.enabled = this.showcaseDof;
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
