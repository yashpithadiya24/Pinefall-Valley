import type { OutpostId } from "../core/EventBus.ts";

export const PARKING_BAY_LENGTH_M = 7.5;
export const PARKING_BAY_WIDTH_M = 4.2;
export const PARKING_STOP_SPEED_MPS = 1.2;
export const CHECKPOST_CRANE_SCALE = 1.25;

export interface CheckpostBuildingSpec {
  id: string;
  model: string;
  role: "checkpost_river" | "checkpost_pine" | "checkpost_mill" | "checkpost_summit";
  x: number;
  z: number;
  rotY: number;
}

export interface CheckpostSpec {
  outpostId: OutpostId;
  bayLabel: string;
  bayX: number;
  bayZ: number;
  bayYaw: number;
  craneId: string;
  craneX: number;
  craneZ: number;
  craneRotY: number;
  palletX: number;
  palletZ: number;
  building: CheckpostBuildingSpec | null;
  helipad?: { x: number; z: number; radius: number };
}

export const CHECKPOST_MODEL_PATHS: readonly string[] = [
  "public/assets/models/river_station_booth.glb",
  "public/assets/models/pine_ridge_gatehouse.glb",
  "public/assets/models/sawmill_shed.glb",
  "public/assets/models/summit_shelter.glb",
];

/** Canonical single source of truth for all 6 unique themed checkposts, bays, cranes & pallets. */
export const CHECKPOST_SPECS: Record<OutpostId, CheckpostSpec> = {
  basecamp: {
    outpostId: "basecamp",
    bayLabel: "BAY 01",
    bayX: 0,
    bayZ: 172,
    bayYaw: Math.PI,
    craneId: "basecamp_crane",
    craneX: 3.75,
    craneZ: 172.0,
    craneRotY: -Math.PI * 0.5,
    palletX: 3.75,
    palletZ: 168.7,
    building: null,
  },
  river_station: {
    outpostId: "river_station",
    bayLabel: "BAY 02",
    bayX: 26,
    bayZ: 44,
    bayYaw: Math.PI * 0.5,
    craneId: "crane_river_station",
    craneX: 26.0,
    craneZ: 47.75,
    craneRotY: Math.PI,
    palletX: 22.7,
    palletZ: 47.75,
    building: {
      id: "outpost_river_station",
      model: "public/assets/models/river_station_booth.glb",
      role: "checkpost_river",
      x: 26.0,
      z: 36.6,
      rotY: 0,
    },
  },
  pine_ridge: {
    outpostId: "pine_ridge",
    bayLabel: "BAY 03",
    bayX: -126,
    bayZ: -42,
    bayYaw: 0,
    craneId: "crane_pine_ridge",
    craneX: -122.25,
    craneZ: -42.0,
    craneRotY: -Math.PI * 0.5,
    palletX: -122.25,
    palletZ: -38.7,
    building: {
      id: "outpost_pine_ridge",
      model: "public/assets/models/pine_ridge_gatehouse.glb",
      role: "checkpost_pine",
      x: -133.2,
      z: -42.0,
      rotY: Math.PI * 0.5,
    },
  },
  timber_mill: {
    outpostId: "timber_mill",
    bayLabel: "BAY 04",
    bayX: 146,
    bayZ: 38,
    bayYaw: 0,
    craneId: "crane_timber_mill",
    craneX: 142.25,
    craneZ: 38.0,
    craneRotY: Math.PI * 0.5,
    palletX: 142.25,
    palletZ: 41.3,
    building: {
      id: "outpost_timber_mill",
      model: "public/assets/models/sawmill_shed.glb",
      role: "checkpost_mill",
      x: 153.4,
      z: 38.0,
      rotY: -Math.PI * 0.5,
    },
  },
  summit_camp: {
    outpostId: "summit_camp",
    bayLabel: "BAY 05",
    bayX: 118,
    bayZ: -96,
    bayYaw: Math.PI * 0.5,
    craneId: "crane_summit_camp",
    craneX: 118.0,
    craneZ: -92.25,
    craneRotY: Math.PI,
    palletX: 121.3,
    palletZ: -92.25,
    building: {
      id: "outpost_summit_camp",
      model: "public/assets/models/summit_shelter.glb",
      role: "checkpost_summit",
      x: 118.0,
      z: -103.2,
      rotY: 0,
    },
  },
  firewatch_peak: {
    outpostId: "firewatch_peak",
    bayLabel: "BAY 06",
    bayX: -16,
    bayZ: -178,
    bayYaw: Math.PI * 0.5,
    craneId: "crane_firewatch_peak",
    craneX: -16.0,
    craneZ: -174.25,
    craneRotY: Math.PI,
    palletX: -12.7,
    palletZ: -174.25,
    building: null,
    helipad: { x: -8.5, z: -186.0, radius: 4.4 },
  },
};

export const CHECKPOST_LIST: readonly CheckpostSpec[] = Object.values(CHECKPOST_SPECS);
