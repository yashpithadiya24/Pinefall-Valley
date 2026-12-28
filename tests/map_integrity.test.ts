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

describe("Pinefall Valley map integrity", () => {
  it("terrain GLB exists, contains terrain_surface & water_surface, and is <= 1.8 MB", () => {
    expect(fs.existsSync(TERRAIN_GLB)).toBe(true);
    const buf = fs.readFileSync(TERRAIN_GLB);
    expect(buf.length).toBeLessThanOrEqual(1_100_000);
    expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF' magic
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
    const nodeNames = (gltf.nodes ?? []).map((n: { name?: string }) => n.name);
    expect(nodeNames).toContain("terrain_surface");
    expect(nodeNames).toContain("road_surface");
    expect(nodeNames).toContain("water_surface");
    expect(nodeNames).toContain("horizon_skirt");
  });

  it("all road spline samples have longitudinal grade <= 15 deg", () => {
    const layout = readLayout();
    expect(layout.routes.length).toBe(6);
    for (const route of layout.routes) {
      expect(route.maxGradeDeg).toBeLessThanOrEqual(15);
      for (const s of route.samples) {
        expect(s.gradeDeg).toBeLessThanOrEqual(15);
      }
    }
  });

  it("all 4 outpost pads are level (<= 0.15 m variance) and structures/signposts align with heightfield", () => {
    const layout = readLayout();
    expect(layout.outposts.length).toBe(4);
    for (const op of layout.outposts) {
      let minH = Infinity;
      let maxH = -Infinity;
      for (let dz = -op.padRadius; dz <= op.padRadius; dz += 2.5) {
        for (let dx = -op.padRadius; dx <= op.padRadius; dx += 2.5) {
          if (Math.hypot(dx, dz) > op.padRadius - 0.5) continue;
          const h = sampleHeightfield(layout.heightfield, op.x + dx, op.z + dz);
          if (h < minH) minH = h;
          if (h > maxH) maxH = h;
        }
      }
      expect(maxH - minH, `Pad ${op.id} height variance`).toBeLessThanOrEqual(0.15);
    }

    for (const s of layout.structures) {
      if (s.role === "ferry") {
        // River barge floats on lower river water surface (hull bottom slightly submerged)
        expect(Math.abs(s.y - (layout.river.lowerWaterY - 0.35))).toBeLessThanOrEqual(0.05);
      } else if (s.role === "dock") {
        // Dock deck surface (y + 1.0) aligns with basecamp pad elevation (3.0 m)
        expect(Math.abs(s.y + 1.0 - 3.0)).toBeLessThanOrEqual(0.15);
      } else {
        const groundY = sampleHeightfield(layout.heightfield, s.x, s.z);
        expect(Math.abs(s.y - groundY), `${s.id} grounding`).toBeLessThanOrEqual(0.15);
      }
    }

    for (const hz of layout.hazards) {
      if (hz.role === "bridge") {
        // Bridge deck_top_y = 0.96 -> deck top aligns flush with 4.00 m river crossing abutments
        expect(Math.abs(hz.y + 0.96 - 4.0)).toBeLessThanOrEqual(0.05);
      } else if (hz.role === "waterfall") {
        expect(Math.abs(hz.y - (layout.river.lowerWaterY - 0.1))).toBeLessThanOrEqual(0.15);
      } else {
        const groundY = sampleHeightfield(layout.heightfield, hz.x, hz.z);
        expect(Math.abs(hz.y - groundY), `${hz.id} grounding`).toBeLessThanOrEqual(0.2);
      }
    }
  });

  it("zero pine, bush, grass, flower, stone, or rock instances violate clearances", () => {
    const layout = readLayout();
    const treeRockList = [
      ...layout.instances.pine_tree_a,
      ...layout.instances.pine_tree_b,
      ...layout.instances.cliff_rock,
    ];
    const totalPines = layout.instances.pine_tree_a.length + layout.instances.pine_tree_b.length;
    expect(totalPines).toBeGreaterThanOrEqual(2600);
    expect(totalPines).toBeLessThanOrEqual(3000);
    expect(layout.instances.bush_cluster.length).toBeGreaterThanOrEqual(650);
    expect(layout.instances.grass_tuft.length).toBeGreaterThanOrEqual(1500);
    expect(layout.instances.wildflower_patch.length).toBeGreaterThanOrEqual(320);
    expect(layout.instances.roadside_stone.length).toBeGreaterThanOrEqual(320);
    expect(layout.instances.cliff_rock.length).toBeGreaterThanOrEqual(150);
    expect(layout.instances.fence_post_rail.length).toBeGreaterThanOrEqual(36);
    for (const inst of treeRockList) {
      for (const route of layout.routes) {
        const d = queryNearestOnPolyline(inst.x, inst.z, route.samples).dist;
        expect(d, `Instance (${inst.x},${inst.z}) too close to ${route.id}`).toBeGreaterThanOrEqual(4.2);
      }
      // Zero trees or rocks inside basecamp_dock footprint (+ 3.0 m margin)
      const inDock = inst.x > 12.0 && inst.x < 24.0 && inst.z > 103.0 && inst.z < 121.0;
      expect(inDock, `Instance (${inst.x},${inst.z}) overlaps basecamp_dock`).toBe(false);
    }
    for (const inst of [
      ...layout.instances.bush_cluster,
      ...layout.instances.grass_tuft,
      ...layout.instances.wildflower_patch,
      ...layout.instances.roadside_stone,
    ]) {
      const inDock = inst.x > 12.0 && inst.x < 24.0 && inst.z > 103.0 && inst.z < 121.0;
      expect(inDock, `Undergrowth (${inst.x},${inst.z}) overlaps basecamp_dock`).toBe(false);
    }
  });

  it("grizzly_bear sits on a level riverbank shelf (slope <= 8 deg)", () => {
    const layout = readLayout();
    const bear = layout.wildlife.find((w) => w.id === "grizzly_bank");
    expect(bear).toBeDefined();
    const d = 1.5;
    const hL = sampleHeightfield(layout.heightfield, bear!.x - d, bear!.z);
    const hR = sampleHeightfield(layout.heightfield, bear!.x + d, bear!.z);
    const hN = sampleHeightfield(layout.heightfield, bear!.x, bear!.z - d);
    const hS = sampleHeightfield(layout.heightfield, bear!.x, bear!.z + d);
    const grad = Math.hypot((hR - hL) / (2 * d), (hS - hN) / (2 * d));
    const slopeDeg = (Math.atan(grad) * 180) / Math.PI;
    expect(slopeDeg).toBeLessThanOrEqual(8);
  });

  it("both wooden bridge endpoints sit solidly over bank terrain (zero water gap) and mud ford is continuous", () => {
    const layout = readLayout();
    for (const prefix of ["bridge_wf_", "bridge_safe_"]) {
      const segs = layout.hazards
        .filter((h) => h.id.startsWith(prefix))
        .sort((a, b) => a.id.localeCompare(b.id));
      expect(segs.length).toBeGreaterThanOrEqual(4);
      const first = segs[0];
      const last = segs[segs.length - 1];
      const fEndX = first.x - Math.sin(first.rotY) * 2.95;
      const fEndZ = first.z - Math.cos(first.rotY) * 2.95;
      const lEndX = last.x + Math.sin(last.rotY) * 2.95;
      const lEndZ = last.z + Math.cos(last.rotY) * 2.95;
      const deckY = first.y + 0.96;
      expect(sampleHeightfield(layout.heightfield, fEndX, fEndZ), `${prefix} start bank`).toBeGreaterThanOrEqual(deckY - 0.35);
      expect(sampleHeightfield(layout.heightfield, lEndX, lEndZ), `${prefix} end bank`).toBeGreaterThanOrEqual(deckY - 0.35);
    }
    const muds = layout.hazards.filter((h) => h.role === "mud").sort((a, b) => a.id.localeCompare(b.id));
    expect(muds.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < muds.length; i++) {
      expect(Math.hypot(muds[i].x - muds[i - 1].x, muds[i].z - muds[i - 1].z)).toBeLessThanOrEqual(6.05);
    }
    const wf = layout.hazards.find((h) => h.role === "waterfall")!;
    expect(Math.abs(wf.y + 6.0 - layout.river.upperWaterY)).toBeLessThanOrEqual(0.05);
  });

  it("all 27 hero & environment asset GLB paths in layout manifest exist in public/models/", () => {
    const layout = readLayout();
    expect(layout.assetManifest.length).toBe(27);
    for (const rel of layout.assetManifest) {
      expect(fs.existsSync(path.resolve(rel)), `Missing ${rel}`).toBe(true);
    }
    const referenced = new Set([
      ...layout.structures.map((s) => s.model),
      ...layout.hazards.map((h) => h.model),
      ...layout.wildlife.map((w) => w.model),
    ]);
    for (const modelPath of referenced) {
      expect(fs.existsSync(path.resolve(modelPath)), `Missing placed ${modelPath}`).toBe(true);
    }
  });
});
