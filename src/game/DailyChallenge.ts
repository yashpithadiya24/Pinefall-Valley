import type { ContractId, VehicleId } from "../core/EventBus.ts";
import { CONTRACT_ORDER, DELIVERY_CONTRACTS, type ContractModifier, type GreedTier } from "./Contracts.ts";
import type { StorageLike } from "./DeliveryLoop.ts";
import { VEHICLE_ORDER } from "./VehicleConfigs.ts";
import type { WeatherMode } from "./WeatherSystem.ts";

export const DAILY_STORAGE_KEY = "pinefall_valley_daily_v1";

export type DailyMedal = "none" | "bronze" | "silver" | "gold";
export type DailyModKind = "daredevil" | "rush" | "fragile";

export const DAILY_MEDAL_BONUS: Record<Exclude<DailyMedal, "none">, number> = {
  gold: 300,
  silver: 180,
  bronze: 100,
};

export interface DailyChallengeSpec {
  dateKey: string;
  contractId: ContractId;
  vehicleId: VehicleId;
  weather: WeatherMode;
  modKind: DailyModKind;
  modifier: ContractModifier;
  greedTier: GreedTier;
  goldSec: number;
  silverSec: number;
  bronzeSec: number;
  label: string;
}

export interface DailyStreakState {
  streak: number;
  lastCompletedDate: string | null;
  claimedDate: string | null;
  claimedMedal: DailyMedal;
}

function hashDateSeed(dateKey: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getPrevDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return getTodayDateKey(dt);
}

/** Deterministic daily challenge spec generated purely from YYYY-MM-DD seed. */
export function buildDailyChallenge(dateKey: string): DailyChallengeSpec {
  const rng = mulberry(hashDateSeed(dateKey));
  const contractId = CONTRACT_ORDER[Math.floor(rng() * CONTRACT_ORDER.length)];
  const vehicleId = VEHICLE_ORDER[Math.floor(rng() * VEHICLE_ORDER.length)];
  const weather: WeatherMode = rng() < 0.45 ? "dusk_storm" : "sunny";
  const modList: readonly DailyModKind[] = ["daredevil", "rush", "fragile"];
  const modKind = modList[Math.floor(rng() * modList.length)];
  const baseLimit = DELIVERY_CONTRACTS[contractId].rushLimitSec;
  const goldSec = Math.round(baseLimit * 0.62);
  const silverSec = Math.round(baseLimit * 0.85);
  const bronzeSec = Math.round(baseLimit * 1.15);
  const modLabel = modKind === "daredevil" ? "DAREDEVIL 3×" : modKind === "rush" ? "RUSH TIMER" : "FRAGILE GLASS";
  return {
    dateKey,
    contractId,
    vehicleId,
    weather,
    modKind,
    modifier: modKind === "rush" ? "rush" : modKind === "fragile" ? "fragile" : weather === "dusk_storm" ? "storm" : "standard",
    greedTier: modKind === "daredevil" ? 3 : 1,
    goldSec,
    silverSec,
    bronzeSec,
    label: modLabel,
  };
}

export function evaluateDailyMedal(spec: DailyChallengeSpec, elapsedSec: number): Exclude<DailyMedal, "none"> | "none" {
  if (elapsedSec <= spec.goldSec) return "gold";
  if (elapsedSec <= spec.silverSec) return "silver";
  if (elapsedSec <= spec.bronzeSec) return "bronze";
  return "none";
}

function defaultStorage(): StorageLike | null {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

export class DailyChallengeManager {
  private readonly storage: StorageLike | null;
  private state: DailyStreakState = { streak: 0, lastCompletedDate: null, claimedDate: null, claimedMedal: "none" };

  constructor(storage: StorageLike | null = defaultStorage()) {
    this.storage = storage;
    this.load();
  }

  private load(): void {
    try {
      const raw = this.storage?.getItem(DAILY_STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as Partial<DailyStreakState>;
      this.state = {
        streak: Number.isFinite(p.streak) ? Math.max(0, Math.round(p.streak!)) : 0,
        lastCompletedDate: typeof p.lastCompletedDate === "string" ? p.lastCompletedDate : null,
        claimedDate: typeof p.claimedDate === "string" ? p.claimedDate : null,
        claimedMedal: p.claimedMedal === "gold" || p.claimedMedal === "silver" || p.claimedMedal === "bronze" ? p.claimedMedal : "none",
      };
    } catch { /* ignore */ }
  }

  private save(): void {
    try { this.storage?.setItem(DAILY_STORAGE_KEY, JSON.stringify(this.state)); } catch { /* ignore */ }
  }

  getTodaySpec(dateKey = getTodayDateKey()): DailyChallengeSpec {
    return buildDailyChallenge(dateKey);
  }

  getState(): DailyStreakState {
    return { ...this.state };
  }

  recordCompletion(dateKey: string, elapsedSec: number): { medal: DailyMedal; bonusCoins: number; streak: number } {
    const spec = buildDailyChallenge(dateKey);
    const medal = evaluateDailyMedal(spec, elapsedSec);
    if (this.state.lastCompletedDate !== dateKey) {
      this.state.streak = this.state.lastCompletedDate === getPrevDateKey(dateKey) ? this.state.streak + 1 : 1;
      this.state.lastCompletedDate = dateKey;
    }
    let bonusCoins = 0;
    if (medal !== "none" && this.state.claimedDate !== dateKey) {
      bonusCoins = DAILY_MEDAL_BONUS[medal];
      this.state.claimedDate = dateKey;
      this.state.claimedMedal = medal;
    }
    this.save();
    return { medal, bonusCoins, streak: this.state.streak };
  }

  reset(): void {
    this.state = { streak: 0, lastCompletedDate: null, claimedDate: null, claimedMedal: "none" };
    this.save();
  }
}

