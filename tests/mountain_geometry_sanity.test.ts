import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";
import { generateGroundedPropPlacements } from "../src/world/MountainSceneryBuilder.ts";
import { sampleMountainSlopeDeg, sampleMountainSurfaceY, type MountainLayout } from "../src/world/MountainTypes.ts";

const LAYOUT_PATH = path.resolve("public/data/mountain_pass_layout.json");
const WORLD_GLB_PATH = path.resolve("public/assets/models/mountain/mountain_pass_world.glb");
const layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as MountainLayout;

describe("Mountain geometry clearance, ground-snapped props & world-space UVs", () => {
  it("keeps zero mountain_core vertices protruding above roadDeckY + 0.05 m inside drivable road corridors", async () => {
    const io = new NodeIO();
    const doc = await io.read(WORLD_GLB_PATH);
    const coreNode = doc.getRoot().listNodes().find((n) => n.getName() === "mountain_core");
    expect(coreNode).toBeDefined();
    const pos = coreNode!.getMesh()!.listPrimitives()[0].getAttribute("POSITION")!;

    let violations = 0;
    for (let i = 0; i < pos.getCount(); i++) {
      const v = pos.getElement(i, [0, 0, 0]);
      for (let sIdx = 0; sIdx < layout.spline.length; sIdx++) {
        const s = layout.spline[sIdx];
        const halfW = Math.max(s.inW, s.outW);
        const dx = v[0] - s.x;
        const dz = v[2] - s.z;
        // Inside drivable road corridor (XZ), mountain backing must stay strictly below roadDeckY + 0.05 m
        if (dx * dx + dz * dz < (halfW + 0.6) * (halfW + 0.6)) {
          if (v[1] > s.y + 0.05) violations++;
          break;
        }
      }
    }
    expect(violations).toBe(0);
  });

  it("snaps 100% of instanced pines, rocks & bushes within 0.5 m of solid terrain with slope <= 48° & road clearance", () => {
    const batches = [
      generateGroundedPropPlacements(layout, 240, 101, -46, 130, 0.95, 1.85),
      generateGroundedPropPlacements(layout, 120, 303, -44, 215, 0.85, 2.15),
    ];
    for (const pts of batches) {
      expect(pts.length).toBeGreaterThan(80);
      for (const p of pts) {
        const terrainY = sampleMountainSurfaceY(layout, p.x, p.z);
        expect(Math.abs(p.y - terrainY)).toBeLessThanOrEqual(0.5);
        expect(p.y).toBeCloseTo(terrainY - 0.4, 4);
        expect(sampleMountainSlopeDeg(layout, p.x, p.z)).toBeLessThanOrEqual(48.01);

        // Strictly outside road + passing bay + checkpoint clearance
        for (let i = 0; i < layout.spline.length; i += 2) {
          const s = layout.spline[i];
          const halfW = Math.max(s.inW, s.outW);
          expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeGreaterThanOrEqual(halfW + 2.0);
        }
      }
    }
  });

  it("writes arc-length road UVs and world-space horizontal strata UVs on cliffs & retaining walls", async () => {
    const io = new NodeIO();
    const doc = await io.read(WORLD_GLB_PATH);
    const roadNode = doc.getRoot().listNodes().find((n) => n.getName() === "road_surface")!;
    const roadUv = roadNode.getMesh()!.listPrimitives()[0].getAttribute("TEXCOORD_0")!;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < roadUv.getCount(); i++) {
      const uv = roadUv.getElement(i, [0, 0]);
      if (uv[0] > maxU) maxU = uv[0];
      if (uv[1] < minV) minV = uv[1];
      if (uv[1] > maxV) maxV = uv[1];
    }
    expect(maxU).toBeCloseTo(layout.totalLengthM / 7.0, 0);
    expect(minV).toBeLessThan(-0.3);
    expect(maxV).toBeGreaterThan(0.3);

    const cliffNode = doc.getRoot().listNodes().find((n) => n.getName() === "cliff_walls")!;
    const cliffUv = cliffNode.getMesh()!.listPrimitives()[0].getAttribute("TEXCOORD_0")!;
    let maxCliffV = -Infinity;
    for (let i = 0; i < cliffUv.getCount(); i++) {
      const uv = cliffUv.getElement(i, [0, 0]);
      expect(Number.isFinite(uv[0]) && Number.isFinite(uv[1])).toBe(true);
      if (uv[1] > maxCliffV) maxCliffV = uv[1];
    }
    expect(maxCliffV).toBeGreaterThan(35); // ~220 m * 0.18 = 39.6
  });
});
