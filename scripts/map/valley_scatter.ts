import type { HeightfieldSpec, InstancedPropTransform, ModelPlacement, RouteSpline } from "../../src/map/ValleyTypes.ts";
import { HALF_WORLD, OUTPOSTS, WORLD_SIZE, queryNearestOnPolyline } from "./valley_routes.ts";
import { sampleHeightfield, type RiverSampled } from "./valley_heightfield.ts";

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
const minRiverD = (x: number, z: number, river: RiverSampled) =>
  Math.min(queryNearestOnPolyline(x, z, river.upper).dist, queryNearestOnPolyline(x, z, river.lower).dist);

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

export function buildWildernessScatter(
  hf: HeightfieldSpec,
  routes: RouteSpline[],
  river: RiverSampled,
  structures: ModelPlacement[],
): ScatterResult {
  const rng = makeRng(20261226);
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
    });
  const isClear = (x: number, z: number, roadBuf: number, riverBuf: number) =>
    minRoadD(x, z, routes) >= roadBuf && minOutpostD(x, z) >= 3.0 && minRiverD(x, z, river) >= riverBuf && clearOfStructs(x, z);

  // Fence guardrails along leg1_safe curve + bridge approach lead-ins
  const fences: InstancedPropTransform[] = [];
  const safe1 = byId.leg1_safe.samples;
  for (let i = 4; i < safe1.length - 5; i += 2) {
    const s = safe1[i];
    const fx = s.x + s.tangentZ * 4.0, fz = s.z - s.tangentX * 4.0;
    if (minOutpostD(fx, fz) >= 2.0 && !inDockExcl(fx, fz)) {
      fences.push({ x: r2(fx), y: gY(fx, fz), z: r2(fz), rotY: yaw(s.tangentZ, -s.tangentX), scale: 1 });
    }
  }
  for (const [fx, fz, ry] of [
    [-19.5, -3.9, yaw(-1, -0.14)], [-19.5, -10.3, yaw(-1, -0.14)],
    [-38.2, -6.1, yaw(-1, -0.14)], [-38.2, -12.1, yaw(-1, -0.14)],
    [-8.5, 22.8, yaw(-1, 0.25)], [-8.5, 28.8, yaw(-1, 0.25)],
  ] as const) {
    fences.push({ x: fx, y: gY(fx, fz), z: fz, rotY: ry, scale: 1 });
  }

  // Tight rocky alcove framing waterfall_foam upper lip + splash pool sides (10 boulders!)
  const cliffRocks: InstancedPropTransform[] = [
    { x: -37.2, y: r2(gY(-37.2, -33) - 0.3), z: -33, rotY: 0.4, scale: 1.65 },
    { x: -26.8, y: r2(gY(-26.8, -33) - 0.3), z: -33, rotY: 2.1, scale: 1.70 },
    { x: -38.6, y: r2(gY(-38.6, -37.5) - 0.3), z: -37.5, rotY: 1.2, scale: 2.0 },
    { x: -25.2, y: r2(gY(-25.2, -37.8) - 0.3), z: -37.8, rotY: 4.1, scale: 1.9 },
    { x: -35.8, y: r2(gY(-35.8, -29.2) - 0.2), z: -29.2, rotY: 3.0, scale: 1.25 },
    { x: -28.0, y: r2(gY(-28.0, -29.5) - 0.2), z: -29.5, rotY: 5.2, scale: 1.3 },
    { x: -35.5, y: r2(gY(-35.5, -35.5) + 0.1), z: -35.5, rotY: 0.9, scale: 1.4 },
    { x: -28.5, y: r2(gY(-28.5, -35.5) + 0.1), z: -35.5, rotY: 2.6, scale: 1.45 },
    { x: -32.2, y: r2(gY(-32.2, -40.2) - 0.2), z: -40.2, rotY: 1.8, scale: 1.5 },
    { x: -39.5, y: r2(gY(-39.5, -30.5) - 0.3), z: -30.5, rotY: 3.5, scale: 1.45 },
  ];

  // Roadside stones framing waterfall alcove + bridge abutments + scattered shoreline/road shoulders
  const stones: InstancedPropTransform[] = [
    { x: -35.0, y: gY(-35.0, -27.5), z: -27.5, rotY: 0.6, scale: 1.4 },
    { x: -28.8, y: gY(-28.8, -27.5), z: -27.5, rotY: 2.2, scale: 1.35 },
    { x: -20.5, y: gY(-20.5, -4.4), z: -4.4, rotY: 0.4, scale: 1.25 },
    { x: -20.5, y: gY(-20.5, -9.8), z: -9.8, rotY: 1.9, scale: 1.3 },
    { x: -37.2, y: gY(-37.2, -6.4), z: -6.4, rotY: 2.8, scale: 1.2 },
    { x: -37.2, y: gY(-37.2, -11.4), z: -11.4, rotY: 4.1, scale: 1.25 },
    { x: -9.2, y: gY(-9.2, 23.2), z: 23.2, rotY: 0.9, scale: 1.2 },
    { x: -9.2, y: gY(-9.2, 28.2), z: 28.2, rotY: 3.4, scale: 1.2 },
  ];

  // 620 Pine trees (dense natural groves hugging hills, riverbanks & backdrop)
  const pineA: InstancedPropTransform[] = [];
  const pineB: InstancedPropTransform[] = [];
  for (let tries = 0; tries < 14000 && pineA.length + pineB.length < 616; tries++) {
    const x = -HALF_WORLD + 6 + rng() * (WORLD_SIZE - 12);
    const z = -HALF_WORLD + 6 + rng() * (WORLD_SIZE - 12);
    const y = sampleHeightfield(hf, x, z);
    if (y < 2.1 || y > 27.5 || !isClear(x, z, 4.9, 7.6)) continue;
    if ([...pineA, ...pineB].some((p) => Math.hypot(p.x - x, p.z - z) < 3.4)) continue;
    const t = { x: r2(x), y: r2(y - 0.12), z: r2(z), rotY: r2(rng() * 6.28), scale: r2(0.70 + rng() * 0.75) };
    if (rng() < 0.54) pineA.push(t); else pineB.push(t);
  }
  for (const [px, pz, sc, isA] of [
    [-42.5, -36, 1.22, true], [-21.5, -36, 1.15, true], [-44.5, -42, 0.98, false], [-20.0, -43, 1.08, false],
  ] as const) {
    const t = { x: px, y: gY(px, pz), z: pz, rotY: r2(rng() * 6.28), scale: sc };
    if (isA) pineA.push(t); else pineB.push(t);
  }

  // 260 Bush clusters along tree lines, cliffs & riverbanks
  const bushes: InstancedPropTransform[] = [];
  for (let tries = 0; tries < 5000 && bushes.length < 260; tries++) {
    const x = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const z = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const y = sampleHeightfield(hf, x, z);
    if (y < 2.0 || y > 24.5 || !isClear(x, z, 4.3, 6.8)) continue;
    bushes.push({ x: r2(x), y: r2(y - 0.08), z: r2(z), rotY: r2(rng() * 6.28), scale: r2(0.75 + rng() * 0.7) });
  }

  // 950 Grass tufts + 240 Wildflower patches carpeting meadows & lining road edges (2.8-6.0 m)
  const grass: InstancedPropTransform[] = [];
  const flowers: InstancedPropTransform[] = [];
  for (let tries = 0; tries < 6000 && grass.length < 950; tries++) {
    let x: number, z: number;
    if (rng() < 0.45) {
      const rt = routes[Math.floor(rng() * routes.length)];
      const s = rt.samples[Math.floor(rng() * rt.samples.length)];
      const side = rng() < 0.5 ? 1 : -1;
      const off = 3.5 + rng() * 3.0;
      x = s.x - s.tangentZ * side * off; z = s.z + s.tangentX * side * off;
    } else {
      x = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20);
      z = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20);
    }
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.95 || y > 25.0 || minRoadD(x, z, routes) < 3.4 || minOutpostD(x, z) < 1.8 || minRiverD(x, z, river) < 6.4 || !clearOfStructs(x, z)) continue;
    const item = { x: r2(x), y: r2(y - 0.04), z: r2(z), rotY: r2(rng() * 6.28), scale: r2(0.75 + rng() * 0.75) };
    if (flowers.length < 240 && rng() < 0.22) flowers.push(item);
    else grass.push(item);
  }

  // 190+ Roadside stones lining road shoulders & shorelines + 85+ cliff rocks
  for (let tries = 0; tries < 3000 && stones.length < 200; tries++) {
    const rt = routes[Math.floor(rng() * routes.length)];
    const s = rt.samples[Math.floor(rng() * rt.samples.length)];
    const side = rng() < 0.5 ? 1 : -1;
    const off = 3.8 + rng() * 3.2;
    const x = s.x - s.tangentZ * side * off, z = s.z + s.tangentX * side * off;
    const y = sampleHeightfield(hf, x, z);
    if (y < 1.95 || minRoadD(x, z, routes) < 3.6 || minOutpostD(x, z) < 2.0 || !clearOfStructs(x, z)) continue;
    stones.push({ x: r2(x), y: r2(y - 0.08), z: r2(z), rotY: r2(rng() * 6.28), scale: r2(0.70 + rng() * 0.85) });
  }
  for (let tries = 0; tries < 2000 && cliffRocks.length < 88; tries++) {
    const x = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const z = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const y = sampleHeightfield(hf, x, z);
    if (y < 2.0 || !isClear(x, z, 5.2, 7.2)) continue;
    cliffRocks.push({ x: r2(x), y: r2(y - 0.22), z: r2(z), rotY: r2(rng() * 6.28), scale: r2(0.75 + rng() * 0.90) });
  }

  return { pine_tree_a: pineA, pine_tree_b: pineB, cliff_rock: cliffRocks, fence_post_rail: fences, bush_cluster: bushes, grass_tuft: grass, wildflower_patch: flowers, roadside_stone: stones };
}
