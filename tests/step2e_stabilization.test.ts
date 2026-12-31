import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { ValleyLayout } from "../src/map/ValleyTypes.ts";
import { PhysicsWorld, ensureRapierInit } from "../src/physics/PhysicsWorld.ts";
import { RecoveryHelper } from "../src/physics/RecoveryHelper.ts";
import {
  collectFoliageChunks,
  updateFoliageCulling,
  type FoliageChunkEntry,
} from "../src/viewer/InstancedPropBuilder.ts";

const LAYOUT_PATH = path.resolve("public/data/pinefall_valley_layout.json");
let layout: ValleyLayout;

beforeAll(async () => {
  await ensureRapierInit();
  layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8")) as ValleyLayout;
});

function distToLowerRiver(x: number, z: number): number {
  const pts = layout.river.lowerPoints;
  let best = Math.hypot(x + 32, z + 44.2);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1)));
    best = Math.min(best, Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)));
  }
  return best;
}

describe("Step 2E 100% solid trees, rocks & bridge curb rails", () => {
  it("adds colliders for EVERY pine_tree_a/b & cliff_rock (including far off-road > 30 m) plus 4 bridge curbs", () => {
    const pw = new PhysicsWorld(layout);
    try {
      const c = pw.propColliderCounts;
      const expectedPines = layout.instances.pine_tree_a.length + layout.instances.pine_tree_b.length;
      const expectedRocks = layout.instances.cliff_rock.length;
      console.log("Step 2E total prop collider counts:", c, "total world colliders:", pw.world.colliders.len());

      expect(c.pines).toBe(expectedPines);
      expect(c.rocks).toBe(expectedRocks);
      expect(c.curbRails).toBe(10);
      expect(c.fences).toBe(layout.instances.fence_post_rail.length);
      expect(c.signposts).toBe(5);
      expect(c.sawhorses).toBe(2);
      expect(c.barge).toBe(1);

      // Verify a far off-road pine (> 30 m from any road) physically stops a vertical raycast above its base.
      const farPine = layout.instances.pine_tree_a.find((t) =>
        layout.routes.every((rt) => rt.samples.every((s) => Math.hypot(t.x - s.x, t.z - s.z) > 30)),
      )!;
      expect(farPine).toBeDefined();
      const pineHit = pw.raycastDown(farPine.x, farPine.y + 8, farPine.z, 12);
      expect(pineHit).not.toBeNull();
      expect(pineHit!.y).toBeGreaterThan(farPine.y + 4.0);

      // Verify bridge curb rail catches raycast at +-2.05 m deck edge (~4.42 m top vs 4.00 m deck).
      const wf = layout.hazards.find((h) => h.id === "bridge_wf_2")!;
      const curbX = wf.x + Math.cos(wf.rotY) * 2.05;
      const curbZ = wf.z - Math.sin(wf.rotY) * 2.05;
      const curbHit = pw.raycastDown(curbX, 8, curbZ, 10);
      expect(curbHit).not.toBeNull();
      expect(curbHit!.y).toBeGreaterThan(4.3);
    } finally {
      pw.dispose();
    }
  });
});

describe("Step 2E bulletproof safe-road recovery", () => {
  it("never drops onto bridges, mud basin, river banks, or fallen boulders and double-tap advances", () => {
    const helper = new RecoveryHelper(layout);
    expect(helper.getNodeCount()).toBeGreaterThan(80);

    const bridgeSegs = layout.hazards.filter((h) => h.role === "bridge");
    const mudZone = layout.hazardZones.find((hz) => hz.type === "mud_basin")!;
    const fallen = [{ x: -12, z: -74 }];

    const traps: Array<[string, number, number]> = [
      ["Waterfall bridge edge", -29.9, -8.0],
      ["River water center", -22.0, 16.0],
      ["Mud basin center", mudZone.x, mudZone.z],
      ["Landslide boulder", -12.0, -74.0],
    ];

    for (const [label, tx, tz] of traps) {
      const pose = helper.findSafeRecoveryPose(tx, tz, layout.outposts[1], fallen, false);
      for (const br of bridgeSegs) {
        expect(Math.hypot(pose.x - br.x, pose.z - br.z), `${label} bridge clearance`).toBeGreaterThanOrEqual(15.0 - 0.01);
      }
      expect(distToLowerRiver(pose.x, pose.z), `${label} river clearance`).toBeGreaterThanOrEqual(10.5 - 0.01);
      expect(Math.hypot(pose.x - fallen[0].x, pose.z - fallen[0].z), `${label} boulder clearance`).toBeGreaterThanOrEqual(6.5 - 0.01);
      if (pose.routeId === "leg1_risky") {
        expect(Math.hypot(pose.x - mudZone.x, pose.z - mudZone.z), `${label} mud clearance`).toBeGreaterThanOrEqual(mudZone.radius * 0.95 - 0.01);
      }
    }

    // Double-tap R advances >= 12 m to an alternate verified safe pose.
    const first = helper.findSafeRecoveryPose(-90, -100, layout.outposts[3], [], false);
    const second = helper.findSafeRecoveryPose(first.x, first.z, layout.outposts[3], [], true);
    expect(Math.hypot(second.x - first.x, second.z - first.z)).toBeGreaterThanOrEqual(12);
  });
});

describe("Step 2E foliage shadow-pass & distance chunk culling", () => {
  it("disables castShadow on pine chunks > 70 m and hides far grass/bush chunks cleanly", () => {
    const mkChunk = (layer: string, x: number, z: number): FoliageChunkEntry => {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 1);
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, 0, z), 5);
      return { mesh, layer, center: new THREE.Vector3(x, 0, z), radius: 5 };
    };

    const chunks = [
      mkChunk("pine_tree_a", 30, 0),
      mkChunk("pine_tree_a", 120, 0),
      mkChunk("pine_tree_b", 220, 0),
      mkChunk("grass_tuft", 95, 0),
      mkChunk("bush_cluster", 140, 0),
    ];

    updateFoliageCulling(chunks, new THREE.Vector3(0, 0, 0), false);
    expect(chunks[0].mesh.visible).toBe(true);
    expect(chunks[0].mesh.castShadow).toBe(true);
    expect(chunks[1].mesh.visible).toBe(true);
    expect(chunks[1].mesh.castShadow).toBe(false);
    expect(chunks[2].mesh.visible).toBe(false);
    expect(chunks[2].mesh.castShadow).toBe(false);
    expect(chunks[3].mesh.visible).toBe(false);
    expect(chunks[4].mesh.visible).toBe(false);

    // Lite mode disables ALL pine castShadow and grass visibility even at 30 m.
    updateFoliageCulling(chunks, new THREE.Vector3(0, 0, 0), true);
    expect(chunks[0].mesh.castShadow).toBe(false);
    expect(chunks[0].mesh.visible).toBe(true);

    expect(typeof collectFoliageChunks).toBe("function");
  });
});
