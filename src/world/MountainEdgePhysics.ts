import {
  findNearestSplineSample,
  type MountainLayout,
  type MountainSplineSample,
} from "./MountainTypes.ts";

export const OUTER_CRUMBLE_STRIP_M = 0.45;
export const CLIFF_FALL_DROP_M = 14.0;

export interface EdgeStatus {
  onEdge: boolean;
  wetSlick: boolean;
  inPassingBay: boolean;
  gripMultiplier: number;
  lateralOut: number; // + = toward abyss from centerline
  outerEdgeDistM: number; // remaining distance to cliff lip
  hasFallenOff: boolean;
  nearestSample: MountainSplineSample;
}

/** Pure detector for outer 0.45 m cliff crumble grip drop, waterfall slick ledge, and fall recovery. */
export function evaluateRoadEdge(
  layout: MountainLayout,
  x: number,
  y: number,
  z: number,
  vehicleHalfWidthM = 0.85,
  sHint?: number,
): EdgeStatus {
  const hit = findNearestSplineSample(layout.spline, x, z, y, sHint);
  const s = hit.sample;
  const innerSign = s.innerSign ?? 1;
  const lateralOut = -hit.lateralLeft * innerSign; // positive toward the outer cliff drop on BOTH east & west legs!
  const outerTirePos = lateralOut + vehicleHalfWidthM * 0.72;
  const outerEdgeDistM = s.outW - outerTirePos;
  const onEdge = s.edge === 1 && lateralOut > 0 && outerEdgeDistM <= OUTER_CRUMBLE_STRIP_M && outerEdgeDistM >= -1.2;
  const wetSlick = s.slick === 1;
  const inPassingBay = s.bay === 1;
  const hasFallenOff = y < s.y - CLIFF_FALL_DROP_M;

  let gripMultiplier = 1.0;
  if (onEdge) gripMultiplier = 0.62;
  else if (wetSlick) gripMultiplier = 0.68;

  return {
    onEdge,
    wetSlick,
    inPassingBay,
    gripMultiplier,
    lateralOut,
    outerEdgeDistM,
    hasFallenOff,
    nearestSample: s,
  };
}

export interface SafeRecoverySpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
}

/** Finds the last passed safe Passing Bay or Checkpoint at or behind playerS (never traps on cliff edge). */
export function findLastSafeBayOrCheckpoint(
  layout: MountainLayout,
  playerS: number,
): SafeRecoverySpot {
  let bestS = -1;
  let best: SafeRecoverySpot = {
    x: layout.checkpoints[0].x,
    y: layout.checkpoints[0].y + 0.35,
    z: layout.checkpoints[0].z,
    yaw: layout.checkpoints[0].yaw,
    label: layout.checkpoints[0].label,
  };

  for (const cp of layout.checkpoints) {
    if (cp.s <= playerS + 4 && cp.s > bestS) {
      bestS = cp.s;
      best = { x: cp.x, y: cp.y + 0.35, z: cp.z, yaw: cp.yaw, label: cp.label };
    }
  }
  for (const bay of layout.passingBays) {
    if (bay.s <= playerS + 4 && bay.s > bestS) {
      bestS = bay.s;
      best = {
        x: bay.x + bay.innerOffsetX * 1.4,
        y: bay.y + 0.35,
        z: bay.z + bay.innerOffsetZ * 1.4,
        yaw: bay.yaw,
        label: `PASSING BAY`,
      };
    }
  }
  return best;
}
