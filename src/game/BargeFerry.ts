import * as THREE from "three";
import type { LiveBargeRig } from "../viewer/BargeMeshBuilder.ts";

export type BargeState = "DOCKED" | "LOADING" | "CROSSING" | "UNLOADING";
export type BargeSide = "east" | "west";

export interface BargeEndpoint {
  berthX: number;
  berthZ: number;
  yaw: number;
  landX: number;
  landY: number;
  landZ: number;
  landYaw: number;
}

export const BARGE_WATER_Y = 1.25;
export const BARGE_PROMPT_RADIUS = 16;
export const RAMP_STOWED_RAD = 1.01; // ~58 deg upright per asset_conventions.md
export const RAMP_LOWERED_RAD = 0.08;

// East berth beside River Station pad (-8, 4, 18); west berth along clear river channel to (-44, 4.08, -10).
export const BARGE_ENDPOINTS: Record<BargeSide, BargeEndpoint> = {
  east: { berthX: -16.0, berthZ: 16.0, yaw: 2.8501, landX: -6.5, landY: 4.0, landZ: 18.0, landYaw: -Math.PI * 0.65 },
  west: { berthX: -27.5, berthZ: -0.5, yaw: 2.68, landX: -44.0, landY: 4.08, landZ: -10.0, landYaw: -Math.PI * 0.68 },
};

const LOADING_SEC = 1.0;
const CROSSING_SEC = 4.6;
const UNLOADING_SEC = 1.0;

export interface BargePose {
  x: number;
  y: number;
  z: number;
  rotY: number;
  rampAngleRad: number;
  ridingVehiclePos: { x: number; y: number; z: number; yaw: number } | null;
}

// Pure state machine (DOCKED -> LOADING -> CROSSING -> UNLOADING -> DOCKED), testable in Node.
export class BargeFerrySim {
  state: BargeState = "DOCKED";
  side: BargeSide = "east";
  targetSide: BargeSide = "west";
  stateTimer = 0;
  rampAngleRad = RAMP_STOWED_RAD;
  private bobTime = 0;
  x = BARGE_ENDPOINTS.east.berthX;
  y = BARGE_WATER_Y;
  z = BARGE_ENDPOINTS.east.berthZ;
  rotY = BARGE_ENDPOINTS.east.yaw;

  canBoard(px: number, pz: number): boolean {
    if (this.state !== "DOCKED") return false;
    const ep = BARGE_ENDPOINTS[this.side];
    const dBerth = Math.hypot(px - ep.berthX, pz - ep.berthZ);
    const dLand = Math.hypot(px - ep.landX, pz - ep.landZ);
    return Math.min(dBerth, dLand) <= BARGE_PROMPT_RADIUS;
  }

  board(): boolean {
    if (this.state !== "DOCKED") return false;
    this.targetSide = this.side === "east" ? "west" : "east";
    this.state = "LOADING";
    this.stateTimer = 0;
    return true;
  }

  step(dt: number, playerNearDock: boolean): { pose: BargePose; arrivedLand: BargeEndpoint | null } {
    this.bobTime += dt;
    const bobY = BARGE_WATER_Y + Math.sin(this.bobTime * 1.45) * 0.055;
    let arrivedLand: BargeEndpoint | null = null;
    let riding = false;

    if (this.state === "DOCKED") {
      const ep = BARGE_ENDPOINTS[this.side];
      this.x = ep.berthX;
      this.z = ep.berthZ;
      this.rotY = ep.yaw;
      const targetRamp = playerNearDock ? RAMP_LOWERED_RAD : RAMP_STOWED_RAD;
      this.rampAngleRad += (targetRamp - this.rampAngleRad) * Math.min(1, dt * 4.5);
    } else if (this.state === "LOADING") {
      this.stateTimer += dt;
      const k = Math.min(1, this.stateTimer / LOADING_SEC);
      this.rampAngleRad = RAMP_LOWERED_RAD + (RAMP_STOWED_RAD - RAMP_LOWERED_RAD) * k;
      riding = true;
      if (this.stateTimer >= LOADING_SEC) {
        this.state = "CROSSING";
        this.stateTimer = 0;
      }
    } else if (this.state === "CROSSING") {
      this.stateTimer += dt;
      const u = Math.min(1, this.stateTimer / CROSSING_SEC);
      const s = u * u * (3 - 2 * u);
      const a = BARGE_ENDPOINTS[this.side];
      const b = BARGE_ENDPOINTS[this.targetSide];
      // Gentle curve along open river channel (-23.8, 7.8) keeping clear of both bridges.
      const cx = -23.8;
      const cz = 7.8;
      const inv = 1 - s;
      this.x = inv * inv * a.berthX + 2 * inv * s * cx + s * s * b.berthX;
      this.z = inv * inv * a.berthZ + 2 * inv * s * cz + s * s * b.berthZ;
      this.rotY = a.yaw + (b.yaw - a.yaw) * s;
      this.rampAngleRad = RAMP_STOWED_RAD;
      riding = true;
      if (this.stateTimer >= CROSSING_SEC) {
        this.side = this.targetSide;
        this.state = "UNLOADING";
        this.stateTimer = 0;
      }
    } else if (this.state === "UNLOADING") {
      this.stateTimer += dt;
      const k = Math.min(1, this.stateTimer / UNLOADING_SEC);
      this.rampAngleRad = RAMP_STOWED_RAD + (RAMP_LOWERED_RAD - RAMP_STOWED_RAD) * k;
      riding = true;
      if (this.stateTimer >= UNLOADING_SEC) {
        this.state = "DOCKED";
        this.stateTimer = 0;
        arrivedLand = BARGE_ENDPOINTS[this.side];
      }
    }

    this.y = bobY;
    return {
      pose: {
        x: this.x,
        y: this.y,
        z: this.z,
        rotY: this.rotY,
        rampAngleRad: this.rampAngleRad,
        ridingVehiclePos: riding ? { x: this.x, y: this.y + 0.92, z: this.z, yaw: this.rotY + Math.PI * 0.5 } : null,
      },
      arrivedLand,
    };
  }
}

export class BargeFerry {
  readonly sim = new BargeFerrySim();
  private readonly rig: LiveBargeRig | null;

  constructor(rig: LiveBargeRig | null) {
    this.rig = rig;
    this.syncRig();
  }

  getPrompt(px: number, pz: number): string | null {
    if (!this.sim.canBoard(px, pz)) return null;
    const dest = this.sim.side === "east" ? "West Bank" : "River Station";
    return `Press F — Ride River Barge to ${dest}`;
  }

  board(px: number, pz: number): boolean {
    if (!this.sim.canBoard(px, pz)) return false;
    return this.sim.board();
  }

  isRiding(): boolean {
    return this.sim.state !== "DOCKED";
  }

  update(dt: number, px: number, pz: number): { pose: BargePose; arrivedLand: BargeEndpoint | null } {
    const res = this.sim.step(dt, this.sim.canBoard(px, pz));
    this.syncRig();
    return res;
  }

  private syncRig(): void {
    if (!this.rig) return;
    this.rig.group.position.set(this.sim.x, this.sim.y, this.sim.z);
    this.rig.group.rotation.y = this.sim.rotY;
    if (this.rig.rampPivot) this.rig.rampPivot.rotation.x = -this.sim.rampAngleRad;
  }
}
