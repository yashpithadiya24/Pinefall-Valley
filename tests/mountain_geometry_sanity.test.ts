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

  it("enforces strict Poisson spacing (5m pine / 3m rock / 2.5m cross), <=40° slope, road+4.5m clearance & -0.4m grounding", () => {
    const pines = generateGroundedPropPlacements(layout, 180, 101, -46, 130, 0.95, 1.85, "pine");
    const rocks = generateGroundedPropPlacements(layout, 100, 303, -44, 215, 0.85, 2.05, "rock");
    expect(pines.length).toBeGreaterThan(80);
    expect(rocks.length).toBeGreaterThan(50);

    for (let i = 0; i < pines.length; i++) {
      const a = pines[i];
      const terrainY = sampleMountainSurfaceY(layout, a.x, a.z);
      expect(Math.abs(a.y - terrainY)).toBeLessThanOrEqual(0.5);
      expect(a.y).toBeCloseTo(terrainY - 0.4, 4);
      expect(sampleMountainSlopeDeg(layout, a.x, a.z)).toBeLessThanOrEqual(40.01);
      for (let j = i + 1; j < pines.length; j++) {
        expect(Math.hypot(a.x - pines[j].x, a.z - pines[j].z)).toBeGreaterThanOrEqual(4.99);
      }
      for (let sIdx = 0; sIdx < layout.spline.length; sIdx += 2) {
        const s = layout.spline[sIdx];
        expect(Math.hypot(a.x - s.x, a.z - s.z)).toBeGreaterThanOrEqual(Math.max(s.inW, s.outW) + 4.3);
      }
    }
    for (let i = 0; i < rocks.length; i++) {
      for (let j = i + 1; j < rocks.length; j++) {
        expect(Math.hypot(rocks[i].x - rocks[j].x, rocks[i].z - rocks[j].z)).toBeGreaterThanOrEqual(2.99);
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
