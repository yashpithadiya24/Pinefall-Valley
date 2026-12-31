import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import { sampleHeightfield } from "../scripts/map/valley_heightfield.ts";
import { queryNearestOnPolyline } from "../scripts/map/valley_routes.ts";

const LAYOUT_PATH = path.resolve("public/data/pinefall_valley_layout.json");
const TERRAIN_GLB = path.resolve("public/models/pinefall_valley_terrain.glb");

function readLayout(): ValleyLayout {
  return JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as ValleyLayout;
}

describe("Pinefall Valley 480x480m map integrity", () => {
  it("terrain GLB exists, contains required nodes, and stays within <= 2.4 MB budget", () => {
    expect(fs.existsSync(TERRAIN_GLB)).toBe(true);
    const buf = fs.readFileSync(TERRAIN_GLB);
    expect(buf.length).toBeLessThanOrEqual(2_400_000);
    expect(buf.readUInt32LE(0)).toBe(0x46546c67);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
    const nodeNames = (gltf.nodes ?? []).map((n: { name?: string }) => n.name);
    expect(nodeNames).toContain("terrain_surface");
    expect(nodeNames).toContain("road_surface");
    expect(nodeNames).toContain("water_surface");
    expect(nodeNames).toContain("horizon_skirt");
  });

  it("uses 480x480m 193x193 heightfield and keeps all 10 routes <= 15 deg grade", () => {
    const layout = readLayout();
    expect(layout.worldSizeM).toBe(480);
    expect(layout.heightfield.rows).toBe(193);
    expect(layout.heightfield.cols).toBe(193);
    expect(layout.heightfield.cellSize).toBeCloseTo(2.5, 4);
    expect(layout.heightfield.originX).toBe(-240);
    expect(layout.heightfield.originZ).toBe(-240);
    expect(layout.routes.length).toBe(15);
    for (const route of layout.routes) {
      expect(route.maxGradeDeg, route.id).toBeLessThanOrEqual(15);
      for (const s of route.samples) expect(s.gradeDeg, route.id).toBeLessThanOrEqual(15);
    }
  });

  it("all 6 outpost pads (incl. Firewatch Peak 38-42 m & Timber Mill) are level and structures align flush", () => {
    const layout = readLayout();
    expect(layout.outposts.length).toBe(6);
    const tm = layout.outposts.find((o) => o.id === "timber_mill")!;
    expect(tm).toBeDefined();
    expect(tm.x).toBeGreaterThanOrEqual(140);
    expect(tm.x).toBeLessThanOrEqual(155);
    expect(tm.z).toBeGreaterThanOrEqual(30);
    expect(tm.z).toBeLessThanOrEqual(45);
    const fwPeak = layout.outposts.find((o) => o.id === "firewatch_peak")!;
    expect(fwPeak).toBeDefined();
    expect(fwPeak.y).toBeGreaterThanOrEqual(38);
    expect(fwPeak.y).toBeLessThanOrEqual(42);

    for (const op of layout.outposts) {
      let minH = Infinity, maxH = -Infinity;
      for (let dz = -op.padRadius; dz <= op.padRadius; dz += 2.5) {
        for (let dx = -op.padRadius; dx <= op.padRadius; dx += 2.5) {
          if (Math.hypot(dx, dz) > op.padRadius - 0.5) continue;
          const h = sampleHeightfield(layout.heightfield, op.x + dx, op.z + dz);
          if (h < minH) minH = h; if (h > maxH) maxH = h;
        }
      }
      expect(maxH - minH, `Pad ${op.id} height variance`).toBeLessThanOrEqual(0.15);
    }

    for (const s of layout.structures) {
      if (s.role === "ferry") {
        expect(Math.abs(s.y - (layout.river.lowerWaterY - 0.35))).toBeLessThanOrEqual(0.05);
      } else if (s.role === "dock") {
        expect(Math.abs(s.y + 1.0 - 3.0)).toBeLessThanOrEqual(0.15);
      } else if (s.role === "steel_bridge") {
        const deckY = s.y + 0.72;
        const e1 = sampleHeightfield(layout.heightfield, s.x - Math.sin(s.rotY) * 5.9, s.z - Math.cos(s.rotY) * 5.9);
        const e2 = sampleHeightfield(layout.heightfield, s.x + Math.sin(s.rotY) * 5.9, s.z + Math.cos(s.rotY) * 5.9);
        expect(Math.abs(e1 - deckY)).toBeLessThanOrEqual(0.35);
        expect(Math.abs(e2 - deckY)).toBeLessThanOrEqual(0.35);
      } else {
        const groundY = sampleHeightfield(layout.heightfield, s.x, s.z);
        expect(Math.abs(s.y - groundY), `${s.id} grounding`).toBeLessThanOrEqual(0.15);
      }
    }

    for (const hz of layout.hazards) {
      if (hz.role === "bridge") {
        expect(Math.abs(hz.y + 0.96 - 4.0)).toBeLessThanOrEqual(0.05);
      } else if (hz.role === "log_beam") {
        const deckY = hz.y + 0.76;
        const e1 = sampleHeightfield(layout.heightfield, hz.x - Math.sin(hz.rotY) * 4.8, hz.z - Math.cos(hz.rotY) * 4.8);
        const e2 = sampleHeightfield(layout.heightfield, hz.x + Math.sin(hz.rotY) * 4.8, hz.z + Math.cos(hz.rotY) * 4.8);
        expect(Math.abs(e1 - deckY)).toBeLessThanOrEqual(0.35);
        expect(Math.abs(e2 - deckY)).toBeLessThanOrEqual(0.35);
      } else if (hz.role === "waterfall") {
        expect(Math.abs(hz.y - (layout.river.lowerWaterY - 0.1))).toBeLessThanOrEqual(0.15);
      } else {
        const groundY = sampleHeightfield(layout.heightfield, hz.x, hz.z);
        expect(Math.abs(hz.y - groundY), `${hz.id} grounding`).toBeLessThanOrEqual(0.2);
      }
    }
  });

  it("scales instanced forest to ~4,000+ pines with zero road or dock clearance violations", () => {
    const layout = readLayout();
    const totalPines = layout.instances.pine_tree_a.length + layout.instances.pine_tree_b.length;
    expect(totalPines).toBeGreaterThanOrEqual(3800);
    expect(totalPines).toBeLessThanOrEqual(4500);
    expect(layout.instances.bush_cluster.length).toBeGreaterThanOrEqual(800);
    expect(layout.instances.grass_tuft.length).toBeGreaterThanOrEqual(1700);
    expect(layout.instances.wildflower_patch.length).toBeGreaterThanOrEqual(380);
    expect(layout.instances.roadside_stone.length).toBeGreaterThanOrEqual(380);
    expect(layout.instances.cliff_rock.length).toBeGreaterThanOrEqual(200);
    expect(layout.instances.fence_post_rail.length).toBeGreaterThanOrEqual(60);

    for (const inst of [...layout.instances.pine_tree_a, ...layout.instances.pine_tree_b, ...layout.instances.cliff_rock]) {
      for (const route of layout.routes) {
        const d = queryNearestOnPolyline(inst.x, inst.z, route.samples).dist;
        expect(d, `Instance (${inst.x},${inst.z}) too close to ${route.id}`).toBeGreaterThanOrEqual(4.2);
      }
      const inDock = inst.x > 12.0 && inst.x < 24.0 && inst.z > 159.0 && inst.z < 177.0;
      expect(inDock, `Instance (${inst.x},${inst.z}) overlaps basecamp_dock`).toBe(false);
    }
  });

  it("seats wildlife shelf, bridges, continuous mud ford, ramp jump chasm & all 35 hero assets", () => {
    const layout = readLayout();
    const bear = layout.wildlife.find((w) => w.id === "grizzly_bank")!;
    const d = 1.5;
    const hL = sampleHeightfield(layout.heightfield, bear.x - d, bear.z);
    const hR = sampleHeightfield(layout.heightfield, bear.x + d, bear.z);
    const hN = sampleHeightfield(layout.heightfield, bear.x, bear.z - d);
    const hS = sampleHeightfield(layout.heightfield, bear.x, bear.z + d);
    expect((Math.atan(Math.hypot((hR - hL) / (2 * d), (hS - hN) / (2 * d))) * 180) / Math.PI).toBeLessThanOrEqual(8);

    const ramps = layout.hazards.filter((h) => h.role === "ramp_jump");
    expect(ramps.length).toBe(2);
    expect(Math.hypot(ramps[1].x - ramps[0].x, ramps[1].z - ramps[0].z)).toBeGreaterThanOrEqual(16);
    expect(sampleHeightfield(layout.heightfield, 38, -30)).toBeLessThanOrEqual(7.0); // Deep canyon gap

    expect(layout.hazards.filter((h) => h.role === "barricade").length).toBe(3);
    expect(layout.hazards.filter((h) => h.role === "gorge_sawhorse").length).toBe(2);
    const muds = layout.hazards.filter((h) => h.role === "mud").sort((a, b) => a.id.localeCompare(b.id));
    expect(muds.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < muds.length; i++) {
      expect(Math.hypot(muds[i].x - muds[i - 1].x, muds[i].z - muds[i - 1].z)).toBeLessThanOrEqual(6.05);
    }
    const wf = layout.hazards.find((h) => h.role === "waterfall")!;
    expect(Math.abs(wf.y + 6.0 - layout.river.upperWaterY)).toBeLessThanOrEqual(0.05);

    expect(layout.assetManifest.length).toBe(35);
    for (const rel of layout.assetManifest) expect(fs.existsSync(path.resolve(rel)), `Missing ${rel}`).toBe(true);
  });
});
