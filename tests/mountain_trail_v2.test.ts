import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";
import { MountainAscentLoop, computeAscentPayout } from "../src/world/MountainAscentLoop.ts";
import { evaluateRoadEdge, findLastSafeBayOrCheckpoint } from "../src/world/MountainEdgePhysics.ts";
import { MountainTrafficLogic } from "../src/world/MountainTrafficLogic.ts";
import { findNearestSplineSample, type MountainLayout } from "../src/world/MountainTypes.ts";

const LAYOUT_PATH = path.resolve("public/data/mountain_pass_layout.json");
const MODELS_DIR = path.resolve("public/assets/models/mountain");
const PREVIEWS_DIR = path.resolve("docs/previews/mountain");
const layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as MountainLayout;

describe("Mountain Trail v2 — Spiral pass, oncoming traffic AI, push-your-luck & edge crumble", () => {
  it("generates a continuous spiral ascent with 5 checkpoints, passing bays, arches & valid grades", () => {
    expect(layout.totalLengthM).toBeGreaterThan(1400);
    expect(layout.totalLengthM).toBeLessThan(1800);
    expect(layout.elevationGainM).toBe(220);
    expect(layout.checkpoints.map((c) => c.id)).toEqual([
      "foothill_base",
      "chai_point",
      "gorge_tunnel",
      "cloud_ridge",
      "sky_peak",
    ]);
    expect(layout.passingBays.length).toBeGreaterThanOrEqual(8);
    expect((layout.hairpins ?? []).length).toBeGreaterThanOrEqual(7);
    expect(layout.archProps.some((a) => a.role === "overhang")).toBe(true);
    expect(layout.archProps.filter((a) => a.role === "tunnel").length).toBe(3);

    for (const s of layout.spline) {
      expect(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z)).toBe(true);
      expect(Math.abs(s.grade)).toBeLessThan(18);
    }
    const last = layout.spline[layout.spline.length - 1];
    expect(last.y).toBeCloseTo(220, 0);
  });

  it("handles horn call-and-response, passing clearance, blocking & Mirror Scrape bonus", () => {
    const traffic = new MountainTrafficLogic(layout.spline);
    const npc = traffic.spawnAhead(200, "bus", 65);
    expect(npc).not.toBeNull();
    expect(traffic.onPlayerHorn(200).length).toBe(1);

    // Clear pass: player hugs inner cliff (+2.4 m * innerSign) -> NPC yields & blinks hazards
    const clearUnit = traffic.spawnAhead(400, "van", 18);
    expect(clearUnit).not.toBeNull();
    const s400 = layout.spline.find((p) => p.s >= 400)!;
    const clearEv = traffic.step(0.1, 400, 2.4 * (s400.innerSign ?? 1), 1.65, 3.4, false);
    expect(clearUnit!.behavior).toBe("yield_pass");
    expect(clearUnit!.hazardBlink).toBe(true);
    expect(clearEv.oncomingWarning).toBe(true);

    // Blocked lane: player sits near the NPC's outer lane within 16 m -> NPC halts & flashes headlights
    traffic.reset();
    const blockUnit = traffic.spawnAhead(300, "bus", 12);
    expect(blockUnit).not.toBeNull();
    const s300 = layout.spline.find((p) => p.s >= 300)!;
    traffic.step(0.1, 300, -0.5 * (s300.innerSign ?? 1), 1.65, 3.4, false);
    expect(blockUnit!.behavior).toBe("blocked_wait");
    expect(blockUnit!.flashHeadlights).toBe(true);

    // Mirror scrape: pass alongside with < 0.65 m side gap without colliding
    traffic.reset();
    const scrapeUnit = traffic.spawnAhead(500, "van", 2.0);
    expect(scrapeUnit).not.toBeNull();
    scrapeUnit!.laneOffsetLeft = -1.6;
    const scrapeEv = traffic.step(0.05, 500, 0.52, 1.65, 3.4, false);
    expect(scrapeEv.mirrorScrapes).toBe(1);
    expect(scrapeEv.collisions.length).toBe(0);
  });

  it("scores push-your-luck checkpoints, greed tiers & Summit Jackpot accurately", () => {
    const loop = new MountainAscentLoop(layout.checkpoints);
    loop.startAscent(2); // STACKED 2x
    expect(loop.getCurrentTarget()?.id).toBe("chai_point");
    loop.arriveAtCheckpoint();
    expect(loop.pushHigher()?.id).toBe("gorge_tunnel");
    loop.recordMirrorScrape(2);
    loop.arriveAtCheckpoint();
    const bankGorge = loop.bankAndFinish(100);
    expect(bankGorge?.checkpointMult).toBe(1.7);
    expect(bankGorge?.scrapeBonus).toBe(160);
    expect(bankGorge?.totalCoins).toBe(computeAscentPayout(2, 1.7, 100, 2, false).totalCoins);

    // Full Summit Jackpot run
    loop.startAscent(3);
    loop.arriveAtCheckpoint(); loop.pushHigher();
    loop.arriveAtCheckpoint(); loop.pushHigher();
    loop.arriveAtCheckpoint(); loop.pushHigher();
    expect(loop.getCurrentTarget()?.id).toBe("sky_peak");
    loop.arriveAtCheckpoint();
    const sum = loop.bankAndFinish(100);
    expect(sum?.summitReached).toBe(true);
    expect(sum?.checkpointMult).toBe(4.0);
    expect(sum?.totalCoins).toBeGreaterThan(2000);
  });

  it("detects outer 0.45 m crumble grip drop, wet ledge slick & recovers to last safe bay", () => {
    const edgeSample = layout.spline.find((s) => s.edge === 1 && s.s > 80)!;
    const innerSign = edgeSample.innerSign ?? 1;
    const ox = edgeSample.x - edgeSample.lx * innerSign * (edgeSample.outW - 0.8);
    const oz = edgeSample.z - edgeSample.lz * innerSign * (edgeSample.outW - 0.8);
    const onEdge = evaluateRoadEdge(layout, ox, edgeSample.y, oz, 0.82, edgeSample.s);
    expect(onEdge.onEdge).toBe(true);
    expect(onEdge.gripMultiplier).toBeLessThan(0.7);

    const slickSample = layout.spline.find((s) => s.slick === 1)!;
    const slick = evaluateRoadEdge(layout, slickSample.x, slickSample.y, slickSample.z, 0.82);
    expect(slick.wetSlick).toBe(true);
    expect(slick.gripMultiplier).toBeLessThan(0.75);

    const fell = evaluateRoadEdge(layout, edgeSample.x, edgeSample.y - 16, edgeSample.z, 0.82, edgeSample.s);
    expect(fell.hasFallenOff).toBe(true);

    const bay = layout.passingBays[2];
    const safe = findLastSafeBayOrCheckpoint(layout, bay.s + 12);
    expect(safe.y).toBeGreaterThanOrEqual(bay.y);
    const hit = findNearestSplineSample(layout.spline, safe.x, safe.z, safe.y);
    expect(hit.lateralLeft * (hit.sample.innerSign ?? 1)).toBeGreaterThanOrEqual(-0.1);
  });

  it("verifies all 8 mountain Sculta GLBs are grounded at Y=0 with wheel nodes & preview PNGs", async () => {
    const io = new NodeIO();
    const vehicles = ["kei_climber", "mountain_jeep", "alpine_lorry", "npc_mountain_bus", "npc_cargo_van"];
    const props = ["cliff_overhang_arch", "rock_gallery_tunnel", "passing_bay_sign"];

    for (const name of [...vehicles, ...props]) {
      const glbPath = path.join(MODELS_DIR, `${name}.glb`);
      const pngPath = path.join(PREVIEWS_DIR, `${name}.png`);
      expect(fs.existsSync(glbPath), `${name}.glb missing`).toBe(true);
      expect(fs.existsSync(pngPath), `${name}.png missing`).toBe(true);

      const doc = await io.read(glbPath);
      const nodes = new Set(doc.getRoot().listNodes().map((n) => n.getName()).filter(Boolean));
      if (vehicles.includes(name)) {
        for (const w of ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"]) {
          expect(nodes.has(w), `${name}.glb missing ${w}`).toBe(true);
        }
      }
      let minY = Infinity;
      for (const n of doc.getRoot().listNodes()) {
        const mesh = n.getMesh();
        if (!mesh) continue;
        const m = n.getWorldMatrix();
        for (const prim of mesh.listPrimitives()) {
          const pos = prim.getAttribute("POSITION");
          if (!pos) continue;
          for (let i = 0; i < pos.getCount(); i++) {
            const v = pos.getElement(i, [0, 0, 0]);
            const wy = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13];
            expect(Number.isFinite(wy)).toBe(true);
            if (wy < minY) minY = wy;
          }
        }
      }
      expect(Math.abs(minY), `${name}.glb Y_min=${minY}`).toBeLessThan(0.02);
    }
    expect(fs.existsSync(path.join(PREVIEWS_DIR, "mountain_map_overview.png"))).toBe(true);
  });
});
