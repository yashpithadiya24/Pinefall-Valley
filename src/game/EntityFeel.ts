import * as THREE from "three";

export const COYOTE_TIME_SEC = 0.15;
export const HIT_STOP_DURATION_SEC = 0.045;
export const HIT_STOP_TIME_SCALE = 0.08;

/** 0.15 s grace window after leaving a ramp lip or cliff edge so Boost / Winch still catches cleanly. */
export class CoyoteTimeTracker {
  private remaining = 0;

  update(dt: number, grounded: boolean): void {
    if (grounded) this.remaining = COYOTE_TIME_SEC;
    else this.remaining = Math.max(0, this.remaining - Math.max(0, dt));
  }

  canTriggerAction(): boolean { return this.remaining > 0; }
  getRemainingSec(): number { return this.remaining; }
  reset(): void { this.remaining = 0; }
}

/** Crisp ~45 ms micro-hit-stop time-scale pulse (physics + visuals only; never freezes audio!). */
export class HitStopTimer {
  private remaining = 0;

  trigger(durationSec = HIT_STOP_DURATION_SEC): void {
    this.remaining = Math.max(this.remaining, durationSec);
  }

  /** Advances real timer and returns effective scaled dt multiplier (0.08 during pulse, 1.0 normally). */
  step(realDt: number): number {
    if (this.remaining <= 0) return 1.0;
    this.remaining = Math.max(0, this.remaining - Math.max(0, realDt));
    return this.remaining > 0 ? HIT_STOP_TIME_SCALE : 1.0;
  }

  isActive(): boolean { return this.remaining > 0; }
  reset(): void { this.remaining = 0; }
}

/** Elastic spring squash-and-stretch deformation for cargo drops, jump landings & badges. */
export class SquashStretchSpring {
  value = 1.0;
  private vel = 0;

  impulse(delta: number): void { this.vel += delta; }

  step(dt: number, stiffness = 120, damping = 12): { scaleY: number; scaleXZ: number } {
    const accel = (1.0 - this.value) * stiffness - this.vel * damping;
    this.vel += accel * dt;
    this.value += this.vel * dt;
    const scaleY = Math.max(0.76, Math.min(1.26, this.value));
    const scaleXZ = 1 / Math.sqrt(scaleY);
    return { scaleY, scaleXZ };
  }

  reset(): void { this.value = 1.0; this.vel = 0; }
}

/** Lightweight spring-damped whip antenna mounted on the active vehicle for secondary motion. */
export class SecondaryAntennaRig {
  readonly group = new THREE.Group();
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly tipMat: THREE.MeshStandardMaterial;
  private angleX = 0;
  private angleZ = 0;
  private velX = 0;
  private velZ = 0;
  private prevSpeed = 0;

  constructor() {
    this.group.name = "secondary_whip_antenna";
    this.mat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.4, metalness: 0.78 });
    this.tipMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xf43f5e, emissiveIntensity: 0.85, roughness: 0.25 });
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 1.05, 5), this.mat);
    stalk.position.y = 0.525;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), this.tipMat);
    tip.position.y = 1.07;
    this.group.add(stalk, tip);
    this.group.position.set(0.62, 1.05, -0.35);
  }

  attachTo(root: THREE.Group | null): void {
    this.group.removeFromParent();
    if (root) root.add(this.group);
    this.angleX = this.angleZ = this.velX = this.velZ = 0;
  }

  update(dt: number, speedMps: number, steerAngle: number): void {
    const accel = (speedMps - this.prevSpeed) / Math.max(0.008, dt);
    this.prevSpeed = speedMps;
    const targetX = THREE.MathUtils.clamp(-speedMps * 0.032 - accel * 0.022, -0.55, 0.42);
    const targetZ = THREE.MathUtils.clamp(-steerAngle * speedMps * 0.08, -0.45, 0.45);
    this.velX += ((targetX - this.angleX) * 65 - this.velX * 6.5) * dt;
    this.velZ += ((targetZ - this.angleZ) * 65 - this.velZ * 6.5) * dt;
    this.angleX += this.velX * dt;
    this.angleZ += this.velZ * dt;
    this.group.rotation.set(this.angleX, 0, this.angleZ);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mat.dispose();
    this.tipMat.dispose();
  }
}
