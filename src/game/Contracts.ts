import type { ContractId } from "../core/EventBus.ts";

export type ContractModifier = "standard" | "rush" | "fragile" | "flare" | "storm";
export type GreedTier = 1 | 2 | 3;

export interface ModifierMeta {
  id: ContractModifier;
  label: string;
  shortLabel: string;
  badgeText: string;
  bonusMult: number;
}

export const MODIFIER_ORDER: readonly ContractModifier[] = [
  "standard",
  "rush",
  "fragile",
  "flare",
  "storm",
];

export const CONTRACT_MODIFIERS: Record<ContractModifier, ModifierMeta> = {
  standard: { id: "standard", label: "Standard Haul", shortLabel: "Standard", badgeText: "Base", bonusMult: 1.0 },
  rush: { id: "rush", label: "Rush Timer", shortLabel: "Rush", badgeText: "+50% Rush", bonusMult: 1.5 },
  fragile: { id: "fragile", label: "Fragile Glass", shortLabel: "Glass", badgeText: "+60% Intact", bonusMult: 1.6 },
  flare: { id: "flare", label: "Golden Flare", shortLabel: "Flare", badgeText: "+150c Jackpot", bonusMult: 1.0 },
  storm: { id: "storm", label: "Dusk Storm", shortLabel: "Storm", badgeText: "+35% Storm", bonusMult: 1.35 },
};

export const GREED_TIERS: Record<GreedTier, { label: string; mult: number; swayMult: number; sensMult: number }> = {
  1: { label: "SAFE", mult: 1, swayMult: 1.0, sensMult: 1.0 },
  2: { label: "STACKED", mult: 2, swayMult: 1.55, sensMult: 1.35 },
  3: { label: "DAREDEVIL", mult: 3, swayMult: 2.3, sensMult: 1.75 },
};

export interface DeliveryContract {
  id: ContractId;
  label: string;
  lengthLabel: "Short" | "Medium" | "Long" | "Epic";
  difficulty: "Beginner" | "Intermediate" | "Challenging" | "Extreme";
  routesSummary: string;
  riskTag: string;
  safeTag: string;
  rewardCoins: number;
  rewardTimber: number;
  estimatedDistM: number;
  rushLimitSec: number;
  routeIds: readonly [string, string];
}

export const CONTRACT_ORDER: readonly ContractId[] = [
  "river_station",
  "pine_ridge",
  "timber_mill",
  "summit_camp",
  "firewatch_peak",
];

export const DELIVERY_CONTRACTS: Record<ContractId, DeliveryContract> = {
  river_station: {
    id: "river_station",
    label: "River Station",
    lengthLabel: "Short",
    difficulty: "Beginner",
    routesSummary: "Mud Basin vs. Scenic Riverside",
    riskTag: "Mud Basin",
    safeTag: "Scenic Riverside",
    rewardCoins: 120,
    rewardTimber: 15,
    estimatedDistM: 112,
    rushLimitSec: 105,
    routeIds: ["leg1_safe", "leg1_risky"],
  },
  pine_ridge: {
    id: "pine_ridge",
    label: "Pine Ridge",
    lengthLabel: "Medium",
    difficulty: "Intermediate",
    routesSummary: "Waterfall Bridge vs. Pine Switchback",
    riskTag: "Waterfall Bridge",
    safeTag: "Pine Switchback",
    rewardCoins: 240,
    rewardTimber: 30,
    estimatedDistM: 225,
    rushLimitSec: 150,
    routeIds: ["leg2_safe", "leg2_risky"],
  },
  summit_camp: {
    id: "summit_camp",
    label: "Summit Camp",
    lengthLabel: "Long",
    difficulty: "Challenging",
    routesSummary: "Landslide Shelf vs. Alpine Ridge",
    riskTag: "Landslide Shelf",
    safeTag: "Alpine Ridge",
    rewardCoins: 400,
    rewardTimber: 55,
    estimatedDistM: 375,
    rushLimitSec: 210,
    routeIds: ["leg3_safe", "leg3_risky"],
  },
  timber_mill: {
    id: "timber_mill",
    label: "Timber Mill",
    lengthLabel: "Medium",
    difficulty: "Intermediate",
    routesSummary: "Canyon Jump vs. East Meadow Bypass",
    riskTag: "Canyon Jump",
    safeTag: "East Bypass",
    rewardCoins: 300,
    rewardTimber: 45,
    estimatedDistM: 215,
    rushLimitSec: 175,
    routeIds: ["leg5_safe", "leg5_risky"],
  },
  firewatch_peak: {
    id: "firewatch_peak",
    label: "Firewatch Peak",
    lengthLabel: "Epic",
    difficulty: "Extreme",
    routesSummary: "Peak Hairpins vs. North Ridge Ascent",
    riskTag: "North Ridge",
    safeTag: "Peak Hairpins",
    rewardCoins: 600,
    rewardTimber: 80,
    estimatedDistM: 560,
    rushLimitSec: 260,
    routeIds: ["leg4_safe", "leg4_risky"],
  },
};

export const SALVAGE_BONUS_MULTIPLIER = 1.4;
