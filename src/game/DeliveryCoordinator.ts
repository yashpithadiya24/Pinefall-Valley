import type * as THREE from "three";
import type { ContractId, EventBus, VehicleId } from "../core/EventBus.ts";
import type { LoadedValley } from "../viewer/ValleySceneLoader.ts";
import { BasecampModal } from "./BasecampModal.ts";
import type { CargoManager } from "./CargoManager.ts";
import { DeliveryLoop } from "./DeliveryLoop.ts";
import type { DriveHud } from "./DriveHud.ts";
import { OutpostBeacon } from "./OutpostBeacon.ts";

export interface CoordinatorHooks {
  onStartDelivery(): void;
  onOutpostUnload?(outpostId: ContractId): void;
  spawnForDelivery(vehicleId: VehicleId): Promise<THREE.Group | null>;
  getActiveVehicle(): { id: VehicleId; modelRoot: THREE.Group | null; setLoad(mult: number): void } | null;
}

export class DeliveryCoordinator {
  private readonly modal: BasecampModal;
  private readonly cargo: CargoManager;
  private readonly hud: DriveHud;
  private readonly hooks: CoordinatorHooks;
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
  }

  isModalOpen(): boolean {
    return this.modal.isOpen();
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
    this.hud.showToast("Save reset (0 Coins, 0 Timber)", 1800);
  }

  syncCargo(intact: number, total: number): void {
    this.loop?.syncCargo(intact, total);
  }

  openBasecamp(): void {
    if (!this.loop) return;
    const activeId = this.hooks.getActiveVehicle()?.id ?? "trail_pickup";
    this.loop.openBasecamp();
    this.beacon?.setTarget(null);
    this.modal.showBasecamp(activeId, this.loop.getContractId(), this.loop.getWallet());
  }

  private async startDelivery(vehicleId: VehicleId, contractId: ContractId): Promise<void> {
    if (!this.loop) return;
    this.hooks.onStartDelivery();
    await this.hooks.spawnForDelivery(vehicleId);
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
      if (sum) this.modal.showSummary(sum, this.loop.getWallet());
    }
  }

  pushHud(atBasecamp: boolean): void {
    if (!this.loop) return;
    this.hud.updateDelivery(this.loop.getSnapshot(), atBasecamp);
  }
}
