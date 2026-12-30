import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { EventBus } from "../src/core/EventBus.ts";
import {
  CargoStabilitySim,
  expandSpecsForGreed,
  OUTBOUND_CARGO_LAYOUT,
} from "../src/game/CargoStability.ts";
import { ComboSystem } from "../src/game/ComboSystem.ts";
import { DELIVERY_CONTRACTS } from "../src/game/Contracts.ts";
import { DeliveryLoop, type StorageLike } from "../src/game/DeliveryLoop.ts";
import { GOLDEN_FLARE_JACKPOT_COINS, getFlareSpotForContract } from "../src/game/GoldenFlare.ts";
import { WeatherSystem } from "../src/game/WeatherSystem.ts";
import {
  collectWinchAnchors,
  computeWinchPullForce,
  findBestWinchAnchor,
  WINCH_MAX_RANGE_M,
} from "../src/game/WinchSystem.ts";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import type { LightingRig } from "../src/viewer/LightingRig.ts";

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
}

function makeFakeLighting(): LightingRig {
  const sun = new THREE.DirectionalLight(0xffe7c2, 2.35);
  const hemi = new THREE.HemisphereLight(0xfff2dc, 0x3b5330, 0.62);
  const bounceFill = new THREE.DirectionalLight(0xc9b48a, 0.34);
  return {
    group: new THREE.Group(),
    sun,
    hemi,
    bounceFill,
    setMode: () => {},
    setWeatherEnv: () => {},
    setShadowSize: () => {},
    followTarget: () => {},
    dispose: () => {},
  };
}

describe("Fun Pass 1 — Winch, Greedy Over-Stack, Combos, Special Contracts & Weather", () => {
  it("finds valid tree/rock winch anchors within 24 m and computes positive pull force toward anchor", () => {
    const layout = JSON.parse(
      fs.readFileSync(path.resolve("public/data/pinefall_valley_layout.json"), "utf8"),
    ) as ValleyLayout;
    const anchors = collectWinchAnchors(layout);
    expect(anchors.length).toBeGreaterThan(100);

    const synthetic = [
      { x: 0, y: 2, z: 30, kind: "pine" as const }, // Too far (>24m)
      { x: 0, y: 2, z: -12, kind: "pine" as const }, // Behind truck
      { x: 2, y: 2, z: 14, kind: "pine" as const }, // Best ahead within 24m
    ];
    const hit = findBestWinchAnchor(synthetic, 0, 1, 0, 0, 1, WINCH_MAX_RANGE_M);
    expect(hit).not.toBeNull();
    expect(hit!.z).toBe(14);
    expect(Math.hypot(hit!.x, hit!.z)).toBeLessThanOrEqual(WINCH_MAX_RANGE_M);

    const pull = computeWinchPullForce(0, 1, 0, hit!.x, hit!.y, hit!.z, 1450);
    // Pull vector must dot positively toward the anchor.
    expect(pull.fx * (hit!.x - 0) + pull.fz * (hit!.z - 0)).toBeGreaterThan(0);
    expect(Math.hypot(pull.fx, pull.fz)).toBeGreaterThan(10000);
  });

  it("stacks greedy cargo tiers (1x / 2x / 3x) higher and scales payout multipliers cleanly", () => {
    const base = OUTBOUND_CARGO_LAYOUT.trail_pickup;
    const s1 = expandSpecsForGreed(base, 1);
    const s2 = expandSpecsForGreed(base, 2);
    const s3 = expandSpecsForGreed(base, 3);
    expect(s1.length).toBe(base.length);
    expect(s2.length).toBe(base.length * 2);
    expect(s3.length).toBe(base.length * 3);
    const maxY = (arr: typeof base) => Math.max(...arr.map((i) => i.y));
    expect(maxY(s2)).toBeGreaterThan(maxY(s1) + 0.45);
    expect(maxY(s3)).toBeGreaterThan(maxY(s2) + 0.45);

    const sim = new CargoStabilitySim();
    sim.setGreedTier(1);
    const sens1 = sim.getSensitivityMultiplier();
    sim.setGreedTier(2);
    expect(sim.getSensitivityMultiplier()).toBeCloseTo(sens1 * 1.35, 4);
    sim.setGreedTier(3);
    expect(sim.getSensitivityMultiplier()).toBeGreaterThan(sens1 * 1.7);

    // 3x Daredevil payout vs 1x Safe payout on River Station (same intact run).
    const layout = JSON.parse(
      fs.readFileSync(path.resolve("public/data/pinefall_valley_layout.json"), "utf8"),
    ) as ValleyLayout;
    const baseLoop = new DeliveryLoop(new EventBus(), layout.outposts, new MemoryStorage());
    const river = layout.outposts.find((o) => o.id === "river_station")!;
    const camp = layout.outposts.find((o) => o.id === "basecamp")!;

    baseLoop.startDelivery("trail_pickup", "river_station", 3, 1, "standard");
    baseLoop.update(10, river.x, river.z, 0);
    baseLoop.chooseReturn(false, 0);
    baseLoop.update(10, camp.x, camp.z, 0);
    const p1 = baseLoop.getLastSummary()!;

    const greedLoop = new DeliveryLoop(new EventBus(), layout.outposts, new MemoryStorage());
    greedLoop.startDelivery("trail_pickup", "river_station", 9, 3, "standard");
    greedLoop.update(10, river.x, river.z, 0);
    greedLoop.chooseReturn(false, 0);
    greedLoop.update(10, camp.x, camp.z, 0);
    const p3 = greedLoop.getLastSummary()!;

    expect(p3.coinsEarned).toBe(p1.coinsEarned * 3);
    expect(p3.timberEarned).toBe(p1.timberEarned * 3);
  });

  it("increments combo multiplier on CLOSE CALL / WINCH SAVE / AIR TIME and resets on cargo:damaged", () => {
    const combo = new ComboSystem();
    const popups: string[] = [];
    combo.setPopupHandler((ev) => popups.push(ev.label));

    expect(combo.getMultiplier()).toBe(1.0);
    // CLOSE CALL: wobble then ease off cleanly.
    combo.recordWobbleTick();
    combo.update(0.05, 4, false, 4, 0, 3);
    expect(combo.getMultiplier()).toBeCloseTo(1.25, 4);

    // WINCH SAVE
    const evWinch = combo.award("winch_save");
    expect(evWinch.awardedCoins).toBe(50); // 40 * 1.25
    expect(combo.getMultiplier()).toBeCloseTo(1.5, 4);

    // AIR TIME: airborne > 0.35 s then clean landing.
    combo.update(0.42, 0, false, 6, 0, 3);
    combo.update(0.05, 4, false, 6, 0, 3);
    expect(combo.getMultiplier()).toBeCloseTo(1.75, 4);
    expect(popups).toEqual(["CLOSE CALL!", "WINCH SAVE!", "AIR TIME!"]);
    expect(combo.getTotalBonusCoins()).toBe(30 + 50 + 75);

    // Dropping a crate resets multiplier back to x1.0.
    combo.onCargoDamaged();
    expect(combo.getMultiplier()).toBe(1.0);
  });

  it("transitions Rush Timer, Golden Flare jackpot, and Dusk Storm weather grip cleanly", () => {
    const layout = JSON.parse(
      fs.readFileSync(path.resolve("public/data/pinefall_valley_layout.json"), "utf8"),
    ) as ValleyLayout;
    const river = layout.outposts.find((o) => o.id === "river_station")!;
    const camp = layout.outposts.find((o) => o.id === "basecamp")!;

    // Rush Timer (+50% when finished under rushLimitSec) + Golden Flare bonus recorded.
    const loop = new DeliveryLoop(new EventBus(), layout.outposts, new MemoryStorage());
    loop.startDelivery("trail_pickup", "river_station", 3, 1, "rush");
    expect(loop.getRushTimeLeftSec()).toBe(DELIVERY_CONTRACTS.river_station.rushLimitSec);
    loop.recordFlareBonus(GOLDEN_FLARE_JACKPOT_COINS);
    loop.update(20, river.x, river.z, 0);
    loop.chooseReturn(false, 0);
    loop.update(20, camp.x, camp.z, 0);
    const sum = loop.getLastSummary()!;
    expect(sum.rushWon).toBe(true);
    expect(sum.flareBonusCoins).toBe(GOLDEN_FLARE_JACKPOT_COINS);
    expect(sum.coinsEarned).toBe(Math.round(DELIVERY_CONTRACTS.river_station.rewardCoins * 1.5) + GOLDEN_FLARE_JACKPOT_COINS);

    // Off-road Golden Flare spot exists for every contract.
    expect(Math.hypot(getFlareSpotForContract("river_station").x, getFlareSpotForContract("river_station").z)).toBeGreaterThan(20);
    expect(Math.hypot(getFlareSpotForContract("pine_ridge").x, getFlareSpotForContract("pine_ridge").z)).toBeGreaterThan(20);
    expect(Math.hypot(getFlareSpotForContract("summit_camp").x, getFlareSpotForContract("summit_camp").z)).toBeGreaterThan(20);
    expect(Math.hypot(getFlareSpotForContract("firewatch_peak").x, getFlareSpotForContract("firewatch_peak").z)).toBeGreaterThan(20);

    // WeatherSystem grip drops -20% in dusk_storm and restores to 1.0 in sunny.
    const weather = new WeatherSystem(new THREE.Scene(), makeFakeLighting());
    expect(weather.getMode()).toBe("sunny");
    expect(weather.getGripMultiplier()).toBe(1.0);
    weather.setMode("dusk_storm");
    expect(weather.getMode()).toBe("dusk_storm");
    expect(weather.getGripMultiplier()).toBeCloseTo(0.8, 5);
    weather.setMode("sunny");
    expect(weather.getGripMultiplier()).toBe(1.0);
    weather.dispose();
  });
});
