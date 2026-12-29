import RAPIER from "@dimforge/rapier3d-compat";
import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";

export interface PropColliderCounts {
  pines: number;
  rocks: number;
  fences: number;
  signposts: number;
  sawhorses: number;
  barge: number;
  curbRails: number;
}

export interface SolidPropBuildResult {
  counts: PropColliderCounts;
  bargeBody: RAPIER.RigidBody | null;
}

function quatFromYaw(rotY: number): RAPIER.Quaternion {
  const half = rotY * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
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

// 100% solid static colliders for every pine trunk, cliff rock, fence, signpost, sawhorse & barge.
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
    curbRails: 0,
  };

  // Share one fixed body for static cylinders/spheres so Rapier's BVH handles ~3,000 shapes in <0.1 ms.
  const staticPropsBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

  const pineList = [...layout.instances.pine_tree_a, ...layout.instances.pine_tree_b];
  for (const t of pineList) {
    const sc = t.scale ?? 1;
    const col = RAPIER.ColliderDesc.cylinder(2.4, 0.30 * sc)
      .setTranslation(t.x, t.y + 2.4, t.z)
      .setFriction(0.6);
    world.createCollider(col, staticPropsBody);
    counts.pines++;
  }

  for (const r of layout.instances.cliff_rock) {
    const sc = r.scale ?? 1;
    const radius = 0.90 * sc;
    const col = RAPIER.ColliderDesc.ball(radius)
      .setTranslation(r.x, r.y + radius * 0.65, r.z)
      .setFriction(0.85);
    world.createCollider(col, staticPropsBody);
    counts.rocks++;
  }

  // All timber trail guardrail fences (3.0 x 0.95 x 0.25 m).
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
