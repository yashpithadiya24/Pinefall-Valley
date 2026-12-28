import * as THREE from "three";
import type { EventBus, RecoveryReason, VehicleId } from "../core/EventBus.ts";
import { ensureRapierInit, PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { VehicleController } from "../physics/VehicleController.ts";
import { createAtmosphereEffects, type AtmosphereSystem } from "../viewer/AtmosphereEffects.ts";
import { createLightingRig } from "../viewer/LightingRig.ts";
import { enhanceModelMaterials, type EnhancedWater } from "../viewer/MaterialEnhancer.ts";
import { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import { ChaseCamera } from "./ChaseCamera.ts";
import { DriveHud } from "./DriveHud.ts";
import { playToyHorn } from "./HornAudio.ts";
import { InputManager } from "./InputManager.ts";
import { VEHICLE_CONFIGS } from "./VehicleConfigs.ts";

export interface DriveAppOptions {
  renderer: THREE.WebGLRenderer;
  loader: ValleySceneLoader;
  bus: EventBus;
}

const BASECAMP_SPAWN = { x: 0, y: 3.12, z: 116, yaw: Math.PI };

export class DriveApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly loader: ValleySceneLoader;
  private readonly bus: EventBus;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hud: DriveHud;
  private readonly input: InputManager;
  private readonly handleResize = () => this.onResize();
  private physics: PhysicsWorld | null = null;
  private vehicle: VehicleController | null = null;
  private chaseCam: ChaseCamera | null = null;
  private atmosphere: AtmosphereSystem | null = null;
  private water: EnhancedWater | null = null;
  private activeVehicleId: VehicleId = "trail_pickup";
  private lastTime = performance.now();
  private fpsAccum = 0;
  private fpsFrames = 0;
  private hudAccum = 0;
  private recoverCooldown = 0;
  private disposed = false;

  constructor(hudRoot: HTMLElement, opts: DriveAppOptions) {
    this.renderer = opts.renderer;
    this.loader = opts.loader;
    this.bus = opts.bus;
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.2, 900);
    createLightingRig(this.scene, this.renderer).setMode("valley");

    this.hud = new DriveHud(hudRoot, {
      onOpenViewer: () => this.bus.emit("mode:changed", { mode: "viewer" }),
      onSwapVehicle: (id) => void this.swapVehicle(id),
      onHorn: () => this.triggerHorn(),
      onRecover: () => this.triggerRecover("manual"),
    });

    this.input = new InputManager({
      onHorn: () => this.triggerHorn(),
      onRecover: () => this.triggerRecover("manual"),
      onSwapVehicle: (id) => void this.swapVehicle(id),
    });
    this.input.mountTouchControls(this.hud.touchContainer);

    window.addEventListener("resize", this.handleResize);
    void this.bootstrap();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private async bootstrap(): Promise<void> {
    try {
      const [loaded] = await Promise.all([
        this.loader.loadValley((msg) => this.hud.setLoading(msg)),
        ensureRapierInit(),
      ]);
      if (this.disposed) return;

      loaded.stagedVehiclesGroup.visible = false;
      this.water = loaded.water;
      this.atmosphere = createAtmosphereEffects(loaded.layout.river.waterfallPoint);
      this.scene.add(this.atmosphere.group);
      this.scene.add(loaded.group);

      this.physics = new PhysicsWorld(loaded.layout);
      this.chaseCam = new ChaseCamera(this.camera, (x, z) => this.physics?.sampleGroundHeight(x, z) ?? 0);

      await this.spawnVehicle(this.activeVehicleId, BASECAMP_SPAWN, BASECAMP_SPAWN.yaw);
      this.hud.setLoading(null);
      this.hud.showToast("Basecamp ready — Drive with WASD / Arrows", 2400);
    } catch (err) {
      console.error(err);
      this.hud.setLoading(`Drive error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async spawnVehicle(
    id: VehicleId,
    pos: { x: number; y: number; z: number },
    yaw: number,
  ): Promise<void> {
    if (!this.physics || this.disposed) return;
    const cfg = VEHICLE_CONFIGS[id];
    const gltf = await this.loader.loadGltf(cfg.modelPath);
    if (this.disposed || !this.physics) return;

    this.vehicle?.dispose();

    const modelRoot = gltf.scene.clone(true);
    modelRoot.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material instanceof THREE.MeshStandardMaterial) o.material = o.material.clone();
      }
    });
    enhanceModelMaterials(modelRoot);
    this.scene.add(modelRoot);

    this.vehicle = new VehicleController(this.physics, cfg, pos, yaw, modelRoot);
    this.activeVehicleId = id;
    this.hud.setActiveVehicle(id);
    this.chaseCam?.snap(this.vehicle.getTelemetry(), cfg);
  }

  private async swapVehicle(id: VehicleId): Promise<void> {
    if (!this.physics || id === this.activeVehicleId) return;
    const current = this.vehicle?.getTelemetry();
    const pos = current
      ? { x: current.position.x, y: this.physics.sampleGroundHeight(current.position.x, current.position.z) + 0.35, z: current.position.z }
      : BASECAMP_SPAWN;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(current?.quaternion ?? new THREE.Quaternion());
    const yaw = current ? Math.atan2(fwd.x, fwd.z) : BASECAMP_SPAWN.yaw;

    await this.spawnVehicle(id, pos, yaw);
    const label = VEHICLE_CONFIGS[id].label;
    this.bus.emit("vehicle:swapped", { vehicleId: id, label });
    this.hud.showToast(`Swapped to ${label}`, 1500);
  }

  private triggerHorn(): void {
    if (!this.vehicle) return;
    const t = this.vehicle.getTelemetry();
    this.hud.pulseHorn();
    playToyHorn();
    this.bus.emit("vehicle:horn", {
      vehicleId: this.activeVehicleId,
      position: { x: t.position.x, y: t.position.y, z: t.position.z },
    });
  }

  private triggerRecover(reason: RecoveryReason): void {
    if (!this.vehicle || !this.physics) return;
    const t = this.vehicle.getTelemetry();
    const safe =
      reason === "water"
        ? this.physics.findNearestSafeRoadPoint(t.position.x, t.position.z)
        : { x: t.position.x, y: Math.max(t.position.y, this.physics.sampleGroundHeight(t.position.x, t.position.z)), z: t.position.z, yaw: this.currentYaw() };
    this.vehicle.recover(safe, safe.yaw);
    this.chaseCam?.snap(this.vehicle.getTelemetry(), this.vehicle.config);
    this.recoverCooldown = 1.0;
    this.bus.emit("vehicle:recovered", { vehicleId: this.activeVehicleId, reason });
    this.hud.showToast(
      reason === "water" ? "Recovered to riverbank road" : reason === "flipped" ? "Vehicle uprighted" : "Vehicle recovered",
      1800,
    );
  }

  private currentYaw(): number {
    if (!this.vehicle) return BASECAMP_SPAWN.yaw;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.vehicle.getTelemetry().quaternion);
    return Math.atan2(fwd.x, fwd.z);
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.recoverCooldown = Math.max(0, this.recoverCooldown - dt);

    if (this.physics && this.vehicle) {
      const inp = this.input.sample();
      this.physics.step(dt, (subDt) => this.vehicle?.fixedUpdate(subDt, inp));
      this.vehicle.syncVisuals();
      const tel = this.vehicle.getTelemetry();
      this.chaseCam?.update(dt, tel, this.vehicle.config);

      if (this.recoverCooldown <= 0 && tel.isSubmerged) this.triggerRecover("water");
      else if (this.recoverCooldown <= 0 && tel.isFlipped) this.triggerRecover("flipped");

      this.hudAccum += dt;
      if (this.hudAccum >= 0.08) {
        const loc = this.physics.findNearestLocationLabel(tel.position.x, tel.position.z);
        this.hud.updateTelemetry(tel.speedKmh, loc, tel.inMud);
        this.hudAccum = 0;
      }
    }

    this.water?.update(dt);
    this.atmosphere?.update(dt);

    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);

    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.35) {
      this.hud.updatePerf({
        fps: this.fpsFrames / this.fpsAccum,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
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
    this.input.dispose();
    this.hud.dispose();
    this.vehicle?.dispose();
    this.physics?.dispose();
  }
}
