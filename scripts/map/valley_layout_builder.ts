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

// Deterministic mulberry32 PRNG
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const minDistToAnyRoad = (x: number, z: number, routes: RouteSpline[]) =>
  Math.min(...routes.map((r) => queryNearestOnPolyline(x, z, r.samples).dist));

function minDistToOutpost(x: number, z: number): number {
  let best = Infinity;
  for (const op of OUTPOSTS) {
    const d = Math.hypot(x - op.x, z - op.z) - op.padRadius;
    if (d < best) best = d;
  }
  return best;
}

function minDistToRiver(x: number, z: number, river: RiverSampled): number {
  return Math.min(
    queryNearestOnPolyline(x, z, river.upper).dist,
    queryNearestOnPolyline(x, z, river.lower).dist,
  );
}

function sampleAtT(route: RouteSpline, t: number) {
  const idx = Math.min(route.samples.length - 1, Math.max(0, Math.round(t * (route.samples.length - 1))));
  return route.samples[idx];
}

export function buildValleyLayout(
  hf: HeightfieldSpec,
  routes: RouteSpline[],
  river: RiverSampled,
): ValleyLayout {
  const byId = Object.fromEntries(routes.map((r) => [r.id, r])) as Record<RouteSpline["id"], RouteSpline>;
  const r = (n: number) => +n.toFixed(2);
  const gY = (x: number, z: number) => r(sampleHeightfield(hf, x, z));
  const yaw = (dx: number, dz: number) => +Math.atan2(dx, dz).toFixed(4);

  // --- Structures (4 outposts + dock + barge + 4 cranes + 3 fork signposts) ---
  const structures: ModelPlacement[] = [
    // Basecamp staging dock on east riverside apron (deck Y = 3.0 m matching basecamp pad!)
    { id: "basecamp_dock", model: "public/models/basecamp_dock.glb", x: 18, y: 2.0, z: 112, rotY: yaw(1, 0), role: "dock" },
    { id: "basecamp_crane", model: "public/models/cargo_crane.glb", x: 9, y: gY(9, 108), z: 108, rotY: yaw(1, 0.2), role: "crane" },
    // River barge moored alongside central crossing / river_station ferry dock
    { id: "river_barge", model: "public/models/river_barge.glb", x: -16, y: r(LOWER_WATER_Y - 0.35), z: 16, rotY: yaw(0.3, -1), role: "ferry" },
    // 3 Drop-Off Outposts (ranger_outpost + cargo_crane at each)
    { id: "outpost_river_station", model: "public/models/ranger_outpost.glb", x: 24, y: gY(24, 14), z: 14, rotY: yaw(-1, 0.4), role: "outpost" },
    { id: "crane_river_station", model: "public/models/cargo_crane.glb", x: 10, y: gY(10, 24), z: 24, rotY: yaw(-1, -0.3), role: "crane" },
    { id: "outpost_pine_ridge", model: "public/models/ranger_outpost.glb", x: -98, y: gY(-98, -42), z: -42, rotY: yaw(0.8, -0.5), role: "outpost" },
    { id: "crane_pine_ridge", model: "public/models/cargo_crane.glb", x: -86, y: gY(-86, -54), z: -54, rotY: yaw(0.7, 0.7), role: "crane" },
    { id: "outpost_summit_camp", model: "public/models/ranger_outpost.glb", x: 90, y: gY(90, -100), z: -100, rotY: yaw(-0.8, 0.6), role: "outpost" },
    { id: "crane_summit_camp", model: "public/models/cargo_crane.glb", x: 76, y: gY(76, -88), z: -88, rotY: yaw(-0.5, 0.8), role: "crane" },
    // 3 Fork Signposts placed cleanly at the branch split of each leg
    { id: "fork_leg1", model: "public/models/fork_signpost.glb", x: -1, y: gY(-1, 102), z: 102, rotY: yaw(0, 1), role: "signpost" },
    { id: "fork_leg2", model: "public/models/fork_signpost.glb", x: 5, y: gY(5, 16), z: 16, rotY: yaw(1, 0.2), role: "signpost" },
    { id: "fork_leg3", model: "public/models/fork_signpost.glb", x: -85, y: gY(-85, -59), z: -59, rotY: yaw(-0.7, 0.7), role: "signpost" },
  ];

  // --- Hazards (bridges flush at deck_top_y=0.96 -> y=3.04 for y=4.0 road, waterfall, mud, boulders, sawhorses) ---
  const bDeckBaseY = r(4.0 - 0.96); // 3.04 m -> deck_top_y sits EXACTLY at 4.00 m!
  const hazards: ModelPlacement[] = [
    // Leg 2 Risky: 3 chained bridge_segments across waterfall gorge (along ~West tangent)
    { id: "bridge_wf_1", model: "public/models/bridge_segment.glb", x: -23.0, y: bDeckBaseY, z: -7.1, rotY: yaw(-1, -0.14), role: "bridge" },
    { id: "bridge_wf_2", model: "public/models/bridge_segment.glb", x: -28.9, y: bDeckBaseY, z: -7.9, rotY: yaw(-1, -0.14), role: "bridge" },
    { id: "bridge_wf_3", model: "public/models/bridge_segment.glb", x: -34.8, y: bDeckBaseY, z: -8.7, rotY: yaw(-1, -0.14), role: "bridge" },
    // Leg 2 Safe: 3 chained bridge_segments across lower crossing
    { id: "bridge_safe_1", model: "public/models/bridge_segment.glb", x: -11.8, y: bDeckBaseY, z: 25.8, rotY: yaw(-1, 0.25), role: "bridge" },
    { id: "bridge_safe_2", model: "public/models/bridge_segment.glb", x: -17.6, y: bDeckBaseY, z: 27.3, rotY: yaw(-1, 0.25), role: "bridge" },
    { id: "bridge_safe_3", model: "public/models/bridge_segment.glb", x: -23.4, y: bDeckBaseY, z: 28.8, rotY: yaw(-1, 0.25), role: "bridge" },
    // Waterfall foam right beside the waterfall cliff drop facing south (+Z) toward bridge
    { id: "waterfall_main", model: "public/models/waterfall_foam.glb", x: WATERFALL_POINT.x, y: r(LOWER_WATER_Y - 0.1), z: WATERFALL_POINT.z, rotY: 0, role: "waterfall" },
  ];

  // Leg 1 Risky: 3 mud_rut_patch segments along the sunken Mud Basin
  for (const [i, t] of [0.36, 0.50, 0.64].entries()) {
    const s = sampleAtT(byId.leg1_risky, t);
    hazards.push({
      id: `mud_rut_${i + 1}`,
      model: "public/models/mud_rut_patch.glb",
      x: s.x,
      y: gY(s.x, s.z),
      z: s.z,
      rotY: yaw(s.tangentX, s.tangentZ),
      role: "mud",
    });
  }

  // Leg 3 Risky: Sawhorse warnings at shelf entry/exit + landslide rockfall boulders
  for (const [i, t] of [0.22, 0.78].entries()) {
    const s = sampleAtT(byId.leg3_risky, t);
    const sx = s.x - s.tangentZ * 2.2;
    const sz = s.z + s.tangentX * 2.2;
    hazards.push({
      id: `sawhorse_leg3_${i + 1}`,
      model: "public/models/roadblock_sawhorse.glb",
      x: r(sx),
      y: gY(sx, sz),
      z: r(sz),
      rotY: yaw(-s.tangentX, -s.tangentZ),
      role: "sawhorse",
    });
  }
  const rockTs = [0.34, 0.42, 0.51, 0.59, 0.67];
  rockTs.forEach((t, i) => {
    const s = sampleAtT(byId.leg3_risky, t);
    const side = i % 2 === 0 ? -1.4 : 1.5;
    const bx = s.x - s.tangentZ * side;
    const bz = s.z + s.tangentX * side;
    hazards.push({
      id: `landslide_rock_${i + 1}`,
      model: i % 2 === 0 ? "public/models/landslide_boulder_a.glb" : "public/models/landslide_boulder_b.glb",
      x: r(bx),
      y: gY(bx, bz),
      z: r(bz),
      rotY: r(i * 1.17),
      role: "boulder",
    });
  });

  // --- Hazard Zones ---
  const hazardZones: HazardZone[] = [
    { id: "zone_mud_basin", type: "mud_basin", routeId: "leg1_risky", x: 20, y: gY(20, 64), z: 64, radius: 18 },
    { id: "zone_waterfall_bridge", type: "waterfall_bridge", routeId: "leg2_risky", x: -29, y: 4.0, z: -8, radius: 14 },
    { id: "zone_stag_crossing", type: "wildlife_crossing", routeId: "leg2_safe", x: -84, y: gY(-84, 28), z: 28, radius: 14 },
    { id: "zone_landslide_shelf", type: "landslide_shelf", routeId: "leg3_risky", x: -12, y: gY(-12, -74), z: -74, radius: 34 },
  ];

  // --- Wildlife ---
  const wildlife: ModelPlacement[] = [
    { id: "grizzly_bank", model: "public/models/grizzly_bear.glb", x: -42, y: gY(-42, -23), z: -23, rotY: yaw(1, 0.8), role: "wildlife" },
    { id: "stag_crossing", model: "public/models/valley_stag.glb", x: -82, y: gY(-82, 23), z: 23, rotY: yaw(0.3, 1), role: "wildlife" },
  ];

  // --- Instanced Guardrails along leg1_safe outer scenic curve (~3.8 m offset) ---
  const fenceInst: InstancedPropTransform[] = [];
  const safe1 = byId.leg1_safe.samples;
  for (let i = 4; i < safe1.length - 5; i += 2) {
    const s = safe1[i];
    const nx = -s.tangentZ; // outer west bank
    const nz = s.tangentX;
    const fx = s.x - nx * 4.0;
    const fz = s.z - nz * 4.0;
    if (minDistToOutpost(fx, fz) < 2.0) continue;
    fenceInst.push({
      x: r(fx),
      y: gY(fx, fz),
      z: r(fz),
      rotY: yaw(s.tangentZ, -s.tangentX), // fence spans local X along road tangent!
      scale: 1,
    });
  }

  // --- Seeded Instanced Wilderness Scatter (>= 4.5 m road/outpost/river clearance!) ---
  const rng = makeRng(20261226);
  const pineA: InstancedPropTransform[] = [];
  const pineB: InstancedPropTransform[] = [];
  const rocks: InstancedPropTransform[] = [];

  const isClear = (x: number, z: number) =>
    minDistToAnyRoad(x, z, routes) >= 5.2 &&
    minDistToOutpost(x, z) >= 4.5 &&
    minDistToRiver(x, z, river) >= 7.5;

  for (let tries = 0; tries < 2400 && pineA.length + pineB.length < 220; tries++) {
    const x = -HALF_WORLD + 12 + rng() * (WORLD_SIZE - 24);
    const z = -HALF_WORLD + 12 + rng() * (WORLD_SIZE - 24);
    const y = sampleHeightfield(hf, x, z);
    if (y < 2.2 || y > 26.5 || !isClear(x, z)) continue;
    const tooClose = [...pineA, ...pineB].some((p) => Math.hypot(p.x - x, p.z - z) < 5.5);
    if (tooClose) continue;
    const t: InstancedPropTransform = {
      x: r(x),
      y: r(y),
      z: r(z),
      rotY: r(rng() * Math.PI * 2),
      scale: r(0.82 + rng() * 0.42),
    };
    if (rng() < 0.56) pineA.push(t);
    else pineB.push(t);
  }

  for (let tries = 0; tries < 900 && rocks.length < 56; tries++) {
    const x = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20);
    const z = -HALF_WORLD + 10 + rng() * (WORLD_SIZE - 20);
    const y = sampleHeightfield(hf, x, z);
    if (y < 2.0 || !isClear(x, z)) continue;
    if (rocks.some((p) => Math.hypot(p.x - x, p.z - z) < 4.5)) continue;
    rocks.push({
      x: r(x),
      y: r(y),
      z: r(z),
      rotY: r(rng() * Math.PI * 2),
      scale: r(0.75 + rng() * 0.65),
    });
  }

  return {
    version: 1,
    worldSizeM: WORLD_SIZE,
    terrainModel: "public/models/pinefall_valley_terrain.glb",
    assetManifest: HERO_ASSET_MANIFEST,
    heightfield: hf,
    river: {
      lowerWaterY: LOWER_WATER_Y,
      upperWaterY: UPPER_WATER_Y,
      waterfallPoint: WATERFALL_POINT,
      upperPoints: river.upper.map((p) => ({ x: r(p.x), y: r(p.y), z: r(p.z) })),
      lowerPoints: river.lower.map((p) => ({ x: r(p.x), y: r(p.y), z: r(p.z) })),
      widthM: 16,
    },
    outposts: OUTPOSTS,
    routes,
    structures,
    hazards,
    hazardZones,
    wildlife,
    instances: { pine_tree_a: pineA, pine_tree_b: pineB, cliff_rock: rocks, fence_post_rail: fenceInst },
  };
}
