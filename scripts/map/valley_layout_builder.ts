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
  BRIDGE_SPECS,
  HALF_WORLD,
  LOWER_WATER_Y,
  OUTPOSTS,
  UPPER_WATER_Y,
  WATERFALL_POINT,
  WORLD_SIZE,
  queryNearestOnPolyline,
} from "./valley_routes.ts";
import { sampleHeightfield, type RiverSampled } from "./valley_heightfield.ts";
import { buildWildernessScatter } from "./valley_scatter.ts";

function sampleAtDist(rt: RouteSpline, targetD: number) {
  const pts = rt.samples;
  if (targetD <= pts[0].dist) return pts[0];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (targetD >= a.dist && targetD <= b.dist) {
      const k = (targetD - a.dist) / (b.dist - a.dist || 1);
      const tx = a.tangentX + (b.tangentX - a.tangentX) * k;
      const tz = a.tangentZ + (b.tangentZ - a.tangentZ) * k;
      const tl = Math.hypot(tx, tz) || 1;
      return {
        x: +(a.x + (b.x - a.x) * k).toFixed(2),
        y: +(a.y + (b.y - a.y) * k).toFixed(2),
        z: +(a.z + (b.z - a.z) * k).toFixed(2),
        t: a.t + (b.t - a.t) * k, dist: targetD, gradeDeg: a.gradeDeg,
        tangentX: tx / tl, tangentZ: tz / tl,
      };
    }
  }
  return pts[pts.length - 1];
}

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

  const hazards: ModelPlacement[] = [];
  for (const b of BRIDGE_SPECS) {
    const baseY = r(b.deckY - 0.96);
    const half = (b.segments - 1) * 0.5;
    for (let i = 0; i < b.segments; i++) {
      const off = (i - half) * b.segLen;
      hazards.push({
        id: `bridge_${b.id}_${i + 1}`, model: "public/models/bridge_segment.glb",
        x: r(b.cx + b.dirX * off), y: baseY, z: r(b.cz + b.dirZ * off),
        rotY: yaw(b.dirX, b.dirZ), role: "bridge",
      });
    }
  }
  // Lift waterfall_main to y=1.58 so its curved top lip (y=7.58) aligns flush within +-0.02 m of UPPER_WATER_Y (7.60)!
  hazards.push({ id: "waterfall_main", model: "public/models/waterfall_foam.glb", x: WATERFALL_POINT.x, y: r(LOWER_WATER_Y - 0.02), z: WATERFALL_POINT.z, rotY: 0, role: "waterfall" });

  // 6 continuous mud_rut_patch segments end-to-end (5.6 m exact interpolated pitch on 6.0 m mesh, seated -0.05 m flush!)
  [36.5, 42.1, 47.7, 53.3, 58.9, 64.5].forEach((d, i) => {
    const s = sampleAtDist(byId.leg1_risky, d);
    hazards.push({ id: `mud_rut_${i + 1}`, model: "public/models/mud_rut_patch.glb", x: s.x, y: r(sampleHeightfield(hf, s.x, s.z) - 0.05), z: s.z, rotY: yaw(s.tangentX, s.tangentZ), role: "mud" });
  });
  [0.22, 0.78].forEach((t, i) => {
    const s = sampleAtDist(byId.leg3_risky, t * byId.leg3_risky.lengthM);
    const sx = s.x - s.tangentZ * 2.2, sz = s.z + s.tangentX * 2.2;
    hazards.push({ id: `sawhorse_leg3_${i + 1}`, model: "public/models/roadblock_sawhorse.glb", x: r(sx), y: gY(sx, sz), z: r(sz), rotY: yaw(-s.tangentX, -s.tangentZ), role: "sawhorse" });
  });
  const rockDefs: Array<[number, number, number, number]> = [
    [0.26, -2.6, 1.55, 0], [0.33, -1.9, 1.85, 1], [0.38, -3.4, 1.65, 0],
    [0.44, 1.9, 1.35, 1], [0.49, -2.2, 1.90, 0], [0.54, -3.2, 1.45, 1],
    [0.58, 2.0, 1.25, 0], [0.63, -1.8, 1.72, 1], [0.68, -2.9, 1.60, 0], [0.73, 1.7, 1.30, 1],
  ];
  rockDefs.forEach(([t, side, sc, kind], i) => {
    const s = sampleAtDist(byId.leg3_risky, t * byId.leg3_risky.lengthM);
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

  const instances = buildWildernessScatter(hf, routes, river, structures, wildlife);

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
    outposts: OUTPOSTS, routes, structures, hazards, hazardZones, wildlife, instances,
  };
}
