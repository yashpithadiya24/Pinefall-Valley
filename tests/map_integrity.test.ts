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
    expect(buf.length).toBeLessThanOrEqual(1_800_000);
    expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF' magic
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
    const nodeNames = (gltf.nodes ?? []).map((n: { name?: string }) => n.name);
    expect(nodeNames).toContain("terrain_surface");
    expect(nodeNames).toContain("water_surface");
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

  it("zero pine_tree_a, pine_tree_b, or cliff_rock instances violate >= 4.2 m road clearance", () => {
    const layout = readLayout();
    const checkList = [
      ...layout.instances.pine_tree_a,
      ...layout.instances.pine_tree_b,
      ...layout.instances.cliff_rock,
    ];
    expect(checkList.length).toBeGreaterThan(100);
    for (const inst of checkList) {
      for (const route of layout.routes) {
        const d = queryNearestOnPolyline(inst.x, inst.z, route.samples).dist;
        expect(d, `Instance (${inst.x},${inst.z}) too close to ${route.id}`).toBeGreaterThanOrEqual(4.2);
      }
    }
  });

  it("all 23 hero asset GLB paths in layout manifest exist in public/models/", () => {
    const layout = readLayout();
    expect(layout.assetManifest.length).toBe(23);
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
