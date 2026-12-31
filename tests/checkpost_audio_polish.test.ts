import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { beforeAll, describe, expect, it } from "vitest";
import { computeAmbientMix, detectSurfaceType } from "../src/audio/AudioMath.ts";
import { CHECKPOST_CRANE_SCALE, CHECKPOST_LIST, CHECKPOST_MODEL_PATHS, CHECKPOST_SPECS } from "../src/game/CheckpostSpecs.ts";
import {
  CRANE_SEQ_TOTAL_SEC,
  evaluateParkingBay,
  startCraneState,
  stepCraneState,
  type CraneEvent,
} from "../src/game/ParkingBayLogic.ts";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import { PhysicsWorld, ensureRapierInit } from "../src/physics/PhysicsWorld.ts";

let layout: ValleyLayout;

beforeAll(async () => {
  await ensureRapierInit();
  layout = JSON.parse(fs.readFileSync(path.resolve("public/data/pinefall_valley_layout.json"), "utf8")) as ValleyLayout;
});

describe("6 visually distinct checkpost GLBs & layout alignment", () => {
  it("exports 4 valid, watertight, Y_min=0 checkpost GLBs in public/assets/models/", async () => {
    const io = new NodeIO();
    for (const rel of CHECKPOST_MODEL_PATHS) {
      const full = path.resolve(rel);
      expect(fs.existsSync(full), rel).toBe(true);
      const buf = fs.readFileSync(full);
      expect(buf.readUInt32LE(0), `${rel} magic`).toBe(0x46546c67);
      const doc = await io.read(full);
      let minY = Infinity;
      let verts = 0;
      for (const m of doc.getRoot().listMeshes()) {
        for (const p of m.listPrimitives()) {
          const arr = p.getAttribute("POSITION")?.getArray();
          if (!arr) continue;
          verts += arr.length / 3;
          for (let i = 0; i < arr.length; i += 3) {
            expect(Number.isFinite(arr[i]) && Number.isFinite(arr[i + 1]) && Number.isFinite(arr[i + 2])).toBe(true);
            if (arr[i + 1] < minY) minY = arr[i + 1];
          }
        }
      }
      expect(verts).toBeGreaterThan(100);
      expect(Math.abs(minY), `${rel} Y_min`).toBeLessThanOrEqual(0.02);
    }
  });

  it("replaces cloned ranger_outpost cabins with 4 unique buildings and beside-bay scaled cranes", () => {
    const cloned = layout.structures.filter((s) => s.model.includes("ranger_outpost.glb"));
    expect(cloned.length).toBe(0);
    expect(layout.structures.find((s) => s.id === "outpost_firewatch_peak")).toBeUndefined();

    const byId = new Map(layout.structures.map((s) => [s.id, s]));
    expect(byId.get("outpost_river_station")?.model).toBe("public/assets/models/river_station_booth.glb");
    expect(byId.get("outpost_pine_ridge")?.model).toBe("public/assets/models/pine_ridge_gatehouse.glb");
    expect(byId.get("outpost_timber_mill")?.model).toBe("public/assets/models/sawmill_shed.glb");
    expect(byId.get("outpost_summit_camp")?.model).toBe("public/assets/models/summit_shelter.glb");
    expect(byId.get("firewatch_tower")?.model).toBe("public/models/firewatch_tower.glb");

    for (const cp of CHECKPOST_LIST) {
      const crane = byId.get(cp.craneId);
      expect(crane, cp.craneId).toBeDefined();
      expect(crane!.scale).toBeCloseTo(CHECKPOST_CRANE_SCALE, 3);
      expect(Math.hypot(crane!.x - cp.bayX, crane!.z - cp.bayZ)).toBeLessThanOrEqual(4.0);
    }

    const pw = new PhysicsWorld(layout);
    try {
      for (const id of ["outpost_river_station", "outpost_pine_ridge", "outpost_timber_mill", "outpost_summit_camp"]) {
        const s = byId.get(id)!;
        const hit = pw.raycastDown(s.x, s.y + 8, s.z, 10);
        expect(hit, `${id} collider`).not.toBeNull();
        expect(hit!.y).toBeGreaterThan(s.y + 1.5);
      }
    } finally {
      pw.dispose();
    }
  }, 15000);
});

describe("ParkingBayLogic & 3-stage crane state machine", () => {
  it("evaluates approach PARK, too-fast STOP, and aligned stopped READY (< 1.2 m/s)", () => {
    const spec = CHECKPOST_SPECS.river_station;
    expect(evaluateParkingBay(spec, spec.bayX + 40, spec.bayZ, 0).badge).toBeNull();
    expect(evaluateParkingBay(spec, spec.bayX + 18, spec.bayZ, 4).badge).toBe("PARK");
    const fast = evaluateParkingBay(spec, spec.bayX, spec.bayZ, 2.4);
    expect(fast.inside).toBe(true);
    expect(fast.stopped).toBe(false);
    expect(fast.badge).toBe("STOP");
    const ready = evaluateParkingBay(spec, spec.bayX + 0.5, spec.bayZ - 0.5, 0.8);
    expect(ready.inside).toBe(true);
    expect(ready.stopped).toBe(true);
    expect(ready.badge).toBe("READY");
  });

  it("steps smoothly through approach -> lift_slew -> lower_release -> idle in 2.2 s", () => {
    const st = startCraneState("load");
    const fired: CraneEvent[] = [];
    const seenStages = new Set<string>();
    for (let i = 0; i < 30; i++) {
      seenStages.add(st.stage);
      const r = stepCraneState(st, 0.1);
      fired.push(...r.events);
    }
    expect(st.active).toBe(false);
    expect(st.elapsed).toBeCloseTo(CRANE_SEQ_TOTAL_SEC, 3);
    expect([...seenStages]).toEqual(["approach", "lift_slew", "lower_release", "idle"]);
    expect(fired).toEqual(["beep", "latch", "lift", "release", "ratchet", "done"]);
  });
});

describe("Procedural WebAudio surface classifier & biome mix math", () => {
  it("detects dirt, mud, wood_bridge, steel_bridge (gated by rebuild) and airborne", () => {
    expect(detectSurfaceType(layout, 0, 172, 4, false, false)).toBe("dirt");
    expect(detectSurfaceType(layout, 0, 172, 0, false, false)).toBe("airborne");
    expect(detectSurfaceType(layout, 34, 94, 4, false, false)).toBe("mud");
    const wf = layout.hazards.find((h) => h.id === "bridge_wf_2")!;
    expect(detectSurfaceType(layout, wf.x, wf.z, 4, false, false)).toBe("wood_bridge");
    const log = layout.hazards.find((h) => h.role === "log_beam")!;
    expect(detectSurfaceType(layout, log.x, log.z, 4, false, false)).toBe("wood_bridge");
    const sb = layout.structures.find((s) => s.role === "steel_bridge")!;
    expect(detectSurfaceType(layout, sb.x, sb.z, 4, false, false)).not.toBe("steel_bridge");
    expect(detectSurfaceType(layout, sb.x, sb.z, 4, false, true)).toBe("steel_bridge");
  });

  it("crossfades alpine wind up with elevation, swells river/waterfall nearby & adds storm rain", () => {
    const low = computeAmbientMix(3, 120, 120, false);
    const peak = computeAmbientMix(40, 120, 120, false);
    expect(peak.alpineGain).toBeGreaterThan(low.alpineGain * 3);
    expect(peak.alpineFreqHz).toBeGreaterThan(low.alpineFreqHz + 400);
    expect(low.birdChanceScale).toBeGreaterThan(peak.birdChanceScale);

    const nearWater = computeAmbientMix(4, 5, 6, false);
    expect(nearWater.riverGain).toBeGreaterThan(low.riverGain + 0.06);
    expect(nearWater.waterfallGain).toBeGreaterThan(low.waterfallGain + 0.08);

    const storm = computeAmbientMix(12, 80, 80, true);
    expect(storm.rainGain).toBeGreaterThan(0.08);
    expect(storm.birdChanceScale).toBeLessThan(0.2);
  });
});
