import fs from "node:fs";
import path from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import { EventBus } from "../src/core/EventBus.ts";
import { CargoStabilitySim, WOBBLE_GRACE_SEC } from "../src/game/CargoManager.ts";
import { DELIVERY_CONTRACTS, SALVAGE_BONUS_MULTIPLIER } from "../src/game/Contracts.ts";
import { DeliveryLoop, type StorageLike } from "../src/game/DeliveryLoop.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER, VEHICLE_WORLD_SCALE } from "../src/game/VehicleConfigs.ts";
import { FIXED_DT, PhysicsWorld, ensureRapierInit } from "../src/physics/PhysicsWorld.ts";
import { VehicleController } from "../src/physics/VehicleController.ts";

const LAYOUT_PATH = path.resolve("public/data/pinefall_valley_layout.json");
let layout: ValleyLayout;

beforeAll(async () => {
  await ensureRapierInit();
  layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as ValleyLayout;
});

function makeMemStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
  };
}

function makeSlopeLayout(angleDeg: number): ValleyLayout {
  const rows = 33;
  const cols = 33;
  const cell = 5;
  const slope = Math.tan((angleDeg * Math.PI) / 180);
  const heights: number[] = new Array(rows * cols);
  for (let iz = 0; iz < rows; iz++) {
    const z = -80 + iz * cell;
    for (let ix = 0; ix < cols; ix++) {
      heights[iz * cols + ix] = Math.max(0, 10 + (z + 80) * slope);
    }
  }
  return {
    ...layout,
    worldSizeM: 160,
    heightfield: { rows, cols, cellSize: cell, originX: -80, originZ: -80, heights },
    structures: [],
    hazards: [],
    hazardZones: [],
    wildlife: [],
    instances: {
      pine_tree_a: [],
      pine_tree_b: [],
      cliff_rock: [],
      fence_post_rail: [],
      bush_cluster: [],
      grass_tuft: [],
      wildflower_patch: [],
      roadside_stone: [],
    },
    river: { ...layout.river, lowerPoints: [], upperPoints: [] },
  };
}

describe("Step 2B playtest tuning (0.78x scale, off-road speeds, hill load)", () => {
  it("caps flat top speeds to chunky off-road ranges and slows measurably uphill", () => {
    expect(VEHICLE_WORLD_SCALE).toBeCloseTo(0.78, 3);
    const flat = new PhysicsWorld(makeSlopeLayout(0));
    const hill = new PhysicsWorld(makeSlopeLayout(12));
    try {
      const flatMax: Record<string, number> = {};
      const hillMax: Record<string, number> = {};

      for (const id of VEHICLE_ORDER) {
        const cfg = VEHICLE_CONFIGS[id];
        const vFlat = new VehicleController(flat, cfg, { x: 0, y: 10.6, z: -55 }, 0);
        for (let i = 0; i < 360; i++) {
          flat.step(FIXED_DT, (dt) => vFlat.fixedUpdate(dt, { throttle: 1, steer: 0, handbrake: false }));
        }
        flatMax[id] = vFlat.getTelemetry().speedMps * 3.6;
        vFlat.dispose();

        const startZ = -55;
        const startY = hill.sampleGroundHeight(0, startZ) + 0.6;
        const vHill = new VehicleController(hill, cfg, { x: 0, y: startY, z: startZ }, 0);
        for (let i = 0; i < 360; i++) {
          hill.step(FIXED_DT, (dt) => vHill.fixedUpdate(dt, { throttle: 1, steer: 0, handbrake: false }));
        }
        hillMax[id] = vHill.getTelemetry().speedMps * 3.6;
        vHill.dispose();

        // Still climbing without stalling on 12 deg grade, noticeably slower than flat top speed.
        expect(hillMax[id], `${id} climbs 12 deg`).toBeGreaterThan(8);
        expect(hillMax[id], `${id} slows uphill vs flat`).toBeLessThan(flatMax[id] * 0.85);
      }

      expect(flatMax.trail_pickup).toBeGreaterThanOrEqual(22);
      expect(flatMax.trail_pickup).toBeLessThanOrEqual(29);
      expect(flatMax.mud_buggy).toBeGreaterThanOrEqual(26);
      expect(flatMax.mud_buggy).toBeLessThanOrEqual(33);
      expect(flatMax.timber_truck).toBeGreaterThanOrEqual(17);
      expect(flatMax.timber_truck).toBeLessThanOrEqual(23);
      expect(RAPIER.World).toBeDefined();
    } finally {
      flat.dispose();
      hill.dispose();
    }
  });
});

describe("CargoManager 0.22 s wobble-save grace", () => {
  it("saves cargo during brief shock (< 0.22 s) and damages cargo on sustained shock (> 0.22 s)", () => {
    const sim = new CargoStabilitySim();
    sim.reset(3);
    const highShock = { lateralAccel: 14, longAccel: 0, verticalAccel: 0, rollDeg: 0, isFlipped: false };
    const calm = { lateralAccel: 0, longAccel: 0, verticalAccel: 0, rollDeg: 0, isFlipped: false };

    // 0.16 s spike (< 0.22 s) should wobble but cause ZERO damage once eased off.
    let wobbles = 0;
    for (let i = 0; i < 10; i++) {
      const r = sim.step(0.016, highShock);
      if (r.wobbling) wobbles++;
      expect(r.damaged).toBe(false);
    }
    expect(wobbles).toBeGreaterThan(0);
    for (let i = 0; i < 15; i++) sim.step(0.016, calm);
    expect(sim.intact).toBe(3);

    // Sustained shock > 0.22 s drops 1 cargo unit cleanly.
    let damagedCount = 0;
    const steps = Math.ceil((WOBBLE_GRACE_SEC + 0.08) / 0.02);
    for (let i = 0; i < steps; i++) {
      if (sim.step(0.02, highShock).damaged) damagedCount++;
    }
    expect(damagedCount).toBe(1);
    expect(sim.intact).toBe(2);
  });
});

describe("DeliveryLoop out-and-back state machine & salvage bonus", () => {
  it("transitions BASECAMP -> OUTBOUND -> UNLOAD_CHOICE -> RETURN -> SUMMARY with +40% salvage payout", () => {
    const bus = new EventBus();
    const phases: string[] = [];
    bus.on("delivery:state", (e) => phases.push(e.phase));
    const loop = new DeliveryLoop(bus, layout.outposts, makeMemStorage());

    expect(loop.getPhase()).toBe("BASECAMP");
    loop.startDelivery("trail_pickup", "river_station", 3);
    expect(loop.getPhase()).toBe("OUTBOUND");
    expect(loop.getTargetId()).toBe("river_station");

    const river = layout.outposts.find((o) => o.id === "river_station")!;
    const camp = layout.outposts.find((o) => o.id === "basecamp")!;
    // Halfway approach does not trigger arrival yet.
    expect(loop.update(10, (river.x + camp.x) * 0.5, (river.z + camp.z) * 0.5, 3.0)).toBeNull();
    expect(loop.getSnapshot().progressPct).toBeGreaterThan(25);

    // Slow arrival at River Station triggers UNLOAD_CHOICE.
    expect(loop.update(10, river.x, river.z, 1.5)).toBe("UNLOAD_CHOICE");
    loop.chooseReturn(true, 2);
    expect(loop.getPhase()).toBe("RETURN");
    expect(loop.getTargetId()).toBe("basecamp");

    // Slow return to Basecamp completes with +40% salvage payout at 100% integrity.
    expect(loop.update(15, camp.x, camp.z, 1.0)).toBe("SUMMARY");
    const summary = loop.getLastSummary()!;
    const base = DELIVERY_CONTRACTS.river_station;
    expect(summary.coinsEarned).toBe(Math.round(base.rewardCoins * SALVAGE_BONUS_MULTIPLIER));
    expect(summary.timberEarned).toBe(Math.round(base.rewardTimber * SALVAGE_BONUS_MULTIPLIER));
    expect(summary.intactPct).toBe(100);
    expect(loop.getWallet().coins).toBe(summary.coinsEarned);
    expect(phases).toEqual(["OUTBOUND", "UNLOAD_CHOICE", "RETURN", "SUMMARY"]);
  });
});
