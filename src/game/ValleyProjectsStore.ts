import type { EventBus, ProjectId } from "../core/EventBus.ts";
import type { StorageLike } from "./DeliveryLoop.ts";

export const PROJECTS_STORAGE_KEY = "pinefall_valley_projects_v1";

export type ProjectStatus = "BUILT" | "BUILD" | "LOCKED";

export interface ValleyProjectConfig {
  id: ProjectId;
  label: string;
  costCoins: number;
  impactLabel: string;
  summary: string;
}

export const PROJECT_ORDER: readonly ProjectId[] = [
  "east_gorge_bridge",
  "summit_rockslide",
  "basecamp_overhaul",
];

export const VALLEY_PROJECTS: Record<ProjectId, ValleyProjectConfig> = {
  east_gorge_bridge: {
    id: "east_gorge_bridge",
    label: "East Gorge Steel Bridge",
    costCoins: 450,
    impactLabel: "Opens Basecamp ↔ Timber Mill Expressway",
    summary: "Installs the red-oxide steel truss span and clears both gorge sawhorses permanently.",
  },
  summit_rockslide: {
    id: "summit_rockslide",
    label: "Summit Rockslide Clearance",
    costCoins: 350,
    impactLabel: "Clears Landslide Shelf & Stops Rockfalls",
    summary: "Removes fallen shelf boulders between Pine Ridge and Summit Camp permanently.",
  },
  basecamp_overhaul: {
    id: "basecamp_overhaul",
    label: "Basecamp Overhaul",
    costCoins: 500,
    impactLabel: "+15% Payout · +25% Boost Recharge",
    summary: "Upgrades Basecamp with floodlights & banners plus permanent income and boost perks.",
  },
};

export interface ProjectsSnapshot {
  builtIds: ProjectId[];
}

function defaultStorage(): StorageLike | null {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

export class ValleyProjectsStore {
  private readonly storage: StorageLike | null;
  private readonly bus: EventBus | null;
  private built = new Set<ProjectId>();

  constructor(bus: EventBus | null = null, storage: StorageLike | null = defaultStorage()) {
    this.bus = bus;
    this.storage = storage;
    this.load();
  }

  private load(): void {
    try {
      const raw = this.storage?.getItem(PROJECTS_STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as Partial<ProjectsSnapshot>;
      this.built = new Set<ProjectId>();
      if (Array.isArray(p.builtIds)) {
        for (const id of p.builtIds) {
          if (id === "east_gorge_bridge" || id === "summit_rockslide" || id === "basecamp_overhaul") {
            this.built.add(id);
          }
        }
      }
    } catch {
      // Ignore corrupt storage.
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(this.getSnapshot()));
    } catch {
      // Storage may be blocked.
    }
  }

  isBuilt(id: ProjectId): boolean {
    return this.built.has(id);
  }

  getStatus(id: ProjectId, coins: number): ProjectStatus {
    if (this.built.has(id)) return "BUILT";
    return coins >= VALLEY_PROJECTS[id].costCoins ? "BUILD" : "LOCKED";
  }

  build(id: ProjectId, spendFn: (coins: number, timber: number) => boolean): boolean {
    if (this.built.has(id)) return false;
    const cfg = VALLEY_PROJECTS[id];
    if (!spendFn(cfg.costCoins, 0)) return false;
    this.built.add(id);
    this.save();
    this.bus?.emit("project:built", { id, costCoins: cfg.costCoins });
    return true;
  }

  getPayoutMultiplier(): number {
    return this.built.has("basecamp_overhaul") ? 1.15 : 1.0;
  }

  getBoostRechargeMultiplier(): number {
    return this.built.has("basecamp_overhaul") ? 1.25 : 1.0;
  }

  getSnapshot(): ProjectsSnapshot {
    return { builtIds: Array.from(this.built) };
  }

  reset(): void {
    this.built.clear();
    this.save();
  }
}

