import RAPIER from "@dimforge/rapier3d-compat";
import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";

export interface PropColliderCounts {
  pines: number;
  rocks: number;
  fences: number;
  signposts: number;
  sawhorses: number;
  barge: number;
}

export interface SolidPropBuildResult {
  counts: PropColliderCounts;
  bargeBody: RAPIER.RigidBody | null;
}

const NEAR_DIST_M = 24;
const NEAR_DIST_SQ = NEAR_DIST_M * NEAR_DIST_M;

function quatFromYaw(rotY: number): RAPIER.Quaternion {
  const half = rotY * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

function isNearRoadOrOutpost(x: number, z: number, layout: ValleyLayout): boolean {
  for (const op of layout.outposts) {
    const dx = x - op.x;
    const dz = z - op.z;
    if (dx * dx + dz * dz <= NEAR_DIST_SQ) return true;
  }
  for (const rt of layout.routes) {
    for (const s of rt.samples) {
      const dx = x - s.x;
      const dz = z - s.z;
      if (dx * dx + dz * dz <= NEAR_DIST_SQ) return true;
    }
  }
  return false;
}

function addBox(
  world: RAPIER.World,
  x: number,
  y: number,
  z: number,
  rotY: number,
  hx: number,
  hy: number,
  hz: number,
  friction = 0.8,
  kinematic = false,
): RAPIER.RigidBody {
  const desc = kinematic
    ? RAPIER.RigidBodyDesc.kinematicPositionBased()
    : RAPIER.RigidBodyDesc.fixed();
  const body = world.createRigidBody(desc.setTranslation(x, y, z).setRotation(quatFromYaw(rotY)));
  world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(friction), body);
  return body;
}

export function buildSolidPropColliders(
  world: RAPIER.World,
  layout: ValleyLayout,
): SolidPropBuildResult {
  const counts: PropColliderCounts = {
    pines: 0,
    rocks: 0,
    fences: 0,
    signposts: 0,
    sawhorses: 0,
    barge: 0,
  };

  // Share one fixed body for static roadside cylinder/sphere colliders to keep broadphase lean.
  const staticPropsBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

  const pineList = [...layout.instances.pine_tree_a, ...layout.instances.pine_tree_b];
  for (const t of pineList) {
    if (!isNearRoadOrOutpost(t.x, t.z, layout)) continue;
    const sc = t.scale ?? 1;
    const col = RAPIER.ColliderDesc.cylinder(2.2, 0.28 * sc)
      .setTranslation(t.x, t.y + 2.2, t.z)
      .setFriction(0.6);
    world.createCollider(col, staticPropsBody);
    counts.pines++;
  }

  for (const r of layout.instances.cliff_rock) {
    if (!isNearRoadOrOutpost(r.x, r.z, layout)) continue;
    const sc = r.scale ?? 1;
    const radius = 0.85 * sc;
    const col = RAPIER.ColliderDesc.ball(radius)
      .setTranslation(r.x, r.y + radius * 0.65, r.z)
      .setFriction(0.85);
    world.createCollider(col, staticPropsBody);
    counts.rocks++;
  }

  // All 41 timber trail guardrail fences (3.0 x 0.95 x 0.25 m).
  for (const f of layout.instances.fence_post_rail) {
    addBox(world, f.x, f.y + 0.475, f.z, f.rotY, 1.5, 0.475, 0.125, 0.65);
    counts.fences++;
  }

  for (const s of layout.structures) {
    if (s.role === "signpost") {
      const col = RAPIER.ColliderDesc.cylinder(1.2, 0.35)
        .setTranslation(s.x, s.y + 1.2, s.z)
        .setFriction(0.6);
      world.createCollider(col, staticPropsBody);
      counts.signposts++;
    }
  }

  for (const h of layout.hazards) {
    if (h.role === "sawhorse") {
      addBox(world, h.x, h.y + 0.475, h.z, h.rotY, 0.8, 0.475, 0.34, 0.7);
      counts.sawhorses++;
    }
  }

  let bargeBody: RAPIER.RigidBody | null = null;
  const bargePlacement: ModelPlacement | undefined = layout.structures.find((s) => s.role === "ferry");
  if (bargePlacement) {
    // Solid hull/deck box aligned so top sits flush at barge.y + 0.85 m.
    bargeBody = addBox(
      world,
      bargePlacement.x,
      bargePlacement.y + 0.425,
      bargePlacement.z,
      bargePlacement.rotY,
      2.1,
      0.425,
      4.2,
      1.05,
      true,
    );
    counts.barge = 1;
  }

  return { counts, bargeBody };
}
