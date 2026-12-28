import type { OutpostPlacement, RouteSample, RouteSpline, Vec2, Vec3 } from "../../src/map/ValleyTypes.ts";

export interface RouteDef {
  id: RouteSpline["id"];
  leg: 1 | 2 | 3;
  tier: "safe" | "risky";
  label: string;
  halfWidth: number;
  controlPoints: Vec3[];
  sampleCount: number;
}

export const WORLD_SIZE = 320;
export const HALF_WORLD = WORLD_SIZE / 2;
export const LOWER_WATER_Y = 1.6;
export const UPPER_WATER_Y = 7.6;

export const OUTPOSTS: OutpostPlacement[] = [
  { id: "basecamp", label: "Basecamp", x: 0, y: 3.0, z: 116, padRadius: 14 },
  { id: "river_station", label: "River Station", x: 16, y: 4.0, z: 18, padRadius: 14 },
  { id: "pine_ridge", label: "Pine Ridge", x: -92, y: 14.0, z: -48, padRadius: 13 },
  { id: "summit_camp", label: "Summit Camp", x: 84, y: 22.0, z: -94, padRadius: 14 },
];

// Compact headwater spring feeding the organic upper oval pool behind the waterfall lip
export const UPPER_RIVER_CTRL: Vec3[] = [
  { x: -32, y: UPPER_WATER_Y, z: -55 }, { x: -31.5, y: UPPER_WATER_Y, z: -47 },
  { x: -32, y: UPPER_WATER_Y, z: -39.5 }, { x: -32, y: UPPER_WATER_Y, z: -34.0 },
];

// Waterfall cliff drop at (-32, 7.6 -> 1.6, -33)
export const WATERFALL_POINT: Vec3 = { x: -32, y: LOWER_WATER_Y, z: -33 };

export interface BridgeSpec {
  id: string;
  routeId: "leg2_risky" | "leg2_safe";
  cx: number;
  cz: number;
  dirX: number;
  dirZ: number;
  segments: number;
  segLen: number;
  deckY: number;
}

// Single source of truth: 4 x 6.0 m = 24.0 m spans overlapping both dry riverbanks by >= 3.0 m!
export const BRIDGE_SPECS: BridgeSpec[] = [
  { id: "wf", routeId: "leg2_risky", cx: -29.94, cz: -8.0, dirX: -0.9961, dirZ: -0.0881, segments: 4, segLen: 5.96, deckY: 4.0 },
  { id: "safe", routeId: "leg2_safe", cx: -17.3, cz: 27.26, dirX: -0.961, dirZ: 0.275, segments: 4, segLen: 5.96, deckY: 4.0 },
];

export const MUD_BASIN_D_START = 34.8;
export const MUD_BASIN_D_END = 67.2;

// Lower turquoise river flows past waterfall bridge (z=-10), west of river_station, east of basecamp
export const LOWER_RIVER_CTRL: Vec3[] = [
  { x: -32, y: LOWER_WATER_Y, z: -31 }, { x: -31, y: LOWER_WATER_Y, z: -18 },
  { x: -29, y: LOWER_WATER_Y, z: -4 },  { x: -22, y: LOWER_WATER_Y, z: 16 },
  { x: -12, y: LOWER_WATER_Y, z: 34 },  { x: 18, y: LOWER_WATER_Y, z: 54 },
  { x: 46, y: LOWER_WATER_Y, z: 80 },   { x: 54, y: LOWER_WATER_Y, z: 112 },
  { x: 64, y: LOWER_WATER_Y, z: 140 },  { x: 76, y: LOWER_WATER_Y, z: 160 },
];

// Control points guarantee smooth grades (<= 11 deg target, safely under 14 deg limit).
export const ROUTE_DEFS: RouteDef[] = [
  {
    id: "leg1_safe", leg: 1, tier: "safe", label: "Scenic Riverside Road", halfWidth: 3.4, sampleCount: 44,
    controlPoints: [
      { x: 0, y: 3.0, z: 116 }, { x: -10, y: 3.0, z: 100 }, { x: -26, y: 3.2, z: 76 },
      { x: -32, y: 3.5, z: 50 }, { x: -16, y: 3.8, z: 28 }, { x: 4, y: 4.0, z: 20 }, { x: 16, y: 4.0, z: 18 },
    ],
  },
  {
    id: "leg1_risky", leg: 1, tier: "risky", label: "Mud Basin Shortcut", halfWidth: 3.3, sampleCount: 38,
    controlPoints: [
      { x: 0, y: 3.0, z: 116 }, { x: 8, y: 2.9, z: 98 }, { x: 16, y: 2.4, z: 76 },
      { x: 24, y: 2.35, z: 56 }, { x: 24, y: 3.1, z: 36 }, { x: 16, y: 4.0, z: 18 },
    ],
  },
  {
    id: "leg2_safe", leg: 2, tier: "safe", label: "Pine Switchback Road", halfWidth: 3.4, sampleCount: 56,
    controlPoints: [
      { x: 16, y: 4.0, z: 18 }, { x: 0, y: 4.0, z: 22 }, { x: -20, y: 4.0, z: 28 },
      { x: -46, y: 4.6, z: 34 }, { x: -76, y: 6.8, z: 32 }, { x: -108, y: 9.2, z: 12 },
      { x: -120, y: 11.4, z: -16 }, { x: -112, y: 13.0, z: -38 }, { x: -92, y: 14.0, z: -48 },
    ],
  },
  {
    id: "leg2_risky", leg: 2, tier: "risky", label: "Waterfall Bridge Shortcut", halfWidth: 3.2, sampleCount: 44,
    controlPoints: [
      { x: 16, y: 4.0, z: 18 }, { x: 0, y: 4.0, z: 6 }, { x: -16, y: 4.0, z: -6 },
      { x: -30, y: 4.0, z: -8 }, { x: -44, y: 4.0, z: -10 }, { x: -60, y: 6.2, z: -20 },
      { x: -78, y: 10.0, z: -34 }, { x: -92, y: 14.0, z: -48 },
    ],
  },
  {
    id: "leg3_safe", leg: 3, tier: "safe", label: "Alpine Ridge Road", halfWidth: 3.4, sampleCount: 64,
    controlPoints: [
      { x: -92, y: 14.0, z: -48 }, { x: -94, y: 14.4, z: -74 }, { x: -78, y: 15.6, z: -106 },
      { x: -46, y: 16.8, z: -124 }, { x: -8, y: 18.0, z: -126 }, { x: 32, y: 19.6, z: -120 },
      { x: 64, y: 21.0, z: -108 }, { x: 84, y: 22.0, z: -94 },
    ],
  },
  {
    id: "leg3_risky", leg: 3, tier: "risky", label: "Landslide Cliff Shelf", halfWidth: 3.1, sampleCount: 52,
    controlPoints: [
      { x: -92, y: 14.0, z: -48 }, { x: -74, y: 14.8, z: -64 }, { x: -48, y: 16.0, z: -72 },
      { x: -16, y: 17.2, z: -74 }, { x: 20, y: 18.8, z: -76 }, { x: 54, y: 20.4, z: -84 },
      { x: 84, y: 22.0, z: -94 },
    ],
  },
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function samplePolyline3(ctrl: Vec3[], totalSamples: number): Vec3[] {
  const n = ctrl.length;
  const out: Vec3[] = [];
  for (let i = 0; i < totalSamples; i++) {
    const u = (i / (totalSamples - 1)) * (n - 1);
    const seg = Math.min(n - 2, Math.floor(u));
    const lt = u - seg;
    const p0 = ctrl[Math.max(0, seg - 1)];
    const p1 = ctrl[seg];
    const p2 = ctrl[seg + 1];
    const p3 = ctrl[Math.min(n - 1, seg + 2)];
    out.push({
      x: catmullRom(p0.x, p1.x, p2.x, p3.x, lt),
      y: catmullRom(p0.y, p1.y, p2.y, p3.y, lt),
      z: catmullRom(p0.z, p1.z, p2.z, p3.z, lt),
    });
  }
  return out;
}

export function buildRoutes(): RouteSpline[] {
  return ROUTE_DEFS.map((def) => {
    const pts = samplePolyline3(def.controlPoints, def.sampleCount);
    let dist = 0;
    let maxGradeDeg = 0;
    const samples: RouteSample[] = pts.map((p, i) => {
      if (i > 0) {
        const dx = p.x - pts[i - 1].x;
        const dz = p.z - pts[i - 1].z;
        dist += Math.hypot(dx, dz);
      }
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const dy = next.y - prev.y;
      const gradeDeg = Math.abs((Math.atan2(dy, tLen) * 180) / Math.PI);
      if (gradeDeg > maxGradeDeg) maxGradeDeg = gradeDeg;
      return {
        x: +p.x.toFixed(2),
        y: +p.y.toFixed(2),
        z: +p.z.toFixed(2),
        t: +(i / (pts.length - 1)).toFixed(4),
        dist: +dist.toFixed(2),
        gradeDeg: +gradeDeg.toFixed(2),
        tangentX: +(tx / tLen).toFixed(4),
        tangentZ: +(tz / tLen).toFixed(4),
      };
    });
    return {
      id: def.id,
      leg: def.leg,
      tier: def.tier,
      label: def.label,
      halfWidth: def.halfWidth,
      lengthM: +dist.toFixed(2),
      maxGradeDeg: +maxGradeDeg.toFixed(2),
      samples,
    };
  });
}

export interface NearestQuery {
  dist: number;
  point: Vec3;
  tangentX: number;
  tangentZ: number;
}

export function queryNearestOnPolyline(x: number, z: number, pts: Vec3[]): NearestQuery {
  let bestD2 = Infinity;
  let bestP = pts[0];
  let bestTx = 0;
  let bestTz = 1;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / len2));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestP = { x: px, y: a.y + (b.y - a.y) * t, z: pz };
      const len = Math.sqrt(len2);
      bestTx = abx / len;
      bestTz = abz / len;
    }
  }
  return { dist: Math.sqrt(bestD2), point: bestP, tangentX: bestTx, tangentZ: bestTz };
}

export function minDistTo2D(p: Vec2, pts: Vec3[]): number {
  return queryNearestOnPolyline(p.x, p.z, pts).dist;
}
