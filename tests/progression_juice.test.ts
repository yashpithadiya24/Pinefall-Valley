import { describe, expect, it } from "vitest";
import { EventBus } from "../src/core/EventBus.ts";
import { CargoStabilitySim, WOBBLE_GRACE_SEC } from "../src/game/CargoStability.ts";
import { DeliveryLoop, type StorageLike } from "../src/game/DeliveryLoop.ts";
import { computeCompassHeading, MAX_DUST_PARTICLES, ParticlePoolSim } from "../src/game/DriveJuice.ts";
import {
  computeDeliveryStars,
  ProgressionStore,
  UPGRADE_CONFIGS,
  VEHICLE_UNLOCK_COSTS,
} from "../src/game/ProgressionStore.ts";

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe("Step 3A — ProgressionStore, upgrades, stars, DriveJuice & compass", () => {
  it("handles vehicle unlocks, coin/timber spending, sandbox toggle, persistence, and reset", () => {
    const storage = new MemoryStorage();
    const bus = new EventBus();
    const loop = new DeliveryLoop(bus, [], storage);
    const store = new ProgressionStore(storage);

    expect(store.isVehicleUnlocked("trail_pickup")).toBe(true);
    expect(store.isVehicleUnlocked("mud_buggy")).toBe(false);
    expect(store.isVehicleUnlocked("timber_truck")).toBe(false);
    expect(VEHICLE_UNLOCK_COSTS.mud_buggy).toEqual({ coins: 200, timber: 20 });
    expect(VEHICLE_UNLOCK_COSTS.timber_truck).toEqual({ coins: 450, timber: 45 });

    // Insufficient funds must not unlock or spend.
    expect(store.unlockVehicle("mud_buggy", (c, t) => loop.spend(c, t))).toBe(false);
    expect(store.isVehicleUnlocked("mud_buggy")).toBe(false);

    // Seed wallet cleanly via spend/bonus helpers matching gameplay flow.
    loop.addBonusCoins(700);
    // Give timber via storage wallet update mimicking completed deliveries.
    storage.setItem("pinefall_valley_wallet_v1", JSON.stringify({ coins: 700, timber: 70 }));
    const fundedLoop = new DeliveryLoop(bus, [], storage);

    expect(store.unlockVehicle("mud_buggy", (c, t) => fundedLoop.spend(c, t))).toBe(true);
    expect(fundedLoop.getWallet()).toEqual({ coins: 500, timber: 50 });

    expect(store.unlockVehicle("timber_truck", (c, t) => fundedLoop.spend(c, t))).toBe(true);
    expect(fundedLoop.getWallet()).toEqual({ coins: 50, timber: 5 });

    // Reload from storage verifies persistence.
    const reloaded = new ProgressionStore(storage);
    expect(reloaded.isVehicleUnlocked("mud_buggy")).toBe(true);
    expect(reloaded.isVehicleUnlocked("timber_truck")).toBe(true);

    // Reset clears unlocks, upgrades, sandbox, and contract records.
    reloaded.setSandboxUnlockAll(true);
    reloaded.recordContractCompletion("river_station", 100, true, 64);
    reloaded.reset();
    expect(reloaded.isVehicleUnlocked("mud_buggy")).toBe(false);
    expect(reloaded.isVehicleUnlocked("timber_truck")).toBe(false);
    expect(reloaded.getSnapshot().sandboxUnlockAll).toBe(false);
    expect(reloaded.getContractRecord("river_station")).toEqual({ stars: 0, bestTimeSec: null });

    // Sandbox unlocks everything without spending coins.
    reloaded.setSandboxUnlockAll(true);
    expect(reloaded.isVehicleUnlocked("timber_truck")).toBe(true);
    expect(fundedLoop.getWallet()).toEqual({ coins: 50, timber: 5 });
  });

  it("applies exact garage upgrade costs and stat multipliers, including Cargo Straps Lv 3", () => {
    const storage = new MemoryStorage();
    storage.setItem("pinefall_valley_wallet_v1", JSON.stringify({ coins: 2000, timber: 0 }));
    const loop = new DeliveryLoop(new EventBus(), [], storage);
    const store = new ProgressionStore(storage);

    expect(UPGRADE_CONFIGS.mudTires.costs).toEqual([80, 160, 260]);
    expect(UPGRADE_CONFIGS.cargoStraps.costs).toEqual([80, 160, 260]);
    expect(UPGRADE_CONFIGS.turboLowGear.costs).toEqual([100, 200, 320]);

    for (let i = 0; i < 3; i++) {
      expect(store.buyUpgrade("mudTires", (c, t) => loop.spend(c, t))).toBe(true);
      expect(store.buyUpgrade("cargoStraps", (c, t) => loop.spend(c, t))).toBe(true);
      expect(store.buyUpgrade("turboLowGear", (c, t) => loop.spend(c, t))).toBe(true);
    }
    expect(store.getNextUpgradeCost("mudTires")).toBeNull();
    expect(store.buyUpgrade("mudTires", (c, t) => loop.spend(c, t))).toBe(false);
    // Total spent: (80+160+260) * 2 + (100+200+320) = 500 + 500 + 620 = 1620
    expect(loop.getWallet().coins).toBe(380);

    const mods = store.getUpgradeModifiers();
    expect(mods.mudDragReduction).toBeCloseTo(0.45, 5);
    expect(mods.wetGripBonus).toBeCloseTo(1.24, 5);
    expect(mods.graceBonusSec).toBeCloseTo(0.24, 5);
    expect(mods.shockToleranceMult).toBeCloseTo(1.42, 5);
    expect(mods.uphillTorqueMult).toBeCloseTo(1.36, 5);
    expect(mods.topSpeedMult).toBeCloseTo(1.21, 5);

    // Verify CargoStabilitySim uses Lv 3 straps grace & tolerance.
    const sim = new CargoStabilitySim();
    sim.setStrapsUpgrade(3);
    sim.reset(3);
    expect(sim.getGraceSec()).toBeCloseTo(WOBBLE_GRACE_SEC + 0.24, 5);
    expect(sim.getShockTolerance()).toBeCloseTo(1.42, 5);

    // Moderate shock (14 m/s^2 lat) is absorbed by Lv 3 straps.
    const absorbed = sim.step(0.5, { lateralAccel: 14, longAccel: 0, verticalAccel: 0, rollDeg: 0, isFlipped: false });
    expect(absorbed.wobbling).toBe(false);
    expect(sim.intact).toBe(3);

    // Strong shock (20 m/s^2 lat) held 0.35s (> 0.22s base, < 0.46s Lv3) causes 0 damage.
    for (let i = 0; i < 7; i++) {
      sim.step(0.05, { lateralAccel: 20, longAccel: 0, verticalAccel: 0, rollDeg: 0, isFlipped: false });
    }
    expect(sim.intact).toBe(3);
    // Holding past 0.46s damages 1 crate.
    for (let i = 0; i < 3; i++) {
      sim.step(0.05, { lateralAccel: 20, longAccel: 0, verticalAccel: 0, rollDeg: 0, isFlipped: false });
    }
    expect(sim.intact).toBe(2);
  });

  it("computes 3-star ratings and retains best stars & fastest time per outpost", () => {
    expect(computeDeliveryStars(55, false)).toBe(1);
    expect(computeDeliveryStars(75, false)).toBe(2);
    expect(computeDeliveryStars(100, false)).toBe(2);
    expect(computeDeliveryStars(99, true)).toBe(2);
    expect(computeDeliveryStars(100, true)).toBe(3);

    const store = new ProgressionStore(new MemoryStorage());
    const first = store.recordContractCompletion("pine_ridge", 100, true, 132);
    expect(first).toEqual({ stars: 3, bestTimeSec: 132 });
    // Worse star run with faster time returns this run's stars (1) while keeping stored max (3) & updating best time.
    const second = store.recordContractCompletion("pine_ridge", 60, false, 118);
    expect(second).toEqual({ stars: 1, bestTimeSec: 118 });
    // Slower run keeps prior faster record.
    const third = store.recordContractCompletion("pine_ridge", 80, false, 150);
    expect(third).toEqual({ stars: 2, bestTimeSec: 118 });
    expect(store.getContractRecord("pine_ridge")).toEqual({ stars: 3, bestTimeSec: 118 });
  });

  it("keeps DriveJuice particle pool bounded and computes accurate compass angles", () => {
    const pool = new ParticlePoolSim(MAX_DUST_PARTICLES);
    for (let frame = 0; frame < 500; frame++) {
      pool.spawn(frame * 0.1, 1, 0, 0, 1, 0, 0.7, frame % 3 === 0 ? "mud" : frame % 3 === 1 ? "spray" : "dirt");
      pool.step(1 / 60);
      expect(pool.activeCount).toBeLessThanOrEqual(MAX_DUST_PARTICLES);
      expect(pool.positions.length).toBe(MAX_DUST_PARTICLES * 3);
    }
    pool.reset();
    expect(pool.activeCount).toBe(0);

    // Facing +Z (driver right is -X in Y-up coords).
    expect(computeCompassHeading(0, 1, 0, 10)).toBeCloseTo(0, 5); // Ahead
    expect(computeCompassHeading(0, 1, -10, 0)).toBeCloseTo(Math.PI / 2, 5); // Right
    expect(computeCompassHeading(0, 1, 10, 0)).toBeCloseTo(-Math.PI / 2, 5); // Left
    expect(Math.abs(computeCompassHeading(0, 1, 0, -10))).toBeCloseTo(Math.PI, 5); // Behind

    // Facing -Z (Basecamp spawn; driver right is +X).
    expect(computeCompassHeading(0, -1, 10, 0)).toBeCloseTo(Math.PI / 2, 5);
    expect(computeCompassHeading(0, -1, -10, 0)).toBeCloseTo(-Math.PI / 2, 5);
  });
});
