import type { ModelPlacement, OutpostPlacement, ValleyLayout, Vec3 } from "../map/ValleyTypes.ts";
import { sampleHeightfieldBilinear } from "./ColliderBuilders.ts";

export interface SafeRecoveryPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
  isOutpost: boolean;
  routeId?: string;
  routeDist?: number;
}

export interface BoulderSpot {
  x: number;
  z: number;
}

interface CandidateNode {
  x: number;
  y: number;
  z: number;
  tangentX: number;
  tangentZ: number;
  label: string;
  isOutpost: boolean;
  routeId?: string;
  routeDist?: number;
}

const BRIDGE_EXCLUDE_M = 15.0;
const BOULDER_EXCLUDE_M = 6.5;
const RIVER_EXCLUDE_M = 10.5;
const DOUBLE_TAP_STEP_M = 18.0;

function distToRiver(x: number, z: number, layout: ValleyLayout): number {
  const pts = layout.river.lowerPoints;
  const wf = layout.river.waterfallPoint;
  let best = Math.hypot(x - wf.x, z - (wf.z - 12.7));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1)));
    const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
    if (d < best) best = d;
  }
  return best;
}

function distToBridgeCenterline(x: number, z: number, bridges: Map<string, ModelPlacement[]>): number {
  let best = Infinity;
  for (const segs of bridges.values()) {
    for (const s of segs) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < best) best = d;
    }
  }
  return best;
}

// Precomputes verified dry, unobstructed safe road centerline nodes & outpost pads.
export class RecoveryHelper {
  private readonly layout: ValleyLayout;
  private readonly baseNodes: CandidateNode[] = [];
  private readonly staticBoulders: BoulderSpot[] = [];

  constructor(layout: ValleyLayout) {
    this.layout = layout;
    const bridges = new Map<string, ModelPlacement[]>();
    for (const h of layout.hazards) {
      if (h.role === "bridge" || h.role === "log_beam" || h.role === "ramp_jump" || h.role === "barricade" || h.role === "gorge_sawhorse") {
        const prefix = h.id.replace(/_\d+$/, "");
        const arr = bridges.get(prefix) ?? [];
        arr.push(h);
        bridges.set(prefix, arr);
      } else if (h.role === "boulder") {
        this.staticBoulders.push({ x: h.x, z: h.z });
      }
    }
    const mudZone = layout.hazardZones.find((hz) => hz.type === "mud_basin");

    for (const rt of layout.routes) {
      for (const s of rt.samples) {
        if (distToBridgeCenterline(s.x, s.z, bridges) < BRIDGE_EXCLUDE_M) continue;
        if (distToRiver(s.x, s.z, layout) < RIVER_EXCLUDE_M) continue;
        if (mudZone && rt.id === "leg1_risky" && Math.hypot(s.x - mudZone.x, s.z - mudZone.z) < mudZone.radius * 0.95) continue;
        if (this.staticBoulders.some((b) => Math.hypot(s.x - b.x, s.z - b.z) < BOULDER_EXCLUDE_M)) continue;
        this.baseNodes.push({
          x: s.x, y: sampleHeightfieldBilinear(layout.heightfield, s.x, s.z), z: s.z,
          tangentX: s.tangentX, tangentZ: s.tangentZ, label: rt.label,
          isOutpost: false, routeId: rt.id, routeDist: s.dist,
        });
      }
    }
    for (const op of layout.outposts) {
      this.baseNodes.push({
        x: op.x, y: sampleHeightfieldBilinear(layout.heightfield, op.x, op.z), z: op.z,
        tangentX: 0, tangentZ: op.id === "basecamp" ? -1 : 1,
        label: op.label, isOutpost: true,
      });
    }
  }

  getNodeCount(): number {
    return this.baseNodes.length;
  }

  findSafeRecoveryPose(
    x: number,
    z: number,
    targetOutpost?: OutpostPlacement | Vec3 | null,
    fallenBoulders: BoulderSpot[] = [],
    stepAhead = false,
  ): SafeRecoveryPose {
    const clearNodes = this.baseNodes.filter(
      (n) => !fallenBoulders.some((b) => Math.hypot(n.x - b.x, n.z - b.z) < BOULDER_EXCLUDE_M),
    );
    const pool = clearNodes.length > 0 ? clearNodes : this.baseNodes;

    let best = pool[0];
    let bestD2 = Infinity;
    for (const n of pool) {
      const d2 = (x - n.x) * (x - n.x) + (z - n.z) * (z - n.z);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = n;
      }
    }

    // Double-tap R safety net: advance >= 18 m along the route (or jump to nearest Outpost pad).
    if (stepAhead) {
      let chosen: CandidateNode | null = null;
      if (best.routeId && best.routeDist !== undefined) {
        let bestStepD = Infinity;
        for (const n of pool) {
          if (n.routeId !== best.routeId || n.routeDist === undefined) continue;
          const delta = Math.abs(n.routeDist - best.routeDist);
          if (delta >= DOUBLE_TAP_STEP_M && Math.hypot(n.x - x, n.z - z) >= 12 && delta < bestStepD) {
            bestStepD = delta;
            chosen = n;
          }
        }
      }
      if (!chosen) {
        let bestOpD = Infinity;
        for (const n of pool) {
          if (!n.isOutpost) continue;
          const d = Math.hypot(n.x - x, n.z - z);
          if (d >= 10 && d < bestOpD) {
            bestOpD = d;
            chosen = n;
          }
        }
      }
      if (chosen) best = chosen;
    }

    let tx = best.tangentX;
    let tz = best.tangentZ;
    if (targetOutpost) {
      const toX = targetOutpost.x - best.x;
      const toZ = targetOutpost.z - best.z;
      if (tx * toX + tz * toZ < 0) {
        tx = -tx;
        tz = -tz;
      }
      if (best.isOutpost) {
        const len = Math.hypot(toX, toZ) || 1;
        tx = toX / len;
        tz = toZ / len;
      }
    }

    return {
      x: best.x,
      y: best.y,
      z: best.z,
      yaw: Math.atan2(tx, tz),
      label: best.label,
      isOutpost: best.isOutpost,
      routeId: best.routeId,
      routeDist: best.routeDist,
    };
  }
}
