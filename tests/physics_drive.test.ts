import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import { EventBus } from "../src/core/EventBus.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "../src/game/VehicleConfigs.ts";
import { FIXED_DT, PhysicsWorld, ensureRapierInit, sampleHeightfieldBilinear } from "../src/physics/PhysicsWorld.ts";
import { VehicleController } from "../src/physics/VehicleController.ts";

const LAYOUT_PATH = path.resolve("public/data/pinefall_valley_layout.json");
let layout: ValleyLayout;

beforeAll(async () => {
  await ensureRapierInit();
  layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as ValleyLayout;
});

describe("Pinefall Valley 480x480m Rapier3D PhysicsWorld", () => {
  it("matches 193x193 heightfield within +-0.08 m at all 5 outposts & asymmetric slope points", () => {
    const pw = new PhysicsWorld(layout);
    try {
      const checks: Array<[string, number, number]> = [
        ["Basecamp", 0, 172],
        ["River Station", 26, 44],
        ["Pine Ridge", -126, -42],
        ["Summit Camp", 118, -96],
        ["Firewatch Peak", -16, -178],
        ["West slope", -165, 25],
        ["East high slope", 150, -75],
        ["South mud shoulder", 38, 128],
        ["North ridge", -10, -205],
      ];
      for (const [label, x, z] of checks) {
        const expected = sampleHeightfieldBilinear(layout.heightfield, x, z);
        const hit = pw.raycastDown(x, 80, z, 130);
        expect(hit, `${label} (${x}, ${z}) raycast`).not.toBeNull();
        expect(Math.abs(hit!.y - expected), `${label} hit=${hit!.y} expected=${expected}`).toBeLessThanOrEqual(0.08);
      }
    } finally {
      pw.dispose();
    }
  });

  it("aligns static colliders for river bridges, log beam, steel bridge, ramp jump & basecamp dock", () => {
    const pw = new PhysicsWorld(layout);
    try {
      const wfHit = pw.raycastDown(-42.6, 20, -14.0, 30);
      expect(wfHit).not.toBeNull();
      expect(Math.abs(wfHit!.y - 4.0)).toBeLessThanOrEqual(0.08);

      const safeHit = pw.raycastDown(-20.0, 20, 44.0, 30);
      expect(safeHit).not.toBeNull();
      expect(Math.abs(safeHit!.y - 4.0)).toBeLessThanOrEqual(0.08);

      const logHit = pw.raycastDown(-92.0, 25, 2.0, 35);
      expect(logHit).not.toBeNull();
      expect(Math.abs(logHit!.y - 10.6)).toBeLessThanOrEqual(0.08);

      const steelHit = pw.raycastDown(48.0, 20, 136.0, 25);
      // Before Rebuild, the East Gorge river span is uncrossed (open drop below deckY=5.0).
      expect(steelHit === null || steelHit.y < 4.2).toBe(true);

      const ramp = layout.hazards.find((h) => h.id === "ramp_launch")!;
      const rampHit = pw.raycastDown(ramp.x, 30, ramp.z, 35);
      expect(rampHit).not.toBeNull();
      expect(rampHit!.y).toBeGreaterThan(12.4); // Sloped deck solidly above 12.0 pad

      const dockHit = pw.raycastDown(18, 20, 168, 30);
      expect(dockHit).not.toBeNull();
      expect(Math.abs(dockHit!.y - 3.0)).toBeLessThanOrEqual(0.08);
    } finally {
      pw.dispose();
    }
  });

  it("detects river water plunge below water_y - 0.9 m and leaves dry pads clear", () => {
    const pw = new PhysicsWorld(layout);
    try {
      const loWater = layout.river.lowerWaterY;
      const hiWater = layout.river.upperWaterY;
      const wf = layout.river.waterfallPoint;
      expect(pw.isSubmergedInWater(-34, loWater - 1.1, 18)).toBe(true);
      expect(pw.isSubmergedInWater(-34, loWater - 0.4, 18)).toBe(false);
      expect(pw.isSubmergedInWater(wf.x, hiWater - 1.1, wf.z - 12.7)).toBe(true);
      expect(pw.isSubmergedInWater(0, 3.0, 172)).toBe(false);
      expect(pw.isSubmergedInWater(-16, 40.0, -178)).toBe(false);
    } finally {
      pw.dispose();
    }
  });
});

describe("Hero Vehicle Controllers (pickup, mud buggy, timber truck)", () => {
  it("spawns, settles cleanly at Basecamp (z=172), accelerates along +Z, and recovers cleanly", () => {
    const pw = new PhysicsWorld(layout);
    try {
      for (const id of VEHICLE_ORDER) {
        const cfg = VEHICLE_CONFIGS[id];
        const veh = new VehicleController(pw, cfg, { x: 0, y: 3.15, z: 172 }, 0);
        try {
          for (let i = 0; i < 60; i++) {
            pw.step(FIXED_DT, (dt) => veh.fixedUpdate(dt, { throttle: 0, steer: 0, handbrake: false }));
          }
          const settled = veh.getTelemetry();
          expect(settled.position.y).toBeGreaterThan(2.85);
          expect(settled.position.y).toBeLessThan(3.45);
          expect(settled.groundedWheels).toBe(cfg.wheels.length);
          expect(settled.isFlipped).toBe(false);

          const startZ = settled.position.z;
          for (let i = 0; i < 90; i++) {
            pw.step(FIXED_DT, (dt) => veh.fixedUpdate(dt, { throttle: 1, steer: 0, handbrake: false }));
          }
          const after = veh.getTelemetry();
          expect(after.position.z - startZ).toBeGreaterThan(2.0);
          expect(after.speedMps).toBeGreaterThan(2.5);
          expect(after.position.y).toBeGreaterThan(2.8);

          const safe = pw.findNearestSafeRoadPoint(after.position.x, after.position.z);
          veh.recover(safe, safe.yaw);
          const rec = veh.getTelemetry();
          expect(rec.position.y).toBeCloseTo(safe.y + 1.2, 2);
          expect(Math.abs(rec.speedMps)).toBeLessThan(0.05);
        } finally {
          veh.dispose();
        }
      }
    } finally {
      pw.dispose();
    }
  });

  it("EventBus delivers typed vehicle and mode events cleanly", () => {
    const bus = new EventBus();
    const seen: string[] = [];
    const off = bus.on("vehicle:swapped", (p) => seen.push(`swap:${p.vehicleId}`));
    bus.on("vehicle:horn", (p) => seen.push(`horn:${p.vehicleId}`));
    bus.on("vehicle:recovered", (p) => seen.push(`rec:${p.reason}`));
    bus.on("mode:changed", (p) => seen.push(`mode:${p.mode}`));
    bus.emit("vehicle:swapped", { vehicleId: "mud_buggy", label: "4x4 Mud Buggy" });
    off();
    bus.emit("vehicle:swapped", { vehicleId: "timber_truck", label: "Timber Cargo Truck" });
    bus.emit("vehicle:horn", { vehicleId: "mud_buggy", position: { x: 0, y: 3, z: 172 } });
    bus.emit("vehicle:recovered", { vehicleId: "mud_buggy", reason: "water" });
    bus.emit("mode:changed", { mode: "viewer" });
    expect(seen).toEqual(["swap:mud_buggy", "horn:mud_buggy", "rec:water", "mode:viewer"]);
  });
});
