import type { ContractId } from "../core/EventBus.ts";

export interface DeliveryContract {
  id: ContractId;
  label: string;
  lengthLabel: "Short" | "Medium" | "Long";
  difficulty: "Beginner" | "Intermediate" | "Challenging";
  routesSummary: string;
  riskTag: string;
  safeTag: string;
  rewardCoins: number;
  rewardTimber: number;
  estimatedDistM: number;
  routeIds: readonly [string, string];
}

export const CONTRACT_ORDER: readonly ContractId[] = [
  "river_station",
  "pine_ridge",
  "summit_camp",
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
    routeIds: ["leg3_safe", "leg3_risky"],
  },
};

export const SALVAGE_BONUS_MULTIPLIER = 1.4;
