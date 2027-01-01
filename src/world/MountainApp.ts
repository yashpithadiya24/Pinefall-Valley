import * as THREE from "three";
import type { EventBus, RecoveryReason } from "../core/EventBus.ts";
import { ACCESSORY_CONFIGS } from "../game/Accessories.ts";
import { CargoManager } from "../game/CargoManager.ts";
import { ChaseCamera } from "../game/ChaseCamera.ts";
import { DriveHud } from "../game/DriveHud.ts";
import { DriveJuice } from "../game/DriveJuice.ts";
import { InputManager } from "../game/InputManager.ts";
import { UPGRADE_CONFIGS, type UpgradeKey, type UpgradeLevel } from "../game/ProgressionTypes.ts";
import { uiAudio } from "../game/UiAudio.ts";
import { VEHICLE_WORLD_SCALE } from "../game/VehicleConfigs.ts";
import { applyVehiclePaint, createContactShadow, loadVehicleMesh, updateContactShadowPose } from "../game/VehicleVisuals.ts";
import { ensureRapierInit, type PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { VehicleController } from "../physics/VehicleController.ts";
import { createLightingRig, type LightingRig } from "../viewer/LightingRig.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import { DynamicDebrisCrates } from "./DynamicDebrisCrates.ts";
import { createDefaultMountainStore, LEGACY_TO_MOUNTAIN_ID, syncMountainAccessories } from "./MountainAppHelpers.ts";
import { MountainAscentLoop, computeAscentPayout } from "./MountainAscentLoop.ts";
import { MountainAudioExtras } from "./MountainAudioExtras.ts";
import { evaluateRoadEdge, findLastSafeBayOrCheckpoint } from "./MountainEdgePhysics.ts";
import { MountainGarageModal, type MountainGarageState } from "./MountainGarageModal.ts";
import { MountainMiniMap } from "./MountainMiniMap.ts";
import { MountainModals } from "./MountainModals.ts";
import { MountainPhysicsWorld } from "./MountainPhysics.ts";
import { loadMountainWorld, type LoadedMountainWorld } from "./MountainSceneLoader.ts";
import { MountainTrafficManager } from "./MountainTrafficManager.ts";
import { findNearestSplineSample, type MountainVehicleId } from "./MountainTypes.ts";
import { MOUNTAIN_UNLOCK_COSTS, MOUNTAIN_VEHICLE_CONFIGS, mountainIdToLegacyId } from "./MountainVehicles.ts";
import { MountainVisualPipeline } from "./MountainVisualPipeline.ts";

export interface MountainAppOptions {
  renderer: THREE.WebGLRenderer; loader: ValleySceneLoader; bus: EventBus;
  onLoadProgress?: (pct: number, msg: string) => void; onLoadReady?: () => void; onLoadError?: (msg: string) => void;
}

export class MountainApp {
  private readonly renderer: THREE.WebGLRenderer; private readonly loader: ValleySceneLoader; private readonly bus: EventBus;
  private readonly opts: MountainAppOptions; private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera; private readonly lighting: LightingRig;
  private readonly hud: DriveHud; private readonly cargo: CargoManager; private readonly input: InputManager;
  private readonly audio = new MountainAudioExtras(); private readonly modals: MountainModals; private readonly garage: MountainGarageModal;
  private readonly meta = createDefaultMountainStore(); private readonly unsubs: Array<() => void> = [];
  private readonly handleResize = () => this.onResize();
  private readonly _iPos = new THREE.Vector3(); private readonly _iQuat = new THREE.Quaternion(); private readonly _fwd = new THREE.Vector3();
  private world: LoadedMountainWorld | null = null; private physics: MountainPhysicsWorld | null = null;
  private vehicle: VehicleController | null = null; private contactShadow: THREE.Mesh | null = null;
  private chaseCam: ChaseCamera | null = null; private traffic: MountainTrafficManager | null = null;
  private debris: DynamicDebrisCrates | null = null; private ascent: MountainAscentLoop | null = null;
  private miniMap: MountainMiniMap | null = null; private fx: MountainVisualPipeline | null = null; private juice: DriveJuice | null = null;
  private activeVeh: MountainVehicleId = "kei_climber"; private lastSafeS = 16; private muted = false; private paused = false; private disposed = false;
  private lastTime = performance.now(); private lastTimeScale = 1.0; private fpsAccum = 0; private fpsFrames = 0; private hudAccum = 0; private recoverCd = 0;

  constructor(hudRoot: HTMLElement, opts: MountainAppOptions) {
    this.opts = opts; this.renderer = opts.renderer; this.loader = opts.loader; this.bus = opts.bus;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.35, 1100);
    this.lighting = createLightingRig(this.scene, this.renderer); this.lighting.setMode("drive");
    this.cargo = new CargoManager(this.bus, this.loader, () => this.audio.playEdgeCrumble());
    this.hud = new DriveHud(hudRoot, {
      onOpenViewer: () => this.bus.emit("mode:changed", { mode: "viewer" }),
      onOpenContracts: () => this.openDispatch(), onOpenGarage: () => this.openGarage(), onOpenRebuild: () => this.openDispatch(),
      onReturnBasecamp: () => this.returnToFoothill(), onCycleCamera: () => this.cycleCamera(),
      onTogglePerfLite: (lite) => this.fx?.setHighQuality(!lite), onToggleMute: () => this.toggleMute(),
      onCycleEngineAudio: () => "soft", onTogglePause: () => this.togglePause(), onResetSave: () => this.openDispatch(),
      onHorn: () => this.triggerHorn(), onRecover: () => this.triggerRecover("manual"), onWinchHold: () => {},
    });
    this.modals = new MountainModals(hudRoot, {
      onStartAscent: (vid, greed) => void this.startRun(vid, greed), onOpenGarage: () => this.openGarage(),
      onBankAndDeliver: () => this.finishBankedRun(), onNextRun: () => this.returnToFoothill(),
      onPushHigher: () => { this.ascent?.pushHigher(); },
    });
    this.garage = new MountainGarageModal(hudRoot, {
      onPreview: (id) => void this.spawnVehicle(id, this.getSpawnPose(), false),
      onEquip: (id) => { this.activeVeh = id; void this.spawnVehicle(id, this.getSpawnPose(), false); },
      onUnlock: (id) => { const c = MOUNTAIN_UNLOCK_COSTS[id].coins; if (this.meta.coins >= c) { this.meta.coins -= c; this.meta.unlocked.add(id); this.garage.refresh(this.gState()); } },
      onBuyUpgrade: (k: UpgradeKey) => {
        const l = this.meta.upgrades[k]; if (l === 3) return;
        const cost = UPGRADE_CONFIGS[k].costs[l];
        if (this.meta.coins >= cost) { this.meta.coins -= cost; this.meta.upgrades[k] = (l + 1) as UpgradeLevel; this.vehicle?.setUpgradeLevels(this.meta.upgrades.mudTires, this.meta.upgrades.turboLowGear); this.garage.refresh(this.gState()); }
      },
      onSelectPaint: (id, p) => { this.meta.paints[id] = p; if (id === this.activeVeh) applyVehiclePaint(this.vehicle?.modelRoot ?? null, p); this.garage.refresh(this.gState()); },
      onToggleAccessory: (id, a) => {
        if (!this.meta.sandboxAll && !this.meta.unlockedAcc.has(a)) { const c = ACCESSORY_CONFIGS[a].costCoins; if (this.meta.coins < c) return; this.meta.coins -= c; this.meta.unlockedAcc.add(a); }
        const s = new Set(this.meta.equippedAcc[id]); if (s.has(a)) s.delete(a); else s.add(a); this.meta.equippedAcc[id] = Array.from(s);
        if (id === this.activeVeh) void syncMountainAccessories(this.loader, id, this.meta.equippedAcc[id], this.vehicle?.modelRoot ?? null);
        this.garage.refresh(this.gState());
      },
      onToggleSandbox: (en) => { this.meta.sandboxAll = en; this.garage.refresh(this.gState()); },
      onClose: () => { this.chaseCam?.setShowroomMode(false); this.openDispatch(); },
    });
    this.input = new InputManager({
      onHorn: () => this.triggerHorn(), onRecover: () => this.triggerRecover("manual"), onCycleCamera: () => this.cycleCamera(),
      onSwapVehicle: (legacy) => { const id = LEGACY_TO_MOUNTAIN_ID[legacy]; if (this.meta.sandboxAll || this.meta.unlocked.has(id)) void this.spawnVehicle(id, this.getSpawnPose(), false); },
      onToggleMute: () => this.toggleMute(), onTogglePause: () => this.togglePause(), onUserInteract: () => this.audio.unlock(),
    });
    this.input.mountTouchControls(this.hud.touchContainer);
    this.input.mountCameraDrag(this.renderer.domElement, { onDrag: (dx, dy) => this.chaseCam?.onOrbitDrag(dx, dy), onEnd: () => this.chaseCam?.onOrbitEnd() });
    this.unsubs.push(this.bus.on("cargo:damaged", () => {
      if (!this.vehicle || !this.debris) return;
      const t = this.vehicle.chassis.translation(); const lv = this.vehicle.chassis.linvel();
      this.debris.spawnTumblingCrate(t, lv, (Math.random() < 0.5 ? -1 : 1) * 2.2, (Math.random() - 0.5) * 1.5);
    }));
    window.addEventListener("resize", this.handleResize);
    void this.bootstrap();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private gState(): MountainGarageState { return { ...this.meta, equipped: this.activeVeh }; }
  private getSpawnPose() { const cp = this.world?.layout.checkpoints[0]; return { x: cp?.x ?? -98, y: (cp?.y ?? 0) + 0.35, z: cp?.z ?? 118, yaw: cp?.yaw ?? 1.57 }; }
  private openDispatch(): void { if (this.world) this.modals.showDispatch(this.activeVeh, this.meta.coins, this.meta.unlocked, this.meta.sandboxAll); }
  private openGarage(): void { this.chaseCam?.setShowroomMode(true); this.garage.show(this.gState()); }
  private toggleMute(): void { this.muted = !this.muted; this.audio.setMuted(this.muted); uiAudio.setMuted(this.muted); this.hud.setMuted(this.muted); }
  private togglePause(): void { if (this.modals.isOpen() || this.garage.isOpen()) return; this.paused = !this.paused; this.hud.setPaused(this.paused); }
  private cycleCamera(): void { if (!this.chaseCam) return; this.hud.setCameraModeLabel(this.chaseCam.cycleCameraMode()); }

  private async bootstrap(): Promise<void> {
    try {
      this.opts.onLoadProgress?.(20, "Loading Physics Engine…"); await ensureRapierInit(); if (this.disposed) return;
      this.opts.onLoadProgress?.(46, "Carving Mountain Cliffs…");
      const loaded = await loadMountainWorld(this.loader, (msg) => this.opts.onLoadProgress?.(68, msg)); if (this.disposed) return;
      this.world = loaded; this.scene.add(loaded.group);
      this.physics = new MountainPhysicsWorld(loaded.layout, loaded.trimeshes);
      this.traffic = new MountainTrafficManager(this.physics.world, loaded.layout.spline, loaded.layout.archProps, this.loader, this.audio);
      await this.traffic.init(); this.scene.add(this.traffic.group);
      this.debris = new DynamicDebrisCrates(this.physics.world); await this.debris.init(this.loader); this.scene.add(this.debris.group);
      this.ascent = new MountainAscentLoop(loaded.layout.checkpoints);
      this.miniMap = new MountainMiniMap(this.hud.miniMapSlot, loaded.layout);
      this.juice = new DriveJuice(this.scene);
      this.fx = new MountainVisualPipeline(this.renderer, this.scene, this.camera, loaded.group);
      this.chaseCam = new ChaseCamera(this.camera, (x, z) => this.physics?.sampleGroundHeight(x, z, this._iPos.y) ?? 0);
      await this.spawnVehicle("kei_climber", this.getSpawnPose(), false);
      this.hud.setLoading(null); this.opts.onLoadReady?.(); this.openDispatch();
    } catch (err) {
      const msg = `Mountain load failed: ${err instanceof Error ? err.message : String(err)}`; console.error(err); this.opts.onLoadError?.(msg);
    }
  }

  private async spawnVehicle(id: MountainVehicleId, pose: { x: number; y: number; z: number; yaw: number }, withCargo: boolean, greed: 1 | 2 | 3 = 1): Promise<void> {
    if (!this.physics || this.disposed) return;
    const cfg = MOUNTAIN_VEHICLE_CONFIGS[id];
    const root = await loadVehicleMesh(this.loader, cfg.modelPath, this.meta.paints[id]); if (this.disposed) return;
    this.cargo.clear(); this.vehicle?.dispose(); this.contactShadow?.removeFromParent();
    this.scene.add(root); this.fx?.attachVehicle(root);
    this.contactShadow = createContactShadow(cfg.lowerCollider.halfX * 2.5 * VEHICLE_WORLD_SCALE, cfg.lowerCollider.halfZ * 2.4 * VEHICLE_WORLD_SCALE);
    this.scene.add(this.contactShadow);
    this.vehicle = new VehicleController(this.physics as unknown as PhysicsWorld, cfg, pose, pose.yaw, root);
    this.vehicle.setUpgradeLevels(this.meta.upgrades.mudTires, this.meta.upgrades.turboLowGear);
    await syncMountainAccessories(this.loader, id, this.meta.equippedAcc[id], root);
    await this.cargo.mountLoad(root, mountainIdToLegacyId(id), withCargo ? "outbound" : "empty", withCargo, greed);
    this.activeVeh = id; this.chaseCam?.snap(this.vehicle.getTelemetry(), cfg);
  }

  private async startRun(id: MountainVehicleId, greed: 1 | 2 | 3): Promise<void> {
    this.traffic?.reset(); this.debris?.clear(); this.ascent?.startAscent(greed); this.lastSafeS = this.world?.layout.checkpoints[0]?.s ?? 16;
    await this.spawnVehicle(id, this.getSpawnPose(), true, greed);
  }

  private returnToFoothill(): void {
    this.modals.hide(true); this.traffic?.reset(); this.debris?.clear(); this.ascent?.resetToDispatch(); this.lastSafeS = this.world?.layout.checkpoints[0]?.s ?? 16;
    if (this.vehicle) { const p = this.getSpawnPose(); this.vehicle.recover(p, p.yaw, 0.2); this.chaseCam?.snap(this.vehicle.getTelemetry(), this.vehicle.config); }
    this.openDispatch();
  }

  private finishBankedRun(): void {
    if (!this.ascent) return;
    const pct = this.cargo.sim.total > 0 ? Math.round((this.cargo.sim.intact / this.cargo.sim.total) * 100) : 100;
    const summary = this.ascent.bankAndFinish(pct);
    if (summary) { this.meta.coins += summary.totalCoins; this.modals.showSummary(summary, this.meta.coins); }
  }

  private triggerHorn(): void {
    if (!this.vehicle || !this.world || this.paused) return;
    this.audio.unlock(); this.audio.playMountainHorn("player", 0, false); this.hud.pulseHorn();
    const t = this.vehicle.getTelemetry();
    const hit = findNearestSplineSample(this.world.layout.spline, t.position.x, t.position.z, t.position.y, this.lastSafeS);
    this.traffic?.onPlayerHorn(hit.sample.s);
  }

  private triggerRecover(reason: RecoveryReason): void {
    if (!this.vehicle || !this.world) return;
    const safe = findLastSafeBayOrCheckpoint(this.world.layout, this.lastSafeS);
    this.vehicle.recover(safe, safe.yaw, 0.55); this.chaseCam?.snap(this.vehicle.getTelemetry(), this.vehicle.config);
    if (reason !== "manual") {
      this.ascent?.recordFallRecovery(); this.cargo.sim.damageCooldown = 0;
      this.cargo.sim.step(0.016, { lateralAccel: 0, longAccel: 0, verticalAccel: 0, rollDeg: 0, isFlipped: true });
    }
    this.recoverCd = 1.2;
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now(); const dt = Math.min(0.05, (now - this.lastTime) / 1000); this.lastTime = now;
    if (!this.paused && this.physics && this.vehicle && this.world && this.ascent) {
      this.recoverCd = Math.max(0, this.recoverCd - dt);
      const hold = this.modals.isOpen() || this.garage.isOpen();
      const inp = hold ? { throttle: 0, steer: 0, handbrake: true } : this.input.sample();
      this.physics.step(dt * this.lastTimeScale, (fdt) => {
        this.vehicle?.capturePrevPose(); this.vehicle?.fixedUpdate(fdt, inp); this.traffic?.fixedUpdate(fdt);
        if (!hold && this.vehicle) this.cargo.update(fdt, this.vehicle.getTelemetry());
      });
      this.vehicle.syncVisuals(this.physics.getInterpolationAlpha()); this.debris?.update(dt);
      const tel = this.vehicle.getTelemetry();
      this.vehicle.getInterpolatedPose(this.physics.getInterpolationAlpha(), this._iPos, this._iQuat);
      this._fwd.set(0, 0, 1).applyQuaternion(this._iQuat);
      this.chaseCam?.update(dt, { position: this._iPos, quaternion: this._iQuat, speedMps: tel.speedMps, boosting: tel.boosting }, this.vehicle.config);
      this.lighting.followTarget(this._iPos);
      updateContactShadowPose(this.contactShadow, this.physics as unknown as PhysicsWorld, this._iPos, this._iQuat);

      const hit = findNearestSplineSample(this.world.layout.spline, tel.position.x, tel.position.z, tel.position.y, this.lastSafeS);
      const edge = evaluateRoadEdge(this.world.layout, tel.position.x, tel.position.y, tel.position.z, this.vehicle.config.lowerCollider.halfX * VEHICLE_WORLD_SCALE, this.lastSafeS);
      if (!edge.hasFallenOff && tel.groundedWheels >= 2) this.lastSafeS = hit.sample.s;
      this.vehicle.setHazardModifiers(0, edge.gripMultiplier);
      if (!hold && edge.onEdge) { this.audio.playEdgeCrumble(); this.juice?.spawnBurst(tel.position.x, tel.position.y - 0.1, tel.position.z, 2, "dirt"); }
      if (!hold && this.recoverCd <= 0 && (edge.hasFallenOff || tel.isFlipped)) this.triggerRecover("water");

      const tr = this.traffic?.update(dt, hit.sample.s, hit.lateralLeft, this.vehicle.config.lowerCollider.halfX * 2 * VEHICLE_WORLD_SCALE, this.vehicle.config.lowerCollider.halfZ * 2 * VEHICLE_WORLD_SCALE, this.ascent.phase === "CLIMBING" && !hold);
      if (tr && tr.mirrorScrapes > 0) { this.ascent.recordMirrorScrape(tr.mirrorScrapes); this.audio.playMirrorScrapeCheer(); this.fx?.triggerImpact(0.045, -1.0); }
      if (tr && tr.hitPlayer) { this.chaseCam?.addShake(0.24); this.fx?.triggerImpact(0.045, -1.5); }

      this.ascent.tick(dt); const target = this.ascent.getCurrentTarget();
      if (!hold && this.ascent.phase === "CLIMBING" && target && Math.hypot(tel.position.x - target.x, tel.position.z - target.z) < 6.5 && Math.abs(tel.position.y - target.y) < 3.5 && Math.abs(tel.speedMps) < 1.8) {
        this.ascent.arriveAtCheckpoint();
        const pct = this.cargo.sim.total > 0 ? Math.round((this.cargo.sim.intact / this.cargo.sim.total) * 100) : 100;
        const next = this.ascent.getNextTargetAfterCurrent();
        this.modals.showCheckpointChoice(target, next, this.ascent.greedTier, pct, computeAscentPayout(this.ascent.greedTier, target.multiplier, pct, this.ascent.scrapeCount, next === null).totalCoins, next ? computeAscentPayout(this.ascent.greedTier, next.multiplier, pct, this.ascent.scrapeCount, next.id === "sky_peak").totalCoins : null);
      }

      this.miniMap?.update({ dt, playerX: this._iPos.x, playerZ: this._iPos.z, playerS: hit.sample.s, fwdX: this._fwd.x, fwdZ: this._fwd.z, target, npcUnits: this.traffic?.getUnits() ?? [], cargoIntact: this.cargo.sim.intact, cargoTotal: this.cargo.sim.total, wobbling: this.cargo.sim.wobbleTimer > 0 });
      if (this.fx) this.lastTimeScale = this.fx.stepFrame(dt, this.lighting, this.camera, this._iPos, this.vehicle.modelRoot, this._iQuat, tel.speedMps, tel.steerAngle, tel.groundedWheels, edge.onEdge, 0.72, 1.3, Boolean(this.chaseCam?.isShowroom()), (x, z) => this.physics?.sampleGroundHeight(x, z, this._iPos.y) ?? 0);
      this.hudAccum += dt;
      if (this.hudAccum >= 0.08) { this.hud.updateTelemetry(tel.speedKmh, `${this.physics.findNearestLocationLabel(tel.position.x, tel.position.z, tel.position.y)} · ${Math.round(tel.position.y)}m`, edge.wetSlick); this.hudAccum = 0; }
      this.world.scenery.update(dt);
    }
    this.renderer.info.reset(); if (this.fx) this.fx.render(); else this.renderer.render(this.scene, this.camera);
    this.fpsAccum += dt; this.fpsFrames += 1;
    if (this.fpsAccum >= 0.35) { this.hud.updatePerf({ fps: this.fpsFrames / this.fpsAccum, drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }); this.fpsAccum = 0; this.fpsFrames = 0; }
  }

  private onResize(): void { this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix(); this.renderer.setSize(window.innerWidth, window.innerHeight); this.fx?.resize(window.innerWidth, window.innerHeight); }
  dispose(): void {
    if (this.disposed) return; this.disposed = true; this.renderer.setAnimationLoop(null);
    window.removeEventListener("resize", this.handleResize); for (const u of this.unsubs) u();
    this.input.dispose(); this.hud.dispose(); this.modals.dispose(); this.garage.dispose();
    this.miniMap?.dispose(); this.traffic?.dispose(); this.debris?.dispose(); this.fx?.dispose(); this.juice?.dispose(); this.audio.dispose(); this.lighting.dispose();
    this.world?.scenery.dispose(); this.cargo.clear(); this.vehicle?.dispose(); this.physics?.dispose();
  }
}
