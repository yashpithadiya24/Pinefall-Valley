import RAPIER from "@dimforge/rapier3d-compat";
import type { ValleyLayout, Vec3 } from "../map/ValleyTypes.ts";
import {
  WATER_RESET_DEPTH,
  buildStaticWorldColliders,
  sampleHeightfieldBilinear,
  type PropColliderCounts,
} from "./ColliderBuilders.ts";

export { sampleHeightfieldBilinear, toRapierHeightfieldArray } from "./ColliderBuilders.ts";
export type { PropColliderCounts } from "./ColliderBuilders.ts";

export const FIXED_DT = 1 / 60;
export const MAX_SUBSTEPS = 3;

let rapierInitPromise: Promise<void> | null = null;

export function ensureRapierInit(): Promise<void> {
  if (!rapierInitPromise) rapierInitPromise = RAPIER.init();
  return rapierInitPromise;
}

export interface SafeRoadPoint extends Vec3 {
  yaw: number;
  routeLabel: string;
}

export interface RaycastResult {
  y: number;
  normalY: number;
  distance: number;
}

export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly layout: ValleyLayout;
  readonly waterSensorHandles: Set<number>;
  readonly propColliderCounts: PropColliderCounts;
  readonly bargeBody: RAPIER.RigidBody | null;
  private readonly dynamicBoulderBodies: RAPIER.RigidBody[] = [];
  private accumulator = 0;

  constructor(layout: ValleyLayout) {
    this.layout = layout;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const built = buildStaticWorldColliders(this.world, layout);
    this.waterSensorHandles = built.waterSensorHandles;
    this.propColliderCounts = built.propCounts;
    this.bargeBody = built.bargeBody;
    this.world.step(); // Prime query pipeline for immediate raycasts.
  }

  getInterpolationAlpha(): number {
    return Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
  }

  setBargePose(x: number, y: number, z: number, rotY: number): void {
    if (!this.bargeBody) return;
    const half = rotY * 0.5;
    this.bargeBody.setNextKinematicTranslation({ x, y: y + 0.425, z });
    this.bargeBody.setNextKinematicRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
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

  sampleGroundHeight(x: number, z: number): number {
    return sampleHeightfieldBilinear(this.layout.heightfield, x, z);
  }

  raycastDown(x: number, startY: number, z: number, maxDist = 80): RaycastResult | null {
    const ray = new RAPIER.Ray({ x, y: startY, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRayAndGetNormal(ray, maxDist, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    if (!hit) return null;
    return { y: startY - hit.timeOfImpact, normalY: hit.normal.y, distance: hit.timeOfImpact };
  }

  isSubmergedInWater(x: number, y: number, z: number): boolean {
    const { lowerPoints, lowerWaterY, upperWaterY, waterfallPoint, widthM } = this.layout.river;
    const poolEllip = Math.hypot((x - waterfallPoint.x) / 7.2, (z - (waterfallPoint.z - 12.7)) / 10.0);
    if (poolEllip < 1.0 && y < upperWaterY - WATER_RESET_DEPTH) return true;
    if (y >= lowerWaterY - WATER_RESET_DEPTH) return false;
    const hw = widthM * 0.52;
    for (let i = 0; i < lowerPoints.length - 1; i++) {
      const a = lowerPoints[i];
      const b = lowerPoints[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1)));
      if (Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)) < hw) return true;
    }
    return false;
  }

  isInsideMudBasin(x: number, z: number): boolean {
    return this.layout.hazardZones.some(
      (hz) => hz.type === "mud_basin" && Math.hypot(x - hz.x, z - hz.z) < hz.radius * 0.9,
    );
  }

  findNearestSafeRoadPoint(x: number, z: number): SafeRoadPoint {
    let bestD2 = Infinity;
    let best: SafeRoadPoint = { x: 0, y: 3.0, z: 172, yaw: Math.PI, routeLabel: "Basecamp" };
    for (const rt of this.layout.routes) {
      for (const s of rt.samples) {
        const d2 = (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = { x: s.x, y: s.y, z: s.z, yaw: Math.atan2(s.tangentX, s.tangentZ), routeLabel: rt.label };
        }
      }
    }
    return best;
  }

  findNearestLocationLabel(x: number, z: number): string {
    for (const op of this.layout.outposts) {
      if (Math.hypot(x - op.x, z - op.z) < op.padRadius + 6) return op.label;
    }
    return this.findNearestSafeRoadPoint(x, z).routeLabel;
  }

  addStaticBoulder(x: number, y: number, z: number, rotY: number, hx: number, hy: number, hz: number): void {
    const half = rotY * 0.5;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(x, y + hy, z)
        .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
    );
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.85), body);
    this.dynamicBoulderBodies.push(body);
  }

  clearDynamicBoulders(): void {
    for (const body of this.dynamicBoulderBodies) {
      this.world.removeRigidBody(body);
    }
    this.dynamicBoulderBodies.length = 0;
  }

  distanceToRiver(x: number, z: number): number {
    const pts = this.layout.river.lowerPoints;
    const wf = this.layout.river.waterfallPoint;
    let best = Math.hypot(x - wf.x, z - (wf.z - 12.7));
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]; const b = pts[i + 1];
      const abx = b.x - a.x; const abz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1)));
      const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
      if (d < best) best = d;
    }
    return best;
  }

  dispose(): void {
    this.clearDynamicBoulders();
    this.world.free();
  }
}
