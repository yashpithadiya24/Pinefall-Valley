import type {
  HazardZone,
  HeightfieldSpec,
  InstancedPropTransform,
  ModelPlacement,
  RouteSpline,
  ValleyLayout,
} from "../../src/map/ValleyTypes.ts";
import { HERO_ASSET_MANIFEST } from "../../src/map/ValleyAssets.ts";
import {
  HALF_WORLD,
  LOWER_WATER_Y,
  OUTPOSTS,
  UPPER_WATER_Y,
  WATERFALL_POINT,
  WORLD_SIZE,
  queryNearestOnPolyline,
} from "./valley_routes.ts";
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

const minRoadD = (x: number, z: number, routes: RouteSpline[]) =>
  Math.min(...routes.map((r) => queryNearestOnPolyline(x, z, r.samples).dist));
const minOutpostD = (x: number, z: number) =>
  Math.min(...OUTPOSTS.map((op) => Math.hypot(x - op.x, z - op.z) - op.padRadius));
const minRiverD = (x: number, z: number, river: RiverSampled) =>
  Math.min(queryNearestOnPolyline(x, z, river.upper).dist, queryNearestOnPolyline(x, z, river.lower).dist);
const sampleAtT = (rt: RouteSpline, t: number) =>
  rt.samples[Math.min(rt.samples.length - 1, Math.max(0, Math.round(t * (rt.samples.length - 1))))];

export function buildValleyLayout(hf: HeightfieldSpec, routes: RouteSpline[], river: RiverSampled): ValleyLayout {
  const byId = Object.fromEntries(routes.map((r) => [r.id, r])) as Record<RouteSpline["id"], RouteSpline>;
  const r = (n: number) => +n.toFixed(2);
  const gY = (x: number, z: number) => r(sampleHeightfield(hf, x, z));
  const yaw = (dx: number, dz: number) => +Math.atan2(dx, dz).toFixed(4);

  const structures: ModelPlacement[] = [
    { id: "basecamp_dock", model: "public/models/basecamp_dock.glb", x: 18, y: 2.0, z: 112, rotY: yaw(1, 0), role: "dock" },
    { id: "basecamp_crane", model: "public/models/cargo_crane.glb", x: 9, y: gY(9, 108), z: 108, rotY: yaw(1, 0.2), role: "crane" },
    { id: "river_barge", model: "public/models/river_barge.glb", x: -16, y: r(LOWER_WATER_Y - 0.35), z: 16, rotY: yaw(0.3, -1), role: "ferry" },
    { id: "outpost_river_station", model: "public/models/ranger_outpost.glb", x: 24, y: gY(24, 14), z: 14, rotY: yaw(-1, 0.4), role: "outpost" },
    { id: "crane_river_station", model: "public/models/cargo_crane.glb", x: 10, y: gY(10, 24), z: 24, rotY: yaw(-1, -0.3), role: "crane" },
    { id: "outpost_pine_ridge", model: "public/models/ranger_outpost.glb", x: -98, y: gY(-98, -42), z: -42, rotY: yaw(0.8, -0.5), role: "outpost" },
    { id: "crane_pine_ridge", model: "public/models/cargo_crane.glb", x: -86, y: gY(-86, -54), z: -54, rotY: yaw(0.7, 0.7), role: "crane" },
    { id: "outpost_summit_camp", model: "public/models/ranger_outpost.glb", x: 90, y: gY(90, -100), z: -100, rotY: yaw(-0.8, 0.6), role: "outpost" },
    { id: "crane_summit_camp", model: "public/models/cargo_crane.glb", x: 76, y: gY(76, -88), z: -88, rotY: yaw(-0.5, 0.8), role: "crane" },
    { id: "fork_leg1", model: "public/models/fork_signpost.glb", x: -1, y: gY(-1, 102), z: 102, rotY: yaw(0, 1), role: "signpost" },
    { id: "fork_leg2", model: "public/models/fork_signpost.glb", x: 5, y: gY(5, 16), z: 16, rotY: yaw(1, 0.2), role: "signpost" },
    { id: "fork_leg3", model: "public/models/fork_signpost.glb", x: -85, y: gY(-85, -59), z: -59, rotY: yaw(-0.7, 0.7), role: "signpost" },
  ];

  const bDeckBaseY = r(4.0 - 0.96);
  const hazards: ModelPlacement[] = [
    { id: "bridge_wf_1", model: "public/models/bridge_segment.glb", x: -23.0, y: bDeckBaseY, z: -7.1, rotY: yaw(-1, -0.14), role: "bridge" },
    { id: "bridge_wf_2", model: "public/models/bridge_segment.glb", x: -28.9, y: bDeckBaseY, z: -7.9, rotY: yaw(-1, -0.14), role: "bridge" },
    { id: "bridge_wf_3", model: "public/models/bridge_segment.glb", x: -34.8, y: bDeckBaseY, z: -8.7, rotY: yaw(-1, -0.14), role: "bridge" },
    { id: "bridge_safe_1", model: "public/models/bridge_segment.glb", x: -11.8, y: bDeckBaseY, z: 25.8, rotY: yaw(-1, 0.25), role: "bridge" },
    { id: "bridge_safe_2", model: "public/models/bridge_segment.glb", x: -17.6, y: bDeckBaseY, z: 27.3, rotY: yaw(-1, 0.25), role: "bridge" },
    { id: "bridge_safe_3", model: "public/models/bridge_segment.glb", x: -23.4, y: bDeckBaseY, z: 28.8, rotY: yaw(-1, 0.25), role: "bridge" },
    { id: "waterfall_main", model: "public/models/waterfall_foam.glb", x: WATERFALL_POINT.x, y: r(LOWER_WATER_Y - 0.1), z: WATERFALL_POINT.z, rotY: 0, role: "waterfall" },
  ];

  [0.36, 0.50, 0.64].forEach((t, i) => {
    const s = sampleAtT(byId.leg1_risky, t);
    hazards.push({ id: `mud_rut_${i + 1}`, model: "public/models/mud_rut_patch.glb", x: s.x, y: gY(s.x, s.z), z: s.z, rotY: yaw(s.tangentX, s.tangentZ), role: "mud" });
  });
  [0.22, 0.78].forEach((t, i) => {
    const s = sampleAtT(byId.leg3_risky, t);
    const sx = s.x - s.tangentZ * 2.2, sz = s.z + s.tangentX * 2.2;
    hazards.push({ id: `sawhorse_leg3_${i + 1}`, model: "public/models/roadblock_sawhorse.glb", x: r(sx), y: gY(sx, sz), z: r(sz), rotY: yaw(-s.tangentX, -s.tangentZ), role: "sawhorse" });
  });
  const rockDefs: Array<[number, number, number, number]> = [
    [0.26, -2.6, 1.55, 0], [0.33, -1.9, 1.85, 1], [0.38, -3.4, 1.65, 0],
    [0.44, 1.9, 1.35, 1], [0.49, -2.2, 1.90, 0], [0.54, -3.2, 1.45, 1],
    [0.58, 2.0, 1.25, 0], [0.63, -1.8, 1.72, 1], [0.68, -2.9, 1.60, 0], [0.73, 1.7, 1.30, 1],
  ];
  rockDefs.forEach(([t, side, sc, kind], i) => {
    const s = sampleAtT(byId.leg3_risky, t);
    const bx = s.x - s.tangentZ * side, bz = s.z + s.tangentX * side;
    hazards.push({
      id: `landslide_rock_${i + 1}`,
      model: kind === 0 ? "public/models/landslide_boulder_a.glb" : "public/models/landslide_boulder_b.glb",
      x: r(bx), y: r(sampleHeightfield(hf, bx, bz) - 0.15), z: r(bz), rotY: r(i * 1.17), scale: sc, role: "boulder",
    });
  });

  const hazardZones: HazardZone[] = [
    { id: "zone_mud_basin", type: "mud_basin", routeId: "leg1_risky", x: 20, y: gY(20, 64), z: 64, radius: 18 },
    { id: "zone_waterfall_bridge", type: "waterfall_bridge", routeId: "leg2_risky", x: -29, y: 4.0, z: -8, radius: 14 },
    { id: "zone_stag_crossing", type: "wildlife_crossing", routeId: "leg2_safe", x: -84, y: gY(-84, 28), z: 28, radius: 14 },
    { id: "zone_landslide_shelf", type: "landslide_shelf", routeId: "leg3_risky", x: -12, y: gY(-12, -74), z: -74, radius: 34 },
  ];

  // Grizzly sits on the carved level riverbank shelf beside Waterfall Bridge exit (slope <= 8 deg)
  const wildlife: ModelPlacement[] = [
    { id: "grizzly_bank", model: "public/models/grizzly_bear.glb", x: -42, y: gY(-42, -20), z: -20, rotY: yaw(1, 0.8), role: "wildlife" },
    { id: "stag_crossing", model: "public/models/valley_stag.glb", x: -82, y: gY(-82, 23), z: 23, rotY: yaw(0.3, 1), role: "wildlife" },
  ];

  const fenceInst: InstancedPropTransform[] = [];
  const safe1 = byId.leg1_safe.samples;
  for (let i = 4; i < safe1.length - 5; i += 2) {
    const s = safe1[i];
    const fx = s.x + s.tangentZ * 4.0, fz = s.z - s.tangentX * 4.0;
    if (minOutpostD(fx, fz) < 2.0) continue;
    fenceInst.push({ x: r(fx), y: gY(fx, fz), z: r(fz), rotY: yaw(s.tangentZ, -s.tangentX), scale: 1 });
  }

  const rng = makeRng(20261226);
  const pineA: InstancedPropTransform[] = [];
  const pineB: InstancedPropTransform[] = [];
  const rocks: InstancedPropTransform[] = [
    { x: -37.2, y: r(sampleHeightfield(hf, -37.2, -33) - 0.2), z: -33, rotY: 0.4, scale: 1.55 },
    { x: -26.8, y: r(sampleHeightfield(hf, -26.8, -33) - 0.2), z: -33, rotY: 2.1, scale: 1.60 },
    { x: -38.4, y: r(sampleHeightfield(hf, -38.4, -37.5) - 0.3), z: -37.5, rotY: 1.2, scale: 1.85 },
    { x: -25.4, y: r(sampleHeightfield(hf, -25.4, -38) - 0.3), z: -38, rotY: 4.1, scale: 1.75 },
    { x: -35.8, y: r(sampleHeightfield(hf, -35.8, -29.2) - 0.2), z: -29.2, rotY: 3.0, scale: 1.15 },
    { x: -28.0, y: r(sampleHeightfield(hf, -28.0, -29.5) - 0.2), z: -29.5, rotY: 5.2, scale: 1.20 },
  ];

  // Exact basecamp_dock footprint (rotated 90 deg -> x in [15,21], z in [106.1,117.9]) + 3.0 m margin
  const inDockExcl = (x: number, z: number) => x >= 12.0 && x <= 24.0 && z >= 103.0 && z <= 121.0;
  const clearOfStructs = (x: number, z: number) =>
    !inDockExcl(x, z) &&
    structures.every((st) => {
      const pad = st.role === "outpost" ? 5.8 : st.role === "dock" ? 7.0 : st.role === "ferry" ? 6.5 : 3.6;
      return Math.hypot(x - st.x, z - st.z) >= pad + 3.0;
    });
  const isClear = (x: number, z: number) =>
    minRoadD(x, z, routes) >= 4.8 &&
    minOutpostD(x, z) >= 3.2 &&
    minRiverD(x, z, river) >= 7.8 &&
    clearOfStructs(x, z);

  for (let tries = 0; tries < 9500 && pineA.length + pineB.length < 446; tries++) {
    const x = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const z = -HALF_WORLD + 8 + rng() * (WORLD_SIZE - 16);
    const y = sampleHeightfield(hf, x, z);
    if (y < 2.2 || y > 27.5 || !isClear(x, z)) continue;
    const minSpacing = y > 10 ? 3.8 : 4.3;
    if ([...pineA, ...pineB].some((p) => Math.hypot(p.x - x, p.z - z) < minSpacing)) continue;
    const t: InstancedPropTransform = { x: r(x), y: r(y), z: r(z), rotY: r(rng() * Math.PI * 2), scale: r(0.75 + rng() * 0.63) };
    if (rng() < 0.54) pineA.push(t); else pineB.push(t);
  }
  // Backdrop pines framing the waterfall cliff shoulders (446 + 4 = 450 trees!)
  for (const [px, pz, sc, isA] of [
    [-42.5, -36, 1.18, true], [-21.5, -36, 1.12, true], [-44.5, -42, 0.96, false], [-20.0, -43, 1.05, false],
  ] as const) {
    const t = { x: px, y: gY(px, pz), z: pz, rotY: r(rng() * 6.28), scale: sc };
    if (isA) pineA.push(t); else pineB.push(t);
  }
  for (let tries = 0; tries < 1400 && rocks.length < 68; tries++) {
    const x = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20);
    const z = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20);
    const y = sampleHeightfield(hf, x, z);
    if (y < 2.0 || !isClear(x, z)) continue;
    if (rocks.some((p) => Math.hypot(p.x - x, p.z - z) < 4.5)) continue;
    rocks.push({ x: r(x), y: r(y), z: r(z), rotY: r(rng() * Math.PI * 2), scale: r(0.75 + rng() * 0.65) });
  }

  return {
    version: 1,
    worldSizeM: WORLD_SIZE,
    terrainModel: "public/models/pinefall_valley_terrain.glb",
    assetManifest: HERO_ASSET_MANIFEST,
    heightfield: hf,
    river: {
      lowerWaterY: LOWER_WATER_Y, upperWaterY: UPPER_WATER_Y, waterfallPoint: WATERFALL_POINT,
      upperPoints: river.upper.map((p) => ({ x: r(p.x), y: r(p.y), z: r(p.z) })),
      lowerPoints: river.lower.map((p) => ({ x: r(p.x), y: r(p.y), z: r(p.z) })), widthM: 16,
    },
    outposts: OUTPOSTS, routes, structures, hazards, hazardZones, wildlife,
    instances: { pine_tree_a: pineA, pine_tree_b: pineB, cliff_rock: rocks, fence_post_rail: fenceInst },
  };
}
