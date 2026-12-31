import type * as THREE from "three";
import type { AccessoryId, ContractId, EventBus, ProjectId, VehicleId } from "../core/EventBus.ts";
import type { LoadedValley } from "../viewer/ValleySceneLoader.ts";
import type { AccessoryPerks } from "./Accessories.ts";
import { BasecampModal } from "./BasecampModal.ts";
import type { CargoManager } from "./CargoManager.ts";
import type { ContractModifier, GreedTier } from "./Contracts.ts";
import { formatActiveLabel, handleAccessoryAction, handleBuildProject, handleBuyUpgrade, handlePaintSelect, handleUnlockVehicle, type ActionCtx } from "./CoordinatorActions.ts";
import { DailyChallengeManager, type DailyChallengeSpec } from "./DailyChallenge.ts";
import { DeliveryLoop } from "./DeliveryLoop.ts";
import type { DriveHud } from "./DriveHud.ts";
import { GarageModal } from "./GarageModal.ts";
import { OutpostBeacon } from "./OutpostBeacon.ts";
import type { PaintId } from "./PaintSwatches.ts";
import { ProgressionStore, type UpgradeLevels } from "./ProgressionStore.ts";
import { RebuildModal } from "./RebuildModal.ts";
import { ValleyProjectsStore } from "./ValleyProjectsStore.ts";
import type { WeatherMode } from "./WeatherSystem.ts";

export interface CoordinatorHooks {
  onRequestCraneLoad?(outpostId: "basecamp" | ContractId, greed: GreedTier, done: () => void): void;
  onRequestCraneUnload?(outpostId: ContractId, done: () => void): void;
  onStartDelivery(contractId: ContractId, modifier: ContractModifier, weather: WeatherMode): void;
  onOutpostUnload?(outpostId: ContractId): void; onWeatherChange?(weather: WeatherMode): void; onReturnBasecamp?(): void;
  getComboBonusCoins?(): number; onUpgradesChanged?(upgrades: UpgradeLevels): void;
  onPaintChanged?(vehicleId: VehicleId, paintId: PaintId): void;
  onAccessoriesChanged?(vehicleId: VehicleId, equipped: AccessoryId[], perks: AccessoryPerks): void;
  onProjectBuilt?(id: ProjectId): void; onGarageModeChanged?(open: boolean): void;
  onPreviewVehicle?(vehicleId: VehicleId): Promise<THREE.Group | null>;
  onEquipVehicle(vehicleId: VehicleId): Promise<THREE.Group | null>;
  spawnForDelivery(vehicleId: VehicleId, greed: GreedTier): Promise<THREE.Group | null>;
  getActiveVehicle(): { id: VehicleId; modelRoot: THREE.Group | null; pos: THREE.Vector3; setLoad(mult: number): void } | null;
}

export class DeliveryCoordinator {
  readonly projects: ValleyProjectsStore;
  readonly daily = new DailyChallengeManager();
  private readonly modal: BasecampModal; private readonly garage: GarageModal; private readonly rebuildModal: RebuildModal;
  private readonly cargo: CargoManager; private readonly hud: DriveHud; private readonly hooks: CoordinatorHooks;
  private readonly progression = new ProgressionStore(); private readonly bus: EventBus;
  private loop: DeliveryLoop | null = null; private beacon: OutpostBeacon | null = null;
  private activeDailyDate: string | null = null; private waitingForUnloadAnim = false; private equippedVehicleId: VehicleId = "trail_pickup";

  constructor(bus: EventBus, hudRoot: HTMLElement, cargo: CargoManager, hud: DriveHud, hooks: CoordinatorHooks) {
    this.bus = bus; this.cargo = cargo; this.hud = hud; this.hooks = hooks; this.projects = new ValleyProjectsStore(bus);
    this.modal = new BasecampModal(hudRoot, {
      onStartDelivery: (cid, greed, mod, w) => { this.activeDailyDate = null; void this.startDelivery(cid, greed, mod, w); },
      onStartDaily: (spec) => void this.startDaily(spec), onWeatherChange: (w) => this.hooks.onWeatherChange?.(w),
      onOpenGarageFromContracts: () => this.openGarage(), onOpenRebuildFromContracts: () => this.openRebuild(),
      onCloseContracts: () => this.hud.setBasecampPillsVisible(true), onChooseReturn: (s) => void this.chooseReturn(s),
      onNextDelivery: () => this.openContracts(),
    });
    this.garage = new GarageModal(hudRoot, {
      onPreviewVehicle: (vid) => void this.hooks.onPreviewVehicle?.(vid), onEquipVehicle: (vid) => void this.equipVehicle(vid),
      onUnlockVehicle: (vid) => this.withCtx((c) => handleUnlockVehicle(c, vid)),
      onBuyUpgrade: (key) => this.withCtx((c) => handleBuyUpgrade(c, key)),
      onSelectPaint: (vid, pid) => this.withCtx((c) => handlePaintSelect(c, vid, pid)),
      onBuyOrToggleAccessory: (vid, aid) => this.withCtx((c) => handleAccessoryAction(c, vid, aid)),
      onToggleSandboxUnlock: (on) => { if (!this.loop) return; this.progression.setSandboxUnlockAll(on); this.garage.refresh(this.equippedVehicleId, this.loop.getWallet(), this.progression.getSnapshot(), this.garage.getPreviewVehicle()); },
      onCloseGarage: (eqId) => void this.closeGarage(eqId), onOpenContractsFromGarage: () => this.openContracts(),
    });
    this.rebuildModal = new RebuildModal(hudRoot, this.projects, {
      onBuildProject: (id) => this.withCtx((c) => handleBuildProject(c, id)),
      onClose: () => this.hud.setBasecampPillsVisible(true),
    });
  }

  private withCtx(fn: (ctx: ActionCtx) => void): void {
    if (!this.loop) return;
    fn({
      bus: this.bus, loop: this.loop, progression: this.progression, projects: this.projects,
      garage: this.garage, rebuildModal: this.rebuildModal, hud: this.hud, equippedVehicleId: this.equippedVehicleId,
      applyUpgrades: () => this.applyUpgrades(), onProjectBuilt: this.hooks.onProjectBuilt,
      onAccessoriesChanged: this.hooks.onAccessoriesChanged, onPaintChanged: this.hooks.onPaintChanged,
      onEquippedChange: (id) => { this.equippedVehicleId = id; },
    });
  }

  init(scene: THREE.Scene, loaded: LoadedValley): void {
    this.loop = new DeliveryLoop(this.bus, loaded.layout.outposts); this.loop.setPayoutMultiplier(this.projects.getPayoutMultiplier());
    this.beacon = new OutpostBeacon(loaded.cranes); scene.add(this.beacon.group);
    this.modal.setLayout(loaded.layout); this.modal.setDaily(this.daily.getTodaySpec(), this.daily.getState()); this.applyUpgrades();
  }

  isModalOpen(): boolean { return this.modal.isOpen() || this.garage.isOpen() || this.rebuildModal.isOpen(); }
  isVehicleUnlocked(id: VehicleId): boolean { return this.progression.isVehicleUnlocked(id); }
  getVehiclePaint(id: VehicleId): PaintId { return this.progression.getVehiclePaint(id); }
  getUpgradeLevels(): UpgradeLevels { return this.progression.getUpgradeLevels(); }
  getEquippedAccessories(id: VehicleId): AccessoryId[] { return this.progression.getEquippedAccessories(id); }
  getAccessoryPerks(id: VehicleId): AccessoryPerks { return this.progression.getAccessoryPerks(id); }
  getPhase() { return this.loop?.getPhase() ?? "BASECAMP"; }
  getContractId(): ContractId | null { return this.loop?.getContractId() ?? null; }
  getTargetOutpost() { return this.loop?.getTargetOutpost() ?? null; }
  addBonusCoins(amount: number): void { this.loop?.addBonusCoins(amount); }
  recordFlareBonus(amount: number): void { this.loop?.recordFlareBonus(amount); }
  syncCargo(intact: number, total: number): void { this.loop?.syncCargo(intact, total); }
  currentLoadKind(): "outbound" | "salvage" | "empty" {
    return !this.loop ? "outbound" : this.loop.getPhase() === "RETURN" ? (this.loop.getSnapshot().salvageLoaded ? "salvage" : "empty") : "outbound";
  }

  closeTopModalOnEsc(): boolean {
    if (this.rebuildModal.isOpen()) { this.rebuildModal.hide(); this.hud.setBasecampPillsVisible(true); return true; }
    if (this.garage.isOpen()) { this.garage.hide(); void this.closeGarage(this.equippedVehicleId); return true; }
    if (this.modal.canCloseWithEsc()) { this.modal.hide(); return true; }
    return false;
  }

  openContracts(): void {
    if (!this.loop) return;
    if (this.garage.isOpen()) { this.garage.hide(true); this.hooks.onGarageModeChanged?.(false); }
    this.rebuildModal.hide(true);
    const activeId = this.progression.isVehicleUnlocked(this.equippedVehicleId) ? this.equippedVehicleId : "trail_pickup";
    this.modal.setDaily(this.daily.getTodaySpec(), this.daily.getState());
    this.modal.showContracts(this.loop.getContractId(), this.loop.getWallet(), this.progression.getSnapshot(), formatActiveLabel(activeId));
  }

  openGarage(): void {
    if (!this.loop) return;
    this.modal.hide(true); this.rebuildModal.hide(true);
    this.equippedVehicleId = this.hooks.getActiveVehicle()?.id ?? "trail_pickup";
    if (!this.progression.isVehicleUnlocked(this.equippedVehicleId)) this.equippedVehicleId = "trail_pickup";
    this.hooks.onGarageModeChanged?.(true); this.garage.show(this.equippedVehicleId, this.loop.getWallet(), this.progression.getSnapshot());
  }

  openRebuild(): void {
    if (!this.loop) return;
    this.modal.hide(true);
    if (this.garage.isOpen()) { this.garage.hide(true); this.hooks.onGarageModeChanged?.(false); }
    this.rebuildModal.show(this.loop.getWallet());
  }

  private async closeGarage(restoreId: VehicleId): Promise<void> {
    this.hooks.onGarageModeChanged?.(false);
    this.equippedVehicleId = this.progression.isVehicleUnlocked(restoreId) ? restoreId : "trail_pickup";
    if (this.hooks.getActiveVehicle()?.id !== this.equippedVehicleId) await this.hooks.onEquipVehicle(this.equippedVehicleId);
    this.hud.setBasecampPillsVisible(true);
  }

  returnToBasecamp(): void {
    if (!this.loop) return;
    this.activeDailyDate = null; this.waitingForUnloadAnim = false; this.modal.hide(true); this.rebuildModal.hide(true);
    if (this.garage.isOpen()) { this.garage.hide(true); this.hooks.onGarageModeChanged?.(false); }
    this.loop.openBasecamp(); this.beacon?.setTarget(null); this.hud.setBasecampPillsVisible(true); this.hooks.onReturnBasecamp?.();
  }

  resetSave(): void {
    this.loop?.resetSave(); this.progression.reset(); this.projects.reset(); this.daily.reset();
    this.loop?.setPayoutMultiplier(1.0); this.applyUpgrades(); this.hooks.onProjectBuilt?.("basecamp_overhaul");
    const activeId = this.hooks.getActiveVehicle()?.id ?? "trail_pickup";
    this.hooks.onPaintChanged?.(activeId, "classic");
    this.hooks.onAccessoriesChanged?.(activeId, [], this.progression.getAccessoryPerks(activeId));
    if (this.loop) {
      this.modal.setDaily(this.daily.getTodaySpec(), this.daily.getState());
      this.modal.refreshProgression(this.loop.getWallet(), this.progression.getSnapshot(), formatActiveLabel(activeId));
      this.garage.refresh(activeId, this.loop.getWallet(), this.progression.getSnapshot());
    }
    this.hud.showToast("Save reset", 1800);
  }

  private async equipVehicle(id: VehicleId): Promise<void> {
    if (!this.loop || !this.progression.isVehicleUnlocked(id)) return;
    this.equippedVehicleId = id; await this.hooks.onEquipVehicle(id); this.applyUpgrades();
    this.garage.refresh(id, this.loop.getWallet(), this.progression.getSnapshot(), id);
    this.modal.refreshProgression(this.loop.getWallet(), this.progression.getSnapshot(), formatActiveLabel(id));
    this.hud.showSign("ok", "SAFE", 1000);
  }

  private applyUpgrades(): void {
    const u = this.progression.getUpgradeLevels(); this.cargo.sim.setStrapsUpgrade(u.cargoStraps);
    const active = this.hooks.getActiveVehicle()?.id ?? this.equippedVehicleId;
    this.cargo.sim.setCollisionShockMult(this.progression.getAccessoryPerks(active).collisionShockMult);
    this.hooks.onUpgradesChanged?.(u);
  }

  private async startDaily(spec: DailyChallengeSpec): Promise<void> {
    this.activeDailyDate = spec.dateKey;
    await this.startDelivery(spec.contractId, spec.greedTier, spec.modifier, spec.weather, spec.vehicleId);
  }

  private async startDelivery(contractId: ContractId, greed: GreedTier, modifier: ContractModifier, weather: WeatherMode, forceVehicle?: VehicleId): Promise<void> {
    if (!this.loop) return;
    const vid = forceVehicle ?? (this.progression.isVehicleUnlocked(this.equippedVehicleId) ? this.equippedVehicleId : "trail_pickup");
    this.equippedVehicleId = vid; this.waitingForUnloadAnim = false; this.cargo.sim.setFragileGlass(modifier === "fragile");
    this.hooks.onStartDelivery(contractId, modifier, modifier === "storm" ? "dusk_storm" : weather);
    await this.hooks.spawnForDelivery(vid, greed); this.applyUpgrades();
    const veh = this.hooks.getActiveVehicle(); veh?.setLoad(1.0 + (greed - 1) * 0.08);
    if (this.hooks.onRequestCraneLoad) {
      this.waitingForUnloadAnim = true;
      this.hooks.onRequestCraneLoad("basecamp", greed, () => { this.waitingForUnloadAnim = false; });
    } else if (veh) this.beacon?.slewCraneToward(veh.pos.x, veh.pos.z, 1.5);
    this.loop.startDelivery(vid, contractId, this.cargo.sim.total, greed, modifier);
    this.beacon?.setTarget(this.loop.getTargetOutpost()); this.hud.showSign("ok", this.activeDailyDate ? "DAILY" : "LOADED", 1800);
  }

  private async chooseReturn(loadSalvage: boolean): Promise<void> {
    const veh = this.hooks.getActiveVehicle(); if (!this.loop || !veh?.modelRoot) return;
    const greed = this.loop.getGreedTier();
    await this.cargo.mountLoad(veh.modelRoot, veh.id, loadSalvage ? "salvage" : "empty", false, greed);
    if (loadSalvage && this.hooks.onRequestCraneLoad) {
      this.waitingForUnloadAnim = true;
      this.hooks.onRequestCraneLoad(this.loop.getContractId(), greed, () => { this.waitingForUnloadAnim = false; });
    } else if (loadSalvage) this.beacon?.slewCraneToward(veh.pos.x, veh.pos.z, 1.5);
    veh.setLoad(loadSalvage ? 1.0 : 0.85); this.loop.chooseReturn(loadSalvage, this.cargo.sim.total);
    this.beacon?.setTarget(this.loop.getTargetOutpost()); this.hud.showToast(loadSalvage ? "SALVAGE" : "CAMP", 1800);
  }

  update(dt: number, x: number, z: number, speedMps: number, allowArrival = true): void {
    this.beacon?.update(dt);
    if (!this.loop || this.isModalOpen() || this.waitingForUnloadAnim) return;
    if (this.hooks.getComboBonusCoins) this.loop.setRunComboBonus(this.hooks.getComboBonusCoins());
    const transition = this.loop.update(dt, x, z, speedMps, allowArrival);
    if (transition === "UNLOAD_CHOICE") {
      const outpostId = this.loop.getContractId(); this.beacon?.setTarget(null);
      this.hooks.onOutpostUnload?.(outpostId); this.waitingForUnloadAnim = true;
      const showModal = () => { this.waitingForUnloadAnim = false; this.modal.showUnloadChoice(outpostId, this.cargo.sim.intact, this.cargo.sim.total); };
      if (this.hooks.onRequestCraneUnload) {
        this.hooks.onRequestCraneUnload(outpostId, () => { this.cargo.startUnload(showModal); });
      } else {
        this.beacon?.slewCraneToward(x, z, 2.2);
        this.cargo.startUnload(showModal);
      }
    } else if (transition === "SUMMARY") {
      this.beacon?.setTarget(null); const sum = this.loop.getLastSummary();
      if (sum) {
        if (this.activeDailyDate) {
          const dRes = this.daily.recordCompletion(this.activeDailyDate, sum.elapsedSec);
          if (dRes.bonusCoins > 0) this.loop.addBonusCoins(dRes.bonusCoins);
          this.activeDailyDate = null;
        }
        const rec = this.progression.recordContractCompletion(sum.outpostId, sum.intactPct, sum.salvage, sum.elapsedSec);
        this.modal.showSummary(sum, this.loop.getWallet(), rec.stars, rec.bestTimeSec);
      }
    }
  }

  pushHud(atBasecamp: boolean): void { if (this.loop) this.hud.updateDelivery(this.loop.getSnapshot(), atBasecamp); }
}
