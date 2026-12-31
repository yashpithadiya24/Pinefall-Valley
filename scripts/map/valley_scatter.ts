import type { HeightfieldSpec, InstancedPropTransform, ModelPlacement, RouteSpline } from "../../src/map/ValleyTypes.ts";
import {
  BRIDGE_SPECS, CANYON_JUMP_SPEC, HALF_WORLD, LOG_BEAM_SPEC, MUD_BASIN_CENTER, OUTPOSTS,
  STEEL_BRIDGE_SPEC, UPPER_POOL_CX, UPPER_POOL_CZ, WORLD_SIZE, queryNearestOnPolyline,
} from "./valley_routes.ts";
import { fbm, sampleHeightfield, type RiverSampled } from "./valley_heightfield.ts";

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const r2 = (n: number) => +n.toFixed(2);
const minRoadD = (x: number, z: number, routes: RouteSpline[]) => Math.min(...routes.map((r) => queryNearestOnPolyline(x, z, r.samples).dist));
const minOutpostD = (x: number, z: number) => Math.min(...OUTPOSTS.map((op) => Math.hypot(x - op.x, z - op.z) - op.padRadius));
const poolNorm = (x: number, z: number) => Math.hypot((x - UPPER_POOL_CX) / 9.2, (z - UPPER_POOL_CZ) / 12.2);
const minRiverD = (x: number, z: number, river: RiverSampled) => Math.min(queryNearestOnPolyline(x, z, river.lower).dist, poolNorm(x, z) * 8.2);
const inMudClearing = (x: number, z: number) => Math.hypot((x - MUD_BASIN_CENTER.x) * 1.15, (z - MUD_BASIN_CENTER.z) * 0.72) < 14.5;
const inJumpPad = (x: number, z: number) => Math.hypot(x - CANYON_JUMP_SPEC.cx, z - CANYON_JUMP_SPEC.cz) < 19.5;
const inSetPieceExcl = (x: number, z: number) =>
  inJumpPad(x, z) ||
  Math.hypot(x - LOG_BEAM_SPEC.cx, z - LOG_BEAM_SPEC.cz) < 10.5 ||
  Math.hypot(x - STEEL_BRIDGE_SPEC.cx, z - STEEL_BRIDGE_SPEC.cz) < 12.0;

class SpatialGrid {
  private readonly cell: number;
  private readonly map = new Map<string, Array<[number, number]>>();
  constructor(cellSize: number) { this.cell = cellSize; }
  canPlace(x: number, z: number, minDist: number): boolean {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell), md2 = minDist * minDist;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const list = this.map.get(`${cx + dx},${cz + dz}`); if (!list) continue;
      for (const [px, pz] of list) if ((px - x) ** 2 + (pz - z) ** 2 < md2) return false;
    }
    return true;
  }
  insert(x: number, z: number): void {
    const k = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
    const list = this.map.get(k); if (list) list.push([x, z]); else this.map.set(k, [[x, z]]);
  }
}

export function buildWildernessScatter(
  hf: HeightfieldSpec, routes: RouteSpline[], river: RiverSampled,
  structures: ModelPlacement[], hazards: ModelPlacement[], wildlife: ModelPlacement[] = [],
) {
  const rng = makeRng(20261230);
  const gY = (x: number, z: number) => r2(sampleHeightfield(hf, x, z));
  const yaw = (dx: number, dz: number) => +Math.atan2(dx, dz).toFixed(4);
  const byId = Object.fromEntries(routes.map((r) => [r.id, r])) as Record<RouteSpline["id"], RouteSpline>;

  // Basecamp dock footprint rotated 90 deg at (18, 168) + 3.0 m safety margin.
  const inDockExcl = (x: number, z: number) => x >= 12.0 && x <= 24.0 && z >= 159.0 && z <= 177.0;
  const clearOfStructs = (x: number, z: number) =>
    !inDockExcl(x, z) && !inSetPieceExcl(x, z) &&
    structures.every((st) => Math.hypot(x - st.x, z - st.z) >= (st.role === "outpost" ? 6.0 : st.role === "dock" ? 7.2 : st.role === "steel_bridge" ? 9.0 : st.role === "watchtower" ? 5.5 : 3.8) + 3.0) &&
    hazards.every((hz) => hz.role !== "barricade" && hz.role !== "ramp_jump" ? true : Math.hypot(x - hz.x, z - hz.z) >= 6.5) &&
    wildlife.every((w) => Math.hypot(x - w.x, z - w.z) >= 3.2);
  const isClear = (x: number, z: number, roadBuf: number, riverBuf: number) =>
    minRoadD(x, z, routes) >= roadBuf && minOutpostD(x, z) >= 3.0 && minRiverD(x, z, river) >= riverBuf && clearOfStructs(x, z);

  // 1. Timber guardrails along cliff edges, Firewatch Peak switchback hairpins & bridge approaches.
  const fences: InstancedPropTransform[] = [];
  const addCurveFence = (rt: RouteSpline, startI: number, endI: number, stride: number, side: number, off: number) => {
    for (let i = startI; i < Math.min(endI, rt.samples.length - 4); i += stride) {
      const s = rt.samples[i], fx = s.x + s.tangentZ * off * side, fz = s.z - s.tangentX * off * side;
      if (minOutpostD(fx, fz) >= 2.2 && !inDockExcl(fx, fz) && !inSetPieceExcl(fx, fz) && minRiverD(fx, fz, river) >= 7.5)
        fences.push({ x: r2(fx), y: gY(fx, fz), z: r2(fz), rotY: yaw(s.tangentZ * side, -s.tangentX * side), scale: 1 });
    }
  };
  addCurveFence(byId.leg1_safe, 5, 52, 3, 1, 4.1);
  addCurveFence(byId.leg2_safe, 26, 62, 3, -1, 4.15);
  addCurveFence(byId.leg3_risky, 10, 58, 3, 1, 3.9);
  addCurveFence(byId.leg4_safe, 6, 84, 3, -1, 4.0);
  addCurveFence(byId.leg4_risky, 8, 76, 4, 1, 4.0);
  for (const b of BRIDGE_SPECS) for (const sgn of [-1, 1]) for (const side of [-1, 1]) {
    const fx = b.cx + b.dirX * sgn * 13.4 - b.dirZ * side * 3.1, fz = b.cz + b.dirZ * sgn * 13.4 + b.dirX * side * 3.1;
    fences.push({ x: r2(fx), y: gY(fx, fz), z: r2(fz), rotY: yaw(b.dirX * sgn, b.dirZ * sgn), scale: 1 });
  }

  // 2. Waterfall cliff alcove rockring shifted cleanly to (UPPER_POOL_CX, UPPER_POOL_CZ).
  const dxW = UPPER_POOL_CX + 32.0, dzW = UPPER_POOL_CZ + 44.5;
  const cliffRocks: InstancedPropTransform[] = [
    [-37.2,-33.0,0.4,1.75], [-26.8,-33.0,2.1,1.80], [-38.8,-37.2,1.2,2.15], [-25.0,-37.5,4.1,2.05],
    [-39.8,-42.5,2.7,1.95], [-24.2,-43.0,0.8,1.90], [-38.5,-49.5,4.5,2.05], [-25.5,-49.5,1.6,2.00],
    [-35.0,-54.8,3.1,2.10], [-29.0,-54.8,5.4,2.10], [-35.8,-29.2,3.0,1.35], [-28.0,-29.5,5.2,1.40],
    [-35.5,-35.2,0.9,1.60], [-28.5,-35.2,2.6,1.65], [-34.2,-33.9,1.4,1.25], [-29.8,-33.9,4.8,1.25],
    [-32.2,-56.6,1.8,1.80], [-39.6,-30.5,3.5,1.55],
  ].map(([bx, bz, ry, sc]) => ({ x: r2(bx + dxW), y: r2(gY(bx + dxW, bz + dzW) - 0.25), z: r2(bz + dzW), rotY: ry, scale: sc }));

  // 3. Scaled multi-scale alpine forest (~4,100 pines across 480x480 m, clear of snow crest & roads).
  const pineGrid = new SpatialGrid(4.5);
  const pineCandidates: InstancedPropTransform[] = [];
  const step = 4.6;
  for (let gz = -HALF_WORLD + 6; gz <= HALF_WORLD - 6; gz += step) {
    for (let gx = -HALF_WORLD + 6; gx <= HALF_WORLD - 6; gx += step) {
      const x = gx + (rng() - 0.5) * 3.1, z = gz + (rng() - 0.5) * 3.1;
      if (Math.abs(x) > HALF_WORLD - 5 || Math.abs(z) > HALF_WORLD - 5) continue;
      const y = sampleHeightfield(hf, x, z);
      if (y < 2.0 || y > 35.5 || inMudClearing(x, z)) continue;
      const roadD = minRoadD(x, z, routes);
      if (roadD < 4.4 || minOutpostD(x, z) < 3.0 || minRiverD(x, z, river) < 8.1 || !clearOfStructs(x, z)) continue;
      if (fbm(x * 0.028 + 11.4, z * 0.028 + 5.7, 2) < 0.22 && rng() > 0.24) continue;
      if (!pineGrid.canPlace(x, z, 3.65)) continue;
      pineGrid.insert(x, z);
      const sc = roadD < 8.0 ? 0.60 + rng() * 0.40 : y > 18.0 || Math.max(Math.abs(x), Math.abs(z)) > 140 ? 1.40 + rng() * 0.78 : 0.92 + rng() * 0.55;
      pineCandidates.push({ x: r2(x), y: r2(y - 0.16), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(sc) });
    }
  }
  for (let i = pineCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)); [pineCandidates[i], pineCandidates[j]] = [pineCandidates[j], pineCandidates[i]];
  }
  const pineA: InstancedPropTransform[] = [], pineB: InstancedPropTransform[] = [];
  for (const t of pineCandidates.slice(0, 4200)) { if (rng() < 0.55) pineA.push(t); else pineB.push(t); }

  // 4. Undergrowth layers scaled cleanly across 480x480 m.
  const bushes: InstancedPropTransform[] = [];
  for (let tries = 0; tries < 12000 && bushes.length < 900; tries++) {
    let x: number, z: number;
    if (rng() < 0.45) {
      const rt = routes[Math.floor(rng() * routes.length)], s = rt.samples[Math.floor(rng() * rt.samples.length)];
      const off = (rng() < 0.5 ? 1 : -1) * (3.8 + rng() * 3.0);
      x = s.x - s.tangentZ * off; z = s.z + s.tangentX * off;
    } else { x = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16); z = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16); }
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.95 || y > 33.0 || !isClear(x, z, 3.7, 7.6)) continue;
    bushes.push({ x: r2(x), y: r2(y - 0.10), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.82 + rng() * 0.85) });
  }
  const grass: InstancedPropTransform[] = [], flowers: InstancedPropTransform[] = [];
  for (let tries = 0; tries < 12000 && (grass.length < 1850 || flowers.length < 420); tries++) {
    let x: number, z: number;
    if (rng() < 0.55) {
      const rt = routes[Math.floor(rng() * routes.length)], s = rt.samples[Math.floor(rng() * rt.samples.length)];
      const off = (rng() < 0.5 ? 1 : -1) * (3.5 + rng() * 3.8);
      x = s.x - s.tangentZ * off; z = s.z + s.tangentX * off;
    } else { x = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20); z = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20); }
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.95 || y > 31.0 || minRoadD(x, z, routes) < 3.4 || minOutpostD(x, z) < 1.8 || minRiverD(x, z, river) < 7.2 || !clearOfStructs(x, z)) continue;
    if (flowers.length < 420 && rng() < 0.22) flowers.push({ x: r2(x), y: r2(y - 0.04), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.85 + rng() * 0.50) });
    else if (grass.length < 1850) grass.push({ x: r2(x), y: r2(y - 0.05), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.90 + rng() * 0.62) });
  }
  const stones: InstancedPropTransform[] = [];
  for (const b of BRIDGE_SPECS) for (const sgn of [-1, 1]) for (const side of [-1, 1]) {
    const sx = b.cx + b.dirX * sgn * 12.2 - b.dirZ * side * 2.8, sz = b.cz + b.dirZ * sgn * 12.2 + b.dirX * side * 2.8;
    stones.push({ x: r2(sx), y: gY(sx, sz), z: r2(sz), rotY: r2(rng() * 6.28), scale: 1.3 });
  }
  for (let tries = 0; tries < 6000 && stones.length < 420; tries++) {
    let x: number, z: number;
    if (rng() < 0.72) {
      const rt = routes[Math.floor(rng() * routes.length)], s = rt.samples[Math.floor(rng() * rt.samples.length)];
      const off = (rng() < 0.5 ? 1 : -1) * (3.8 + rng() * 3.5);
      x = s.x - s.tangentZ * off; z = s.z + s.tangentX * off;
    } else {
      const rp = river.lower[Math.floor(rng() * river.lower.length)], ang = rng() * 6.283, rad = 8.4 + rng() * 3.2;
      x = rp.x + Math.cos(ang) * rad; z = rp.z + Math.sin(ang) * rad;
    }
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.8 || minRoadD(x, z, routes) < 3.6 || minOutpostD(x, z) < 2.0 || !clearOfStructs(x, z)) continue;
    stones.push({ x: r2(x), y: r2(y - 0.08), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.70 + rng() * 0.85) });
  }
  for (let tries = 0; tries < 6000 && cliffRocks.length < 220; tries++) {
    const x = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16), z = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.9 || !isClear(x, z, 4.7, 7.6)) continue;
    cliffRocks.push({ x: r2(x), y: r2(y - 0.24), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.78 + rng() * 1.05) });
  }
  return { pine_tree_a: pineA, pine_tree_b: pineB, cliff_rock: cliffRocks, fence_post_rail: fences, bush_cluster: bushes, grass_tuft: grass, wildflower_patch: flowers, roadside_stone: stones };
}
