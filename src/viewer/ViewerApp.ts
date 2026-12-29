import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { HERO_ASSET_MANIFEST } from "../map/ValleyAssets.ts";
import { createAtmosphereEffects, type AtmosphereSystem } from "./AtmosphereEffects.ts";
import { VALLEY_CAMERA_PRESETS } from "./CameraPresets.ts";
import { createLightingRig } from "./LightingRig.ts";
import type { EnhancedWater } from "./MaterialEnhancer.ts";
import { SceneInfoCapturePass } from "./SceneInfoCapturePass.ts";
import { TurntableGallery } from "./TurntableGallery.ts";
import { ValleySceneLoader } from "./ValleySceneLoader.ts";
import { ViewerHud } from "./ViewerHud.ts";

export interface ViewerAppOptions {
  renderer?: THREE.WebGLRenderer;
  loader?: ValleySceneLoader;
  onOpenDrive?: () => void;
}

export class ViewerApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly infoCapture: SceneInfoCapturePass;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly lighting: ReturnType<typeof createLightingRig>;
  private readonly loader: ValleySceneLoader;
  private readonly ownsRenderer: boolean;
  private readonly gallery: TurntableGallery;
  private readonly hud: ViewerHud;
  private readonly handleResize = () => this.onResize();
  private readonly handleKeyDown = (e: KeyboardEvent) => this.onKeyDown(e);
  private valleyGroup: THREE.Group | null = null;
  private atmosphere: AtmosphereSystem | null = null;
  private water: EnhancedWater | null = null;
  private mode: "valley" | "gallery" = "valley";
  private bloomEnabled = false;
  private disposed = false;
  private lerpGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private lastTime = performance.now();
  private fpsAccum = 0;
  private fpsFrames = 0;
  private loadedModels = 0;

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement, opts?: ViewerAppOptions) {
    this.ownsRenderer = !opts?.renderer;
    this.renderer = opts?.renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.loader = opts?.loader ?? new ValleySceneLoader();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.4, 480);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener("start", () => {
      this.lerpGoal = null;
    });

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.infoCapture = new SceneInfoCapturePass(this.renderer);
    this.composer.addPass(this.infoCapture);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.24, 0.34, 0.92);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.lighting = createLightingRig(this.scene, this.renderer);
    this.gallery = new TurntableGallery(this.loader);
    this.gallery.group.visible = false;
    this.scene.add(this.gallery.group);

    this.hud = new ViewerHud(hudRoot, HERO_ASSET_MANIFEST, {
      onModeChange: (m) => void this.setMode(m),
      onPreset: (id) => this.goToPreset(id),
      onAssetSelect: (p) => void this.selectAsset(p),
      onSpinToggle: (s) => this.gallery.setSpin(s),
      onBloomToggle: (enabled) => {
        this.bloomEnabled = enabled;
      },
      onOpenDrive: opts?.onOpenDrive,
    });

    this.jumpToPreset("overview");
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("keydown", this.handleKeyDown);

    void this.bootstrap();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private async bootstrap(): Promise<void> {
    try {
      const loaded = await this.loader.loadValley((msg) => this.hud.setLoading(msg));
      if (this.disposed) return;
      loaded.stagedVehiclesGroup.visible = true;
      this.valleyGroup = loaded.group;
      this.water = loaded.water;
      this.atmosphere = createAtmosphereEffects(loaded.layout.river.waterfallPoint);
      this.scene.add(this.atmosphere.group);
      this.scene.add(loaded.group);
      this.loadedModels = loaded.loadedModelCount;
      this.hud.setLoading(null);
    } catch (err) {
      console.error(err);
      this.hud.setLoading(`Load error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async setMode(mode: "valley" | "gallery"): Promise<void> {
    this.mode = mode;
    this.lighting.setMode(mode);
    if (this.valleyGroup) this.valleyGroup.visible = mode === "valley";
    if (this.atmosphere) this.atmosphere.group.visible = mode === "valley";
    this.gallery.group.visible = mode === "gallery";
    if (mode === "valley") {
      this.controls.maxDistance = 320;
      this.goToPreset("overview");
      this.hud.setActivePreset("overview");
    } else {
      this.controls.maxDistance = 36;
      const selectEl = document.querySelector<HTMLSelectElement>("#asset-select");
      await this.selectAsset(selectEl?.value || HERO_ASSET_MANIFEST[0]);
    }
  }

  private async selectAsset(relPath: string): Promise<void> {
    this.hud.setLoading(`Loading ${relPath.split("/").pop()}...`);
    const { info, frameDist, centerY } = await this.gallery.showAsset(relPath);
    this.loadedModels = this.loader.cache.size;
    this.hud.showAssetInfo(info);
    this.hud.setLoading(null);
    this.lerpGoal = {
      pos: new THREE.Vector3(frameDist * 0.78, centerY + frameDist * 0.42, frameDist * 0.85),
      target: new THREE.Vector3(0, centerY, 0),
    };
  }

  private jumpToPreset(id: string): void {
    const p = VALLEY_CAMERA_PRESETS.find((x) => x.id === id);
    if (!p) return;
    this.camera.position.set(p.position.x, p.position.y, p.position.z);
    this.controls.target.set(p.target.x, p.target.y, p.target.z);
    this.controls.update();
    this.lerpGoal = null;
  }

  private goToPreset(id: string): void {
    const p = VALLEY_CAMERA_PRESETS.find((x) => x.id === id);
    if (!p) return;
    this.lerpGoal = {
      pos: new THREE.Vector3(p.position.x, p.position.y, p.position.z),
      target: new THREE.Vector3(p.target.x, p.target.y, p.target.z),
    };
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.mode !== "valley") return;
    const preset = VALLEY_CAMERA_PRESETS.find((p) => p.hotkey === e.key);
    if (preset) {
      this.hud.setActivePreset(preset.id);
      this.goToPreset(preset.id);
    }
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  private tick(): void {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.lerpGoal) {
      const a = 1 - Math.exp(-dt * 5.5);
      this.camera.position.lerp(this.lerpGoal.pos, a);
      this.controls.target.lerp(this.lerpGoal.target, a);
      if (this.camera.position.distanceTo(this.lerpGoal.pos) < 0.08) {
        this.camera.position.copy(this.lerpGoal.pos);
        this.controls.target.copy(this.lerpGoal.target);
        this.lerpGoal = null;
      }
    }

    if (this.mode === "valley") {
      this.water?.update(dt);
      this.atmosphere?.update(dt);
    } else {
      this.gallery.update(dt);
    }
    this.controls.update();

    this.renderer.info.reset();
    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
      this.infoCapture.calls = this.renderer.info.render.calls;
      this.infoCapture.triangles = this.renderer.info.render.triangles;
    }

    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.35) {
      this.hud.updatePerf({
        fps: this.fpsFrames / this.fpsAccum,
        drawCalls: this.infoCapture.calls,
        triangles: this.infoCapture.triangles,
        loadedModels: this.loadedModels,
      });
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("keydown", this.handleKeyDown);
    this.controls.dispose();
    this.composer.dispose();
    if (this.ownsRenderer) this.renderer.dispose();
  }
}
