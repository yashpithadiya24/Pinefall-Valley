import type { AccessoryId, EventBus, ProjectId, VehicleId } from "../core/EventBus.ts";
import type { AccessoryPerks } from "./Accessories.ts";
import type { DeliveryLoop } from "./DeliveryLoop.ts";
import type { DriveHud } from "./DriveHud.ts";
import type { GarageModal } from "./GarageModal.ts";
import type { PaintId } from "./PaintSwatches.ts";
import type { ProgressionStore, UpgradeKey } from "./ProgressionStore.ts";
import type { RebuildModal } from "./RebuildModal.ts";
import { uiAudio } from "./UiAudio.ts";
import type { ValleyProjectsStore } from "./ValleyProjectsStore.ts";
import { VEHICLE_CONFIGS } from "./VehicleConfigs.ts";

export interface ActionCtx {
  bus: EventBus;
  loop: DeliveryLoop;
  progression: ProgressionStore;
  projects: ValleyProjectsStore;
  garage: GarageModal;
  rebuildModal: RebuildModal;
  hud: DriveHud;
  equippedVehicleId: VehicleId;
  applyUpgrades(): void;
  onProjectBuilt?(id: ProjectId): void;
  onAccessoriesChanged?(vehicleId: VehicleId, equipped: AccessoryId[], perks: AccessoryPerks): void;
  onPaintChanged?(vehicleId: VehicleId, paintId: PaintId): void;
  onEquippedChange(id: VehicleId): void;
}

export function handleBuildProject(ctx: ActionCtx, id: ProjectId): void {
  if (ctx.projects.build(id, (c, t) => ctx.loop.spend(c, t))) {
    uiAudio.playSuccessChime();
    ctx.loop.setPayoutMultiplier(ctx.projects.getPayoutMultiplier());
    ctx.onProjectBuilt?.(id);
    ctx.hud.showSign("ok", "BUILT!", 1600);
  } else ctx.hud.showSign("warn", "LOCKED", 1200);
  ctx.rebuildModal.refresh(ctx.loop.getWallet());
}

export function handleUnlockVehicle(ctx: ActionCtx, id: VehicleId): void {
  const ok = ctx.progression.unlockVehicle(id, (c, t) => ctx.loop.spend(c, t));
  if (ok) { uiAudio.playSuccessChime(); ctx.onEquippedChange(id); ctx.hud.showSign("ok", "UNLOCKED", 1600); }
  else ctx.hud.showSign("warn", "LOCKED", 1400);
  ctx.garage.refresh(ok ? id : ctx.equippedVehicleId, ctx.loop.getWallet(), ctx.progression.getSnapshot(), id);
}

export function handleBuyUpgrade(ctx: ActionCtx, key: UpgradeKey): void {
  const ok = ctx.progression.buyUpgrade(key, (c, t) => ctx.loop.spend(c, t));
  if (ok) { uiAudio.playSuccessChime(); ctx.applyUpgrades(); ctx.hud.showSign("ok", "UPGRADED", 1200); }
  else ctx.hud.showSign("warn", "LOCKED", 1200);
  ctx.garage.refresh(ctx.equippedVehicleId, ctx.loop.getWallet(), ctx.progression.getSnapshot(), ctx.garage.getPreviewVehicle());
}

export function handleAccessoryAction(ctx: ActionCtx, vehicleId: VehicleId, aid: AccessoryId): void {
  if (!ctx.progression.isAccessoryUnlocked(aid)) {
    if (!ctx.progression.buyAccessory(aid, (c, t) => ctx.loop.spend(c, t))) { ctx.hud.showSign("warn", "LOCKED", 1200); return; }
    uiAudio.playSuccessChime();
  } else uiAudio.playClick();
  const nowOn = ctx.progression.toggleAccessory(vehicleId, aid);
  ctx.bus.emit("accessory:changed", { vehicleId, accessoryId: aid, equipped: nowOn });
  ctx.applyUpgrades();
  ctx.onAccessoriesChanged?.(vehicleId, ctx.progression.getEquippedAccessories(vehicleId), ctx.progression.getAccessoryPerks(vehicleId));
  ctx.garage.refresh(ctx.equippedVehicleId, ctx.loop.getWallet(), ctx.progression.getSnapshot(), vehicleId);
}

export function handlePaintSelect(ctx: ActionCtx, vehicleId: VehicleId, paintId: PaintId): void {
  ctx.progression.setVehiclePaint(vehicleId, paintId);
  ctx.onPaintChanged?.(vehicleId, paintId);
  uiAudio.playSuccessChime();
  ctx.garage.refresh(ctx.equippedVehicleId, ctx.loop.getWallet(), ctx.progression.getSnapshot(), vehicleId);
}

export function formatActiveLabel(id: VehicleId): string { return VEHICLE_CONFIGS[id].label; }
