import type { HeightfieldSpec, InstancedPropTransform, ModelPlacement, RouteSpline } from "../../src/map/ValleyTypes.ts";
import { BRIDGE_SPECS, HALF_WORLD, MUD_BASIN_D_END, MUD_BASIN_D_START, OUTPOSTS, WORLD_SIZE, queryNearestOnPolyline } from "./valley_routes.ts";
import { fbm, sampleHeightfield, type RiverSampled } from "./valley_heightfield.ts";

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r2 = (n: number) => +n.toFixed(2);
const minRoadD = (x: number, z: number, routes: RouteSpline[]) =>
  Math.min(...routes.map((r) => queryNearestOnPolyline(x, z, r.samples).dist));
const minOutpostD = (x: number, z: number) =>
  Math.min(...OUTPOSTS.map((op) => Math.hypot(x - op.x, z - op.z) - op.padRadius));
const poolNorm = (x: number, z: number) => Math.hypot((x + 32) / 9.2, (z + 44.5) / 12.2);
const minRiverD = (x: number, z: number, river: RiverSampled) =>
  Math.min(queryNearestOnPolyline(x, z, river.lower).dist, poolNorm(x, z) * 8.2);
const inMudClearing = (x: number, z: number) => Math.hypot((x - 19) * 1.15, (z - 64) * 0.72) < 14.2;

export interface ScatterResult {
  pine_tree_a: InstancedPropTransform[];
  pine_tree_b: InstancedPropTransform[];
  cliff_rock: InstancedPropTransform[];
  fence_post_rail: InstancedPropTransform[];
  bush_cluster: InstancedPropTransform[];
  grass_tuft: InstancedPropTransform[];
  wildflower_patch: InstancedPropTransform[];
  roadside_stone: InstancedPropTransform[];
}

class SpatialGrid {
  private readonly cell: number;
  private readonly map = new Map<string, Array<[number, number]>>();
  constructor(cellSize: number) { this.cell = cellSize; }
  private key(x: number, z: number) { return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`; }
  canPlace(x: number, z: number, minDist: number): boolean {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    const md2 = minDist * minDist;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.map.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const [px, pz] of list) {
          if ((px - x) * (px - x) + (pz - z) * (pz - z) < md2) return false;
        }
      }
    }
    return true;
  }
  insert(x: number, z: number): void {
    const k = this.key(x, z);
    let list = this.map.get(k);
    if (!list) { list = []; this.map.set(k, list); }
    list.push([x, z]);
  }
}

export function buildWildernessScatter(
  hf: HeightfieldSpec,
  routes: RouteSpline[],
  river: RiverSampled,
  structures: ModelPlacement[],
  wildlife: ModelPlacement[] = [],
): ScatterResult {
  const rng = makeRng(20261228);
  const gY = (x: number, z: number) => r2(sampleHeightfield(hf, x, z));
  const yaw = (dx: number, dz: number) => +Math.atan2(dx, dz).toFixed(4);
  const byId = Object.fromEntries(routes.map((r) => [r.id, r])) as Record<RouteSpline["id"], RouteSpline>;

  // Exact basecamp_dock footprint (rotated 90 deg -> x in [15,21], z in [106.1,117.9]) + 3.0 m margin
  const inDockExcl = (x: number, z: number) => x >= 12.0 && x <= 24.0 && z >= 103.0 && z <= 121.0;
  const clearOfStructs = (x: number, z: number) =>
    !inDockExcl(x, z) &&
    structures.every((st) => {
      const pad = st.role === "outpost" ? 5.8 : st.role === "dock" ? 7.0 : st.role === "ferry" ? 6.5 : 3.6;
      return Math.hypot(x - st.x, z - st.z) >= pad + 3.0;
    }) &&
    wildlife.every((w) => Math.hypot(x - w.x, z - w.z) >= 3.2);
  const isClear = (x: number, z: number, roadBuf: number, riverBuf: number) =>
    minRoadD(x, z, routes) >= roadBuf && minOutpostD(x, z) >= 3.0 && minRiverD(x, z, river) >= riverBuf && clearOfStructs(x, z);

  // 1. Fence guardrails (36+ sections) along drop-offs & outer ends (+-13.4 m) of both 24 m bridges
  const fences: InstancedPropTransform[] = [];
  const addCurveFence = (rt: RouteSpline, startI: number, endI: number, stride: number, side: number, off: number) => {
    for (let i = startI; i < Math.min(endI, rt.samples.length - 4); i += stride) {
      const s = rt.samples[i], fx = s.x + s.tangentZ * off * side, fz = s.z - s.tangentX * off * side;
      if (minOutpostD(fx, fz) >= 2.2 && !inDockExcl(fx, fz) && minRiverD(fx, fz, river) >= 7.5)
        fences.push({ x: r2(fx), y: gY(fx, fz), z: r2(fz), rotY: yaw(s.tangentZ * side, -s.tangentX * side), scale: 1 });
    }
  };
  addCurveFence(byId.leg1_safe, 4, 38, 2, 1, 4.0); addCurveFence(byId.leg2_safe, 22, 48, 3, -1, 4.1); addCurveFence(byId.leg3_risky, 8, 42, 3, 1, 3.85);
  for (const b of BRIDGE_SPECS) for (const sgn of [-1, 1]) for (const side of [-1, 1]) {
    const fx = b.cx + b.dirX * sgn * 13.4 - b.dirZ * side * 3.1, fz = b.cz + b.dirZ * sgn * 13.4 + b.dirX * side * 3.1;
    fences.push({ x: r2(fx), y: gY(fx, fz), z: r2(fz), rotY: yaw(b.dirX * sgn, b.dirZ * sgn), scale: 1 });
  }
  // 2. Waterfall Cliff Alcove (18 overlapping boulders cradling lip, organic pool & cliff corners!)
  const cliffRocks: InstancedPropTransform[] = [
    { x: -37.2, y: r2(gY(-37.2, -33.0) - 0.3), z: -33.0, rotY: 0.4, scale: 1.75 }, { x: -26.8, y: r2(gY(-26.8, -33.0) - 0.3), z: -33.0, rotY: 2.1, scale: 1.80 },
    { x: -38.8, y: r2(gY(-38.8, -37.2) - 0.3), z: -37.2, rotY: 1.2, scale: 2.15 }, { x: -25.0, y: r2(gY(-25.0, -37.5) - 0.3), z: -37.5, rotY: 4.1, scale: 2.05 },
    { x: -39.8, y: r2(gY(-39.8, -42.5) - 0.2), z: -42.5, rotY: 2.7, scale: 1.95 }, { x: -24.2, y: r2(gY(-24.2, -43.0) - 0.2), z: -43.0, rotY: 0.8, scale: 1.90 },
    { x: -38.5, y: r2(gY(-38.5, -49.5) - 0.2), z: -49.5, rotY: 4.5, scale: 2.05 }, { x: -25.5, y: r2(gY(-25.5, -49.5) - 0.2), z: -49.5, rotY: 1.6, scale: 2.00 },
    { x: -35.0, y: r2(gY(-35.0, -54.8) - 0.2), z: -54.8, rotY: 3.1, scale: 2.10 }, { x: -29.0, y: r2(gY(-29.0, -54.8) - 0.2), z: -54.8, rotY: 5.4, scale: 2.10 },
    { x: -35.8, y: r2(gY(-35.8, -29.2) - 0.2), z: -29.2, rotY: 3.0, scale: 1.35 }, { x: -28.0, y: r2(gY(-28.0, -29.5) - 0.2), z: -29.5, rotY: 5.2, scale: 1.40 },
    { x: -35.5, y: r2(gY(-35.5, -35.2) - 0.1), z: -35.2, rotY: 0.9, scale: 1.60 }, { x: -28.5, y: r2(gY(-28.5, -35.2) - 0.1), z: -35.2, rotY: 2.6, scale: 1.65 },
    { x: -34.2, y: r2(gY(-34.2, -33.9) - 0.2), z: -33.9, rotY: 1.4, scale: 1.25 }, { x: -29.8, y: r2(gY(-29.8, -33.9) - 0.2), z: -33.9, rotY: 4.8, scale: 1.25 },
    { x: -32.2, y: r2(gY(-32.2, -56.6) - 0.2), z: -56.6, rotY: 1.8, scale: 1.80 }, { x: -39.6, y: r2(gY(-39.6, -30.5) - 0.3), z: -30.5, rotY: 3.5, scale: 1.55 },
  ];

  // 3. Dense, Towering Clustered Wilderness Forest (2,600-3,000 pines, multi-scale canopy!)
  const pineGrid = new SpatialGrid(4.0);
  const pineCandidates: InstancedPropTransform[] = [];
  const step = 3.85;
  for (let gz = -HALF_WORLD + 5; gz <= HALF_WORLD - 5; gz += step) {
    for (let gx = -HALF_WORLD + 5; gx <= HALF_WORLD - 5; gx += step) {
      const x = gx + (rng() - 0.5) * 2.7;
      const z = gz + (rng() - 0.5) * 2.7;
      if (Math.abs(x) > HALF_WORLD - 4 || Math.abs(z) > HALF_WORLD - 4) continue;
      const y = sampleHeightfield(hf, x, z);
      if (y < 2.0 || y > 33.5 || inMudClearing(x, z)) continue;
      const roadD = minRoadD(x, z, routes);
      if (roadD < 4.35 || minOutpostD(x, z) < 3.0 || minRiverD(x, z, river) < 8.1 || !clearOfStructs(x, z)) continue;
      const grove = fbm(x * 0.032 + 11.4, z * 0.032 + 5.7, 2);
      if (grove < 0.24 && rng() > 0.22) continue;
      if (!pineGrid.canPlace(x, z, 3.15)) continue;
      pineGrid.insert(x, z);
      let sc: number;
      if (roadD < 7.5) sc = 0.55 + rng() * 0.40;
      else if (y > 14.0 || Math.max(Math.abs(x), Math.abs(z)) > 88 || roadD > 18) sc = 1.35 + rng() * 0.75;
      else sc = 0.90 + rng() * 0.50;
      pineCandidates.push({ x: r2(x), y: r2(y - 0.16), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(sc) });
    }
  }
  // Fisher-Yates shuffle then cap cleanly at 2,820 so count sits squarely in [2,600, 3,000]
  for (let i = pineCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pineCandidates[i], pineCandidates[j]] = [pineCandidates[j], pineCandidates[i]];
  }
  const pineAll = pineCandidates.slice(0, 2820);
  const pineA: InstancedPropTransform[] = [];
  const pineB: InstancedPropTransform[] = [];
  for (const t of pineAll) {
    if (rng() < 0.55) pineA.push(t); else pineB.push(t);
  }

  // 4. Bushes (680+): road shoulders (3.6-6.5 m), tree lines & riverbanks
  const bushes: InstancedPropTransform[] = [];
  for (let tries = 0; tries < 9000 && bushes.length < 700; tries++) {
    let x: number, z: number;
    const mode = rng();
    if (mode < 0.42) {
      const rt = routes[Math.floor(rng() * routes.length)];
      const s = rt.samples[Math.floor(rng() * rt.samples.length)];
      const side = rng() < 0.5 ? 1 : -1;
      const off = 3.7 + rng() * 2.8;
      x = s.x - s.tangentZ * side * off; z = s.z + s.tangentX * side * off;
    } else {
      x = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
      z = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    }
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.95 || y > 29.0 || !isClear(x, z, 3.65, 7.6)) continue;
    bushes.push({ x: r2(x), y: r2(y - 0.10), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.80 + rng() * 0.80) });
  }

  // 5. Grass tufts (1,580+) & Wildflowers (350+) (castShadow = false in viewer!)
  const grass: InstancedPropTransform[] = [];
  const flowers: InstancedPropTransform[] = [];
  for (let tries = 0; tries < 9000 && (grass.length < 1580 || flowers.length < 350); tries++) {
    let x: number, z: number;
    if (rng() < 0.52) {
      const rt = routes[Math.floor(rng() * routes.length)];
      const s = rt.samples[Math.floor(rng() * rt.samples.length)];
      const side = rng() < 0.5 ? 1 : -1;
      const off = 3.4 + rng() * 3.6;
      x = s.x - s.tangentZ * side * off; z = s.z + s.tangentX * side * off;
    } else {
      x = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20);
      z = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20);
    }
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.95 || y > 26.5 || minRoadD(x, z, routes) < 3.3 || minOutpostD(x, z) < 1.8 || minRiverD(x, z, river) < 7.2 || !clearOfStructs(x, z)) continue;
    if (flowers.length < 350 && rng() < 0.22) {
      flowers.push({ x: r2(x), y: r2(y - 0.04), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.85 + rng() * 0.50) });
    } else if (grass.length < 1580) {
      grass.push({ x: r2(x), y: r2(y - 0.05), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.90 + rng() * 0.60) });
    }
  }

  // 6. Roadside stones (340+) & Riprap boulders + shrubs anchoring the Mud Basin causeway!
  const stones: InstancedPropTransform[] = [
    { x: -35.0, y: gY(-35.0, -27.5), z: -27.5, rotY: 0.6, scale: 1.45 }, { x: -28.8, y: gY(-28.8, -27.5), z: -27.5, rotY: 2.2, scale: 1.40 },
  ];
  for (const b of BRIDGE_SPECS) {
    for (const sgn of [-1, 1]) for (const side of [-1, 1]) {
      const sx = b.cx + b.dirX * sgn * 12.2 - b.dirZ * side * 2.8, sz = b.cz + b.dirZ * sgn * 12.2 + b.dirX * side * 2.8;
      stones.push({ x: r2(sx), y: gY(sx, sz), z: r2(sz), rotY: r2(rng() * 6.28), scale: 1.3 });
    }
  }
  byId.leg1_risky.samples.filter((s) => s.dist >= MUD_BASIN_D_START && s.dist <= MUD_BASIN_D_END).forEach((s, idx) => {
    if (idx % 2 !== 0) return;
    const side = idx % 4 === 0 ? 1 : -1;
    const rx = s.x - s.tangentZ * side * 4.85, rz = s.z + s.tangentX * side * 4.85;
    cliffRocks.push({ x: r2(rx), y: r2(gY(rx, rz) - 0.28), z: r2(rz), rotY: r2(idx * 1.1), scale: r2(0.85 + (idx % 3) * 0.22) });
    const sx = s.x - s.tangentZ * (-side) * 3.85, sz = s.z + s.tangentX * (-side) * 3.85;
    stones.push({ x: r2(sx), y: r2(gY(sx, sz) - 0.12), z: r2(sz), rotY: r2(idx * 0.7), scale: 1.25 });
    const bx = s.x - s.tangentZ * side * 5.65, bz = s.z + s.tangentX * side * 5.65;
    bushes.push({ x: r2(bx), y: r2(gY(bx, bz) - 0.12), z: r2(bz), rotY: r2(idx * 1.4), scale: 1.05 });
  });
  for (let tries = 0; tries < 5000 && stones.length < 340; tries++) {
    let x: number, z: number;
    if (rng() < 0.70) {
      const rt = routes[Math.floor(rng() * routes.length)];
      const s = rt.samples[Math.floor(rng() * rt.samples.length)];
      const side = rng() < 0.5 ? 1 : -1;
      const off = 3.7 + rng() * 3.4;
      x = s.x - s.tangentZ * side * off; z = s.z + s.tangentX * side * off;
    } else {
      const rp = river.lower[Math.floor(rng() * river.lower.length)];
      const ang = rng() * 6.283, rad = 8.4 + rng() * 3.2;
      x = rp.x + Math.cos(ang) * rad; z = rp.z + Math.sin(ang) * rad;
    }
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.8 || minRoadD(x, z, routes) < 3.6 || minOutpostD(x, z) < 2.0 || !clearOfStructs(x, z)) continue;
    stones.push({ x: r2(x), y: r2(y - 0.08), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.70 + rng() * 0.85) });
  }
  for (let tries = 0; tries < 4000 && cliffRocks.length < 165; tries++) {
    const x = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const z = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.9 || !isClear(x, z, 4.7, 7.6)) continue;
    cliffRocks.push({ x: r2(x), y: r2(y - 0.24), z: r2(z), rotY: r2(rng() * 6.283), scale: r2(0.75 + rng() * 0.95) });
  }

  return { pine_tree_a: pineA, pine_tree_b: pineB, cliff_rock: cliffRocks, fence_post_rail: fences, bush_cluster: bushes, grass_tuft: grass, wildflower_patch: flowers, roadside_stone: stones };
}
