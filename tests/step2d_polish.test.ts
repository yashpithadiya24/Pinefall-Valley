import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import { BARGE_ENDPOINTS, BargeFerrySim, RAMP_LOWERED_RAD, RAMP_STOWED_RAD } from "../src/game/BargeFerry.ts";
import { PhysicsWorld, ensureRapierInit } from "../src/physics/PhysicsWorld.ts";
import { buildInstancedBatches, partitionSpatialGrid } from "../src/viewer/InstancedPropBuilder.ts";

const LAYOUT_PATH = path.resolve("public/data/pinefall_valley_layout.json");
let layout: ValleyLayout;

beforeAll(async () => {
  await ensureRapierInit();
  layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as ValleyLayout;
});

describe("Step 2D solid world prop colliders", () => {
  it("adds solid colliders for roadside pines, cliff rocks, fences, signposts, sawhorses, and barge", () => {
    const pw = new PhysicsWorld(layout);
    try {
      const c = pw.propColliderCounts;
      console.log("Step 2D prop collider counts:", c);
      expect(c.pines).toBeGreaterThan(500);
      expect(c.rocks).toBeGreaterThan(30);
      expect(c.fences).toBe(layout.instances.fence_post_rail.length);
      expect(c.signposts).toBe(layout.structures.filter((s) => s.role === "signpost").length);
      expect(c.sawhorses).toBe(layout.hazards.filter((h) => h.role === "sawhorse").length);
      expect(c.barge).toBe(1);
      expect(pw.bargeBody).not.toBeNull();

      // Raycast directly down onto fence, signpost, sawhorse, and river barge deck.
      const f = layout.instances.fence_post_rail[0];
      expect(pw.raycastDown(f.x, f.y + 5, f.z, 10)!.y).toBeGreaterThan(f.y + 0.6);

      const sp = layout.structures.find((s) => s.role === "signpost")!;
      expect(pw.raycastDown(sp.x, sp.y + 6, sp.z, 10)!.y).toBeGreaterThan(sp.y + 1.8);

      const sh = layout.hazards.find((h) => h.role === "sawhorse")!;
      expect(pw.raycastDown(sh.x, sh.y + 5, sh.z, 10)!.y).toBeGreaterThan(sh.y + 0.6);

      const barge = layout.structures.find((s) => s.role === "ferry")!;
      const bHit = pw.raycastDown(barge.x, barge.y + 6, barge.z, 10);
      expect(bHit).not.toBeNull();
      expect(Math.abs(bHit!.y - (barge.y + 0.85))).toBeLessThanOrEqual(0.08);
    } finally {
      pw.dispose();
    }
  });
});

describe("Step 2D 4x4 spatial frustum-culled instancing", () => {
  it("preserves 100% of instance counts across 4x4 chunks with finite tight boundingSpheres", () => {
    const trees = layout.instances.pine_tree_a;
    const chunks = partitionSpatialGrid(trees, 4);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.length).toBeLessThanOrEqual(16);
    const totalFromChunks = chunks.reduce((s, ch) => s + ch.items.length, 0);
    expect(totalFromChunks).toBe(trees.length);

    const proto = new THREE.Mesh(
      new THREE.ConeGeometry(1, 3, 4),
      new THREE.MeshStandardMaterial({ color: 0x3b6e42, roughness: 0.95 }),
    );
    const group = buildInstancedBatches(proto, trees, "pine_test", true, undefined, 1, 4);
    let instSum = 0;
    for (const child of group.children) {
      expect(child).toBeInstanceOf(THREE.InstancedMesh);
      const im = child as THREE.InstancedMesh;
      expect(im.frustumCulled).toBe(true);
      expect(im.boundingSphere).not.toBeNull();
      expect(Number.isFinite(im.boundingSphere!.radius)).toBe(true);
      expect(im.boundingSphere!.radius).toBeGreaterThan(0);
      expect(im.boundingSphere!.radius).toBeLessThan(120);
      instSum += im.count;
    }
    expect(instSum).toBe(trees.length);
  });
});

describe("Step 2D BargeFerry state machine & ramp interpolation", () => {
  it("transitions DOCKED -> LOADING -> CROSSING -> UNLOADING -> DOCKED and interpolates ramp_front", () => {
    const sim = new BargeFerrySim();
    expect(sim.state).toBe("DOCKED");
    expect(sim.side).toBe("east");
    expect(sim.canBoard(BARGE_ENDPOINTS.east.landX, BARGE_ENDPOINTS.east.landZ)).toBe(true);

    // Lower ramp smoothly while docked with player nearby.
    const initRamp = sim.rampAngleRad;
    for (let i = 0; i < 30; i++) sim.step(0.05, true);
    expect(sim.rampAngleRad).toBeLessThan(initRamp);
    expect(sim.rampAngleRad).toBeCloseTo(RAMP_LOWERED_RAD, 1);

    // Board and step through LOADING -> CROSSING -> UNLOADING -> DOCKED.
    expect(sim.board()).toBe(true);
    expect(sim.state).toBe("LOADING");
    const seen = new Set<string>([sim.state]);
    let arrived = null;
    for (let i = 0; i < 200; i++) {
      const r = sim.step(0.05, false);
      seen.add(sim.state);
      if (r.arrivedLand) {
        arrived = r.arrivedLand;
        break;
      }
    }
    expect(seen.has("LOADING")).toBe(true);
    expect(seen.has("CROSSING")).toBe(true);
    expect(seen.has("UNLOADING")).toBe(true);
    expect(sim.state).toBe("DOCKED");
    expect(sim.side).toBe("west");
    expect(arrived).toEqual(BARGE_ENDPOINTS.west);

    // Step after leaving dock to stow ramp back upright.
    for (let i = 0; i < 40; i++) sim.step(0.05, false);
    expect(sim.rampAngleRad).toBeCloseTo(RAMP_STOWED_RAD, 1);
  });
});
