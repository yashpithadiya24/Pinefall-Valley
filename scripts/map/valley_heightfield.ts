import type { HeightfieldSpec, RouteSpline, Vec3 } from "../../src/map/ValleyTypes.ts";
import {
  BEAR_SHELF_POS, BRIDGE_SPECS, CANYON_JUMP_SPEC, HALF_WORLD, LOG_BEAM_SPEC, LOWER_RIVER_CTRL,
  LOWER_WATER_Y, MUD_BASIN_CENTER, OUTPOSTS, STEEL_BRIDGE_SPEC, UPPER_POOL_CX, UPPER_POOL_CZ,
  UPPER_RIVER_CTRL, UPPER_WATER_Y, WORLD_SIZE, queryNearestOnPolyline, samplePolyline3,
} from "./valley_routes.ts";

export const HF_ROWS = 193;
export const HF_COLS = 193;
export const HF_CELL = WORLD_SIZE / (HF_COLS - 1); // 2.5 m exact

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
function hash2(ix: number, iz: number): number {
  const h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}
function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
export function fbm(x: number, z: number, octaves = 3): number {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq) * amp; norm += amp; amp *= 0.5; freq *= 2.02;
  }
  return sum / norm;
}

export interface RiverSampled { upper: Vec3[]; lower: Vec3[]; }
export function buildRiverPolylines(): RiverSampled {
  return { upper: samplePolyline3(UPPER_RIVER_CTRL, 24), lower: samplePolyline3(LOWER_RIVER_CTRL, 56) };
}

export interface TerrainEval {
  height: number; roadDist: number; nearestRoadTier: "safe" | "risky" | "shortcut" | "express" | "none";
  riverDist: number; mudWeight: number; inBridgeGap: boolean;
}

function localAlongPerp(x: number, z: number, cx: number, cz: number, dx: number, dz: number): [number, number] {
  const rx = x - cx, rz = z - cz;
  return [rx * dx + rz * dz, -rx * dz + rz * dx];
}

export function evalTerrainAt(x: number, z: number, routes: RouteSpline[], river: RiverSampled): TerrainEval {
  // 1. Macro slope rising from south meadow (3 m) to snow-dusted Firewatch Peak (40 m).
  const northT = smoothstep(185, -185, z);
  const westT = smoothstep(40, -170, x);
  const neT = smoothstep(-20, 145, x) * smoothstep(20, -140, z);
  const peakD = Math.hypot((x + 16) / 68, (z + 178) / 58);
  const peakMound = Math.exp(-(peakD * peakD)) * 20.5;
  let h = 2.8 + northT * 13.5 + westT * 5.2 + neT * 13.5 + peakMound;
  h += (fbm(x * 0.013 + 3.1, z * 0.013 + 7.4, 3) - 0.5) * 7.2;

  // Perimeter alpine rim walls (44-58 m) framing the 480x480 m valley.
  const rimT = smoothstep(192, 238, Math.max(Math.abs(x), Math.abs(z)));
  h += rimT * (14 + fbm(x * 0.022 + 1.7, z * 0.022 + 9.2, 3) * 18);

  // Landslide cliff wall rising behind leg3_risky shelf.
  const cliffBandX = smoothstep(-115, -80, x) * (1 - smoothstep(65, 100, x));
  h += cliffBandX * smoothstep(-84, -68, z) * (1 - smoothstep(-64, -46, z)) * 7.5;

  // Headwater plateau cradling upper waterfall pool.
  const upperPlateau =
    (1 - smoothstep(14, 28, Math.abs(x - UPPER_POOL_CX))) *
    smoothstep(-47, -59, z) * (1 - smoothstep(-80, -96, z));
  h = h * (1 - upperPlateau * 0.62) + 9.6 * (upperPlateau * 0.62);

  // Level bear shelf near Waterfall Bridge west landing.
  const bearShelfW = 1 - smoothstep(4.5, 11.5, Math.hypot(x - BEAR_SHELF_POS.x, z - BEAR_SHELF_POS.z));
  if (bearShelfW > 0) h = h * (1 - bearShelfW) + BEAR_SHELF_POS.y * bearShelfW;

  // Sunken Mud Basin around leg1_risky ford.
  const mudWeight = 1 - smoothstep(11, 28, Math.hypot((x - MUD_BASIN_CENTER.x) * 1.15, (z - MUD_BASIN_CENTER.z) * 0.72));
  if (mudWeight > 0) h = h * (1 - mudWeight * 0.65) + 2.15 * (mudWeight * 0.65);

  // 2. Carve organic upper waterfall oval pool & lower river.
  const loQ = queryNearestOnPolyline(x, z, river.lower);
  const poolEllip = Math.hypot((x - UPPER_POOL_CX) / 7.8, (z - UPPER_POOL_CZ) / 10.6);
  const riverDist = Math.min(poolEllip * 7.8, loQ.dist);
  if (poolEllip < 1.55) {
    const t = 1 - smoothstep(0.70, 1.55, poolEllip);
    h = h * (1 - t) + (UPPER_WATER_Y - 1.95) * t;
  }
  const southOfLip = smoothstep(-53.1, -49.5, z);
  if (loQ.dist < 18.5 && southOfLip > 0) {
    const t = (1 - smoothstep(7.4, 18.5, loQ.dist)) * southOfLip;
    h = h * (1 - t) + (LOWER_WATER_Y - 1.95) * t;
  }
  const wfLipW =
    (1 - smoothstep(2.8, 10.5, Math.abs(x - UPPER_POOL_CX))) *
    smoothstep(-56.5, -54.1, z) * (1 - smoothstep(-52.7, -50.7, z));
  if (wfLipW > 0) h = h * (1 - wfLipW) + (Math.abs(x - UPPER_POOL_CX) < 2.6 ? 7.35 : 8.6) * wfLipW;

  // 3. Dedicated canyon/ravine cuts for set-pieces (log beam, ramp jump, staged steel bridge).
  const [lgA, lgP] = localAlongPerp(x, z, LOG_BEAM_SPEC.cx, LOG_BEAM_SPEC.cz, LOG_BEAM_SPEC.dirX, LOG_BEAM_SPEC.dirZ);
  const inLogGap = Math.abs(lgA) < 3.6 && Math.abs(lgP) < 12;
  if (inLogGap || (Math.abs(lgA) < 7.0 && Math.abs(lgP) < 24)) {
    const gw = (1 - smoothstep(2.8, 6.8, Math.abs(lgA))) * (1 - smoothstep(10, 24, Math.abs(lgP)));
    h = h * (1 - gw) + 5.6 * gw;
  }
  const [jpA, jpP] = localAlongPerp(x, z, CANYON_JUMP_SPEC.cx, CANYON_JUMP_SPEC.cz, CANYON_JUMP_SPEC.dirX, CANYON_JUMP_SPEC.dirZ);
  const inJumpGap = Math.abs(jpA) < CANYON_JUMP_SPEC.gapHalfM + 0.3 && Math.abs(jpP) < 11;
  if (Math.abs(jpA) < 18 && Math.abs(jpP) < 20) {
    const padW = (1 - smoothstep(10.5, 18.0, Math.abs(jpA))) * (1 - smoothstep(5.5, 16.0, Math.abs(jpP)));
    h = h * (1 - padW) + CANYON_JUMP_SPEC.baseY * padW;
  }
  if (Math.abs(jpA) < 6.8 && Math.abs(jpP) < 22) {
    const cw = (1 - smoothstep(3.8, 6.8, Math.abs(jpA))) * (1 - smoothstep(11, 22, Math.abs(jpP)));
    h = h * (1 - cw) + (CANYON_JUMP_SPEC.baseY - CANYON_JUMP_SPEC.depthBelowY) * cw;
  }
  const [sbA, sbP] = localAlongPerp(x, z, STEEL_BRIDGE_SPEC.cx, STEEL_BRIDGE_SPEC.cz, STEEL_BRIDGE_SPEC.dirX, STEEL_BRIDGE_SPEC.dirZ);
  const inSteelGap = Math.abs(sbA) < 5.6 && Math.abs(sbP) < 12;
  if (Math.abs(sbA) < 7.4 && Math.abs(sbP) < 24) {
    const sw = (1 - smoothstep(3.8, 7.4, Math.abs(sbA))) * (1 - smoothstep(10, 24, Math.abs(sbP)));
    h = h * (1 - sw) + (STEEL_BRIDGE_SPEC.deckY - 6.0) * sw;
  }

  const inBridgeGap =
    inLogGap ||
    inJumpGap ||
    inSteelGap ||
    BRIDGE_SPECS.some((b) => {
      const [a, p] = localAlongPerp(x, z, b.cx, b.cz, b.dirX, b.dirZ);
      return Math.abs(a) < 8.0 && Math.abs(p) < 5.5;
    });

  // 4. Carve smooth roadbeds (keep bridge gorges open).
  let roadDist = Infinity, nearestRoadTier: TerrainEval["nearestRoadTier"] = "none";
  let roadBlend = 0, roadTargetH = h;
  for (const r of routes) {
    const q = queryNearestOnPolyline(x, z, r.samples);
    if (q.dist < roadDist) { roadDist = q.dist; nearestRoadTier = r.tier; }
    const skipBridge =
      BRIDGE_SPECS.some((b) => r.id === b.routeId && Math.abs(localAlongPerp(q.point.x, q.point.z, b.cx, b.cz, b.dirX, b.dirZ)[0]) < 9.0) ||
      (r.id === "shortcut_ravine" && Math.abs(localAlongPerp(q.point.x, q.point.z, LOG_BEAM_SPEC.cx, LOG_BEAM_SPEC.cz, LOG_BEAM_SPEC.dirX, LOG_BEAM_SPEC.dirZ)[0]) < 4.5) ||
      (r.id === "leg5_risky" && Math.abs(localAlongPerp(q.point.x, q.point.z, CANYON_JUMP_SPEC.cx, CANYON_JUMP_SPEC.cz, CANYON_JUMP_SPEC.dirX, CANYON_JUMP_SPEC.dirZ)[0]) < 12.5) ||
      (r.id === "express_steel" && Math.abs(localAlongPerp(q.point.x, q.point.z, STEEL_BRIDGE_SPEC.cx, STEEL_BRIDGE_SPEC.cz, STEEL_BRIDGE_SPEC.dirX, STEEL_BRIDGE_SPEC.dirZ)[0]) < 6.5);
    if (skipBridge) continue;
    const outer = r.halfWidth + 9.0;
    if (q.dist < outer) {
      const w = 1 - smoothstep(r.halfWidth + 0.6, outer, q.dist);
      if (w > roadBlend) { roadBlend = w; roadTargetH = q.point.y; }
    }
  }
  if (roadBlend > 0 && !inBridgeGap) h = h * (1 - roadBlend) + roadTargetH * roadBlend;

  // 5. Flat Outpost Pads LAST (variance <= 0.15 m guaranteed) + flush Basecamp dock apron.
  for (const op of OUTPOSTS) {
    const d = Math.hypot(x - op.x, z - op.z);
    if (d < op.padRadius + 13) {
      const w = 1 - smoothstep(op.padRadius + 1.5, op.padRadius + 13, d);
      h = h * (1 - w) + op.y * w;
    }
  }
  const dockApronD = Math.hypot((x - 18) / 5.5, (z - 168) / 7.5);
  if (dockApronD < 1.6) {
    const dw = 1 - smoothstep(0.95, 1.6, dockApronD);
    h = h * (1 - dw) + 2.85 * dw;
  }

  // Solid dirt/rock bank abutments at both ends of river bridges, log beam, ramp pads & steel bridge.
  for (const b of BRIDGE_SPECS) {
    const hs = b.segments * b.segLen * 0.5 - 0.8;
    for (const sgn of [-1, 1]) {
      const ad = Math.hypot(x - (b.cx + b.dirX * sgn * hs), z - (b.cz + b.dirZ * sgn * hs));
      if (ad < 8.5) { const aw = 1 - smoothstep(3.2, 8.5, ad); h = h * (1 - aw) + b.deckY * aw; }
    }
  }
  for (const sgn of [-1, 1]) {
    const ld = Math.hypot(x - (LOG_BEAM_SPEC.cx + LOG_BEAM_SPEC.dirX * sgn * 4.8), z - (LOG_BEAM_SPEC.cz + LOG_BEAM_SPEC.dirZ * sgn * 4.8));
    if (ld < 5.5) { const lw = 1 - smoothstep(1.8, 5.5, ld); h = h * (1 - lw) + LOG_BEAM_SPEC.deckY * lw; }
    const sd = Math.hypot(x - (STEEL_BRIDGE_SPEC.cx + STEEL_BRIDGE_SPEC.dirX * sgn * 6.0), z - (STEEL_BRIDGE_SPEC.cz + STEEL_BRIDGE_SPEC.dirZ * sgn * 6.0));
    if (sd < 6.0) { const sw = 1 - smoothstep(2.2, 6.0, sd); h = h * (1 - sw) + STEEL_BRIDGE_SPEC.deckY * sw; }
    const rd = Math.hypot(x - (CANYON_JUMP_SPEC.cx + CANYON_JUMP_SPEC.dirX * sgn * CANYON_JUMP_SPEC.rampCenterOffsetM), z - (CANYON_JUMP_SPEC.cz + CANYON_JUMP_SPEC.dirZ * sgn * CANYON_JUMP_SPEC.rampCenterOffsetM));
    if (rd < 6.2) { const rw = 1 - smoothstep(3.0, 6.2, rd); h = h * (1 - rw) + CANYON_JUMP_SPEC.baseY * rw; }
  }
  if (bearShelfW > 0.72) h = h * (1 - smoothstep(0.72, 0.96, bearShelfW)) + BEAR_SHELF_POS.y * smoothstep(0.72, 0.96, bearShelfW);
  return { height: Math.max(0.0, h), roadDist, nearestRoadTier, riverDist, mudWeight, inBridgeGap };
}

export function buildHeightfield(routes: RouteSpline[], river: RiverSampled): HeightfieldSpec {
  const heights: number[] = new Array(HF_ROWS * HF_COLS);
  for (let iz = 0; iz < HF_ROWS; iz++) {
    const z = -HALF_WORLD + iz * HF_CELL;
    for (let ix = 0; ix < HF_COLS; ix++) {
      heights[iz * HF_COLS + ix] = +evalTerrainAt(-HALF_WORLD + ix * HF_CELL, z, routes, river).height.toFixed(2);
    }
  }
  return { rows: HF_ROWS, cols: HF_COLS, cellSize: HF_CELL, originX: -HALF_WORLD, originZ: -HALF_WORLD, heights };
}

export function sampleHeightfield(hf: HeightfieldSpec, x: number, z: number): number {
  const fx = Math.max(0, Math.min(hf.cols - 1.0001, (x - hf.originX) / hf.cellSize));
  const fz = Math.max(0, Math.min(hf.rows - 1.0001, (z - hf.originZ) / hf.cellSize));
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const h00 = hf.heights[iz * hf.cols + ix], h10 = hf.heights[iz * hf.cols + ix + 1];
  const h01 = hf.heights[(iz + 1) * hf.cols + ix], h11 = hf.heights[(iz + 1) * hf.cols + ix + 1];
  return (h00 + (h10 - h00) * tx) + ((h01 + (h11 - h01) * tx) - (h00 + (h10 - h00) * tx)) * tz;
}
