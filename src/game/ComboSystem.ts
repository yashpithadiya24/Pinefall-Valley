export type ComboKind = "close_call" | "winch_save" | "air_time" | "drift" | "eco_hero";

export interface ComboPopupEvent {
  label: string;
  baseCoins: number;
  awardedCoins: number;
  multiplier: number;
}

const COMBO_META: Record<ComboKind, { label: string; coins: number }> = {
  close_call: { label: "CLOSE CALL!", coins: 30 },
  winch_save: { label: "WINCH SAVE!", coins: 40 },
  air_time: { label: "AIR TIME!", coins: 50 },
  drift: { label: "DRIFT!", coins: 25 },
  eco_hero: { label: "ECO HERO!", coins: 25 },
};

const COMBO_DECAY_SEC = 9.0;
const COMBO_STEP = 0.25;
const COMBO_MAX = 3.0;

/** Pure deterministic arcade skill popup & x1.0 -> x3.0 combo multiplier state machine. */
export class ComboSystem {
  private multiplier = 1.0;
  private decayTimer = 0;
  private totalBonusCoins = 0;
  private wasWobbling = false;
  private airborneSec = 0;
  private driftAccumSec = 0;
  private driftCooldown = 0;
  private ecoCooldown = 0;
  private onPopup?: (ev: ComboPopupEvent) => void;

  setPopupHandler(cb: (ev: ComboPopupEvent) => void): void {
    this.onPopup = cb;
  }

  getMultiplier(): number { return this.multiplier; }
  getTotalBonusCoins(): number { return this.totalBonusCoins; }

  resetRun(): void {
    this.multiplier = 1.0;
    this.decayTimer = 0;
    this.totalBonusCoins = 0;
    this.wasWobbling = false;
    this.airborneSec = 0;
    this.driftAccumSec = 0;
    this.driftCooldown = 0;
    this.ecoCooldown = 0;
  }

  onCargoDamaged(): void {
    this.multiplier = 1.0;
    this.decayTimer = 0;
    this.wasWobbling = false;
    this.driftAccumSec = 0;
  }

  award(kind: ComboKind): ComboPopupEvent {
    const meta = COMBO_META[kind];
    const awardedCoins = Math.round(meta.coins * this.multiplier);
    this.totalBonusCoins += awardedCoins;
    this.multiplier = Math.min(COMBO_MAX, Number((this.multiplier + COMBO_STEP).toFixed(2)));
    this.decayTimer = COMBO_DECAY_SEC;
    const ev: ComboPopupEvent = { label: meta.label, baseCoins: meta.coins, awardedCoins, multiplier: this.multiplier };
    this.onPopup?.(ev);
    return ev;
  }

  recordWobbleTick(): void {
    this.wasWobbling = true;
  }

  update(
    dt: number,
    groundedWheels: number,
    wobblingNow: boolean,
    speedMps: number,
    lateralAccel: number,
    cargoIntact: number,
  ): void {
    this.driftCooldown = Math.max(0, this.driftCooldown - dt);
    this.ecoCooldown = Math.max(0, this.ecoCooldown - dt);

    if (this.decayTimer > 0) {
      this.decayTimer -= dt;
      if (this.decayTimer <= 0) this.multiplier = 1.0;
    }

    // 1. CLOSE CALL: wobble grace recovered cleanly with zero loss.
    if (this.wasWobbling && !wobblingNow) {
      this.wasWobbling = false;
      if (cargoIntact > 0) this.award("close_call");
    }

    // 2. AIR TIME: all wheels off ground > 0.35 s and clean landing.
    if (groundedWheels === 0) {
      this.airborneSec += dt;
    } else if (this.airborneSec > 0) {
      if (this.airborneSec >= 0.35 && !wobblingNow) this.award("air_time");
      this.airborneSec = 0;
    }

    // 3. DRIFT: clean high-speed dirt corner slide without cargo loss.
    if (groundedWheels >= 2 && Math.abs(speedMps) > 3.8 && Math.abs(lateralAccel) > 4.2 && !wobblingNow) {
      this.driftAccumSec += dt;
      if (this.driftAccumSec >= 0.45 && this.driftCooldown <= 0) {
        this.driftAccumSec = 0;
        this.driftCooldown = 3.2;
        this.award("drift");
      }
    } else {
      this.driftAccumSec = Math.max(0, this.driftAccumSec - dt * 2);
    }
  }
}
