import type {
  HazardZone,
  HeightfieldSpec,
  ModelPlacement,
  RouteSpline,
  ValleyLayout,
} from "../../src/map/ValleyTypes.ts";
import { HERO_ASSET_MANIFEST } from "../../src/map/ValleyAssets.ts";
import {
  BARRICADE_SPECS, BEAR_SHELF_POS, BRIDGE_SPECS, CANYON_JUMP_SPEC, FIREWATCH_TOWER_POS,
  LOG_BEAM_SPEC, LOWER_WATER_Y, MUD_BASIN_CENTER, OUTPOSTS, STAG_CROSSING_POS,
  STEEL_BRIDGE_SPEC, UPPER_WATER_Y, WATERFALL_POINT, WORLD_SIZE,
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
      const tx = a.tangentX + (b.tangentX - a.tangentX) * k, tz = a.tangentZ + (b.tangentZ - a.tangentZ) * k;
      const tl = Math.hypot(tx, tz) || 1;
      return {
        x: +(a.x + (b.x - a.x) * k).toFixed(2), y: +(a.y + (b.y - a.y) * k).toFixed(2), z: +(a.z + (b.z - a.z) * k).toFixed(2),
        t: a.t + (b.t - a.t) * k, dist: targetD, gradeDeg: a.gradeDeg, tangentX: tx / tl, tangentZ: tz / tl,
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
    { id: "basecamp_dock", model: "public/models/basecamp_dock.glb", x: 18, y: 2.0, z: 168, rotY: yaw(1, 0), role: "dock" },
    { id: "basecamp_crane", model: "public/models/cargo_crane.glb", x: 9, y: gY(9, 164), z: 164, rotY: yaw(1, 0.2), role: "crane" },
    { id: "river_barge", model: "public/models/river_barge.glb", x: -20, y: r(LOWER_WATER_Y - 0.35), z: 32, rotY: yaw(0.3, -1), role: "ferry" },
    { id: "outpost_river_station", model: "public/models/ranger_outpost.glb", x: 34, y: gY(34, 40), z: 40, rotY: yaw(-1, 0.4), role: "outpost" },
    { id: "crane_river_station", model: "public/models/cargo_crane.glb", x: 19, y: gY(19, 50), z: 50, rotY: yaw(-1, -0.3), role: "crane" },
    { id: "outpost_pine_ridge", model: "public/models/ranger_outpost.glb", x: -133, y: gY(-133, -36), z: -36, rotY: yaw(0.8, -0.5), role: "outpost" },
    { id: "crane_pine_ridge", model: "public/models/cargo_crane.glb", x: -120, y: gY(-120, -49), z: -49, rotY: yaw(0.7, 0.7), role: "crane" },
    { id: "outpost_summit_camp", model: "public/models/ranger_outpost.glb", x: 125, y: gY(125, -103), z: -103, rotY: yaw(-0.8, 0.6), role: "outpost" },
    { id: "crane_summit_camp", model: "public/models/cargo_crane.glb", x: 111, y: gY(111, -90), z: -90, rotY: yaw(-0.5, 0.8), role: "crane" },
    { id: "outpost_firewatch_peak", model: "public/models/ranger_outpost.glb", x: -8, y: gY(-8, -184), z: -184, rotY: yaw(-0.2, 1), role: "outpost" },
    { id: "crane_firewatch_peak", model: "public/models/cargo_crane.glb", x: -24, y: gY(-24, -170), z: -170, rotY: yaw(0.8, 0.6), role: "crane" },
    { id: "outpost_timber_mill", model: "public/models/ranger_outpost.glb", x: 154, y: gY(154, 34), z: 34, rotY: yaw(-0.9, 0.35), role: "outpost" },
    { id: "crane_timber_mill", model: "public/models/cargo_crane.glb", x: 138, y: gY(138, 46), z: 46, rotY: yaw(0.5, -0.8), role: "crane" },
    { id: "mill_timber_1", model: "public/models/timber_bundle.glb", x: 141, y: gY(141, 29), z: 29, rotY: 0.4, role: "prop" },
    { id: "mill_timber_2", model: "public/models/timber_bundle.glb", x: 150, y: gY(150, 48), z: 48, rotY: -0.25, role: "prop" },
    { id: "mill_timber_3", model: "public/models/timber_bundle.glb", x: 154, y: gY(154, 44), z: 44, rotY: 1.2, role: "prop" },
    { id: "firewatch_tower", model: "public/models/firewatch_tower.glb", x: FIREWATCH_TOWER_POS.x, y: gY(FIREWATCH_TOWER_POS.x, FIREWATCH_TOWER_POS.z), z: FIREWATCH_TOWER_POS.z, rotY: yaw(0.3, 1), role: "watchtower" },
    { id: "steel_bridge_gorge", model: "public/models/steel_bridge.glb", x: STEEL_BRIDGE_SPEC.cx, y: r(STEEL_BRIDGE_SPEC.deckY - STEEL_BRIDGE_SPEC.deckOffsetY), z: STEEL_BRIDGE_SPEC.cz, rotY: yaw(STEEL_BRIDGE_SPEC.dirX, STEEL_BRIDGE_SPEC.dirZ), role: "steel_bridge" },
    { id: "fork_leg1", model: "public/models/fork_signpost.glb", x: -1, y: gY(-1, 158), z: 158, rotY: yaw(0, 1), role: "signpost" },
    { id: "fork_leg2", model: "public/models/fork_signpost.glb", x: 15, y: gY(15, 41), z: 41, rotY: yaw(1, 0.2), role: "signpost" },
    { id: "fork_leg3", model: "public/models/fork_signpost.glb", x: -119, y: gY(-119, -54), z: -54, rotY: yaw(-0.7, 0.7), role: "signpost" },
    { id: "fork_leg4", model: "public/models/fork_signpost.glb", x: 123, y: gY(123, -108), z: -108, rotY: yaw(-0.6, 0.8), role: "signpost" },
    { id: "fork_east", model: "public/models/fork_signpost.glb", x: 138, y: gY(138, 30), z: 30, rotY: yaw(-0.8, 0.4), role: "signpost" },
  ];

  const hazards: ModelPlacement[] = [];
  for (const b of BRIDGE_SPECS) {
    const baseY = r(b.deckY - 0.96);
    const half = (b.segments - 1) * 0.5;
    for (let i = 0; i < b.segments; i++) {
      const off = (i - half) * b.segLen;
      hazards.push({
        id: `bridge_${b.id}_${i + 1}`, model: "public/models/bridge_segment.glb",
        x: r(b.cx + b.dirX * off), y: baseY, z: r(b.cz + b.dirZ * off), rotY: yaw(b.dirX, b.dirZ), role: "bridge",
      });
    }
  }
  hazards.push({ id: "log_beam_ravine", model: "public/models/log_beam_bridge.glb", x: LOG_BEAM_SPEC.cx, y: r(LOG_BEAM_SPEC.deckY - LOG_BEAM_SPEC.deckOffsetY), z: LOG_BEAM_SPEC.cz, rotY: yaw(LOG_BEAM_SPEC.dirX, LOG_BEAM_SPEC.dirZ), role: "log_beam" });
  const jp = CANYON_JUMP_SPEC;
  hazards.push(
    { id: "ramp_launch", model: "public/models/ramp_jump_bridge.glb", x: r(jp.cx - jp.dirX * jp.rampCenterOffsetM), y: jp.baseY, z: r(jp.cz - jp.dirZ * jp.rampCenterOffsetM), rotY: yaw(jp.dirX, jp.dirZ), role: "ramp_jump" },
    { id: "ramp_landing", model: "public/models/ramp_jump_bridge.glb", x: r(jp.cx + jp.dirX * jp.rampCenterOffsetM), y: jp.baseY, z: r(jp.cz + jp.dirZ * jp.rampCenterOffsetM), rotY: yaw(-jp.dirX, -jp.dirZ), role: "ramp_jump" },
  );
  for (const bar of BARRICADE_SPECS) {
    hazards.push({ id: bar.id, model: "public/models/breakable_barricade.glb", x: bar.x, y: gY(bar.x, bar.z), z: bar.z, rotY: yaw(-bar.dirX, -bar.dirZ), role: "barricade" });
  }
  for (const sgn of [-1, 1]) {
    const gx = STEEL_BRIDGE_SPEC.cx + STEEL_BRIDGE_SPEC.dirX * sgn * 8.2;
    const gz = STEEL_BRIDGE_SPEC.cz + STEEL_BRIDGE_SPEC.dirZ * sgn * 8.2;
    hazards.push({ id: `gorge_sawhorse_${sgn < 0 ? 1 : 2}`, model: "public/models/roadblock_sawhorse.glb", x: r(gx), y: gY(gx, gz), z: r(gz), rotY: yaw(-STEEL_BRIDGE_SPEC.dirX * sgn, -STEEL_BRIDGE_SPEC.dirZ * sgn), role: "gorge_sawhorse" });
  }
  hazards.push({ id: "waterfall_main", model: "public/models/waterfall_foam.glb", x: WATERFALL_POINT.x, y: r(LOWER_WATER_Y - 0.02), z: WATERFALL_POINT.z, rotY: 0, role: "waterfall" });

  // 6 continuous mud_rut_patch segments centered along leg1_risky (5.6 m pitch).
  const mudMid = byId.leg1_risky.lengthM * 0.5;
  for (let i = 0; i < 6; i++) {
    const s = sampleAtDist(byId.leg1_risky, mudMid - 14.0 + i * 5.6);
    hazards.push({ id: `mud_rut_${i + 1}`, model: "public/models/mud_rut_patch.glb", x: s.x, y: r(sampleHeightfield(hf, s.x, s.z) - 0.05), z: s.z, rotY: yaw(s.tangentX, s.tangentZ), role: "mud" });
  }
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
    { id: "zone_mud_basin", type: "mud_basin", routeId: "leg1_risky", x: MUD_BASIN_CENTER.x, y: gY(MUD_BASIN_CENTER.x, MUD_BASIN_CENTER.z), z: MUD_BASIN_CENTER.z, radius: 19 },
    { id: "zone_waterfall_bridge", type: "waterfall_bridge", routeId: "leg2_risky", x: -42.6, y: 4.0, z: -14, radius: 14 },
    { id: "zone_stag_crossing", type: "wildlife_crossing", routeId: "leg2_safe", x: -112, y: gY(-112, 36), z: 36, radius: 14 },
    { id: "zone_landslide_shelf", type: "landslide_shelf", routeId: "leg3_risky", x: -6, y: gY(-6, -89), z: -89, radius: 36 },
    { id: "zone_log_beam_crossing", type: "log_beam_crossing", routeId: "shortcut_ravine", x: LOG_BEAM_SPEC.cx, y: LOG_BEAM_SPEC.deckY, z: LOG_BEAM_SPEC.cz, radius: 10 },
    { id: "zone_ramp_jump", type: "ramp_jump", routeId: "leg2_risky", x: jp.cx, y: jp.baseY, z: jp.cz, radius: 18 },
    { id: "zone_barricade_ravine", type: "barricade_gate", routeId: "shortcut_ravine", x: BARRICADE_SPECS[0].x, y: gY(BARRICADE_SPECS[0].x, BARRICADE_SPECS[0].z), z: BARRICADE_SPECS[0].z, radius: 5 },
    { id: "zone_barricade_peak", type: "barricade_gate", routeId: "shortcut_peak", x: BARRICADE_SPECS[1].x, y: gY(BARRICADE_SPECS[1].x, BARRICADE_SPECS[1].z), z: BARRICADE_SPECS[1].z, radius: 5 },
    { id: "zone_barricade_east", type: "barricade_gate", routeId: "shortcut_east", x: BARRICADE_SPECS[2].x, y: gY(BARRICADE_SPECS[2].x, BARRICADE_SPECS[2].z), z: BARRICADE_SPECS[2].z, radius: 5 },
    { id: "zone_steel_bridge_gorge", type: "steel_bridge_gorge", routeId: "express_steel", x: STEEL_BRIDGE_SPEC.cx, y: STEEL_BRIDGE_SPEC.deckY, z: STEEL_BRIDGE_SPEC.cz, radius: 12 },
  ];

  const wildlife: ModelPlacement[] = [
    { id: "grizzly_bank", model: "public/models/grizzly_bear.glb", x: BEAR_SHELF_POS.x, y: gY(BEAR_SHELF_POS.x, BEAR_SHELF_POS.z), z: BEAR_SHELF_POS.z, rotY: yaw(1, 0.8), role: "wildlife" },
    { id: "stag_crossing", model: "public/models/valley_stag.glb", x: STAG_CROSSING_POS.x, y: gY(STAG_CROSSING_POS.x, STAG_CROSSING_POS.z), z: STAG_CROSSING_POS.z, rotY: yaw(0.3, 1), role: "wildlife" },
  ];

  const instances = buildWildernessScatter(hf, routes, river, structures, hazards, wildlife);
  return {
    version: 2, worldSizeM: WORLD_SIZE, terrainModel: "public/models/pinefall_valley_terrain.glb",
    assetManifest: HERO_ASSET_MANIFEST, heightfield: hf,
    river: {
      lowerWaterY: LOWER_WATER_Y, upperWaterY: UPPER_WATER_Y, waterfallPoint: WATERFALL_POINT,
      upperPoints: river.upper.map((p) => ({ x: r(p.x), y: r(p.y), z: r(p.z) })),
      lowerPoints: river.lower.map((p) => ({ x: r(p.x), y: r(p.y), z: r(p.z) })), widthM: 16,
    },
    outposts: OUTPOSTS, routes, structures, hazards, hazardZones, wildlife, instances,
  };
}
