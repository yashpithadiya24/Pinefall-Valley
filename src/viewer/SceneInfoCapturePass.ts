import type * as THREE from "three";
import { Pass } from "three/examples/jsm/postprocessing/Pass.js";

export class SceneInfoCapturePass extends Pass {
  calls = 0;
  triangles = 0;
  private readonly targetRenderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    super();
    this.targetRenderer = renderer;
    this.needsSwap = false;
  }

  override render(): void {
    this.calls = this.targetRenderer.info.render.calls;
    this.triangles = this.targetRenderer.info.render.triangles;
  }
}
