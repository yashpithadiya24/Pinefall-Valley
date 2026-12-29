import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import { EventBus } from "../src/core/EventBus.ts";
import { ECO_WILDLIFE_BONUS_COINS, TrailStateLedger } from "../src/game/TrailStateLedger.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "../src/game/VehicleConfigs.ts";
import { FIXED_DT, PhysicsWorld, ensureRapierInit } from "../src/physics/PhysicsWorld.ts";
import { VehicleController } from "../src/physics/VehicleController.ts";

const LAYOUT_PATH = path.resolve("public/data/pinefall_valley_layout.json");
let layout: ValleyLayout;

beforeAll(async () => {
  await ensureRapierInit();
  layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as ValleyLayout;
});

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

describe("Step 2C Hill-Climb Guarantee (12 deg uphill)", () => {
  it("all 3 hero vehicles climb a 12 deg grade steadily (>= 6 km/h after 3.0 s)", () => {
    const hill = new PhysicsWorld(makeSlopeLayout(12));
    try {
      for (const id of VEHICLE_ORDER) {
        const cfg = VEHICLE_CONFIGS[id];
        const startZ = -55;
        const startY = hill.sampleGroundHeight(0, startZ) + 0.55;
        const veh = new VehicleController(hill, cfg, { x: 0, y: startY, z: startZ }, 0);
        try {
          for (let i = 0; i < 180; i++) {
            hill.step(FIXED_DT, (dt) => veh.fixedUpdate(dt, { throttle: 1, steer: 0, handbrake: false }));
          }
          const kmh = veh.getTelemetry().speedMps * 3.6;
          expect(kmh, `${id} uphill speed km/h`).toBeGreaterThanOrEqual(6);
          expect(veh.getTelemetry().position.z - startZ, `${id} uphill travel`).toBeGreaterThan(2.5);
        } finally {
          veh.dispose();
        }
      }
    } finally {
      hill.dispose();
    }
  });
});

describe("Living TrailStateLedger persistence & reset", () => {
  it("records all 5 outbound hazard mutations, awards +25 c wildlife bonus, persists into RETURN, and resets", () => {
    const bus = new EventBus();
    const mutations: string[] = [];
    const bonuses: number[] = [];
    bus.on("hazard:mutated", (e) => mutations.push(`${e.kind}:${e.id}`));
    bus.on("wildlife:shooed", (e) => bonuses.push(e.bonusCoins));

    const ledger = new TrailStateLedger(bus);
    expect(ledger.recordBridgeWear("bridge_wf", "timber_truck", [0, 1, 2, 3])).toBe(true);
    expect(ledger.recordBridgeWear("bridge_wf", "trail_pickup", [0])).toBe(false); // idempotent
    expect(ledger.getBridge("bridge_wf")?.wearLevel).toBe(1.5);

    expect(ledger.recordMudDeepened()).toBe(true);
    expect(ledger.mudDragExtra).toBeCloseTo(0.3, 4);

    expect(ledger.recordLandslide([{ x: -12, y: 16, z: -74, rotY: 0.4, scale: 1.2, variant: "a" }])).toBe(true);
    expect(ledger.boulders.length).toBe(1);

    expect(ledger.setWaterfallSpray(true)).toBe(true);
    expect(ledger.inWaterfallSpray).toBe(true);
    expect(ledger.waterfallEnteredCount).toBe(1);

    expect(ledger.shooWildlife("grizzly_bank")).toBe(true);
    expect(ledger.shooWildlife("grizzly_bank")).toBe(false);
    expect(bonuses).toEqual([ECO_WILDLIFE_BONUS_COINS]);
    expect(mutations.length).toBe(5);

    const snap = ledger.serialize();
    expect(snap.mudDeepened).toBe(true);
    expect(snap.landslideTriggered).toBe(true);
    expect(snap.wildlife.find((w) => w.id === "grizzly_bank")?.shooed).toBe(true);

    // Resets cleanly for next delivery.
    ledger.reset();
    expect(ledger.mudDeepened).toBe(false);
    expect(ledger.mudDragExtra).toBe(0);
    expect(ledger.landslideTriggered).toBe(false);
    expect(ledger.boulders.length).toBe(0);
    expect(ledger.getBridge("bridge_wf")?.crossedOutbound).toBe(false);
    expect(ledger.getWildlife("grizzly_bank")?.shooed).toBe(false);
  });
});
