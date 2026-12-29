import type { ContractId } from "../core/EventBus.ts";
import type { LiveBargeRig } from "../viewer/BargeMeshBuilder.ts";

export const BARGE_MOORED_POS = { x: -16.0, y: 1.25, z: 16.0, rotY: 2.8501 };
export const RAMP_REST_RAD = 0.22; // Rests naturally toward the River Station pier.

export interface BargeAmbientPose {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rampAngleRad: number;
}

// Lightweight ambient moored River Station export barge (bobbing + gentle roll + celebratory unload horn).
export class BargeFerrySim {
  private time = 0;
  private hornBobTimer = 0;
  hornCount = 0;
  pose: BargeAmbientPose = {
    x: BARGE_MOORED_POS.x,
    y: BARGE_MOORED_POS.y,
    z: BARGE_MOORED_POS.z,
    rotX: 0,
    rotY: BARGE_MOORED_POS.rotY,
    rotZ: 0,
    rampAngleRad: RAMP_REST_RAD,
  };

  step(dt: number): BargeAmbientPose {
    this.time += dt;
    this.hornBobTimer = Math.max(0, this.hornBobTimer - dt);
    const cheer = this.hornBobTimer > 0 ? Math.sin(this.hornBobTimer * 14) * 0.035 : 0;
    this.pose = {
      x: BARGE_MOORED_POS.x,
      y: BARGE_MOORED_POS.y + Math.sin(this.time * 1.4) * 0.055 + cheer,
      z: BARGE_MOORED_POS.z,
      rotX: Math.sin(this.time * 1.05) * 0.014,
      rotY: BARGE_MOORED_POS.rotY,
      rotZ: Math.sin(this.time * 0.9) * 0.025,
      rampAngleRad: RAMP_REST_RAD + Math.sin(this.time * 1.4) * 0.018,
    };
    return this.pose;
  }

  triggerUnloadHorn(outpostId: ContractId): boolean {
    if (outpostId !== "river_station") return false;
    this.hornCount += 1;
    this.hornBobTimer = 0.85;
    return true;
  }
}

export class BargeFerry {
  readonly sim = new BargeFerrySim();
  private readonly rig: LiveBargeRig | null;
  private readonly onHorn?: () => void;

  constructor(rig: LiveBargeRig | null, onHorn?: () => void) {
    this.rig = rig;
    this.onHorn = onHorn;
    this.syncRig();
  }

  notifyUnloadAt(outpostId: ContractId): boolean {
    if (!this.sim.triggerUnloadHorn(outpostId)) return false;
    this.onHorn?.();
    return true;
  }

  update(dt: number): BargeAmbientPose {
    const pose = this.sim.step(dt);
    this.syncRig();
    return pose;
  }

  private syncRig(): void {
    if (!this.rig) return;
    const p = this.sim.pose;
    this.rig.group.position.set(p.x, p.y, p.z);
    this.rig.group.rotation.set(p.rotX, p.rotY, p.rotZ);
    if (this.rig.rampPivot) this.rig.rampPivot.rotation.x = -p.rampAngleRad;
  }
}
