import * as THREE from "three";

export const MAX_DUST_PARTICLES = 90;

export type SurfaceParticleKind = "dirt" | "mud" | "spray";

const COLOR_HEX: Record<SurfaceParticleKind, readonly [number, number, number]> = {
  dirt: [0.784, 0.643, 0.467], // #c8a477 sandy dust
  mud: [0.29, 0.188, 0.11], // #4a301c dark mud droplets
  spray: [0.933, 0.976, 0.988], // #eef9fc waterfall spray
};

/**
 * Returns relative signed angle in radians between vehicle forward vector and target offset:
 * 0 = straight ahead, +PI/2 = right, -PI/2 = left, ±PI = behind.
 */
export function computeCompassHeading(fwdX: number, fwdZ: number, dx: number, dz: number): number {
  const fwdLen = Math.hypot(fwdX, fwdZ);
  const tgtLen = Math.hypot(dx, dz);
  if (fwdLen < 1e-5 || tgtLen < 1e-5) return 0;
  const fx = fwdX / fwdLen;
  const fz = fwdZ / fwdLen;
  const dotFwd = fx * dx + fz * dz;
  // In Y-up coords, forward x up = (-fz, 0, fx) points to driver's right.
  const dotRight = -fz * dx + fx * dz;
  return Math.atan2(dotRight, dotFwd);
}

/** Fixed-capacity, allocation-free pooled particle simulation (directly testable in Node). */
export class ParticlePoolSim {
  readonly capacity: number;
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  private readonly velocities: Float32Array;
  private readonly ages: Float32Array;
  private readonly lifetimes: Float32Array;
  private cursor = 0;
  activeCount = 0;

  constructor(capacity = MAX_DUST_PARTICLES) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.velocities = new Float32Array(capacity * 3);
    this.ages = new Float32Array(capacity);
    this.lifetimes = new Float32Array(capacity);
    this.reset();
  }

  reset(): void {
    this.cursor = 0;
    this.activeCount = 0;
    this.lifetimes.fill(0);
    this.ages.fill(0);
    this.positions.fill(-9999);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, kind: SurfaceParticleKind): void {
    const i = this.cursor;
    const i3 = i * 3;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.velocities[i3] = vx;
    this.velocities[i3 + 1] = vy;
    this.velocities[i3 + 2] = vz;
    this.ages[i] = 0;
    this.lifetimes[i] = life;
    const rgb = COLOR_HEX[kind];
    this.colors[i3] = rgb[0];
    this.colors[i3 + 1] = rgb[1];
    this.colors[i3 + 2] = rgb[2];
  }

  step(dt: number): void {
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      const life = this.lifetimes[i];
      if (life <= 0) continue;
      const age = this.ages[i] + dt;
      if (age >= life) {
        this.lifetimes[i] = 0;
        this.positions[i * 3 + 1] = -9999;
        continue;
      }
      this.ages[i] = age;
      const i3 = i * 3;
      this.positions[i3] += this.velocities[i3] * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += this.velocities[i3 + 2] * dt;
      this.velocities[i3 + 1] -= 2.2 * dt;
      this.velocities[i3] *= 0.96;
      this.velocities[i3 + 2] *= 0.96;
      alive++;
    }
    this.activeCount = alive;
  }
}

function createSoftPuffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,0.92)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Single-draw-call pooled wheel dust, mud splash, and waterfall spray system. */
export class DriveJuice {
  readonly pool = new ParticlePoolSim(MAX_DUST_PARTICLES);
  readonly points: THREE.Points;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly tex: THREE.CanvasTexture;
  private readonly mat: THREE.PointsMaterial;
  private readonly geo: THREE.BufferGeometry;
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private spawnAccum = 0;
  private wheelToggle = 0;

  constructor(scene: THREE.Scene) {
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pool.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.pool.colors, 3);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("position", this.posAttr);
    this.geo.setAttribute("color", this.colAttr);
    this.tex = createSoftPuffTexture();
    this.mat = new THREE.PointsMaterial({
      size: 1.05,
      map: this.tex,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.name = "drive_juice_particles";
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  update(
    dt: number,
    vehPos: THREE.Vector3,
    vehQuat: THREE.Quaternion,
    speedKmh: number,
    groundedWheels: number,
    inMud: boolean,
    inWaterfallSpray: boolean,
    halfTrack: number,
    rearOffset: number,
  ): void {
    if (speedKmh > 3 && groundedWheels > 0) {
      const rate = inMud ? 32 : Math.min(28, 9 + speedKmh * 0.75);
      this.spawnAccum += dt * rate;
      if (this.spawnAccum >= 1) {
        this._fwd.set(0, 0, 1).applyQuaternion(vehQuat);
        this._right.set(-this._fwd.z, 0, this._fwd.x).normalize();
        const kind: SurfaceParticleKind = inMud ? "mud" : inWaterfallSpray ? "spray" : "dirt";
        while (this.spawnAccum >= 1) {
          this.spawnAccum -= 1;
          const side = this.wheelToggle++ % 2 === 0 ? -1 : 1;
          const px = vehPos.x - this._fwd.x * rearOffset + this._right.x * side * halfTrack + (Math.random() - 0.5) * 0.16;
          const pz = vehPos.z - this._fwd.z * rearOffset + this._right.z * side * halfTrack + (Math.random() - 0.5) * 0.16;
          const py = vehPos.y + 0.12;
          const kick = inMud ? 1.85 : 1.05;
          this.pool.spawn(
            px,
            py,
            pz,
            -this._fwd.x * (0.8 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.7,
            (0.9 + Math.random() * 1.1) * kick,
            -this._fwd.z * (0.8 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.7,
            inMud ? 0.55 : 0.72,
            kind,
          );
        }
      }
    } else {
      this.spawnAccum = 0;
    }

    this.pool.step(dt);
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  spawnBurst(x: number, y: number, z: number, count = 6, kind: SurfaceParticleKind = "dirt"): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 0.8 + Math.random() * 0.9;
      this.pool.spawn(x, y, z, Math.cos(ang) * spd, 0.85 + Math.random() * 0.7, Math.sin(ang) * spd, 0.5, kind);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  clear(): void {
    this.pool.reset();
    this.posAttr.needsUpdate = true;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}
