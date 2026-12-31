import * as THREE from "three";
import type { EventBus, RecoveryReason, VehicleId } from "../core/EventBus.ts";
import { ensureRapierInit, PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { RecoveryHelper } from "../physics/RecoveryHelper.ts";
import { VehicleController } from "../physics/VehicleController.ts";
import { createAtmosphereEffects, type AtmosphereSystem } from "../viewer/AtmosphereEffects.ts";
import { updateFoliageCulling } from "../viewer/InstancedPropBuilder.ts";
import { createLightingRig, type LightingRig } from "../viewer/LightingRig.ts";
import { RenderPipeline } from "../viewer/RenderPipeline.ts";
import type { LoadedValley, ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import { syncVehicleAccessories } from "./Accessories.ts";
import { BargeFerry } from "./BargeFerry.ts";
import { CargoManager } from "./CargoManager.ts";
import { ChaseCamera } from "./ChaseCamera.ts";
import { CheckpostRuntime } from "./CheckpostRuntime.ts";
import { DeliveryCoordinator } from "./DeliveryCoordinator.ts";
import { applyPerfLiteSettings, stepVehicleAndBarge, updateCheckpostFrame, updateJuiceAndCompass } from "./DriveAppHelpers.ts";
import { DriveHud } from "./DriveHud.ts";
import { DriveJuice } from "./DriveJuice.ts";
import { FunRuntime } from "./FunRuntime.ts";
import { HazardManager } from "./HazardManager.ts";
import { playCargoThud, playToyHorn } from "./HornAudio.ts";
import { InputManager } from "./InputManager.ts";
import { MiniMap } from "./MiniMap.ts";
import { Pass2BRuntime } from "./Pass2BRuntime.ts";
import { VEHICLE_UNLOCK_COSTS } from "./ProgressionStore.ts";
import { uiAudio } from "./UiAudio.ts";
import { VEHICLE_CONFIGS, VEHICLE_WORLD_SCALE } from "./VehicleConfigs.ts";
import { applyVehiclePaint, createContactShadow, loadVehicleMesh, updateContactShadowPose } from "./VehicleVisuals.ts";

export interface DriveAppOptions {
  renderer: THREE.WebGLRenderer; loader: ValleySceneLoader; bus: EventBus;
  onLoadProgress?: (pct: number, msg: string) => void; onLoadReady?: () => void; onLoadError?: (msg: string) => void;
}
const BASECAMP_SPAWN = { x: 0, y: 3.10, z: 172, yaw: Math.PI };

export class DriveApp {
  private readonly renderer: THREE.WebGLRenderer; private readonly loader: ValleySceneLoader; private readonly bus: EventBus;
  private readonly opts: DriveAppOptions; private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera; private readonly lighting: LightingRig;
  private readonly hud: DriveHud; private readonly cargo: CargoManager;
  private readonly coordinator: DeliveryCoordinator; private readonly input: InputManager;
  private readonly unsubs: Array<() => void> = [];
  private readonly handleResize = () => this.onResize();
  private readonly _iPos = new THREE.Vector3(); private readonly _iQuat = new THREE.Quaternion();
  private readonly _fwd = new THREE.Vector3();
  private loaded: LoadedValley | null = null; private physics: PhysicsWorld | null = null;
  private recovery: RecoveryHelper | null = null; private hazards: HazardManager | null = null;
  private barge: BargeFerry | null = null; private vehicle: VehicleController | null = null;
  private contactShadow: THREE.Mesh | null = null; private chaseCam: ChaseCamera | null = null;
  private atmosphere: AtmosphereSystem | null = null; private fx: RenderPipeline | null = null;
  private juice: DriveJuice | null = null; private miniMap: MiniMap | null = null; private fun: FunRuntime | null = null; private p2b: Pass2BRuntime | null = null; private cp: CheckpostRuntime | null = null;
  private inSpray = false; private muted = false; private lastTimeScale = 1.0; private activeVehicleId: VehicleId = "trail_pickup"; private lastTime = performance.now();
  private fpsAccum = 0; private fpsFrames = 0; private hudAccum = 0; private recoverCooldown = 0;
  private lastRecoverMs = 0; private cullTick = 0; private isLite = false; private paused = false; private disposed = false;

  constructor(hudRoot: HTMLElement, opts: DriveAppOptions) {
    this.opts = opts; this.renderer = opts.renderer; this.loader = opts.loader; this.bus = opts.bus;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.4, 780);
    this.lighting = createLightingRig(this.scene, this.renderer); this.lighting.setMode("drive");
    this.cargo = new CargoManager(this.bus, this.loader, playCargoThud);
    this.cargo.setLoadImpactCallback((wp) => { this.juice?.spawnBurst(wp.x, wp.y, wp.z, 7, "dirt"); this.vehicle?.applyLoadImpulse(1.0); this.fx?.chassisSpring.impulse(-0.9); });
    this.hud = new DriveHud(hudRoot, {
      onOpenViewer: () => this.bus.emit("mode:changed", { mode: "viewer" }),
      onOpenContracts: () => this.coordinator.openContracts(), onOpenGarage: () => this.coordinator.openGarage(), onOpenRebuild: () => this.coordinator.openRebuild(),
      onReturnBasecamp: () => this.returnToBasecamp(), onCycleCamera: () => this.cycleCamera(),
      onTogglePerfLite: (lite) => this.applyPerfLite(lite), onToggleMute: () => this.toggleMute(), onCycleEngineAudio: () => this.cp?.cycleEngineMode() ?? "soft",
      onTogglePause: () => this.togglePause(), onResetSave: () => this.coordinator.resetSave(),
      onHorn: () => this.triggerHorn(), onRecover: () => this.triggerRecover("manual"),
      onWinchHold: (held) => this.input.setHudWinchHeld(held),
    });
    this.coordinator = new DeliveryCoordinator(this.bus, hudRoot, this.cargo, this.hud, {
      onStartDelivery: (cid, mod, w) => { this.hazards?.resetForNewDelivery(); this.p2b?.resetForNewDelivery(); this.fun?.setWeather(w); this.fun?.onStartDelivery(cid, mod, (x, z) => this.physics?.sampleGroundHeight(x, z) ?? 0); },
      onRequestCraneLoad: (opId, g, done) => { if (!this.cp || !this.vehicle) { done(); return; } this.cargo.setCargoVisible(false); this.cp.triggerLoad(opId, this.vehicle.getTelemetry().position, g, () => { this.cargo.setCargoVisible(true); this.vehicle?.applyLoadImpulse(1.25); this.fx?.chassisSpring.impulse(-1.2); }, done); },
      onRequestCraneUnload: (opId, done) => { if (!this.cp || !this.vehicle) { done(); return; } this.cp.triggerUnload(opId, this.vehicle.getTelemetry().position, () => { this.vehicle?.applyLoadImpulse(0.95); this.fx?.chassisSpring.impulse(-0.85); }, done); },
      onWeatherChange: (w) => this.fun?.setWeather(w), onReturnBasecamp: () => this.fun?.onReturnBasecamp(), getComboBonusCoins: () => this.fun?.combo.getTotalBonusCoins() ?? 0, onOutpostUnload: (id) => this.barge?.notifyUnloadAt(id),
      onUpgradesChanged: (u) => { this.vehicle?.setUpgradeLevels(u.mudTires, u.turboLowGear); this.syncPerks(); },
      onPaintChanged: (vid, pid) => { if (vid === this.activeVehicleId) applyVehiclePaint(this.vehicle?.modelRoot ?? null, pid); },
      onAccessoriesChanged: (vid, eq, pk) => { if (vid === this.activeVehicleId) { void syncVehicleAccessories(this.loader, this.vehicle?.modelRoot ?? null, vid, eq); this.fun?.weather.setFloodlightBoost(pk.floodlightBoost); this.syncPerks(); } },
      onProjectBuilt: (id) => { this.p2b?.onProjectBuilt(id); this.syncPerks(); },
      onGarageModeChanged: (open) => { this.chaseCam?.setShowroomMode(open); this.hud.setBasecampPillsVisible(!open); },
      onPreviewVehicle: (vid) => this.spawnAtCurrent(vid), onEquipVehicle: (vid) => this.spawnAtCurrent(vid),
      spawnForDelivery: (vid, greed) => this.spawnVehicle(vid, BASECAMP_SPAWN, BASECAMP_SPAWN.yaw, "outbound", false, greed),
      getActiveVehicle: () => (this.vehicle ? { id: this.activeVehicleId, modelRoot: this.vehicle.modelRoot, pos: this._iPos, setLoad: (m) => this.vehicle?.setCargoLoadMultiplier(m) } : null),
    });
    this.input = new InputManager({
      onHorn: () => this.triggerHorn(), onRecover: () => this.triggerRecover("manual"), onCycleCamera: () => this.cycleCamera(),
      onSwapVehicle: (id) => { if (!this.coordinator.isModalOpen() && !this.paused) void this.swapVehicle(id); },
      onToggleMute: () => this.toggleMute(), onTogglePause: () => this.handleEsc(), onUserInteract: () => this.cp?.unlockAudio(),
    });
    this.input.mountTouchControls(this.hud.touchContainer);
    this.input.mountCameraDrag(this.renderer.domElement, { onDrag: (dx, dy) => this.chaseCam?.onOrbitDrag(dx, dy), onEnd: () => this.chaseCam?.onOrbitEnd() });
    this.unsubs.push(
      this.bus.on("cargo:wobble", () => { this.hud.pulseWobble(); this.chaseCam?.addShake(0.08); }),
      this.bus.on("cargo:damaged", ({ intact, total, reason }) => { this.coordinator.syncCargo(intact, total); this.chaseCam?.addShake(0.22); this.hud.showToast(reason === "flipped" ? `Flip damaged cargo! ${intact}/${total} left` : `Cargo shifted! ${intact}/${total} intact`, 1800); }),
      this.bus.on("hazard:mutated", ({ kind, message }) => { this.hud.showTrailToast(message, 3500); if (kind === "landslide") { this.chaseCam?.addShake(0.28); this.fx?.triggerImpact(0.045, -1.3); } }),
      this.bus.on("barricade:smashed", () => this.fx?.triggerImpact(0.045, -1.8)),
      this.bus.on("wildlife:shooed", ({ bonusCoins }) => this.coordinator.addBonusCoins(bonusCoins)),
    );
    window.addEventListener("resize", this.handleResize);
    void this.bootstrap();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private async bootstrap(): Promise<void> {
    try {
    this.opts.onLoadProgress?.(18, "Loading Physics Engine…"); await ensureRapierInit(); if (this.disposed) return;
    this.opts.onLoadProgress?.(48, "Loading Pinefall Valley…");
    const loaded = await this.loader.loadValley((msg) => { this.hud.setLoading(msg); this.opts.onLoadProgress?.(68, "Loading Pinefall Valley…"); }, { includeDynamicSetPieces: false });
    if (this.disposed) return;
    this.loaded = loaded; loaded.stagedVehiclesGroup.visible = false;
    this.atmosphere = createAtmosphereEffects(loaded.layout.river.waterfallPoint); this.scene.add(this.atmosphere.group, loaded.group);
    this.physics = new PhysicsWorld(loaded.layout); this.recovery = new RecoveryHelper(loaded.layout);
    this.hazards = new HazardManager(this.bus, this.scene, loaded, this.physics); this.barge = new BargeFerry(loaded.bargeRig, () => this.cp?.playBargeHorn()); this.juice = new DriveJuice(this.scene);
    this.miniMap = new MiniMap(this.hud.miniMapSlot, loaded.layout); this.fun = new FunRuntime(this.scene, loaded.layout, this.lighting, this.bus, this.hud, (c) => this.coordinator.recordFlareBonus(c));
    this.p2b = new Pass2BRuntime(this.bus, this.scene, this.loader, loaded.layout, this.physics, this.coordinator.projects);
    this.cp = new CheckpostRuntime(this.bus, this.scene, this.loader, loaded, (x, z) => this.physics?.sampleGroundHeight(x, z) ?? 0);
    this.fx = new RenderPipeline(this.renderer, this.scene, this.camera, this.lighting, loaded, (x, z) => this.physics?.sampleGroundHeight(x, z) ?? 0);
    this.fun.winch.setLatchCallback(() => this.cp?.playWinchLatch()); this.p2b.boulders.setRumbleCallback(() => this.cp?.playRockfall());
    this.chaseCam = new ChaseCamera(this.camera, (x, z) => this.physics?.sampleGroundHeight(x, z) ?? 0); this.coordinator.init(this.scene, loaded);
    this.opts.onLoadProgress?.(88, "Staging Trucks…"); await this.spawnVehicle("trail_pickup", BASECAMP_SPAWN, BASECAMP_SPAWN.yaw, "empty", false);
    this.hud.setLoading(null); this.opts.onLoadReady?.(); this.coordinator.openContracts();
    } catch (err) {
      const msg = `Drive error: ${err instanceof Error ? err.message : String(err)}`; console.error(err); this.hud.setLoading(msg); this.opts.onLoadError?.(msg);
    }
  }

  private applyPerfLite(lite: boolean): void { this.isLite = lite; this.fx?.setHighQuality(!lite); applyPerfLiteSettings(this.renderer, this.lighting, this.loaded, this.hud, lite, this.vehicle?.getTelemetry().position); }
  private cycleCamera(): void { if (!this.chaseCam || this.coordinator.isModalOpen()) return; const m = this.chaseCam.cycleCameraMode(); this.hud.setCameraModeLabel(m); this.hud.showSign("info", m === "INTERIOR" ? "CAB" : m, 900); }
  private toggleMute(): void { this.muted = !this.muted; this.cp?.setMuted(this.muted); uiAudio.setMuted(this.muted); this.fun?.setMuted(this.muted); this.hud.setMuted(this.muted); }
  private handleEsc(): void { if (!this.coordinator.closeTopModalOnEsc()) this.togglePause(); }
  private togglePause(): void { if (this.coordinator.isModalOpen()) return; this.paused = !this.paused; this.cp?.setPaused(this.paused); this.hud.setPaused(this.paused); }
  private returnToBasecamp(): void {
    if (!this.vehicle || !this.physics) return;
    this.paused = false; this.cp?.setPaused(false); this.hud.setPaused(false);
    this.coordinator.returnToBasecamp(); this.cargo.clear();
    this.vehicle.recover(BASECAMP_SPAWN, BASECAMP_SPAWN.yaw, 0.25); this.chaseCam?.snap(this.vehicle.getTelemetry(), this.vehicle.config);
    this.hud.showToast("Returned to Basecamp", 1600);
  }

  private async spawnAtCurrent(id: VehicleId): Promise<THREE.Group | null> {
    if (!this.physics) return null;
    const cur = this.vehicle?.getTelemetry();
    const pos = cur ? { x: cur.position.x, y: this.physics.sampleGroundHeight(cur.position.x, cur.position.z) + 0.3, z: cur.position.z } : BASECAMP_SPAWN;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(cur?.quaternion ?? new THREE.Quaternion());
    const loadKind = this.coordinator.getPhase() === "BASECAMP" ? "empty" : this.coordinator.currentLoadKind();
    return this.spawnVehicle(id, pos, cur ? Math.atan2(fwd.x, fwd.z) : BASECAMP_SPAWN.yaw, loadKind, false);
  }

  private async spawnVehicle(id: VehicleId, pos: { x: number; y: number; z: number }, yaw: number, loadKind: "outbound" | "salvage" | "empty", animateDrop: boolean, greed: 1 | 2 | 3 = 1): Promise<THREE.Group | null> {
    if (!this.physics || this.disposed) return null; const cfg = VEHICLE_CONFIGS[id];
    const modelRoot = await loadVehicleMesh(this.loader, cfg.modelPath, this.coordinator.getVehiclePaint(id));
    if (this.disposed || !this.physics) return null;
    this.cargo.clear(); this.vehicle?.dispose(); this.contactShadow?.removeFromParent(); this.scene.add(modelRoot); this.fun?.attachVehicle(modelRoot); this.fx?.attachVehicle(modelRoot);
    this.contactShadow = createContactShadow(cfg.lowerCollider.halfX * 2.55 * VEHICLE_WORLD_SCALE, cfg.lowerCollider.halfZ * 2.45 * VEHICLE_WORLD_SCALE);
    this.scene.add(this.contactShadow); this.vehicle = new VehicleController(this.physics, cfg, pos, yaw, modelRoot);
    const u = this.coordinator.getUpgradeLevels(); this.vehicle.setUpgradeLevels(u.mudTires, u.turboLowGear);
    await syncVehicleAccessories(this.loader, modelRoot, id, this.coordinator.getEquippedAccessories(id));
    this.fun?.weather.setFloodlightBoost(this.coordinator.getAccessoryPerks(id).floodlightBoost); this.syncPerks();
    await this.cargo.mountLoad(modelRoot, id, loadKind, animateDrop, greed); this.activeVehicleId = id; this.chaseCam?.snap(this.vehicle.getTelemetry(), cfg); return modelRoot;
  }
  private syncPerks(): void { this.vehicle?.setPerkModifiers(this.coordinator.getAccessoryPerks(this.activeVehicleId).mudDragPenaltyMult, this.coordinator.projects.getBoostRechargeMultiplier()); }

  private async swapVehicle(id: VehicleId): Promise<void> {
    if (!this.physics || id === this.activeVehicleId) return;
    if (!this.coordinator.isVehicleUnlocked(id)) {
      const c = VEHICLE_UNLOCK_COSTS[id]; this.hud.showToast(`Unlock ${VEHICLE_CONFIGS[id].label} in Garage (${c.coins} c · ${c.timber} t)`, 2000); return;
    }
    await this.spawnAtCurrent(id); this.coordinator.syncCargo(this.cargo.sim.intact, this.cargo.sim.total);
    this.bus.emit("vehicle:swapped", { vehicleId: id, label: VEHICLE_CONFIGS[id].label }); this.hud.showToast(`Swapped to ${VEHICLE_CONFIGS[id].label}`, 1400);
  }
  private onResize(): void { this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix(); this.renderer.setSize(window.innerWidth, window.innerHeight); this.fx?.resize(window.innerWidth, window.innerHeight); }
  private triggerHorn(): void { if (!this.vehicle || this.paused) return; const t = this.vehicle.getTelemetry(); this.hud.pulseHorn(); playToyHorn(); this.hazards?.onHorn(t.position); this.bus.emit("vehicle:horn", { vehicleId: this.activeVehicleId, position: { x: t.position.x, y: t.position.y, z: t.position.z } }); }
  private triggerRecover(reason: RecoveryReason): void {
    if (!this.vehicle || !this.recovery) return;
    const now = performance.now(); const stepAhead = reason === "manual" && now - this.lastRecoverMs <= 2500; this.lastRecoverMs = now; const t = this.vehicle.getTelemetry();
    const safe = this.recovery.findSafeRecoveryPose(t.position.x, t.position.z, this.coordinator.getTargetOutpost(), this.hazards?.getFallenBoulders() ?? [], stepAhead);
    this.vehicle.recover(safe, safe.yaw, 0.65); this.chaseCam?.snap(this.vehicle.getTelemetry(), this.vehicle.config); this.recoverCooldown = 1.0; this.bus.emit("vehicle:recovered", { vehicleId: this.activeVehicleId, reason }); this.hud.showSign("ok", "SAFE", 1400);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now(); const dt = Math.min(0.05, (now - this.lastTime) / 1000); this.lastTime = now;
    if (!this.paused) {
      this.recoverCooldown = Math.max(0, this.recoverCooldown - dt);
      if (this.physics && this.vehicle) {
        const hold = this.coordinator.isModalOpen() || this.cargo.isAnimating() || Boolean(this.cp?.isCraneBusy());
        const inp = hold ? { throttle: 0, steer: 0, handbrake: true } : this.input.sample();
        stepVehicleAndBarge(dt * this.lastTimeScale, this.coordinator.isModalOpen(), inp, this.physics, this.vehicle, this.cargo, this.barge);
        const tel = this.vehicle.getTelemetry();
        this.vehicle.getInterpolatedPose(this.physics.getInterpolationAlpha(), this._iPos, this._iQuat);
        this._fwd.set(0, 0, 1).applyQuaternion(this._iQuat);
        this.chaseCam?.update(dt, { position: this._iPos, quaternion: this._iQuat, speedMps: tel.speedMps, boosting: tel.boosting }, this.vehicle.config);
        this.lighting.followTarget(this._iPos);
        if (this.loaded && (this.cullTick++ % 3 === 0)) updateFoliageCulling(this.loaded.foliageChunks, this._iPos, this.isLite);
        updateContactShadowPose(this.contactShadow, this.physics, this._iPos, this._iQuat);
        this.cp?.updateEngine(dt, this.activeVehicleId, tel.speedKmh, tel.throttleSmoothed, tel.pitchDeg, tel.boosting);
        const weatherGrip = this.fun?.weather.getGripMultiplier() ?? 1.0;
        if (!hold) {
          if (this.recoverCooldown <= 0 && tel.isSubmerged) this.triggerRecover("water");
          else if (this.recoverCooldown <= 0 && tel.isFlipped) this.triggerRecover("flipped");
          const hz = this.hazards?.update(dt, this.coordinator.getPhase(), this.activeVehicleId, tel.position, tel.speedMps);
          if (hz) {
            this.inSpray = hz.inWaterfallSpray; this.vehicle.setHazardModifiers(hz.mudDragExtra, hz.gripMultiplier * weatherGrip);
            if (hz.bumpJolt > 0) { this.vehicle.applyBumpJolt(hz.bumpJolt); this.chaseCam?.addShake(0.14); }
            this.hud.setWaterfallMist(hz.inWaterfallSpray); this.hud.setWildlifePrompt(hz.wildlifePrompt);
          }
        } else this.inSpray = false;
        const phase = this.coordinator.getPhase(); const target = this.coordinator.getTargetOutpost();
        const activeLeg = phase === "OUTBOUND" || phase === "RETURN";
        this.fun?.update(dt, Boolean(inp.winch) && !hold, activeLeg, this._iPos, this._iQuat, this.vehicle.chassis, this.vehicle.config.massKg, tel, this.cargo.sim.intact, this.cargo.sim.wobbleTimer > 0, this.hud, this.juice);
        if (!hold) this.p2b?.update(dt, tel.position, tel.speedMps, tel.boosting, this.coordinator.getAccessoryPerks(this.activeVehicleId).bullbarEquipped, this.juice, this.hud, this.chaseCam, (c) => this.coordinator.addBonusCoins(c));
        updateJuiceAndCompass(dt, this.juice, this.hud, this._iPos, this._iQuat, tel, this.vehicle.config, target, this.inSpray, activeLeg);
        this.miniMap?.update({
          dt, playerX: this._iPos.x, playerZ: this._iPos.z, fwdX: this._fwd.x, fwdZ: this._fwd.z,
          target: activeLeg ? target : null, activeContractId: activeLeg ? this.coordinator.getContractId() : null,
          flareSpot: this.fun?.flare.getActiveSpot() ?? null,
          cargoIntact: this.cargo.sim.intact, cargoTotal: this.cargo.sim.total, wobbling: this.cargo.sim.wobbleTimer > 0,
        });
        const bayReady = updateCheckpostFrame(this.cp, this.loaded, this.physics, this.fun, this.coordinator.projects, this.hud, tel, phase, target?.id ?? null, hold, dt);
        const stormOn = this.fun?.weather.getMode() === "dusk_storm";
        const showcase = Boolean(this.chaseCam?.isShowroom() || this.cp?.isCraneBusy() || phase === "SUMMARY");
        const cfg = this.vehicle.config;
        if (this.fx) this.lastTimeScale = this.fx.stepFrame(dt, this.lighting, this.camera, this.renderer, this.scene, this._iPos, this.vehicle.modelRoot, this._iQuat, tel.speedMps, tel.steerAngle, tel.groundedWheels, tel.inMud, cfg.lowerCollider.halfX * 0.92 * VEHICLE_WORLD_SCALE, (cfg.lowerCollider.halfZ + 0.25) * VEHICLE_WORLD_SCALE, stormOn, showcase, (x, z) => this.physics?.sampleGroundHeight(x, z) ?? 0);
        this.coordinator.update(dt, tel.position.x, tel.position.z, tel.speedMps, bayReady);
        this.hudAccum += dt;
        if (this.hudAccum >= 0.08) {
          this.hud.updateTelemetry(tel.speedKmh, this.physics.findNearestLocationLabel(tel.position.x, tel.position.z), tel.inMud);
          this.coordinator.pushHud(Math.hypot(tel.position.x, tel.position.z - 172) <= 18); this.hudAccum = 0;
        }
      }
      this.atmosphere?.update(dt * this.lastTimeScale);
    }
    this.renderer.info.reset(); if (this.fx) this.fx.render(); else this.renderer.render(this.scene, this.camera); this.fpsAccum += dt; this.fpsFrames += 1;
    if (this.fpsAccum >= 0.35) { this.hud.updatePerf({ fps: this.fpsFrames / this.fpsAccum, drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }); this.fpsAccum = 0; this.fpsFrames = 0; }
  }

  dispose(): void {
    if (this.disposed) return; this.disposed = true; this.renderer.setAnimationLoop(null);
    window.removeEventListener("resize", this.handleResize); for (const u of this.unsubs) u();
    this.input.dispose(); this.hud.dispose(); this.juice?.dispose(); this.miniMap?.dispose(); this.fun?.dispose(); this.p2b?.dispose(); this.cp?.dispose(); this.fx?.dispose(); this.lighting.dispose();
    this.cargo.clear(); this.vehicle?.dispose(); this.physics?.dispose();
  }
}
