import type * as THREE from "three";
import type { ContractId, EventBus, VehicleId } from "../core/EventBus.ts";
import type { LoadedValley } from "../viewer/ValleySceneLoader.ts";
import { BasecampModal } from "./BasecampModal.ts";
import type { CargoManager } from "./CargoManager.ts";
import { DeliveryLoop } from "./DeliveryLoop.ts";
import type { DriveHud } from "./DriveHud.ts";
import { OutpostBeacon } from "./OutpostBeacon.ts";
import {
  ProgressionStore,
  UPGRADE_CONFIGS,
  VEHICLE_UNLOCK_COSTS,
  type UpgradeKey,
  type UpgradeLevels,
} from "./ProgressionStore.ts";
import { VEHICLE_CONFIGS } from "./VehicleConfigs.ts";

export interface CoordinatorHooks {
  onStartDelivery(): void;
  onOutpostUnload?(outpostId: ContractId): void;
  onUpgradesChanged?(upgrades: UpgradeLevels): void;
  spawnForDelivery(vehicleId: VehicleId): Promise<THREE.Group | null>;
  getActiveVehicle(): { id: VehicleId; modelRoot: THREE.Group | null; setLoad(mult: number): void } | null;
}

export class DeliveryCoordinator {
  private readonly modal: BasecampModal;
  private readonly cargo: CargoManager;
  private readonly hud: DriveHud;
  private readonly hooks: CoordinatorHooks;
  private readonly progression = new ProgressionStore();
  private loop: DeliveryLoop | null = null;
  private beacon: OutpostBeacon | null = null;
  private loaded: LoadedValley | null = null;
  private readonly bus: EventBus;

  constructor(bus: EventBus, hudRoot: HTMLElement, cargo: CargoManager, hud: DriveHud, hooks: CoordinatorHooks) {
    this.bus = bus;
    this.cargo = cargo;
    this.hud = hud;
    this.hooks = hooks;
    this.modal = new BasecampModal(hudRoot, {
      onStartDelivery: (vid, cid) => void this.startDelivery(vid, cid),
      onUnlockVehicle: (vid) => this.unlockVehicle(vid),
      onBuyUpgrade: (key) => this.buyUpgrade(key),
      onToggleSandboxUnlock: (on) => this.setSandboxUnlock(on),
      onChooseReturn: (salvage) => void this.chooseReturn(salvage),
      onNextDelivery: () => this.openBasecamp(),
    });
  }

  init(scene: THREE.Scene, loaded: LoadedValley): void {
    this.loaded = loaded;
    this.loop = new DeliveryLoop(this.bus, loaded.layout.outposts);
    this.beacon = new OutpostBeacon(loaded.cranes);
    scene.add(this.beacon.group);
    this.modal.setLayout(loaded.layout);
    this.applyUpgrades();
    this.syncUnlockHud();
  }

  isModalOpen(): boolean {
    return this.modal.isOpen();
  }

  isVehicleUnlocked(id: VehicleId): boolean {
    return this.progression.isVehicleUnlocked(id);
  }

  getUpgradeLevels(): UpgradeLevels {
    return this.progression.getUpgradeLevels();
  }

  currentLoadKind(): "outbound" | "salvage" | "empty" {
    if (!this.loop) return "outbound";
    if (this.loop.getPhase() === "RETURN") return this.loop.getSnapshot().salvageLoaded ? "salvage" : "empty";
    return "outbound";
  }

  getPhase() {
    return this.loop?.getPhase() ?? "BASECAMP";
  }

  getTargetOutpost() {
    return this.loop?.getTargetOutpost() ?? null;
  }

  addBonusCoins(amount: number): void {
    this.loop?.addBonusCoins(amount);
  }

  resetSave(): void {
    this.loop?.resetSave();
    this.progression.reset();
    this.applyUpgrades();
    this.syncUnlockHud();
    if (this.loop) this.modal.refreshProgression(this.loop.getWallet(), this.progression.getSnapshot());
    this.hud.showToast("Save reset (0 c, 0 t, unlocks & upgrades cleared)", 2000);
  }

  syncCargo(intact: number, total: number): void {
    this.loop?.syncCargo(intact, total);
  }

  openBasecamp(): void {
    if (!this.loop) return;
    const activeId = this.hooks.getActiveVehicle()?.id ?? "trail_pickup";
    this.loop.openBasecamp();
    this.beacon?.setTarget(null);
    this.syncUnlockHud();
    this.modal.showBasecamp(activeId, this.loop.getContractId(), this.loop.getWallet(), this.progression.getSnapshot());
  }

  private unlockVehicle(id: VehicleId): void {
    if (!this.loop) return;
    const ok = this.progression.unlockVehicle(id, (c, t) => this.loop!.spend(c, t));
    if (ok) {
      this.hud.showToast(`Unlocked ${VEHICLE_CONFIGS[id].label}!`, 1800);
    } else {
      const cost = VEHICLE_UNLOCK_COSTS[id];
      this.hud.showToast(`Need ${cost.coins} Coins & ${cost.timber} Timber`, 1800);
    }
    this.syncUnlockHud();
    this.modal.refreshProgression(this.loop.getWallet(), this.progression.getSnapshot());
  }

  private buyUpgrade(key: UpgradeKey): void {
    if (!this.loop) return;
    const ok = this.progression.buyUpgrade(key, (c, t) => this.loop!.spend(c, t));
    if (ok) {
      this.applyUpgrades();
      this.hud.showToast(`${UPGRADE_CONFIGS[key].label} Lv ${this.progression.getUpgradeLevels()[key]}!`, 1600);
    } else {
      const cost = this.progression.getNextUpgradeCost(key);
      this.hud.showToast(cost === null ? "Already maxed!" : `Need ${cost} Coins`, 1600);
    }
    this.modal.refreshProgression(this.loop.getWallet(), this.progression.getSnapshot());
  }

  private setSandboxUnlock(enabled: boolean): void {
    if (!this.loop) return;
    this.progression.setSandboxUnlockAll(enabled);
    this.syncUnlockHud();
    this.modal.refreshProgression(this.loop.getWallet(), this.progression.getSnapshot());
  }

  private applyUpgrades(): void {
    const u = this.progression.getUpgradeLevels();
    this.cargo.sim.setStrapsUpgrade(u.cargoStraps);
    this.hooks.onUpgradesChanged?.(u);
  }

  private syncUnlockHud(): void {
    this.hud.setVehicleUnlocks({
      trail_pickup: this.progression.isVehicleUnlocked("trail_pickup"),
      mud_buggy: this.progression.isVehicleUnlocked("mud_buggy"),
      timber_truck: this.progression.isVehicleUnlocked("timber_truck"),
    });
  }

  private async startDelivery(vehicleId: VehicleId, contractId: ContractId): Promise<void> {
    if (!this.loop || !this.progression.isVehicleUnlocked(vehicleId)) return;
    this.hooks.onStartDelivery();
    await this.hooks.spawnForDelivery(vehicleId);
    this.applyUpgrades();
    this.hooks.getActiveVehicle()?.setLoad(1.0);
    this.loop.startDelivery(vehicleId, contractId, this.cargo.sim.total);
    this.beacon?.setTarget(this.loop.getTargetOutpost());
    this.hud.showToast("Deliver cargo to the golden beacon!", 2200);
  }

  private async chooseReturn(loadSalvage: boolean): Promise<void> {
    const veh = this.hooks.getActiveVehicle();
    if (!this.loop || !veh?.modelRoot) return;
    await this.cargo.mountLoad(veh.modelRoot, veh.id, loadSalvage ? "salvage" : "empty");
    veh.setLoad(loadSalvage ? 1.0 : 0.85);
    this.loop.chooseReturn(loadSalvage, this.cargo.sim.total);
    this.beacon?.setTarget(this.loop.getTargetOutpost());
    this.hud.showToast(loadSalvage ? "Return salvage loaded (+40% bonus!)" : "Returning light to Basecamp", 2000);
  }

  update(dt: number, x: number, z: number, speedMps: number): void {
    this.beacon?.update(dt);
    if (!this.loop || this.modal.isOpen()) return;
    const transition = this.loop.update(dt, x, z, speedMps);
    if (transition === "UNLOAD_CHOICE") {
      const outpostId = this.loop.getContractId();
      const outpost = this.loaded?.layout.outposts.find((o) => o.id === outpostId) ?? null;
      this.beacon?.triggerCraneFor(outpost);
      this.beacon?.setTarget(null);
      this.hooks.onOutpostUnload?.(outpostId);
      this.modal.showUnloadChoice(outpostId, this.cargo.sim.intact, this.cargo.sim.total);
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
