import type { AccessoryId, ContractId, VehicleId } from "../core/EventBus.ts";
import type { PaintId } from "./PaintSwatches.ts";

export const PROGRESSION_STORAGE_KEY = "pinefall_valley_progression_v1";
export type UpgradeKey = "mudTires" | "cargoStraps" | "turboLowGear";
export type UpgradeLevel = 0 | 1 | 2 | 3;

export interface UpgradeConfig { key: UpgradeKey; label: string; effectLabel: string; costs: readonly [number, number, number]; }
export const UPGRADE_KEYS: readonly UpgradeKey[] = ["mudTires", "cargoStraps", "turboLowGear"];
export const UPGRADE_CONFIGS: Record<UpgradeKey, UpgradeConfig> = {
  mudTires: { key: "mudTires", label: "Mud Tires", effectLabel: "-15% mud drag & +wet grip/lvl", costs: [80, 160, 260] },
  cargoStraps: { key: "cargoStraps", label: "Cargo Straps", effectLabel: "+0.08 s grace & +14% hold/lvl", costs: [80, 160, 260] },
  turboLowGear: { key: "turboLowGear", label: "Turbo Low-Gear", effectLabel: "+12% uphill & +7% speed/lvl", costs: [100, 200, 320] },
};

export const VEHICLE_UNLOCK_COSTS: Record<VehicleId, { coins: number; timber: number }> = {
  trail_pickup: { coins: 0, timber: 0 },
  mud_buggy: { coins: 200, timber: 20 },
  timber_truck: { coins: 450, timber: 45 },
};

export interface UpgradeLevels { mudTires: UpgradeLevel; cargoStraps: UpgradeLevel; turboLowGear: UpgradeLevel; }
export interface UpgradeModifiers {
  mudDragReduction: number; wetGripBonus: number; graceBonusSec: number;
  shockToleranceMult: number; uphillTorqueMult: number; topSpeedMult: number;
}
export interface ContractRecord { stars: number; bestTimeSec: number | null; }
export interface ProgressionSnapshot {
  unlockedVehicles: VehicleId[]; sandboxUnlockAll: boolean; upgrades: UpgradeLevels;
  paintByVehicle: Record<VehicleId, PaintId>; contractRecords: Record<ContractId, ContractRecord>;
  unlockedAccessories: AccessoryId[]; equippedAccessories: Record<VehicleId, AccessoryId[]>;
}

export function computeDeliveryStars(intactPct: number, salvage: boolean): 1 | 2 | 3 {
  if (intactPct >= 100 && salvage) return 3;
  if (intactPct >= 75) return 2;
  return 1;
}

export function computeUpgradeModifiers(u: UpgradeLevels): UpgradeModifiers {
  return {
    mudDragReduction: 0.15 * u.mudTires, wetGripBonus: 1 + 0.08 * u.mudTires,
    graceBonusSec: 0.08 * u.cargoStraps, shockToleranceMult: 1 + 0.14 * u.cargoStraps,
    uphillTorqueMult: 1 + 0.12 * u.turboLowGear, topSpeedMult: 1 + 0.07 * u.turboLowGear,
  };
}

export function emptyPaints(): Record<VehicleId, PaintId> { return { trail_pickup: "classic", mud_buggy: "classic", timber_truck: "classic" }; }
export function emptyEquippedAcc(): Record<VehicleId, AccessoryId[]> { return { trail_pickup: [], mud_buggy: [], timber_truck: [] }; }
export function emptyRecords(): Record<ContractId, ContractRecord> {
  return {
    river_station: { stars: 0, bestTimeSec: null }, pine_ridge: { stars: 0, bestTimeSec: null },
    timber_mill: { stars: 0, bestTimeSec: null }, summit_camp: { stars: 0, bestTimeSec: null },
    firewatch_peak: { stars: 0, bestTimeSec: null },
  };
}
export function clampLvl(v: unknown): UpgradeLevel {
  return Math.max(0, Math.min(3, typeof v === "number" && Number.isFinite(v) ? Math.round(v) : 0)) as UpgradeLevel;
}
export function emptySnapshot(): ProgressionSnapshot {
  return {
    unlockedVehicles: ["trail_pickup"], sandboxUnlockAll: false,
    upgrades: { mudTires: 0, cargoStraps: 0, turboLowGear: 0 },
    paintByVehicle: emptyPaints(), contractRecords: emptyRecords(),
    unlockedAccessories: [], equippedAccessories: emptyEquippedAcc(),
  };
}
