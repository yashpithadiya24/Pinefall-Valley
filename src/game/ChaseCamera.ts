import * as THREE from "three";
import { VEHICLE_WORLD_SCALE, type VehicleConfig } from "./VehicleConfigs.ts";

export type CameraMode = "CHASE" | "HOOD" | "INTERIOR" | "CLIFF-EDGE";
export const CAMERA_MODE_ORDER: readonly CameraMode[] = ["CHASE", "HOOD", "INTERIOR", "CLIFF-EDGE"];

export interface ChaseCameraTarget {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speedMps: number;
  boosting?: boolean;
}

const BASE_FOV = 48;
const MAX_FOV_BOOST = 9;
const MIN_TERRAIN_CLEARANCE = 1.15;
const SHAKE_DURATION_SEC = 0.25;
const ORBIT_RECENTER_DELAY_SEC = 2.2;

export class ChaseCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly groundSampler: (x: number, z: number) => number;
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _localOff = new THREE.Vector3();
  private readonly _lookLocal = new THREE.Vector3();
  private readonly _desiredPos = new THREE.Vector3();
  private readonly _desiredLook = new THREE.Vector3();
  private readonly _smoothLook = new THREE.Vector3();
  private readonly _camVel = new THREE.Vector3();
  private readonly _euler = new THREE.Euler(0, 0, 0, "YXZ");
  private smoothedYaw = Math.PI;
  private mode: CameraMode = "CHASE";
  private showroomMode = false;
  private showroomDrift = 0.58;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private orbitIdleSec = 99;
  private isDragging = false;
  private shakeIntensity = 0;
  private shakeTimer = 0;
  private shakePhase = 0;
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera, groundSampler: (x: number, z: number) => number) {
    this.camera = camera;
    this.groundSampler = groundSampler;
  }

  getMode(): CameraMode { return this.mode; }
  getOrbitPitch(): number { return this.orbitPitch; }
  getOrbitYaw(): number { return this.orbitYaw; }
  isShowroom(): boolean { return this.showroomMode; }

  setMode(mode: CameraMode): void {
    this.mode = mode;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    const near = mode === "CHASE" ? 0.4 : 0.12;
    if (Math.abs(this.camera.near - near) > 0.01) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
  }

  cycleCameraMode(): CameraMode {
    const idx = CAMERA_MODE_ORDER.indexOf(this.mode);
    const next = CAMERA_MODE_ORDER[(idx + 1) % CAMERA_MODE_ORDER.length];
    this.setMode(next);
    return next;
  }

  setShowroomMode(active: boolean): void {
    if (this.showroomMode === active) return;
    this.showroomMode = active;
    if (active) {
      this.showroomDrift = 0.58;
      this.orbitYaw = 0;
      this.orbitPitch = 0.08;
      this.camera.near = 0.35;
    } else {
      this.orbitYaw = 0;
      this.orbitPitch = 0;
      this.camera.near = this.mode === "CHASE" ? 0.4 : 0.12;
    }
    this.camera.updateProjectionMatrix();
  }

  onOrbitDrag(dx: number, dy: number): void {
    this.isDragging = true;
    this.orbitIdleSec = 0;
    const sens = this.mode === "CHASE" || this.showroomMode ? 0.0065 : 0.0048;
    this.orbitYaw -= dx * sens;
    this.orbitPitch += dy * sens;
    if (this.mode !== "CHASE" && !this.showroomMode) {
      this.orbitYaw = THREE.MathUtils.clamp(this.orbitYaw, -1.15, 1.15);
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch, -0.38, 0.38);
    } else {
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch, -0.22, 0.88);
    }
  }

  onOrbitEnd(): void {
    this.isDragging = false;
    this.orbitIdleSec = 0;
  }

  addShake(amount: number): void {
    const next = Math.min(0.45, Math.max(0, amount));
    if (next >= this.shakeIntensity * (this.shakeTimer / SHAKE_DURATION_SEC)) this.shakeIntensity = next;
    this.shakeTimer = SHAKE_DURATION_SEC;
  }

  snap(target: ChaseCameraTarget, cfg: VehicleConfig): void {
    this._fwd.set(0, 0, 1).applyQuaternion(target.quaternion);
    this.smoothedYaw = Math.atan2(this._fwd.x, this._fwd.z);
    this.computeGoal(target, cfg);
    this.camera.position.copy(this._desiredPos);
    this._smoothLook.copy(this._desiredLook);
    this._camVel.set(0, 0, 0);
    this.camera.lookAt(this._smoothLook);
    this.camera.fov = this.mode === "INTERIOR" ? 58 : BASE_FOV;
    this.camera.updateProjectionMatrix();
    this.initialized = true;
  }

  update(dt: number, target: ChaseCameraTarget, cfg: VehicleConfig): void {
    if (!this.initialized) { this.snap(target, cfg); return; }

    this._fwd.set(0, 0, 1).applyQuaternion(target.quaternion);
    const rawYaw = Math.atan2(this._fwd.x, this._fwd.z);
    let diff = rawYaw - this.smoothedYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const yawAlpha = 1 - Math.exp(-dt * (target.speedMps < -1.0 ? 2.2 : 5.2));
    this.smoothedYaw += diff * yawAlpha;

    if (this.showroomMode) {
      if (!this.isDragging) this.showroomDrift += dt * 0.16;
    } else if (!this.isDragging && Math.abs(target.speedMps) > 0.56) {
      this.orbitIdleSec += dt;
      if (this.orbitIdleSec >= ORBIT_RECENTER_DELAY_SEC) {
        const k = 1 - Math.exp(-dt * 3.8);
        this.orbitYaw *= 1 - k;
        this.orbitPitch *= 1 - k;
      }
    }

    this.computeGoal(target, cfg);
    if (!this.showroomMode && this.mode !== "CHASE") {
      this.camera.position.copy(this._desiredPos);
      this._camVel.set(0, 0, 0);
    } else {
      // Critically-damped spring follow for smooth lag & recovery over jumps and sharp turns
      const omega = this.showroomMode ? 5.6 : 7.8;
      const damp = Math.exp(-omega * dt);
      const dx = this.camera.position.x - this._desiredPos.x;
      const dy = this.camera.position.y - this._desiredPos.y;
      const dz = this.camera.position.z - this._desiredPos.z;
      const tx = (this._camVel.x + omega * dx) * dt;
      const ty = (this._camVel.y + omega * dy) * dt;
      const tz = (this._camVel.z + omega * dz) * dt;
      this._camVel.set((this._camVel.x - omega * tx) * damp, (this._camVel.y - omega * ty) * damp, (this._camVel.z - omega * tz) * damp);
      this.camera.position.set(this._desiredPos.x + (dx + tx) * damp, this._desiredPos.y + (dy + ty) * damp, this._desiredPos.z + (dz + tz) * damp);
    }
    if (this.mode === "CHASE" || this.showroomMode) {
      const minPosY = this.groundSampler(this.camera.position.x, this.camera.position.z) + MIN_TERRAIN_CLEARANCE;
      if (this.camera.position.y < minPosY) this.camera.position.y = minPosY;
    }
    const lookRate = !this.showroomMode && this.mode !== "CHASE" ? 1 : 1 - Math.exp(-dt * 9.5);
    this._smoothLook.lerp(this._desiredLook, lookRate);
    this.camera.lookAt(this._smoothLook);

    if (this.shakeTimer > 0 && !this.showroomMode) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.shakePhase += dt * 42;
      const ratio = this.shakeTimer / SHAKE_DURATION_SEC;
      const amp = this.shakeIntensity * ratio * ratio * (this.mode === "CHASE" ? 1.0 : 0.35);
      this._right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      this.camera.position.addScaledVector(this._right, Math.sin(this.shakePhase * 1.3) * amp);
      this.camera.position.y += Math.cos(this.shakePhase * 1.9) * amp * 0.72;
      this.camera.lookAt(this._smoothLook);
    }

    const speedFrac = Math.min(1, Math.abs(target.speedMps) / cfg.maxSpeedMps);
    const baseFov = this.showroomMode ? 42 : this.mode === "INTERIOR" ? 58 : this.mode === "HOOD" ? 54 : BASE_FOV;
    const targetFov = baseFov + (this.showroomMode ? 0 : speedFrac * speedFrac * MAX_FOV_BOOST + (target.boosting ? 6 : 0));
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 4.5));
      this.camera.updateProjectionMatrix();
    }
  }

  private computeGoal(target: ChaseCameraTarget, cfg: VehicleConfig): void {
    const sc = VEHICLE_WORLD_SCALE;
    const revAssist = !this.showroomMode && this.mode === "CHASE" && target.speedMps < -0.85;
    if (!this.showroomMode && (this.mode === "CLIFF-EDGE" || revAssist)) {
      const side = revAssist ? 0.95 : -1.55; // right-side outer tire view on CLIFF-EDGE, shoulder peek on reverse
      const back = revAssist ? -4.8 : -2.6;
      const lift = revAssist ? 2.85 : 2.35;
      this._localOff.set(side * sc, lift * sc, back * sc).applyQuaternion(target.quaternion);
      this._desiredPos.copy(target.position).add(this._localOff);
      this._lookLocal.set((revAssist ? -0.2 : -0.85) * sc, 0.25, (revAssist ? 1.8 : 4.2) * sc).applyQuaternion(target.quaternion);
      this._desiredLook.copy(target.position).add(this._lookLocal);
      return;
    }
    if (!this.showroomMode && (this.mode === "HOOD" || this.mode === "INTERIOR")) {
      const off = this.mode === "HOOD" ? cfg.hoodCameraOffset : cfg.interiorCameraOffset;
      this._localOff.set(off.x * sc, off.y * sc, off.z * sc).applyQuaternion(target.quaternion);
      this._desiredPos.copy(target.position).add(this._localOff);
      this._euler.set(-this.orbitPitch, this.orbitYaw, 0, "YXZ");
      this._lookLocal.set(0, 0, 14).applyEuler(this._euler).applyQuaternion(target.quaternion);
      this._desiredLook.copy(this._desiredPos).add(this._lookLocal);
      return;
    }

    const yaw = this.showroomMode ? this.smoothedYaw + this.showroomDrift + this.orbitYaw : this.smoothedYaw + this.orbitYaw;
    const dist = this.showroomMode
      ? Math.max(4.6, cfg.cameraDistance * 0.68)
      : cfg.cameraDistance + Math.min(1.8, Math.abs(target.speedMps) * 0.1);
    const pitchLift = Math.sin(this.orbitPitch) * dist * 0.68;
    const horizDist = Math.max(2.6, Math.cos(this.orbitPitch) * dist);
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    const cx = this.showroomMode ? target.position.x + dirX * horizDist : target.position.x - dirX * horizDist;
    const cz = this.showroomMode ? target.position.z + dirZ * horizDist : target.position.z - dirZ * horizDist;
    const groundAtCam = this.groundSampler(cx, cz);
    const baseH = this.showroomMode ? 1.55 : cfg.cameraHeight;
    const cy = Math.max(target.position.y + baseH + pitchLift, groundAtCam + MIN_TERRAIN_CLEARANCE);
    this._desiredPos.set(cx, cy, cz);
    this._desiredLook.set(
      this.showroomMode ? target.position.x : target.position.x + Math.sin(this.smoothedYaw) * cfg.cameraLookAhead,
      target.position.y + (this.showroomMode ? 0.85 : 1.25),
      this.showroomMode ? target.position.z : target.position.z + Math.cos(this.smoothedYaw) * cfg.cameraLookAhead,
    );
  }
}
