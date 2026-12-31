import RAPIER from "@dimforge/rapier3d-compat";
import { FIXED_DT, MAX_SUBSTEPS, type RaycastResult, type SafeRoadPoint } from "../physics/PhysicsWorld.ts";
import { findLastSafeBayOrCheckpoint } from "./MountainEdgePhysics.ts";
import { findNearestSplineSample, type MountainLayout } from "./MountainTypes.ts";

export interface TrimeshPayload {
  name: string;
  vertices: Float32Array;
  indices: Uint32Array;
  friction: number;
}

/**
 * Exact Rapier3D trimesh physics world for the continuous spiral mountain pass.
 * Shares the exact PhysicsWorld interface used by VehicleController (zero soft heightfield blurring!).
 */
export class MountainPhysicsWorld {
  readonly world: RAPIER.World;
  readonly mountainLayout: MountainLayout;
  readonly trimeshTriCount: number;
  private accumulator = 0;

  constructor(layout: MountainLayout, meshes: readonly TrimeshPayload[]) {
    this.mountainLayout = layout;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    let tris = 0;
    for (const m of meshes) {
      if (m.vertices.length < 9 || m.indices.length < 3) continue;
      const desc = RAPIER.ColliderDesc.trimesh(m.vertices, m.indices)
        .setFriction(m.friction)
        .setRestitution(0.05);
      this.world.createCollider(desc, body);
      tris += m.indices.length / 3;
    }
    // Add solid ceiling & pillar walls on arch gallery tunnels so players don't climb out through roofs.
    for (const prop of layout.archProps) {
      if (prop.role !== "tunnel") continue;
      const half = prop.rotY * 0.5;
      const tb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(prop.x, prop.y, prop.z)
          .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
      );
      // Outer low parapet curb (keeps light taps exciting without vanishing through pillars)
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.45, 0.55, 6.8).setTranslation(-3.15, 0.55, 0).setFriction(0.6),
        tb,
      );
    }
    this.trimeshTriCount = tris;
    this.world.step();
  }

  getInterpolationAlpha(): number {
    return Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
  }

  step(frameDt: number, onSubstep?: (dt: number) => void): number {
    this.accumulator = Math.min(this.accumulator + Math.max(0, frameDt), FIXED_DT * MAX_SUBSTEPS);
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      onSubstep?.(FIXED_DT);
      this.world.step();
      this.accumulator -= FIXED_DT;
      steps++;
    }
    return steps;
  }

  raycastDown(x: number, startY: number, z: number, maxDist = 45): RaycastResult | null {
    const ray = new RAPIER.Ray({ x, y: startY, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRayAndGetNormal(ray, maxDist, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    if (!hit) return null;
    return { y: startY - hit.timeOfImpact, normalY: hit.normal.y, distance: hit.timeOfImpact };
  }

  sampleGroundHeight(x: number, z: number, yHint?: number): number {
    const hit = findNearestSplineSample(this.mountainLayout.spline, x, z, yHint);
    return hit.sample.y;
  }

  isSubmergedInWater(): boolean {
    return false;
  }

  isInsideMudBasin(): boolean {
    return false;
  }

  findNearestSafeRoadPoint(x: number, z: number, yHint?: number): SafeRoadPoint {
    const hit = findNearestSplineSample(this.mountainLayout.spline, x, z, yHint);
    const safe = findLastSafeBayOrCheckpoint(this.mountainLayout, hit.sample.s);
    return { x: safe.x, y: safe.y, z: safe.z, yaw: safe.yaw, routeLabel: safe.label };
  }

  findNearestLocationLabel(x: number, z: number, yHint?: number): string {
    const hit = findNearestSplineSample(this.mountainLayout.spline, x, z, yHint);
    const y = hit.sample.y;
    if (hit.sample.bay === 1) return "PASSING BAY";
    if (hit.sample.slick === 1) return "WATERFALL LEDGE";
    if (y >= 198) return "SKY PEAK";
    if (y >= 145) return "CLOUD RIDGE";
    if (y >= 90) return "GORGE TUNNEL";
    if (y >= 42) return "CHAI POINT";
    return "FOOTHILL BASE";
  }

  dispose(): void {
    this.world.free();
  }
}
