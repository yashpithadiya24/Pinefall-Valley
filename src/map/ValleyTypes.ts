export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RouteSample extends Vec3 {
  t: number;
  dist: number;
  gradeDeg: number;
  tangentX: number;
  tangentZ: number;
}

export interface RouteSpline {
  id:
    | "leg1_safe"
    | "leg1_risky"
    | "leg2_safe"
    | "leg2_risky"
    | "leg3_safe"
    | "leg3_risky"
    | "leg4_safe"
    | "leg4_risky"
    | "leg5_safe"
    | "leg5_risky"
    | "leg6_safe"
    | "express_steel"
    | "shortcut_ravine"
    | "shortcut_peak"
    | "shortcut_east";
  leg: 1 | 2 | 3 | 4 | 5 | 6;
  tier: "safe" | "risky" | "shortcut" | "express";
  label: string;
  halfWidth: number;
  lengthM: number;
  maxGradeDeg: number;
  samples: RouteSample[];
}

export interface OutpostPlacement {
  id: "basecamp" | "river_station" | "pine_ridge" | "summit_camp" | "firewatch_peak" | "timber_mill";
  label: string;
  x: number;
  y: number;
  z: number;
  padRadius: number;
}

export interface ModelPlacement {
  id: string;
  model: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale?: number;
  role?: string;
}

export interface HazardZone {
  id: string;
  type:
    | "mud_basin"
    | "waterfall_bridge"
    | "wildlife_crossing"
    | "landslide_shelf"
    | "log_beam_crossing"
    | "ramp_jump"
    | "barricade_gate"
    | "steel_bridge_gorge";
  routeId: RouteSpline["id"];
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface InstancedPropTransform {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
}

export interface HeightfieldSpec {
  rows: number;
  cols: number;
  cellSize: number;
  originX: number;
  originZ: number;
  heights: number[];
}

export interface RiverSpec {
  lowerWaterY: number;
  upperWaterY: number;
  waterfallPoint: Vec3;
  upperPoints: Vec3[];
  lowerPoints: Vec3[];
  widthM: number;
}

export interface ValleyLayout {
  version: number;
  worldSizeM: number;
  terrainModel: string;
  assetManifest: string[];
  heightfield: HeightfieldSpec;
  river: RiverSpec;
  outposts: OutpostPlacement[];
  routes: RouteSpline[];
  structures: ModelPlacement[];
  hazards: ModelPlacement[];
  hazardZones: HazardZone[];
  wildlife: ModelPlacement[];
  instances: {
    pine_tree_a: InstancedPropTransform[];
    pine_tree_b: InstancedPropTransform[];
    cliff_rock: InstancedPropTransform[];
    fence_post_rail: InstancedPropTransform[];
    bush_cluster: InstancedPropTransform[];
    grass_tuft: InstancedPropTransform[];
    wildflower_patch: InstancedPropTransform[];
    roadside_stone: InstancedPropTransform[];
  };
}
