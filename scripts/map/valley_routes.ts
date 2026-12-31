import type { RouteSample, RouteSpline, Vec2, Vec3 } from "../../src/map/ValleyTypes.ts";
export {
  BARRICADE_SPECS,
  BEAR_SHELF_POS,
  BRIDGE_SPECS,
  CANYON_JUMP_SPEC,
  FIREWATCH_TOWER_POS,
  HALF_WORLD,
  LOG_BEAM_SPEC,
  LOWER_RIVER_CTRL,
  LOWER_WATER_Y,
  MUD_BASIN_CENTER,
  MUD_BASIN_D_END,
  MUD_BASIN_D_START,
  OUTPOSTS,
  STAG_CROSSING_POS,
  STEEL_BRIDGE_SPEC,
  UPPER_POOL_CX,
  UPPER_POOL_CZ,
  UPPER_RIVER_CTRL,
  UPPER_WATER_Y,
  WATERFALL_POINT,
  WORLD_SIZE,
  type BridgeSpec,
} from "./valley_features.ts";

export interface RouteDef {
  id: RouteSpline["id"];
  leg: 1 | 2 | 3 | 4 | 5 | 6;
  tier: RouteSpline["tier"];
  label: string;
  halfWidth: number;
  controlPoints: Vec3[];
  sampleCount: number;
}

// 480x480 m Vertical Playground routes (grades kept <= 13.5 deg across climbs & hairpins).
export const ROUTE_DEFS: RouteDef[] = [
  {
    id: "leg1_safe", leg: 1, tier: "safe", label: "Scenic Riverside Road", halfWidth: 3.5, sampleCount: 60,
    controlPoints: [
      { x: 0, y: 3.0, z: 172 }, { x: -16, y: 3.1, z: 146 }, { x: -38, y: 3.4, z: 112 },
      { x: -46, y: 3.7, z: 74 }, { x: -36, y: 3.9, z: 48 }, { x: -20, y: 4.0, z: 44 },
      { x: 4, y: 4.1, z: 44 }, { x: 26, y: 4.2, z: 44 },
    ],
  },
  {
    id: "leg1_risky", leg: 1, tier: "risky", label: "Mud Basin Shortcut", halfWidth: 3.4, sampleCount: 48,
    controlPoints: [
      { x: 0, y: 3.0, z: 172 }, { x: 16, y: 2.9, z: 146 }, { x: 30, y: 2.4, z: 120 },
      { x: 34, y: 2.35, z: 94 }, { x: 32, y: 3.2, z: 68 }, { x: 26, y: 4.2, z: 44 },
    ],
  },
  {
    id: "leg2_safe", leg: 2, tier: "safe", label: "Pine Switchback Road", halfWidth: 3.5, sampleCount: 72,
    controlPoints: [
      { x: 26, y: 4.2, z: 44 }, { x: 2, y: 4.1, z: 44 }, { x: -20, y: 4.0, z: 44 },
      { x: -58, y: 5.4, z: 46 }, { x: -98, y: 8.6, z: 42 }, { x: -140, y: 11.8, z: 22 },
      { x: -164, y: 14.6, z: -10 }, { x: -152, y: 16.5, z: -34 }, { x: -126, y: 17.5, z: -42 },
    ],
  },
  {
    id: "leg2_risky", leg: 2, tier: "risky", label: "Waterfall Bridge Shortcut", halfWidth: 3.3, sampleCount: 56,
    controlPoints: [
      { x: 26, y: 4.2, z: 44 }, { x: 4, y: 4.1, z: 20 }, { x: -20, y: 4.0, z: -4 },
      { x: -42.6, y: 4.0, z: -14 }, { x: -66, y: 5.8, z: -20 },
      { x: -96, y: 11.4, z: -32 }, { x: -126, y: 17.5, z: -42 },
    ],
  },
  {
    id: "leg3_safe", leg: 3, tier: "safe", label: "Alpine Ridge Road", halfWidth: 3.5, sampleCount: 80,
    controlPoints: [
      { x: -126, y: 17.5, z: -42 }, { x: -128, y: 18.6, z: -78 }, { x: -104, y: 20.0, z: -112 },
      { x: -62, y: 21.4, z: -124 }, { x: -8, y: 22.8, z: -120 }, { x: 44, y: 24.4, z: -112 },
      { x: 86, y: 26.2, z: -104 }, { x: 118, y: 28.0, z: -96 },
    ],
  },
  {
    id: "leg3_risky", leg: 3, tier: "risky", label: "Landslide Cliff Shelf", halfWidth: 3.2, sampleCount: 72,
    controlPoints: [
      { x: -126, y: 17.5, z: -42 }, { x: -98, y: 18.2, z: -68 }, { x: -70, y: 19.2, z: -84 },
      { x: -30, y: 20.4, z: -90 }, { x: 14, y: 22.0, z: -88 }, { x: 56, y: 23.8, z: -88 },
      { x: 92, y: 26.0, z: -92 }, { x: 118, y: 28.0, z: -96 },
    ],
  },
  {
    id: "leg4_safe", leg: 4, tier: "safe", label: "Peak Switchback Hairpins", halfWidth: 3.4, sampleCount: 92,
    controlPoints: [
      { x: 118, y: 28.0, z: -96 }, { x: 146, y: 29.8, z: -126 }, { x: 132, y: 31.6, z: -162 },
      { x: 92, y: 33.4, z: -182 }, { x: 60, y: 35.0, z: -168 }, { x: 62, y: 36.4, z: -198 },
      { x: 30, y: 38.0, z: -206 }, { x: 2, y: 39.2, z: -194 }, { x: -16, y: 40.0, z: -178 },
    ],
  },
  {
    id: "leg4_risky", leg: 4, tier: "risky", label: "North Ridge Ascent", halfWidth: 3.2, sampleCount: 84,
    controlPoints: [
      { x: -126, y: 17.5, z: -42 }, { x: -158, y: 20.8, z: -86 }, { x: -166, y: 24.4, z: -130 },
      { x: -146, y: 28.4, z: -170 }, { x: -108, y: 32.4, z: -194 }, { x: -68, y: 36.0, z: -200 },
      { x: -38, y: 38.5, z: -188 }, { x: -16, y: 40.0, z: -178 },
    ],
  },
  {
    id: "shortcut_ravine", leg: 2, tier: "shortcut", label: "Log-Beam Ravine Shortcut", halfWidth: 2.8, sampleCount: 40,
    controlPoints: [
      { x: -64, y: 5.8, z: 44 }, { x: -72, y: 7.2, z: 32 }, { x: -86, y: 9.8, z: 11 },
      { x: -92, y: 10.6, z: 2 }, { x: -100, y: 12.0, z: -10 }, { x: -126, y: 17.5, z: -42 },
    ],
  },
  {
    id: "shortcut_peak", leg: 4, tier: "shortcut", label: "Barricaded Peak Cut", halfWidth: 2.8, sampleCount: 38,
    controlPoints: [
      { x: 34, y: 24.0, z: -112 }, { x: 26.5, y: 25.8, z: -123 }, { x: 14, y: 29.5, z: -141 },
      { x: -2, y: 34.8, z: -161 }, { x: -16, y: 40.0, z: -178 },
    ],
  },
  // Fun Pass 2B — East Valley Road Network (Timber Mill hub + 4 connections)
  {
    id: "leg5_safe", leg: 5, tier: "safe", label: "East Meadow Bypass", halfWidth: 3.5, sampleCount: 64,
    controlPoints: [
      { x: 26, y: 4.2, z: 44 }, { x: 64, y: 5.8, z: 64 }, { x: 102, y: 8.2, z: 68 },
      { x: 132, y: 10.4, z: 58 }, { x: 146, y: 11.5, z: 38 },
    ],
  },
  {
    id: "leg5_risky", leg: 5, tier: "risky", label: "Canyon Jump Track", halfWidth: 3.3, sampleCount: 68,
    controlPoints: [
      { x: 26, y: 4.2, z: 44 }, { x: 22, y: 7.4, z: 12 }, { x: 16, y: 10.8, z: -14 },
      { x: 20, y: 12.0, z: -25.5 }, { x: 29.4, y: 12.0, z: -27.9 },
      { x: 46.6, y: 12.0, z: -32.2 }, { x: 68, y: 12.0, z: -24 },
      { x: 108, y: 11.8, z: 6 }, { x: 146, y: 11.5, z: 38 },
    ],
  },
  {
    id: "leg6_safe", leg: 6, tier: "safe", label: "Timber Mill Ridge Loop", halfWidth: 3.5, sampleCount: 72,
    controlPoints: [
      { x: 146, y: 11.5, z: 38 }, { x: 170, y: 15.0, z: 0 }, { x: 174, y: 19.6, z: -42 },
      { x: 156, y: 24.4, z: -76 }, { x: 118, y: 28.0, z: -96 },
    ],
  },
  {
    id: "express_steel", leg: 5, tier: "express", label: "East Gorge Expressway", halfWidth: 3.4, sampleCount: 70,
    controlPoints: [
      { x: 0, y: 3.0, z: 172 }, { x: 24, y: 4.0, z: 155 }, { x: 48, y: 5.0, z: 136 },
      { x: 78, y: 6.8, z: 112 }, { x: 116, y: 9.2, z: 82 }, { x: 146, y: 11.5, z: 38 },
    ],
  },
  {
    id: "shortcut_east", leg: 6, tier: "shortcut", label: "East Logging Cut", halfWidth: 2.8, sampleCount: 44,
    controlPoints: [
      { x: 146, y: 11.5, z: 38 }, { x: 138, y: 15.2, z: 8 }, { x: 131, y: 20.0, z: -26 },
      { x: 124, y: 24.6, z: -62 }, { x: 118, y: 28.0, z: -96 },
    ],
  },
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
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
      if (i > 0) dist += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const gradeDeg = Math.abs((Math.atan2(next.y - prev.y, tLen) * 180) / Math.PI);
      if (gradeDeg > maxGradeDeg) maxGradeDeg = gradeDeg;
      return {
        x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
        t: +(i / (pts.length - 1)).toFixed(4), dist: +dist.toFixed(2), gradeDeg: +gradeDeg.toFixed(2),
        tangentX: +(tx / tLen).toFixed(4), tangentZ: +(tz / tLen).toFixed(4),
      };
    });
    return {
      id: def.id, leg: def.leg, tier: def.tier, label: def.label,
      halfWidth: def.halfWidth, lengthM: +dist.toFixed(2), maxGradeDeg: +maxGradeDeg.toFixed(2), samples,
    };
  });
}

export interface NearestQuery { dist: number; point: Vec3; tangentX: number; tangentZ: number; }

export function queryNearestOnPolyline(x: number, z: number, pts: Vec3[]): NearestQuery {
  let bestD2 = Infinity;
  let bestP = pts[0];
  let bestTx = 0;
  let bestTz = 1;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const abx = b.x - a.x, abz = b.z - a.z;
    const len2 = abx * abx + abz * abz || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / len2));
    const px = a.x + abx * t, pz = a.z + abz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestP = { x: px, y: a.y + (b.y - a.y) * t, z: pz };
      const len = Math.sqrt(len2);
      bestTx = abx / len; bestTz = abz / len;
    }
  }
  return { dist: Math.sqrt(bestD2), point: bestP, tangentX: bestTx, tangentZ: bestTz };
}

export function minDistTo2D(p: Vec2, pts: Vec3[]): number {
  return queryNearestOnPolyline(p.x, p.z, pts).dist;
}
