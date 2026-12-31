import type { VehicleId } from "../core/EventBus.ts";
import { GREED_TIERS, type GreedTier } from "./Contracts.ts";

export const WOBBLE_GRACE_SEC = 0.22;
export const DAMAGE_COOLDOWN_SEC = 0.85;

/** Stacks cargo visually into 1, 2, or 3 vertical tiers matching GreedTier (SAFE / STACKED / DAREDEVIL). */
export function expandSpecsForGreed(base: CargoSlotSpec[], greed: GreedTier): CargoSlotSpec[] {
  const out: CargoSlotSpec[] = [];
  for (let tier = 0; tier < greed; tier++) {
    for (const s of base) {
      const stepY = s.model.includes("timber_bundle") ? 0.54 : 0.52;
      out.push({
        ...s,
        y: s.y + tier * stepY,
        rotY: s.rotY + (tier % 2 === 1 ? 0.08 : -0.05) * (tier > 0 ? 1 : 0),
        x: s.x + (tier % 2 === 1 ? 0.03 : -0.025) * (tier > 0 ? 1 : 0),
      });
    }
  }
  return out;
}

export interface CargoSlotSpec {
  model: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  units: number;
}

export interface CargoShockSample {
  lateralAccel: number;
  longAccel: number;
  verticalAccel: number;
  rollDeg: number;
  isFlipped: boolean;
}

// Local bed coordinates match docs/asset_conventions.md; mounted inside scaled modelRoot (0.78x).
export const OUTBOUND_CARGO_LAYOUT: Record<VehicleId, CargoSlotSpec[]> = {
  trail_pickup: [
    { model: "public/models/supply_crate.glb", x: -0.32, y: 0.695, z: -1.52, rotY: 0.04, scale: 0.68, units: 1 },
    { model: "public/models/camp_gear_pack.glb", x: 0.32, y: 0.695, z: -1.52, rotY: -0.06, scale: 0.68, units: 1 },
    { model: "public/models/supply_crate.glb", x: 0.0, y: 0.695, z: -0.84, rotY: -0.03, scale: 0.68, units: 1 },
  ],
  mud_buggy: [
    { model: "public/models/supply_crate.glb", x: -0.26, y: 0.72, z: -1.13, rotY: 0.03, scale: 0.56, units: 1 },
    { model: "public/models/camp_gear_pack.glb", x: 0.27, y: 0.72, z: -1.13, rotY: -0.05, scale: 0.56, units: 1 },
  ],
  timber_truck: [
    { model: "public/models/timber_bundle.glb", x: -0.48, y: 1.14, z: -1.52, rotY: 0.0, scale: 0.82, units: 2 },
    { model: "public/models/timber_bundle.glb", x: 0.48, y: 1.14, z: -1.52, rotY: 0.0, scale: 0.82, units: 2 },
  ],
};

export const SALVAGE_CARGO_LAYOUT: Record<VehicleId, CargoSlotSpec[]> = {
  trail_pickup: [
    { model: "public/models/supply_crate.glb", x: -0.30, y: 0.695, z: -1.18, rotY: 0.08, scale: 0.66, units: 1 },
    { model: "public/models/camp_gear_pack.glb", x: 0.30, y: 0.695, z: -1.18, rotY: -0.1, scale: 0.66, units: 1 },
  ],
  mud_buggy: [
    { model: "public/models/supply_crate.glb", x: 0.0, y: 0.72, z: -1.13, rotY: 0.06, scale: 0.58, units: 1 },
  ],
  timber_truck: [
    { model: "public/models/supply_crate.glb", x: -0.44, y: 1.14, z: -1.35, rotY: 0.04, scale: 0.86, units: 1 },
    { model: "public/models/supply_crate.glb", x: 0.44, y: 1.14, z: -1.35, rotY: -0.05, scale: 0.86, units: 1 },
  ],
};

export interface StepStabilityResult {
  shockIntensity: number;
  wobbling: boolean;
  graceRatio: number;
  damaged: boolean;
  reason?: "shock" | "flipped";
}

// Pure deterministic stability & 0.22 s wobble-save grace simulation (directly testable in Node).
export class CargoStabilitySim {
  total = 0;
  intact = 0;
  wobbleTimer = 0;
  damageCooldown = 0;
  private graceSec = WOBBLE_GRACE_SEC;
  private shockTolerance = 1.0;
  private collisionShockMult = 1.0;
  private greedTier: GreedTier = 1;
  private fragileGlass = false;

  setStrapsUpgrade(level: number): void {
    const lvl = Math.max(0, Math.min(3, Math.round(level)));
    this.graceSec = WOBBLE_GRACE_SEC + lvl * 0.08;
    this.shockTolerance = 1 + lvl * 0.14;
  }

  setGreedTier(tier: GreedTier): void { this.greedTier = tier; }
  setFragileGlass(enabled: boolean): void { this.fragileGlass = enabled; }
  setCollisionShockMult(mult: number): void { this.collisionShockMult = Math.max(0.25, Math.min(1.5, mult)); }
  getSwayMultiplier(): number { return GREED_TIERS[this.greedTier].swayMult; }
  getSensitivityMultiplier(): number { return GREED_TIERS[this.greedTier].sensMult * this.collisionShockMult * (this.fragileGlass ? 1 / 0.7 : 1.0); }
  getGraceSec(): number { return this.graceSec; }
  getShockTolerance(): number { return this.shockTolerance; }

  reset(totalUnits: number): void {
    this.total = Math.max(0, totalUnits);
    this.intact = this.total;
    this.wobbleTimer = 0;
    this.damageCooldown = 0;
  }

  step(dt: number, sample: CargoShockSample): StepStabilityResult {
    if (this.intact <= 0) {
      return { shockIntensity: 0, wobbling: false, graceRatio: 0, damaged: false };
    }
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);

    const latScore = Math.abs(sample.lateralAccel) / 11.5;
    const longScore = Math.abs(sample.longAccel) / 14.0;
    const vertScore = Math.abs(sample.verticalAccel) / 15.0;
    const rollScore = Math.abs(sample.rollDeg) / 26.0;
    const shockIntensity =
      (Math.max(latScore, longScore, vertScore, rollScore) / this.shockTolerance) * this.getSensitivityMultiplier();

    if (sample.isFlipped && this.damageCooldown <= 0) {
      this.intact = Math.max(0, this.intact - 1);
      this.wobbleTimer = 0;
      this.damageCooldown = DAMAGE_COOLDOWN_SEC;
      return { shockIntensity: 2, wobbling: true, graceRatio: 1, damaged: true, reason: "flipped" };
    }

    if (shockIntensity >= 1.0 && this.damageCooldown <= 0) {
      this.wobbleTimer += dt;
      const graceRatio = Math.min(1, this.wobbleTimer / this.graceSec);
      if (this.wobbleTimer >= this.graceSec) {
        this.intact = Math.max(0, this.intact - 1);
        this.wobbleTimer = 0;
        this.damageCooldown = DAMAGE_COOLDOWN_SEC;
        return { shockIntensity, wobbling: true, graceRatio: 1, damaged: true, reason: "shock" };
      }
      return { shockIntensity, wobbling: true, graceRatio, damaged: false };
    }

    // Player eased off before graceSec elapsed -> recover cargo cleanly with 0 loss.
    this.wobbleTimer = Math.max(0, this.wobbleTimer - dt * 2.4);
    return { shockIntensity, wobbling: false, graceRatio: this.wobbleTimer / this.graceSec, damaged: false };
  }
}
