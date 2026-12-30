import type * as THREE from "three";
import type { ContractId, EventBus, VehicleId } from "../core/EventBus.ts";
import type { LoadedValley } from "../viewer/ValleySceneLoader.ts";
import { BasecampModal } from "./BasecampModal.ts";
import type { CargoManager } from "./CargoManager.ts";
import { DeliveryLoop } from "./DeliveryLoop.ts";
import type { DriveHud } from "./DriveHud.ts";
import { GarageModal } from "./GarageModal.ts";
import { OutpostBeacon } from "./OutpostBeacon.ts";
import type { PaintId } from "./PaintSwatches.ts";
import type { ContractModifier, GreedTier } from "./Contracts.ts";
import { ProgressionStore, type UpgradeKey, type UpgradeLevels } from "./ProgressionStore.ts";
import { uiAudio } from "./UiAudio.ts";
import { VEHICLE_CONFIGS } from "./VehicleConfigs.ts";
import type { WeatherMode } from "./WeatherSystem.ts";

export interface CoordinatorHooks {
  onStartDelivery(contractId: ContractId, modifier: ContractModifier, weather: WeatherMode): void;
  onOutpostUnload?(outpostId: ContractId): void;
  onWeatherChange?(weather: WeatherMode): void;
  onReturnBasecamp?(): void;
  getComboBonusCoins?(): number;
  onUpgradesChanged?(upgrades: UpgradeLevels): void; onPaintChanged?(vehicleId: VehicleId, paintId: PaintId): void;
  onGarageModeChanged?(open: boolean): void; onPreviewVehicle?(vehicleId: VehicleId): Promise<THREE.Group | null>;
  onEquipVehicle(vehicleId: VehicleId): Promise<THREE.Group | null>;
  spawnForDelivery(vehicleId: VehicleId, greed: GreedTier): Promise<THREE.Group | null>;
  getActiveVehicle(): { id: VehicleId; modelRoot: THREE.Group | null; pos: THREE.Vector3; setLoad(mult: number): void } | null;
}

export class DeliveryCoordinator {
  private readonly modal: BasecampModal;
  private readonly garage: GarageModal;
  private readonly cargo: CargoManager;
  private readonly hud: DriveHud;
  private readonly hooks: CoordinatorHooks;
  private readonly progression = new ProgressionStore();
  private readonly bus: EventBus;
  private loop: DeliveryLoop | null = null; private beacon: OutpostBeacon | null = null;
  private waitingForUnloadAnim = false; private equippedVehicleId: VehicleId = "trail_pickup";

  constructor(bus: EventBus, hudRoot: HTMLElement, cargo: CargoManager, hud: DriveHud, hooks: CoordinatorHooks) {
    this.bus = bus; this.cargo = cargo; this.hud = hud; this.hooks = hooks;
    this.modal = new BasecampModal(hudRoot, {
      onStartDelivery: (cid, greed, mod, weather) => void this.startDelivery(cid, greed, mod, weather),
      onWeatherChange: (w) => this.hooks.onWeatherChange?.(w),
      onOpenGarageFromContracts: () => this.openGarage(),
      onCloseContracts: () => this.hud.setBasecampPillsVisible(true), onChooseReturn: (s) => void this.chooseReturn(s),
      onNextDelivery: () => this.openContracts(),
    });
    this.garage = new GarageModal(hudRoot, {
      onPreviewVehicle: (vid) => void this.hooks.onPreviewVehicle?.(vid),
      onEquipVehicle: (vid) => void this.equipVehicle(vid), onUnlockVehicle: (vid) => this.unlockVehicle(vid),
      onBuyUpgrade: (key) => this.buyUpgrade(key), onSelectPaint: (vid, pid) => this.selectPaint(vid, pid),
      onToggleSandboxUnlock: (on) => this.setSandboxUnlock(on),
      onCloseGarage: (eqId) => void this.closeGarage(eqId), onOpenContractsFromGarage: () => this.openContracts(),
    });
  }

  init(scene: THREE.Scene, loaded: LoadedValley): void {
    this.loop = new DeliveryLoop(this.bus, loaded.layout.outposts);
    this.beacon = new OutpostBeacon(loaded.cranes);
    scene.add(this.beacon.group);
    this.modal.setLayout(loaded.layout);
    this.applyUpgrades();
  }

  isModalOpen(): boolean { return this.modal.isOpen() || this.garage.isOpen(); }
  isVehicleUnlocked(id: VehicleId): boolean { return this.progression.isVehicleUnlocked(id); }
  getVehiclePaint(id: VehicleId): PaintId { return this.progression.getVehiclePaint(id); }
  getUpgradeLevels(): UpgradeLevels { return this.progression.getUpgradeLevels(); }
  getPhase() { return this.loop?.getPhase() ?? "BASECAMP"; }
  getContractId(): ContractId | null { return this.loop?.getContractId() ?? null; }
  getTargetOutpost() { return this.loop?.getTargetOutpost() ?? null; }
  addBonusCoins(amount: number): void { this.loop?.addBonusCoins(amount); }
  recordFlareBonus(amount: number): void { this.loop?.recordFlareBonus(amount); }
  syncCargo(intact: number, total: number): void { this.loop?.syncCargo(intact, total); }

  currentLoadKind(): "outbound" | "salvage" | "empty" {
    if (!this.loop) return "outbound";
    if (this.loop.getPhase() === "RETURN") return this.loop.getSnapshot().salvageLoaded ? "salvage" : "empty";
    return "outbound";
  }

  closeTopModalOnEsc(): boolean {
    if (this.garage.isOpen()) { this.garage.hide(); void this.closeGarage(this.equippedVehicleId); return true; }
    if (this.modal.canCloseWithEsc()) { this.modal.hide(); return true; }
    return false;
  }

  openContracts(): void {
    if (!this.loop) return;
    if (this.garage.isOpen()) { this.garage.hide(true); this.hooks.onGarageModeChanged?.(false); }
    const activeId = this.progression.isVehicleUnlocked(this.equippedVehicleId) ? this.equippedVehicleId : "trail_pickup";
    this.modal.showContracts(this.loop.getContractId(), this.loop.getWallet(), this.progression.getSnapshot(), VEHICLE_CONFIGS[activeId].label);
  }

  openGarage(): void {
    if (!this.loop) return;
    this.modal.hide(true);
    this.equippedVehicleId = this.hooks.getActiveVehicle()?.id ?? "trail_pickup";
    if (!this.progression.isVehicleUnlocked(this.equippedVehicleId)) this.equippedVehicleId = "trail_pickup";
    this.hooks.onGarageModeChanged?.(true);
    this.garage.show(this.equippedVehicleId, this.loop.getWallet(), this.progression.getSnapshot());
  }

  private async closeGarage(restoreId: VehicleId): Promise<void> {
    this.hooks.onGarageModeChanged?.(false);
    const safeId = this.progression.isVehicleUnlocked(restoreId) ? restoreId : "trail_pickup";
    this.equippedVehicleId = safeId;
    if (this.hooks.getActiveVehicle()?.id !== safeId) await this.hooks.onEquipVehicle(safeId);
    this.hud.setBasecampPillsVisible(true);
  }

  returnToBasecamp(): void {
    if (!this.loop) return;
    this.waitingForUnloadAnim = false; this.modal.hide(true);
    if (this.garage.isOpen()) { this.garage.hide(true); this.hooks.onGarageModeChanged?.(false); }
    this.loop.openBasecamp(); this.beacon?.setTarget(null); this.hud.setBasecampPillsVisible(true);
    this.hooks.onReturnBasecamp?.();
  }

  resetSave(): void {
    this.loop?.resetSave();
    this.progression.reset();
    this.applyUpgrades();
    const activeId = this.hooks.getActiveVehicle()?.id ?? "trail_pickup";
    this.hooks.onPaintChanged?.(activeId, "classic");
    if (this.loop) {
      this.modal.refreshProgression(this.loop.getWallet(), this.progression.getSnapshot(), VEHICLE_CONFIGS[activeId].label);
      this.garage.refresh(activeId, this.loop.getWallet(), this.progression.getSnapshot());
    }
    this.hud.showToast("Save reset (Coins, Timber, unlocks & paint cleared)", 2000);
  }

  private async equipVehicle(id: VehicleId): Promise<void> {
    if (!this.loop || !this.progression.isVehicleUnlocked(id)) return;
    this.equippedVehicleId = id;
    await this.hooks.onEquipVehicle(id);
    this.applyUpgrades();
    this.garage.refresh(id, this.loop.getWallet(), this.progression.getSnapshot(), id);
    this.modal.refreshProgression(this.loop.getWallet(), this.progression.getSnapshot(), VEHICLE_CONFIGS[id].label);
    this.hud.showSign("ok", "SAFE", 1000);
  }

  private unlockVehicle(id: VehicleId): void {
    if (!this.loop) return;
    const ok = this.progression.unlockVehicle(id, (c, t) => this.loop!.spend(c, t));
    if (ok) { uiAudio.playSuccessChime(); this.equippedVehicleId = id; this.hud.showSign("ok", "UNLOCKED", 1600); }
    else this.hud.showSign("warn", "LOCKED", 1400);
    this.garage.refresh(this.equippedVehicleId, this.loop.getWallet(), this.progression.getSnapshot(), id);
  }

  private buyUpgrade(key: UpgradeKey): void {
    if (!this.loop) return;
    const ok = this.progression.buyUpgrade(key, (c, t) => this.loop!.spend(c, t));
    if (ok) { uiAudio.playSuccessChime(); this.applyUpgrades(); this.hud.showSign("ok", "UPGRADED", 1200); }
    else this.hud.showSign("warn", "LOCKED", 1200);
    this.garage.refresh(this.equippedVehicleId, this.loop.getWallet(), this.progression.getSnapshot(), this.garage.getPreviewVehicle());
  }

  private selectPaint(vehicleId: VehicleId, paintId: PaintId): void {
    if (!this.loop) return;
    this.progression.setVehiclePaint(vehicleId, paintId);
    this.hooks.onPaintChanged?.(vehicleId, paintId);
    uiAudio.playSuccessChime();
    this.garage.refresh(this.equippedVehicleId, this.loop.getWallet(), this.progression.getSnapshot(), vehicleId);
  }

  private setSandboxUnlock(enabled: boolean): void {
    if (!this.loop) return;
    this.progression.setSandboxUnlockAll(enabled);
    this.garage.refresh(this.equippedVehicleId, this.loop.getWallet(), this.progression.getSnapshot(), this.garage.getPreviewVehicle());
  }

  private applyUpgrades(): void {
    const u = this.progression.getUpgradeLevels();
    this.cargo.sim.setStrapsUpgrade(u.cargoStraps);
    this.hooks.onUpgradesChanged?.(u);
  }

  private async startDelivery(contractId: ContractId, greed: GreedTier, modifier: ContractModifier, weather: WeatherMode): Promise<void> {
    if (!this.loop) return;
    const vid = this.progression.isVehicleUnlocked(this.equippedVehicleId) ? this.equippedVehicleId : "trail_pickup";
    this.equippedVehicleId = vid;
    this.waitingForUnloadAnim = false;
    this.cargo.sim.setFragileGlass(modifier === "fragile");
    const effectiveWeather: WeatherMode = modifier === "storm" ? "dusk_storm" : weather;
    this.hooks.onStartDelivery(contractId, modifier, effectiveWeather);
    await this.hooks.spawnForDelivery(vid, greed);
    this.applyUpgrades();
    const veh = this.hooks.getActiveVehicle();
    veh?.setLoad(1.0 + (greed - 1) * 0.08);
    if (veh) this.beacon?.slewCraneToward(veh.pos.x, veh.pos.z, 1.5);
    this.loop.startDelivery(vid, contractId, this.cargo.sim.total, greed, modifier);
    this.beacon?.setTarget(this.loop.getTargetOutpost());
    this.hud.showSign("ok", "LOADED", 1800);
  }

  private async chooseReturn(loadSalvage: boolean): Promise<void> {
    const veh = this.hooks.getActiveVehicle();
    if (!this.loop || !veh?.modelRoot) return;
    const greed = this.loop.getGreedTier();
    await this.cargo.mountLoad(veh.modelRoot, veh.id, loadSalvage ? "salvage" : "empty", loadSalvage, greed);
    if (loadSalvage) this.beacon?.slewCraneToward(veh.pos.x, veh.pos.z, 1.5);
    veh.setLoad(loadSalvage ? 1.0 : 0.85);
    this.loop.chooseReturn(loadSalvage, this.cargo.sim.total);
    this.beacon?.setTarget(this.loop.getTargetOutpost());
    this.hud.showToast(loadSalvage ? "Loading return salvage (+40% bonus!)" : "Returning light to Basecamp", 2000);
  }

  update(dt: number, x: number, z: number, speedMps: number): void {
    this.beacon?.update(dt);
    if (!this.loop || this.isModalOpen() || this.waitingForUnloadAnim) return;
    if (this.hooks.getComboBonusCoins) this.loop.setRunComboBonus(this.hooks.getComboBonusCoins());
    const transition = this.loop.update(dt, x, z, speedMps);
    if (transition === "UNLOAD_CHOICE") {
      const outpostId = this.loop.getContractId();
      this.beacon?.slewCraneToward(x, z, 2.2);
      this.beacon?.setTarget(null);
      this.hooks.onOutpostUnload?.(outpostId);
      this.waitingForUnloadAnim = true;
      this.cargo.startUnload(() => {
        this.waitingForUnloadAnim = false;
        this.modal.showUnloadChoice(outpostId, this.cargo.sim.intact, this.cargo.sim.total);
      });
    } else if (transition === "SUMMARY") {
      this.beacon?.setTarget(null);
      const sum = this.loop.getLastSummary();
      if (sum) {
        const rec = this.progression.recordContractCompletion(sum.outpostId, sum.intactPct, sum.salvage, sum.elapsedSec);
        this.modal.showSummary(sum, this.loop.getWallet(), rec.stars, rec.bestTimeSec);
      }
    }
  }

  pushHud(atBasecamp: boolean): void {
    if (!this.loop) return;
    this.hud.updateDelivery(this.loop.getSnapshot(), atBasecamp);
  }
}
