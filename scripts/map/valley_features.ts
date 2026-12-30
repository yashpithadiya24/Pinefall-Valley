import type { OutpostPlacement, Vec3 } from "../../src/map/ValleyTypes.ts";

export const WORLD_SIZE = 480;
export const HALF_WORLD = WORLD_SIZE / 2;
export const LOWER_WATER_Y = 1.6;
export const UPPER_WATER_Y = 7.6;

export const UPPER_POOL_CX = -44.0;
export const UPPER_POOL_CZ = -64.2;
export const WATERFALL_POINT: Vec3 = { x: UPPER_POOL_CX, y: LOWER_WATER_Y, z: -51.5 };

export const OUTPOSTS: OutpostPlacement[] = [
  { id: "basecamp", label: "Basecamp", x: 0, y: 3.0, z: 172, padRadius: 14 },
  { id: "river_station", label: "River Station", x: 26, y: 4.2, z: 44, padRadius: 14 },
  { id: "pine_ridge", label: "Pine Ridge", x: -126, y: 17.5, z: -42, padRadius: 14 },
  { id: "summit_camp", label: "Summit Camp", x: 118, y: 28.0, z: -96, padRadius: 14 },
  { id: "firewatch_peak", label: "Firewatch Peak", x: -16, y: 40.0, z: -178, padRadius: 15 },
];

export const UPPER_RIVER_CTRL: Vec3[] = [
  { x: UPPER_POOL_CX, y: UPPER_WATER_Y, z: -76 },
  { x: UPPER_POOL_CX + 0.5, y: UPPER_WATER_Y, z: -67 },
  { x: UPPER_POOL_CX, y: UPPER_WATER_Y, z: -59 },
  { x: UPPER_POOL_CX, y: UPPER_WATER_Y, z: -52.5 },
];

export const LOWER_RIVER_CTRL: Vec3[] = [
  { x: -44, y: LOWER_WATER_Y, z: -49.5 }, { x: -44, y: LOWER_WATER_Y, z: -31 },
  { x: -42.5, y: LOWER_WATER_Y, z: -12 }, { x: -34, y: LOWER_WATER_Y, z: 18 },
  { x: -20, y: LOWER_WATER_Y, z: 44 },    { x: 0, y: LOWER_WATER_Y, z: 68 },
  { x: 19, y: LOWER_WATER_Y, z: 96 },     { x: 42, y: LOWER_WATER_Y, z: 128 },
  { x: 60, y: LOWER_WATER_Y, z: 164 },    { x: 74, y: LOWER_WATER_Y, z: 206 },
  { x: 86, y: LOWER_WATER_Y, z: 240 },
];

export interface BridgeSpec {
  id: string;
  routeId: "leg2_risky" | "leg2_safe";
  cx: number;
  cz: number;
  dirX: number;
  dirZ: number;
  segments: number;
  segLen: number;
  deckY: number;
}

export const BRIDGE_SPECS: BridgeSpec[] = [
  { id: "wf", routeId: "leg2_risky", cx: -42.6, cz: -14.0, dirX: -0.996, dirZ: -0.09, segments: 4, segLen: 5.96, deckY: 4.0 },
  { id: "safe", routeId: "leg2_safe", cx: -20.0, cz: 44.0, dirX: -0.99, dirZ: 0.14, segments: 4, segLen: 5.96, deckY: 4.0 },
];

export interface LogBeamSpec {
  id: string;
  cx: number;
  cz: number;
  dirX: number;
  dirZ: number;
  lengthM: number;
  deckY: number;
  deckOffsetY: number;
}

export const LOG_BEAM_SPEC: LogBeamSpec = {
  id: "log_beam_ravine",
  cx: -92.0,
  cz: 2.0,
  dirX: -0.556,
  dirZ: -0.831,
  lengthM: 10.0,
  deckY: 10.6,
  deckOffsetY: 0.76,
};

export interface RampJumpSpec {
  cx: number;
  cz: number;
  dirX: number;
  dirZ: number;
  gapHalfM: number;
  rampCenterOffsetM: number;
  baseY: number;
  depthBelowY: number;
}

export const CANYON_JUMP_SPEC: RampJumpSpec = {
  cx: 38.0,
  cz: -30.0,
  dirX: 0.9701,
  dirZ: -0.2425,
  gapHalfM: 5.45,
  rampCenterOffsetM: 8.85,
  baseY: 12.0,
  depthBelowY: 7.2,
};

export const STEEL_BRIDGE_SPEC = {
  id: "steel_bridge_gorge",
  cx: 52.0,
  cz: -138.0,
  dirX: -0.60,
  dirZ: -0.80,
  lengthM: 12.0,
  deckY: 26.5,
  deckOffsetY: 0.72,
};

export const BARRICADE_SPECS = [
  { id: "barricade_ravine", routeId: "shortcut_ravine" as const, x: -72.0, z: 32.0, dirX: -0.556, dirZ: -0.831 },
  { id: "barricade_peak", routeId: "shortcut_peak" as const, x: 26.5, z: -123.0, dirX: -0.566, dirZ: -0.824 },
];

export const MUD_BASIN_CENTER = { x: 33.5, z: 104.0 };
export const MUD_BASIN_D_START = 54.0;
export const MUD_BASIN_D_END = 87.6;

export const FIREWATCH_TOWER_POS = { x: -24.0, z: -186.0 };
export const BEAR_SHELF_POS = { x: -55.0, z: -26.0, y: 4.5 };
export const STAG_CROSSING_POS = { x: -110.0, z: 32.0 };
