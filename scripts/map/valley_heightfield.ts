import type { HeightfieldSpec, RouteSpline, Vec3 } from "../../src/map/ValleyTypes.ts";
import {
  HALF_WORLD,
  LOWER_RIVER_CTRL,
  LOWER_WATER_Y,
  OUTPOSTS,
  UPPER_RIVER_CTRL,
  UPPER_WATER_Y,
  WORLD_SIZE,
  queryNearestOnPolyline,
  samplePolyline3,
} from "./valley_routes.ts";

export const HF_ROWS = 129;
export const HF_COLS = 129;
export const HF_CELL = WORLD_SIZE / (HF_COLS - 1); // 2.5 m exact

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iz: number): number {
  const h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

export interface RiverSampled {
  upper: Vec3[];
  lower: Vec3[];
}

export function buildRiverPolylines(): RiverSampled {
  return {
    upper: samplePolyline3(UPPER_RIVER_CTRL, 24),
    lower: samplePolyline3(LOWER_RIVER_CTRL, 48),
  };
}

export interface TerrainEval {
  height: number;
  roadDist: number;
  nearestRoadTier: "safe" | "risky" | "none";
  riverDist: number;
  mudWeight: number;
  inBridgeGap: boolean;
}

// Deterministic terrain height and classification query used by heightfield, scatter, and vertex colors.
export function evalTerrainAt(
  x: number,
  z: number,
  routes: RouteSpline[],
  river: RiverSampled,
): TerrainEval {
  // 1. Broad valley macro slope: South low (3 m) -> West mid (14 m) -> Northeast high (22 m)
  const northT = smoothstep(120, -120, z);
  const westT = smoothstep(40, -120, x);
  const neT = smoothstep(-20, 110, x) * smoothstep(20, -120, z);
  let h = 2.8 + northT * 9.5 + westT * 4.5 + neT * 10.5;

  // Natural rolling meadow hills
  h += (fbm(x * 0.015 + 3.1, z * 0.015 + 7.4, 3) - 0.5) * 6.5;

  // Dramatic mountain rim peaks around map perimeter (~32-42 m)
  const edgeD = Math.max(Math.abs(x), Math.abs(z));
  const rimT = smoothstep(118, 158, edgeD);
  const rimPeaks = 10 + fbm(x * 0.025 + 1.7, z * 0.025 + 9.2, 3) * 14;
  h += rimT * rimPeaks;

  // Cliff wall rising directly north of leg3_risky shelf (z ~ -60..-70 -> dramatic rockfall ledge)
  const cliffBandX = smoothstep(-82, -55, x) * (1 - smoothstep(45, 76, x));
  const cliffWall = smoothstep(-70, -54, z) * (1 - smoothstep(-50, -34, z));
  h += cliffBandX * cliffWall * 6.5;

  // Raised headwater plateau cradling compact upper waterfall pool (z in [-58, -32], centered near x=-32)
  const upperPlateau =
    (1 - smoothstep(14, 28, Math.abs(x + 32))) *
    smoothstep(-28, -40, z) *
    (1 - smoothstep(-60, -76, z));
  h = h * (1 - upperPlateau * 0.62) + 9.4 * (upperPlateau * 0.62);

  // Flat riverbank shelf for grizzly_bear beside Waterfall Bridge exit (guaranteed slope <= 8 deg)
  const bearShelfD = Math.hypot(x + 42, z + 20);
  const bearShelfW = 1 - smoothstep(4.5, 11.5, bearShelfD);
  if (bearShelfW > 0) {
    h = h * (1 - bearShelfW) + 4.4 * bearShelfW;
  }

  // Sunken Mud Basin around leg1_risky (x=20, z=64)
  const mudD = Math.hypot((x - 19) * 1.15, (z - 64) * 0.72);
  const mudWeight = 1 - smoothstep(10, 26, mudD);
  if (mudWeight > 0) {
    h = h * (1 - mudWeight * 0.65) + 2.15 * (mudWeight * 0.65);
  }

  // 2. Carve organic upper waterfall oval pool & deeper lower river channel (-0.6 m floor stops z-fighting)
  const upQ = queryNearestOnPolyline(x, z, river.upper);
  const loQ = queryNearestOnPolyline(x, z, river.lower);
  const poolEllip = Math.hypot((x + 32) / 8.0, (z + 44.5) / 11.2);
  const riverDist = Math.min(poolEllip * 7.8, loQ.dist);

  if (poolEllip < 1.65) {
    const t = 1 - smoothstep(0.75, 1.65, poolEllip);
    h = h * (1 - t) + (UPPER_WATER_Y - 1.95) * t;
  }
  if (loQ.dist < 20) {
    const t = 1 - smoothstep(7.8, 20, loQ.dist);
    h = h * (1 - t) + (LOWER_WATER_Y - 1.95) * t;
  }

  // 3. Identify bridge spans so carved river channel stays OPEN beneath bridge decks!
  const inBridgeGap =
    (loQ.dist < 9.5 && Math.abs(z + 8) < 9.0) || // leg2_risky waterfall bridge gorge
    (loQ.dist < 9.5 && Math.abs(z - 30) < 8.5); // leg2_safe lower timber bridge crossing

  // 4. Carve smooth roadbeds (keep gorge open where bridges span the river)
  let roadDist = Infinity;
  let nearestRoadTier: "safe" | "risky" | "none" = "none";
  let roadBlend = 0;
  let roadTargetH = h;

  for (const r of routes) {
    const q = queryNearestOnPolyline(x, z, r.samples);
    if (q.dist < roadDist) {
      roadDist = q.dist;
      nearestRoadTier = r.tier;
    }
    const skipBridge =
      (r.id === "leg2_risky" && loQ.dist < 8.0 && Math.abs(q.point.z + 8) < 9.0) ||
      (r.id === "leg2_safe" && loQ.dist < 8.0 && Math.abs(q.point.z - 30) < 8.5);
    if (skipBridge) continue;

    const inner = r.halfWidth + 0.6;
    const outer = r.halfWidth + 9.0;
    if (q.dist < outer) {
      const w = 1 - smoothstep(inner, outer, q.dist);
      if (w > roadBlend) {
        roadBlend = w;
        roadTargetH = q.point.y;
      }
    }
  }
  if (roadBlend > 0 && !inBridgeGap) {
    h = h * (1 - roadBlend) + roadTargetH * roadBlend;
  }

  // 5. Carve completely flat Outpost Pads LAST (variance <= 0.15 m guaranteed)
  for (const op of OUTPOSTS) {
    const d = Math.hypot(x - op.x, z - op.z);
    if (d < op.padRadius + 13) {
      const w = 1 - smoothstep(op.padRadius + 1.5, op.padRadius + 13, d);
      h = h * (1 - w) + op.y * w;
    }
  }

  // Keep bear riverbank shelf level against surrounding road/river shoulders
  if (bearShelfW > 0.72) {
    h = h * (1 - smoothstep(0.72, 0.96, bearShelfW)) + 4.4 * smoothstep(0.72, 0.96, bearShelfW);
  }

  const finalH = Math.max(0.0, h);
  return { height: finalH, roadDist, nearestRoadTier, riverDist, mudWeight, inBridgeGap };
}

export function buildHeightfield(routes: RouteSpline[], river: RiverSampled): HeightfieldSpec {
  const heights: number[] = new Array(HF_ROWS * HF_COLS);
  for (let iz = 0; iz < HF_ROWS; iz++) {
    const z = -HALF_WORLD + iz * HF_CELL;
    for (let ix = 0; ix < HF_COLS; ix++) {
      const x = -HALF_WORLD + ix * HF_CELL;
      const ev = evalTerrainAt(x, z, routes, river);
      heights[iz * HF_COLS + ix] = +ev.height.toFixed(2);
    }
  }
  return {
    rows: HF_ROWS,
    cols: HF_COLS,
    cellSize: HF_CELL,
    originX: -HALF_WORLD,
    originZ: -HALF_WORLD,
    heights,
  };
}

export function sampleHeightfield(hf: HeightfieldSpec, x: number, z: number): number {
  const fx = Math.max(0, Math.min(hf.cols - 1.0001, (x - hf.originX) / hf.cellSize));
  const fz = Math.max(0, Math.min(hf.rows - 1.0001, (z - hf.originZ) / hf.cellSize));
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const h00 = hf.heights[iz * hf.cols + ix];
  const h10 = hf.heights[iz * hf.cols + ix + 1];
  const h01 = hf.heights[(iz + 1) * hf.cols + ix];
  const h11 = hf.heights[(iz + 1) * hf.cols + ix + 1];
  const h0 = h00 + (h10 - h00) * tx;
  const h1 = h01 + (h11 - h01) * tx;
  return h0 + (h1 - h0) * tz;
}
