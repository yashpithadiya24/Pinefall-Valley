import type { ContractId, VehicleId } from "../core/EventBus.ts";
import { CONTRACT_ORDER } from "./Contracts.ts";
import type { StorageLike } from "./DeliveryLoop.ts";
import { isValidPaintId, type PaintId } from "./PaintSwatches.ts";

export const PROGRESSION_STORAGE_KEY = "pinefall_valley_progression_v1";
export type UpgradeKey = "mudTires" | "cargoStraps" | "turboLowGear";
export type UpgradeLevel = 0 | 1 | 2 | 3;

export interface UpgradeConfig {
  key: UpgradeKey;
  label: string;
  effectLabel: string;
  costs: readonly [number, number, number];
}

export const UPGRADE_KEYS: readonly UpgradeKey[] = ["mudTires", "cargoStraps", "turboLowGear"];

export const UPGRADE_CONFIGS: Record<UpgradeKey, UpgradeConfig> = {
  mudTires: {
    key: "mudTires",
    label: "Mud Tires",
    effectLabel: "-15% mud drag & +wet grip/lvl",
    costs: [80, 160, 260],
  },
  cargoStraps: {
    key: "cargoStraps",
    label: "Cargo Straps",
    effectLabel: "+0.08 s grace & +14% hold/lvl",
    costs: [80, 160, 260],
  },
  turboLowGear: {
    key: "turboLowGear",
    label: "Turbo Low-Gear",
    effectLabel: "+12% uphill & +7% speed/lvl",
    costs: [100, 200, 320],
  },
};

export const VEHICLE_UNLOCK_COSTS: Record<VehicleId, { coins: number; timber: number }> = {
  trail_pickup: { coins: 0, timber: 0 },
  mud_buggy: { coins: 200, timber: 20 },
  timber_truck: { coins: 450, timber: 45 },
};

export interface UpgradeLevels {
  mudTires: UpgradeLevel;
  cargoStraps: UpgradeLevel;
  turboLowGear: UpgradeLevel;
}

export interface UpgradeModifiers {
  mudDragReduction: number;
  wetGripBonus: number;
  graceBonusSec: number;
  shockToleranceMult: number;
  uphillTorqueMult: number;
  topSpeedMult: number;
}

export interface ContractRecord {
  stars: number;
  bestTimeSec: number | null;
}

export interface ProgressionSnapshot {
  unlockedVehicles: VehicleId[];
  sandboxUnlockAll: boolean;
  upgrades: UpgradeLevels;
  paintByVehicle: Record<VehicleId, PaintId>;
  contractRecords: Record<ContractId, ContractRecord>;
}

export function computeDeliveryStars(intactPct: number, salvage: boolean): 1 | 2 | 3 {
  if (intactPct >= 100 && salvage) return 3;
  if (intactPct >= 75) return 2;
  return 1;
}

export function computeUpgradeModifiers(u: UpgradeLevels): UpgradeModifiers {
  return {
    mudDragReduction: 0.15 * u.mudTires,
    wetGripBonus: 1 + 0.08 * u.mudTires,
    graceBonusSec: 0.08 * u.cargoStraps,
    shockToleranceMult: 1 + 0.14 * u.cargoStraps,
    uphillTorqueMult: 1 + 0.12 * u.turboLowGear,
    topSpeedMult: 1 + 0.07 * u.turboLowGear,
  };
}

function emptyPaints(): Record<VehicleId, PaintId> {
  return { trail_pickup: "classic", mud_buggy: "classic", timber_truck: "classic" };
}
function defaultStorage(): StorageLike | null { try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; } }
function emptyRecords(): Record<ContractId, ContractRecord> {
  return { river_station: { stars: 0, bestTimeSec: null }, pine_ridge: { stars: 0, bestTimeSec: null }, summit_camp: { stars: 0, bestTimeSec: null }, firewatch_peak: { stars: 0, bestTimeSec: null } };
}
function clampLvl(v: unknown): UpgradeLevel {
  return Math.max(0, Math.min(3, typeof v === "number" && Number.isFinite(v) ? Math.round(v) : 0)) as UpgradeLevel;
}

export class ProgressionStore {
  private readonly storage: StorageLike | null;
  private unlocked = new Set<VehicleId>(["trail_pickup"]);
  private sandboxUnlockAll = false;
  private upgrades: UpgradeLevels = { mudTires: 0, cargoStraps: 0, turboLowGear: 0 };
  private paints: Record<VehicleId, PaintId> = emptyPaints();
  private records: Record<ContractId, ContractRecord> = emptyRecords();

  constructor(storage: StorageLike | null = defaultStorage()) {
    this.storage = storage;
    this.load();
  }

  private load(): void {
    try {
      const raw = this.storage?.getItem(PROGRESSION_STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as Partial<ProgressionSnapshot>;
      this.unlocked = new Set<VehicleId>(["trail_pickup"]);
      if (Array.isArray(p.unlockedVehicles)) {
        for (const id of p.unlockedVehicles) {
          if (id === "trail_pickup" || id === "mud_buggy" || id === "timber_truck") this.unlocked.add(id);
        }
      }
      this.sandboxUnlockAll = Boolean(p.sandboxUnlockAll);
      if (p.upgrades) {
        this.upgrades = { mudTires: clampLvl(p.upgrades.mudTires), cargoStraps: clampLvl(p.upgrades.cargoStraps), turboLowGear: clampLvl(p.upgrades.turboLowGear) };
      }
      this.paints = emptyPaints();
      if (p.paintByVehicle) {
        for (const id of ["trail_pickup", "mud_buggy", "timber_truck"] as const) {
          if (isValidPaintId(p.paintByVehicle[id])) this.paints[id] = p.paintByVehicle[id];
        }
      }
      this.records = emptyRecords();
      if (p.contractRecords) {
        for (const id of CONTRACT_ORDER) {
          const rec = p.contractRecords[id];
          if (!rec) continue;
          const stars = Number.isFinite(rec.stars) ? Math.max(0, Math.min(3, Math.round(rec.stars))) : 0;
          const best = typeof rec.bestTimeSec === "number" && Number.isFinite(rec.bestTimeSec) && rec.bestTimeSec >= 0 ? rec.bestTimeSec : null;
          this.records[id] = { stars, bestTimeSec: best };
        }
      }
    } catch {
      // Ignore corrupt or blocked storage.
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(this.getSnapshot()));
    } catch {
      // Storage may be blocked in private/headless contexts.
    }
  }

  isVehicleUnlocked(id: VehicleId): boolean {
    return this.sandboxUnlockAll || this.unlocked.has(id);
  }

  setSandboxUnlockAll(enabled: boolean): void {
    this.sandboxUnlockAll = enabled;
    this.save();
  }

  unlockVehicle(id: VehicleId, spendFn: (coins: number, timber: number) => boolean): boolean {
    if (this.unlocked.has(id)) return true;
    const cost = VEHICLE_UNLOCK_COSTS[id];
    if (!spendFn(cost.coins, cost.timber)) return false;
    this.unlocked.add(id);
    this.save();
    return true;
  }

  getNextUpgradeCost(key: UpgradeKey): number | null {
    const lvl = this.upgrades[key];
    return lvl === 3 ? null : UPGRADE_CONFIGS[key].costs[lvl];
  }

  buyUpgrade(key: UpgradeKey, spendFn: (coins: number, timber: number) => boolean): boolean {
    const cost = this.getNextUpgradeCost(key);
    if (cost === null) return false;
    if (!spendFn(cost, 0)) return false;
    this.upgrades[key] = (this.upgrades[key] + 1) as UpgradeLevel;
    this.save();
    return true;
  }

  getUpgradeLevels(): UpgradeLevels {
    return { ...this.upgrades };
  }

  getUpgradeModifiers(): UpgradeModifiers {
    return computeUpgradeModifiers(this.upgrades);
  }

  getContractRecord(id: ContractId): ContractRecord {
    return { ...this.records[id] };
  }

  recordContractCompletion(contractId: ContractId, intactPct: number, salvage: boolean, elapsedSec: number): { stars: 1 | 2 | 3; bestTimeSec: number } {
    const stars = computeDeliveryStars(intactPct, salvage);
    const prev = this.records[contractId];
    const bestTimeSec = prev.bestTimeSec === null ? elapsedSec : Math.min(prev.bestTimeSec, elapsedSec);
    this.records[contractId] = { stars: Math.max(prev.stars, stars), bestTimeSec };
    this.save();
    return { stars, bestTimeSec };
  }

  getVehiclePaint(id: VehicleId): PaintId {
    return this.paints[id] ?? "classic";
  }

  setVehiclePaint(id: VehicleId, paintId: PaintId): void {
    this.paints[id] = paintId;
    this.save();
  }

  getSnapshot(): ProgressionSnapshot {
    return {
      unlockedVehicles: Array.from(this.unlocked),
      sandboxUnlockAll: this.sandboxUnlockAll,
      upgrades: { ...this.upgrades },
      paintByVehicle: { ...this.paints },
      contractRecords: {
        river_station: { ...this.records.river_station },
        pine_ridge: { ...this.records.pine_ridge },
        summit_camp: { ...this.records.summit_camp },
        firewatch_peak: { ...this.records.firewatch_peak },
      },
    };
  }

  reset(): void {
    this.unlocked = new Set<VehicleId>(["trail_pickup"]);
    this.sandboxUnlockAll = false;
    this.upgrades = { mudTires: 0, cargoStraps: 0, turboLowGear: 0 };
    this.paints = emptyPaints();
    this.records = emptyRecords();
    this.save();
  }
}
