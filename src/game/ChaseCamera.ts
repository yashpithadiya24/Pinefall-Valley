import * as THREE from "three";
import type { VehicleConfig } from "./VehicleConfigs.ts";

export interface ChaseCameraTarget {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speedMps: number;
}

const BASE_FOV = 48;
const MAX_FOV_BOOST = 9;
const MIN_TERRAIN_CLEARANCE = 1.45;
const SHAKE_DURATION_SEC = 0.25;

export class ChaseCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly groundSampler: (x: number, z: number) => number;
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _desiredPos = new THREE.Vector3();
  private readonly _desiredLook = new THREE.Vector3();
  private readonly _smoothLook = new THREE.Vector3();
  private smoothedYaw = Math.PI;
  private shakeIntensity = 0;
  private shakeTimer = 0;
  private shakePhase = 0;
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera, groundSampler: (x: number, z: number) => number) {
    this.camera = camera;
    this.groundSampler = groundSampler;
  }

  addShake(amount: number): void {
    const next = Math.min(0.45, Math.max(0, amount));
    if (next >= this.shakeIntensity * (this.shakeTimer / SHAKE_DURATION_SEC)) {
      this.shakeIntensity = next;
    }
    this.shakeTimer = SHAKE_DURATION_SEC;
  }

  snap(target: ChaseCameraTarget, cfg: VehicleConfig): void {
    this._fwd.set(0, 0, 1).applyQuaternion(target.quaternion);
    this.smoothedYaw = Math.atan2(this._fwd.x, this._fwd.z);
    this.computeGoal(target, cfg);
    this.camera.position.copy(this._desiredPos);
    this._smoothLook.copy(this._desiredLook);
    this.camera.lookAt(this._smoothLook);
    this.camera.fov = BASE_FOV;
    this.camera.updateProjectionMatrix();
    this.initialized = true;
  }

  update(dt: number, target: ChaseCameraTarget, cfg: VehicleConfig): void {
    if (!this.initialized) {
      this.snap(target, cfg);
      return;
    }

    this._fwd.set(0, 0, 1).applyQuaternion(target.quaternion);
    const rawYaw = Math.atan2(this._fwd.x, this._fwd.z);
    let diff = rawYaw - this.smoothedYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    const yawAlpha = 1 - Math.exp(-dt * (target.speedMps < -1.0 ? 2.2 : 5.2));
    this.smoothedYaw += diff * yawAlpha;

    this.computeGoal(target, cfg);

    const posAlpha = 1 - Math.exp(-dt * 6.5);
    this.camera.position.lerp(this._desiredPos, posAlpha);
    const minPosY = this.groundSampler(this.camera.position.x, this.camera.position.z) + MIN_TERRAIN_CLEARANCE;
    if (this.camera.position.y < minPosY) {
      this.camera.position.y = minPosY;
    }

    const lookAlpha = 1 - Math.exp(-dt * 9.0);
    this._smoothLook.lerp(this._desiredLook, lookAlpha);
    this.camera.lookAt(this._smoothLook);

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.shakePhase += dt * 42;
      const ratio = this.shakeTimer / SHAKE_DURATION_SEC;
      const amp = this.shakeIntensity * ratio * ratio;
      this._right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      this.camera.position.addScaledVector(this._right, Math.sin(this.shakePhase * 1.3) * amp);
      this.camera.position.y += Math.cos(this.shakePhase * 1.9) * amp * 0.72;
      this.camera.lookAt(this._smoothLook);
    }

    const speedFrac = Math.min(1, Math.abs(target.speedMps) / cfg.maxSpeedMps);
    const targetFov = BASE_FOV + speedFrac * speedFrac * MAX_FOV_BOOST;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 4.5));
      this.camera.updateProjectionMatrix();
    }
  }

  private computeGoal(target: ChaseCameraTarget, cfg: VehicleConfig): void {
    const dirX = Math.sin(this.smoothedYaw);
    const dirZ = Math.cos(this.smoothedYaw);
    const speedExtraDist = Math.min(1.8, Math.abs(target.speedMps) * 0.1);
    const dist = cfg.cameraDistance + speedExtraDist;

    const cx = target.position.x - dirX * dist;
    const cz = target.position.z - dirZ * dist;
    const groundAtCam = this.groundSampler(cx, cz);
    const cy = Math.max(target.position.y + cfg.cameraHeight, groundAtCam + MIN_TERRAIN_CLEARANCE);

    this._desiredPos.set(cx, cy, cz);
    this._desiredLook.set(
      target.position.x + dirX * cfg.cameraLookAhead,
      target.position.y + 1.25,
      target.position.z + dirZ * cfg.cameraLookAhead,
    );
  }
}
