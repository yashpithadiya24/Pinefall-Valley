import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import { EventBus } from "../src/core/EventBus.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "../src/game/VehicleConfigs.ts";
import {
  FIXED_DT,
  PhysicsWorld,
  ensureRapierInit,
  sampleHeightfieldBilinear,
} from "../src/physics/PhysicsWorld.ts";
import { VehicleController } from "../src/physics/VehicleController.ts";

const LAYOUT_PATH = path.resolve("public/data/pinefall_valley_layout.json");
let layout: ValleyLayout;

beforeAll(async () => {
  await ensureRapierInit();
  layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as ValleyLayout;
});

describe("Pinefall Valley Rapier3D PhysicsWorld", () => {
  it("matches JSON heightfield within +-0.08 m at all 4 outposts & asymmetric slope points", () => {
    const pw = new PhysicsWorld(layout);
    try {
      const checks: Array<[string, number, number]> = [
        ["Basecamp", 0, 116],
        ["River Station", 16, 18],
        ["Pine Ridge", -92, -48],
        ["Summit Camp", 84, -94],
        // Asymmetric off-axis points catch any row-major/col-major transpose or X/Z flip.
        ["West slope", -115, 25],
        ["East high slope", 110, -75],
        ["South mud shoulder", 28, 86],
        ["North ridge", -10, -125],
      ];

      for (const [label, x, z] of checks) {
        const expected = sampleHeightfieldBilinear(layout.heightfield, x, z);
        const hit = pw.raycastDown(x, 60, z, 100);
        expect(hit, `${label} (${x}, ${z}) raycast`).not.toBeNull();
        expect(Math.abs(hit!.y - expected), `${label} hit=${hit!.y} expected=${expected}`).toBeLessThanOrEqual(0.08);
      }
    } finally {
      pw.dispose();
    }
  });

  it("aligns static box colliders for both 24 m bridges (deck Y=4.0 m) and basecamp_dock (Y=3.0 m)", () => {
    const pw = new PhysicsWorld(layout);
    try {
      const wfHit = pw.raycastDown(-29.94, 20, -8.0, 30);
      expect(wfHit).not.toBeNull();
      expect(Math.abs(wfHit!.y - 4.0)).toBeLessThanOrEqual(0.08);

      const safeHit = pw.raycastDown(-17.3, 20, 27.26, 30);
      expect(safeHit).not.toBeNull();
      expect(Math.abs(safeHit!.y - 4.0)).toBeLessThanOrEqual(0.08);

      const dockHit = pw.raycastDown(18, 20, 112, 30);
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
      expect(pw.isSubmergedInWater(-22, loWater - 1.1, 16)).toBe(true);
      expect(pw.isSubmergedInWater(-22, loWater - 0.4, 16)).toBe(false);
      expect(pw.isSubmergedInWater(-32, hiWater - 1.1, -44.2)).toBe(true);
      expect(pw.isSubmergedInWater(0, 3.0, 116)).toBe(false);
    } finally {
      pw.dispose();
    }
  });
});

describe("Hero Vehicle Controllers (pickup, mud buggy, timber truck)", () => {
  it("spawns, settles cleanly at Basecamp, and accelerates forward along +Z under throttle", () => {
    const pw = new PhysicsWorld(layout);
    try {
      for (const id of VEHICLE_ORDER) {
        const cfg = VEHICLE_CONFIGS[id];
        const veh = new VehicleController(pw, cfg, { x: 0, y: 3.15, z: 116 }, 0);
        try {
          // Settle for 1.0 s with no input.
          for (let i = 0; i < 60; i++) {
            pw.step(FIXED_DT, (dt) => veh.fixedUpdate(dt, { throttle: 0, steer: 0, handbrake: false }));
          }
          const settled = veh.getTelemetry();
          expect(settled.position.y, `${id} settled Y`).toBeGreaterThan(2.85);
          expect(settled.position.y, `${id} settled Y`).toBeLessThan(3.45);
          expect(settled.groundedWheels, `${id} grounded wheels`).toBe(cfg.wheels.length);
          expect(settled.isFlipped, `${id} not flipped`).toBe(false);

          const startZ = settled.position.z;
          // Accelerate forward (+Z) for 1.5 s (stays well inside Basecamp pad).
          for (let i = 0; i < 90; i++) {
            pw.step(FIXED_DT, (dt) => veh.fixedUpdate(dt, { throttle: 1, steer: 0, handbrake: false }));
          }
          const after = veh.getTelemetry();
          expect(after.position.z - startZ, `${id} forward travel`).toBeGreaterThan(2.0);
          expect(after.speedMps, `${id} forward speed`).toBeGreaterThan(2.5);
          expect(after.position.y, `${id} stays above ground`).toBeGreaterThan(2.8);

          // Recovery lifts & rights the vehicle cleanly with zero velocity.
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
    bus.emit("vehicle:horn", { vehicleId: "mud_buggy", position: { x: 0, y: 3, z: 116 } });
    bus.emit("vehicle:recovered", { vehicleId: "mud_buggy", reason: "water" });
    bus.emit("mode:changed", { mode: "viewer" });

    expect(seen).toEqual(["swap:mud_buggy", "horn:mud_buggy", "rec:water", "mode:viewer"]);
  });
});
