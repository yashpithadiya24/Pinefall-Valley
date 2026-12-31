import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EventBus } from "../src/core/EventBus.ts";
import { ACCESSORY_ANCHORS, ACCESSORY_CONFIGS, computeAccessoryPerks } from "../src/game/Accessories.ts";
import { shouldSmashBarricade } from "../src/game/BarricadeManager.ts";
import { DELIVERY_CONTRACTS } from "../src/game/Contracts.ts";
import { DAILY_MEDAL_BONUS, DailyChallengeManager, buildDailyChallenge, evaluateDailyMedal } from "../src/game/DailyChallenge.ts";
import { DeliveryLoop, type StorageLike } from "../src/game/DeliveryLoop.ts";
import { ProgressionStore } from "../src/game/ProgressionStore.ts";
import { ValleyProjectsStore } from "../src/game/ValleyProjectsStore.ts";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";

class MemStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(k: string): string | null { return this.map.get(k) ?? null; }
  setItem(k: string, v: string): void { this.map.set(k, v); }
}

describe("Fun Pass 2B — East Valley, Rebuild Projects, Barricades, Accessories & Daily Challenge", () => {
  it("persists Rebuild Projects, enforces LOCKED/BUILD/BUILT, emits events & applies permanent perks", () => {
    const storage = new MemStorage();
    const bus = new EventBus();
    const builtEvents: string[] = [];
    bus.on("project:built", (e) => builtEvents.push(e.id));

    storage.setItem("pinefall_valley_wallet_v1", JSON.stringify({ coins: 1000, timber: 0 }));
    const loop = new DeliveryLoop(bus, [], storage);
    const store = new ValleyProjectsStore(bus, storage);

    expect(store.getStatus("east_gorge_bridge", loop.getWallet().coins)).toBe("BUILD");
    expect(store.getStatus("basecamp_overhaul", 200)).toBe("LOCKED");
    expect(store.getPayoutMultiplier()).toBe(1.0);
    expect(store.getBoostRechargeMultiplier()).toBe(1.0);

    expect(store.build("east_gorge_bridge", (c, t) => loop.spend(c, t))).toBe(true);
    expect(store.build("basecamp_overhaul", (c, t) => loop.spend(c, t))).toBe(true);
    expect(store.build("east_gorge_bridge", (c, t) => loop.spend(c, t))).toBe(false); // No double spend
    expect(store.getStatus("east_gorge_bridge", 0)).toBe("BUILT");
    expect(store.getPayoutMultiplier()).toBeCloseTo(1.15, 4);
    expect(store.getBoostRechargeMultiplier()).toBeCloseTo(1.25, 4);
    expect(builtEvents).toEqual(["east_gorge_bridge", "basecamp_overhaul"]);
    expect(loop.getWallet().coins).toBe(50);

    // Reload from storage verifies persistence.
    const reloaded = new ValleyProjectsStore(null, storage);
    expect(reloaded.isBuilt("east_gorge_bridge")).toBe(true);
    expect(reloaded.isBuilt("basecamp_overhaul")).toBe(true);
    expect(reloaded.isBuilt("summit_rockslide")).toBe(false);
    reloaded.reset();
    expect(reloaded.isBuilt("east_gorge_bridge")).toBe(false);
  });

  it("generates deterministic daily challenges, awards one-time medal bonuses & tracks streak", () => {
    const a = buildDailyChallenge("2026-12-30");
    const b = buildDailyChallenge("2026-12-30");
    expect(a).toEqual(b);
    expect(a.goldSec).toBeLessThan(a.silverSec);
    expect(a.silverSec).toBeLessThan(a.bronzeSec);

    expect(evaluateDailyMedal(a, a.goldSec - 5)).toBe("gold");
    expect(evaluateDailyMedal(a, a.silverSec)).toBe("silver");
    expect(evaluateDailyMedal(a, a.bronzeSec)).toBe("bronze");
    expect(evaluateDailyMedal(a, a.bronzeSec + 20)).toBe("none");

    const storage = new MemStorage();
    const mgr = new DailyChallengeManager(storage);
    const r1 = mgr.recordCompletion("2026-12-30", a.goldSec - 1);
    expect(r1).toEqual({ medal: "gold", bonusCoins: DAILY_MEDAL_BONUS.gold, streak: 1 });
    // Second run on the same day does NOT pay the bonus again.
    const r2 = mgr.recordCompletion("2026-12-30", a.goldSec - 1);
    expect(r2.bonusCoins).toBe(0);
    expect(r2.streak).toBe(1);
    // Next consecutive day increments streak to 2.
    const r3 = mgr.recordCompletion("2026-12-31", buildDailyChallenge("2026-12-31").silverSec);
    expect(r3.medal).toBe("silver");
    expect(r3.bonusCoins).toBe(DAILY_MEDAL_BONUS.silver);
    expect(r3.streak).toBe(2);
  });

  it("wires East Valley routes, Timber Mill contract, barricade smash rules & accessory perks", () => {
    const layout = JSON.parse(fs.readFileSync(path.resolve("public/data/pinefall_valley_layout.json"), "utf8")) as ValleyLayout;
    const ids = new Set(layout.routes.map((r) => r.id));
    expect(ids.has("leg5_safe")).toBe(true);
    expect(ids.has("leg5_risky")).toBe(true);
    expect(ids.has("leg6_safe")).toBe(true);
    expect(ids.has("express_steel")).toBe(true);
    expect(ids.has("shortcut_east")).toBe(true);
    expect(DELIVERY_CONTRACTS.timber_mill.rewardCoins).toBe(300);

    // Barricade smash thresholds.
    expect(shouldSmashBarricade(3.0, false, false)).toBe(false);
    expect(shouldSmashBarricade(7.5, false, false)).toBe(true);
    expect(shouldSmashBarricade(2.0, true, false)).toBe(true);
    expect(shouldSmashBarricade(0.5, false, true)).toBe(true);

    // Accessory perks & ProgressionStore persistence.
    const storage = new MemStorage();
    storage.setItem("pinefall_valley_wallet_v1", JSON.stringify({ coins: 1000, timber: 0 }));
    const loop = new DeliveryLoop(new EventBus(), [], storage);
    const prog = new ProgressionStore(storage);
    expect(prog.buyAccessory("roof_lightbar", (c, t) => loop.spend(c, t))).toBe(true);
    expect(prog.buyAccessory("snorkel_exhaust", (c, t) => loop.spend(c, t))).toBe(true);
    expect(prog.buyAccessory("heavy_bullbar", (c, t) => loop.spend(c, t))).toBe(true);
    expect(loop.getWallet().coins).toBe(1000 - ACCESSORY_CONFIGS.roof_lightbar.costCoins - ACCESSORY_CONFIGS.snorkel_exhaust.costCoins - ACCESSORY_CONFIGS.heavy_bullbar.costCoins);

    prog.toggleAccessory("trail_pickup", "roof_lightbar");
    prog.toggleAccessory("trail_pickup", "snorkel_exhaust");
    prog.toggleAccessory("trail_pickup", "heavy_bullbar");
    const perks = computeAccessoryPerks(prog.getEquippedAccessories("trail_pickup"));
    expect(perks).toEqual({ floodlightBoost: true, mudDragPenaltyMult: 0.6, bullbarEquipped: true, collisionShockMult: 0.5 });
    expect(ACCESSORY_ANCHORS.timber_truck.roof_lightbar.y).toBeGreaterThan(2.3);

    const reloaded = new ProgressionStore(storage);
    expect(reloaded.getEquippedAccessories("trail_pickup")).toHaveLength(3);
  });
});
