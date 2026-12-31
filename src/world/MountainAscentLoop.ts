import type { GreedTier } from "../game/Contracts.ts";
import type { MountainCheckpoint, MountainCheckpointId } from "./MountainTypes.ts";

export type AscentPhase = "DISPATCH" | "CLIMBING" | "CHECKPOINT_CHOICE" | "SUMMARY";

export const CHECKPOINT_ORDER: readonly MountainCheckpointId[] = [
  "chai_point",
  "gorge_tunnel",
  "cloud_ridge",
  "sky_peak",
];

export const BASE_CARGO_COINS = 140;
export const MIRROR_SCRAPE_BONUS = 80;

export interface AscentSummary {
  checkpointId: MountainCheckpointId;
  checkpointLabel: string;
  summitReached: boolean;
  greedTier: GreedTier;
  checkpointMult: number;
  intactPct: number;
  scrapeCount: number;
  baseCoins: number;
  scrapeBonus: number;
  totalCoins: number;
  elapsedSec: number;
  falls: number;
}

export function computeAscentPayout(
  greedTier: GreedTier,
  checkpointMult: number,
  intactPct: number,
  scrapeCount: number,
  summitReached: boolean,
): { baseCoins: number; scrapeBonus: number; totalCoins: number } {
  const intactFactor = Math.max(0.25, Math.min(1.0, intactPct / 100));
  const raw = BASE_CARGO_COINS * greedTier * checkpointMult * intactFactor;
  const summitBonus = summitReached ? 150 * greedTier : 0;
  const baseCoins = Math.round(raw + summitBonus);
  const scrapeBonus = scrapeCount * MIRROR_SCRAPE_BONUS;
  return { baseCoins, scrapeBonus, totalCoins: baseCoins + scrapeBonus };
}

/** Pure push-your-luck ascent loop controller: FOOTHILL BASE -> CHAI (1.0x) -> GORGE (1.7x) -> CLOUD (2.5x) -> SKY PEAK (4.0x). */
export class MountainAscentLoop {
  phase: AscentPhase = "DISPATCH";
  greedTier: GreedTier = 1;
  targetIdx = 0; // index into CHECKPOINT_ORDER
  elapsedSec = 0;
  scrapeCount = 0;
  falls = 0;
  lastSummary: AscentSummary | null = null;
  private readonly cpMap = new Map<MountainCheckpointId, MountainCheckpoint>();

  constructor(checkpoints: readonly MountainCheckpoint[]) {
    for (const cp of checkpoints) this.cpMap.set(cp.id, cp);
  }

  startAscent(greedTier: GreedTier): void {
    this.greedTier = greedTier;
    this.targetIdx = 0;
    this.elapsedSec = 0;
    this.scrapeCount = 0;
    this.falls = 0;
    this.lastSummary = null;
    this.phase = "CLIMBING";
  }

  getCurrentTarget(): MountainCheckpoint | null {
    if (this.phase !== "CLIMBING" && this.phase !== "CHECKPOINT_CHOICE") return null;
    const id = CHECKPOINT_ORDER[this.targetIdx];
    return id ? (this.cpMap.get(id) ?? null) : null;
  }

  getNextTargetAfterCurrent(): MountainCheckpoint | null {
    const id = CHECKPOINT_ORDER[this.targetIdx + 1];
    return id ? (this.cpMap.get(id) ?? null) : null;
  }

  tick(dt: number): void {
    if (this.phase === "CLIMBING") this.elapsedSec += Math.max(0, dt);
  }

  recordMirrorScrape(count = 1): void {
    this.scrapeCount += count;
  }

  recordFallRecovery(): void {
    this.falls += 1;
  }

  arriveAtCheckpoint(): { reachedSummit: boolean; checkpoint: MountainCheckpoint | null } {
    const cp = this.getCurrentTarget();
    if (!cp || this.phase !== "CLIMBING") return { reachedSummit: false, checkpoint: null };
    const isSummit = cp.id === "sky_peak";
    this.phase = "CHECKPOINT_CHOICE";
    return { reachedSummit: isSummit, checkpoint: cp };
  }

  pushHigher(): MountainCheckpoint | null {
    if (this.phase !== "CHECKPOINT_CHOICE") return null;
    if (this.targetIdx >= CHECKPOINT_ORDER.length - 1) return null;
    this.targetIdx += 1;
    this.phase = "CLIMBING";
    return this.getCurrentTarget();
  }

  bankAndFinish(intactPct: number): AscentSummary | null {
    const cp = this.getCurrentTarget();
    if (!cp) return null;
    const summitReached = cp.id === "sky_peak";
    const pay = computeAscentPayout(this.greedTier, cp.multiplier, intactPct, this.scrapeCount, summitReached);
    const summary: AscentSummary = {
      checkpointId: cp.id,
      checkpointLabel: cp.label,
      summitReached,
      greedTier: this.greedTier,
      checkpointMult: cp.multiplier,
      intactPct,
      scrapeCount: this.scrapeCount,
      baseCoins: pay.baseCoins,
      scrapeBonus: pay.scrapeBonus,
      totalCoins: pay.totalCoins,
      elapsedSec: Math.round(this.elapsedSec * 10) / 10,
      falls: this.falls,
    };
    this.lastSummary = summary;
    this.phase = "SUMMARY";
    return summary;
  }

  resetToDispatch(): void {
    this.phase = "DISPATCH";
    this.targetIdx = 0;
  }
}
