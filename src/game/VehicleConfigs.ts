import type { VehicleId } from "../core/EventBus.ts";

export const VEHICLE_WORLD_SCALE = 0.78;

export interface WheelSpec {
  nodeName: string;
  isFront: boolean;
  isLeft: boolean;
  isDriven: boolean;
  x: number;
  z: number;
}

export interface ColliderBoxSpec {
  halfX: number;
  halfY: number;
  halfZ: number;
  offsetY: number;
  offsetZ: number;
  massFraction: number;
}

export interface VehicleConfig {
  id: VehicleId;
  hotkey: "1" | "2" | "3";
  label: string;
  shortLabel: string;
  category: string;
  modelPath: string;
  stats: { power: number; grip: number; cargo: number };
  massKg: number;
  wheelRadius: number;
  wheelWidth: number;
  suspensionRestLength: number;
  suspensionNominalSag: number;
  suspensionMaxTravel: number;
  suspensionStiffness: number;
  suspensionCompression: number;
  suspensionRelaxation: number;
  maxEngineForce: number;
  reverseEngineForce: number;
  maxBrakeForce: number;
  handbrakeForce: number;
  maxSpeedMps: number;
  maxReverseSpeedMps: number;
  uphillCrawlMps: number;
  slopeResistanceFactor: number;
  maxSteerRad: number;
  highSpeedSteerFactor: number;
  throttleRampUp: number;
  throttleRampDown: number;
  frictionSlip: number;
  sideFrictionStiffness: number;
  mudGripMultiplier: number;
  mudDragMultiplier: number;
  cargoBedFloorY: number;
  cameraDistance: number;
  cameraHeight: number;
  cameraLookAhead: number;
  hoodCameraOffset: { x: number; y: number; z: number };
  interiorCameraOffset: { x: number; y: number; z: number };
  lowerCollider: ColliderBoxSpec;
  upperCollider: ColliderBoxSpec;
  wheels: WheelSpec[];
}

export const VEHICLE_ORDER: readonly VehicleId[] = [
  "trail_pickup",
  "mud_buggy",
  "timber_truck",
];

// Locked Half-1 specs matching Concept Board 1 + docs/asset_conventions.md.
// Forward = +Z, Up = +Y, Driver Left = +X.
export const VEHICLE_CONFIGS: Record<VehicleId, VehicleConfig> = {
  trail_pickup: {
    id: "trail_pickup",
    hotkey: "1",
    label: "Trail Pickup",
    shortLabel: "Pickup",
    category: "Compact",
    modelPath: "public/models/trail_pickup.glb",
    stats: { power: 4, grip: 6, cargo: 4 },
    massKg: 1450,
    wheelRadius: 0.38,
    wheelWidth: 0.22,
    suspensionRestLength: 0.36,
    suspensionNominalSag: 0.12,
    suspensionMaxTravel: 0.26,
    suspensionStiffness: 22,
    suspensionCompression: 3.1,
    suspensionRelaxation: 4.0,
    maxEngineForce: 2250, // 4 * 2250 = 9000 N (> 2.6x gravity pullback on 14 deg)
    reverseEngineForce: 1550,
    maxBrakeForce: 110,
    handbrakeForce: 210,
    maxSpeedMps: 7.5, // ~27 km/h flat off-road cap
    maxReverseSpeedMps: 3.6,
    uphillCrawlMps: 3.4, // ~12 km/h gritty uphill crawl
    slopeResistanceFactor: 1.0,
    maxSteerRad: 0.54,
    highSpeedSteerFactor: 0.56,
    throttleRampUp: 1.9,
    throttleRampDown: 4.2,
    frictionSlip: 2.35,
    sideFrictionStiffness: 1.25,
    mudGripMultiplier: 0.72,
    mudDragMultiplier: 0.74,
    cargoBedFloorY: 0.685,
    cameraDistance: 7.2,
    cameraHeight: 3.4,
    cameraLookAhead: 1.3,
    hoodCameraOffset: { x: 0.0, y: 1.28, z: 0.96 },
    interiorCameraOffset: { x: 0.28, y: 1.44, z: 0.44 },
    lowerCollider: { halfX: 0.80, halfY: 0.28, halfZ: 1.95, offsetY: 0.56, offsetZ: 0.0, massFraction: 0.84 },
    upperCollider: { halfX: 0.74, halfY: 0.32, halfZ: 0.90, offsetY: 1.22, offsetZ: 0.18, massFraction: 0.16 },
    wheels: [
      { nodeName: "wheel_fl", isFront: true, isLeft: true, isDriven: true, x: 0.815, z: 1.28 },
      { nodeName: "wheel_fr", isFront: true, isLeft: false, isDriven: true, x: -0.815, z: 1.28 },
      { nodeName: "wheel_rl", isFront: false, isLeft: true, isDriven: true, x: 0.815, z: -1.18 },
      { nodeName: "wheel_rr", isFront: false, isLeft: false, isDriven: true, x: -0.815, z: -1.18 },
    ],
  },
  mud_buggy: {
    id: "mud_buggy",
    hotkey: "2",
    label: "4x4 Mud Buggy",
    shortLabel: "Mud Buggy",
    category: "All-Terrain",
    modelPath: "public/models/mud_buggy.glb",
    stats: { power: 6, grip: 9, cargo: 3 },
    massKg: 1250,
    wheelRadius: 0.44,
    wheelWidth: 0.28,
    suspensionRestLength: 0.46,
    suspensionNominalSag: 0.16,
    suspensionMaxTravel: 0.36,
    suspensionStiffness: 18,
    suspensionCompression: 2.9,
    suspensionRelaxation: 3.8,
    maxEngineForce: 2150, // 4 * 2150 = 8600 N (> 2.8x gravity pullback on 14 deg)
    reverseEngineForce: 1500,
    maxBrakeForce: 115,
    handbrakeForce: 220,
    maxSpeedMps: 8.6, // ~31 km/h flat off-road cap
    maxReverseSpeedMps: 4.2,
    uphillCrawlMps: 3.9, // ~14 km/h nimble uphill crawl
    slopeResistanceFactor: 0.85,
    maxSteerRad: 0.58,
    highSpeedSteerFactor: 0.58,
    throttleRampUp: 2.1,
    throttleRampDown: 4.5,
    frictionSlip: 3.15,
    sideFrictionStiffness: 1.45,
    mudGripMultiplier: 0.94,
    mudDragMultiplier: 0.92,
    cargoBedFloorY: 0.72,
    cameraDistance: 6.9,
    cameraHeight: 3.3,
    cameraLookAhead: 1.2,
    hoodCameraOffset: { x: 0.0, y: 1.28, z: 0.72 },
    interiorCameraOffset: { x: 0.24, y: 1.38, z: -0.05 },
    lowerCollider: { halfX: 0.78, halfY: 0.26, halfZ: 1.72, offsetY: 0.62, offsetZ: -0.05, massFraction: 0.86 },
    upperCollider: { halfX: 0.68, halfY: 0.34, halfZ: 0.88, offsetY: 1.24, offsetZ: -0.10, massFraction: 0.14 },
    wheels: [
      { nodeName: "wheel_fl", isFront: true, isLeft: true, isDriven: true, x: 0.825, z: 1.22 },
      { nodeName: "wheel_fr", isFront: true, isLeft: false, isDriven: true, x: -0.825, z: 1.22 },
      { nodeName: "wheel_rl", isFront: false, isLeft: true, isDriven: true, x: 0.825, z: -1.08 },
      { nodeName: "wheel_rr", isFront: false, isLeft: false, isDriven: true, x: -0.825, z: -1.08 },
    ],
  },
  timber_truck: {
    id: "timber_truck",
    hotkey: "3",
    label: "Timber Cargo Truck",
    shortLabel: "Timber Truck",
    category: "Heavy Cargo",
    modelPath: "public/models/timber_truck.glb",
    stats: { power: 8, grip: 5, cargo: 9 },
    massKg: 3200,
    wheelRadius: 0.46,
    wheelWidth: 0.28,
    suspensionRestLength: 0.40,
    suspensionNominalSag: 0.12,
    suspensionMaxTravel: 0.28,
    suspensionStiffness: 16,
    suspensionCompression: 3.1,
    suspensionRelaxation: 4.0,
    maxEngineForce: 3000, // 6 * 3000 = 18000 N (> 2.3x gravity pullback on 14 deg)
    reverseEngineForce: 1950,
    maxBrakeForce: 175,
    handbrakeForce: 340,
    maxSpeedMps: 5.8, // ~21 km/h heavy crawler cap
    maxReverseSpeedMps: 3.0,
    uphillCrawlMps: 2.75, // ~10 km/h heavy unstoppable crawl
    slopeResistanceFactor: 0.75,
    maxSteerRad: 0.44,
    highSpeedSteerFactor: 0.54,
    throttleRampUp: 1.45,
    throttleRampDown: 3.4,
    frictionSlip: 2.05,
    sideFrictionStiffness: 1.15,
    mudGripMultiplier: 0.65,
    mudDragMultiplier: 0.70,
    cargoBedFloorY: 1.14,
    cameraDistance: 9.4,
    cameraHeight: 4.2,
    cameraLookAhead: 1.8,
    hoodCameraOffset: { x: 0.0, y: 1.82, z: 1.82 },
    interiorCameraOffset: { x: 0.34, y: 2.02, z: 1.32 },
    lowerCollider: { halfX: 0.98, halfY: 0.36, halfZ: 2.95, offsetY: 0.72, offsetZ: -0.45, massFraction: 0.92 },
    upperCollider: { halfX: 0.92, halfY: 0.56, halfZ: 0.95, offsetY: 1.66, offsetZ: 1.65, massFraction: 0.08 },
    wheels: [
      { nodeName: "wheel_fl", isFront: true, isLeft: true, isDriven: true, x: 0.92, z: 2.28 },
      { nodeName: "wheel_fr", isFront: true, isLeft: false, isDriven: true, x: -0.92, z: 2.28 },
      { nodeName: "wheel_rl", isFront: false, isLeft: true, isDriven: true, x: 0.92, z: -1.06 },
      { nodeName: "wheel_rr", isFront: false, isLeft: false, isDriven: true, x: -0.92, z: -1.06 },
      { nodeName: "wheel_rl2", isFront: false, isLeft: true, isDriven: true, x: 0.92, z: -2.18 },
      { nodeName: "wheel_rr2", isFront: false, isLeft: false, isDriven: true, x: -0.92, z: -2.18 },
    ],
  },
};
