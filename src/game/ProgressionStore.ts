import type { AccessoryId, ContractId, VehicleId } from "../core/EventBus.ts";
import { ACCESSORY_CONFIGS, computeAccessoryPerks, isValidAccessoryId, type AccessoryPerks } from "./Accessories.ts";
import { CONTRACT_ORDER } from "./Contracts.ts";
import type { StorageLike } from "./DeliveryLoop.ts";
import { isValidPaintId, type PaintId } from "./PaintSwatches.ts";
import {
  PROGRESSION_STORAGE_KEY, UPGRADE_CONFIGS, VEHICLE_UNLOCK_COSTS, clampLvl, computeDeliveryStars,
  computeUpgradeModifiers, emptyEquippedAcc, emptyPaints, emptyRecords,
  type ContractRecord, type ProgressionSnapshot, type UpgradeKey, type UpgradeLevel, type UpgradeLevels, type UpgradeModifiers,
} from "./ProgressionTypes.ts";

export {
  PROGRESSION_STORAGE_KEY, UPGRADE_CONFIGS, UPGRADE_KEYS, VEHICLE_UNLOCK_COSTS, computeDeliveryStars, computeUpgradeModifiers,
  type ContractRecord, type ProgressionSnapshot, type UpgradeConfig, type UpgradeKey, type UpgradeLevel, type UpgradeLevels, type UpgradeModifiers,
} from "./ProgressionTypes.ts";

function defaultStorage(): StorageLike | null { try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; } }

export class ProgressionStore {
  private readonly storage: StorageLike | null;
  private unlocked = new Set<VehicleId>(["trail_pickup"]);
  private sandboxUnlockAll = false;
  private upgrades: UpgradeLevels = { mudTires: 0, cargoStraps: 0, turboLowGear: 0 };
  private paints: Record<VehicleId, PaintId> = emptyPaints();
  private records: Record<ContractId, ContractRecord> = emptyRecords();
  private unlockedAcc = new Set<AccessoryId>();
  private equippedAcc: Record<VehicleId, AccessoryId[]> = emptyEquippedAcc();

  constructor(storage: StorageLike | null = defaultStorage()) { this.storage = storage; this.load(); }

  private load(): void {
    try {
      const raw = this.storage?.getItem(PROGRESSION_STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as Partial<ProgressionSnapshot>;
      this.unlocked = new Set<VehicleId>(["trail_pickup"]);
      if (Array.isArray(p.unlockedVehicles)) {
        for (const id of p.unlockedVehicles) if (id === "trail_pickup" || id === "mud_buggy" || id === "timber_truck") this.unlocked.add(id);
      }
      this.sandboxUnlockAll = Boolean(p.sandboxUnlockAll);
      if (p.upgrades) this.upgrades = { mudTires: clampLvl(p.upgrades.mudTires), cargoStraps: clampLvl(p.upgrades.cargoStraps), turboLowGear: clampLvl(p.upgrades.turboLowGear) };
      this.paints = emptyPaints();
      if (p.paintByVehicle) for (const id of ["trail_pickup", "mud_buggy", "timber_truck"] as const) if (isValidPaintId(p.paintByVehicle[id])) this.paints[id] = p.paintByVehicle[id];
      this.records = emptyRecords();
      if (p.contractRecords) {
        for (const id of CONTRACT_ORDER) {
          const rec = p.contractRecords[id]; if (!rec) continue;
          this.records[id] = {
            stars: Number.isFinite(rec.stars) ? Math.max(0, Math.min(3, Math.round(rec.stars))) : 0,
            bestTimeSec: typeof rec.bestTimeSec === "number" && Number.isFinite(rec.bestTimeSec) && rec.bestTimeSec >= 0 ? rec.bestTimeSec : null,
          };
        }
      }
      this.unlockedAcc = new Set<AccessoryId>();
      if (Array.isArray(p.unlockedAccessories)) for (const id of p.unlockedAccessories) if (isValidAccessoryId(id)) this.unlockedAcc.add(id);
      this.equippedAcc = emptyEquippedAcc();
      if (p.equippedAccessories) {
        for (const vid of ["trail_pickup", "mud_buggy", "timber_truck"] as const) {
          const list = p.equippedAccessories[vid];
          if (Array.isArray(list)) this.equippedAcc[vid] = list.filter((x): x is AccessoryId => isValidAccessoryId(x) && this.unlockedAcc.has(x));
        }
      }
    } catch { /* ignore */ }
  }

  private save(): void { try { this.storage?.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(this.getSnapshot())); } catch { /* ignore */ } }

  isVehicleUnlocked(id: VehicleId): boolean { return this.sandboxUnlockAll || this.unlocked.has(id); }
  setSandboxUnlockAll(enabled: boolean): void { this.sandboxUnlockAll = enabled; this.save(); }
  unlockVehicle(id: VehicleId, spendFn: (coins: number, timber: number) => boolean): boolean {
    if (this.unlocked.has(id)) return true;
    const cost = VEHICLE_UNLOCK_COSTS[id];
    if (!spendFn(cost.coins, cost.timber)) return false;
    this.unlocked.add(id); this.save(); return true;
  }

  getNextUpgradeCost(key: UpgradeKey): number | null { const lvl = this.upgrades[key]; return lvl === 3 ? null : UPGRADE_CONFIGS[key].costs[lvl]; }
  buyUpgrade(key: UpgradeKey, spendFn: (coins: number, timber: number) => boolean): boolean {
    const cost = this.getNextUpgradeCost(key);
    if (cost === null || !spendFn(cost, 0)) return false;
    this.upgrades[key] = (this.upgrades[key] + 1) as UpgradeLevel; this.save(); return true;
  }
  getUpgradeLevels(): UpgradeLevels { return { ...this.upgrades }; }
  getUpgradeModifiers(): UpgradeModifiers { return computeUpgradeModifiers(this.upgrades); }

  isAccessoryUnlocked(id: AccessoryId): boolean { return this.sandboxUnlockAll || this.unlockedAcc.has(id); }
  buyAccessory(id: AccessoryId, spendFn: (coins: number, timber: number) => boolean): boolean {
    if (this.unlockedAcc.has(id)) return true;
    if (!spendFn(ACCESSORY_CONFIGS[id].costCoins, 0)) return false;
    this.unlockedAcc.add(id); this.save(); return true;
  }
  getEquippedAccessories(vehicleId: VehicleId): AccessoryId[] { return [...(this.equippedAcc[vehicleId] ?? [])]; }
  toggleAccessory(vehicleId: VehicleId, id: AccessoryId): boolean {
    if (!this.isAccessoryUnlocked(id)) return false;
    const list = new Set<AccessoryId>(this.equippedAcc[vehicleId] ?? []);
    const nowOn = !list.has(id);
    if (nowOn) list.add(id); else list.delete(id);
    this.equippedAcc[vehicleId] = Array.from(list);
    this.save(); return nowOn;
  }
  getAccessoryPerks(vehicleId: VehicleId): AccessoryPerks { return computeAccessoryPerks(this.equippedAcc[vehicleId] ?? []); }

  getContractRecord(id: ContractId): ContractRecord { return { ...this.records[id] }; }
  recordContractCompletion(contractId: ContractId, intactPct: number, salvage: boolean, elapsedSec: number): { stars: 1 | 2 | 3; bestTimeSec: number } {
    const stars = computeDeliveryStars(intactPct, salvage);
    const prev = this.records[contractId];
    const bestTimeSec = prev.bestTimeSec === null ? elapsedSec : Math.min(prev.bestTimeSec, elapsedSec);
    this.records[contractId] = { stars: Math.max(prev.stars, stars), bestTimeSec }; this.save();
    return { stars, bestTimeSec };
  }

  getVehiclePaint(id: VehicleId): PaintId { return this.paints[id] ?? "classic"; }
  setVehiclePaint(id: VehicleId, paintId: PaintId): void { this.paints[id] = paintId; this.save(); }

  getSnapshot(): ProgressionSnapshot {
    return {
      unlockedVehicles: Array.from(this.unlocked), sandboxUnlockAll: this.sandboxUnlockAll,
      upgrades: { ...this.upgrades }, paintByVehicle: { ...this.paints },
      contractRecords: {
        river_station: { ...this.records.river_station }, pine_ridge: { ...this.records.pine_ridge },
        timber_mill: { ...this.records.timber_mill }, summit_camp: { ...this.records.summit_camp },
        firewatch_peak: { ...this.records.firewatch_peak },
      },
      unlockedAccessories: Array.from(this.unlockedAcc),
      equippedAccessories: { trail_pickup: [...this.equippedAcc.trail_pickup], mud_buggy: [...this.equippedAcc.mud_buggy], timber_truck: [...this.equippedAcc.timber_truck] },
    };
  }

  reset(): void {
    this.unlocked = new Set<VehicleId>(["trail_pickup"]); this.sandboxUnlockAll = false;
    this.upgrades = { mudTires: 0, cargoStraps: 0, turboLowGear: 0 };
    this.paints = emptyPaints(); this.records = emptyRecords();
    this.unlockedAcc.clear(); this.equippedAcc = emptyEquippedAcc();
    this.save();
  }
}
