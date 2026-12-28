import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { VehicleConfig } from "../game/VehicleConfigs.ts";
import type { PhysicsWorld } from "./PhysicsWorld.ts";
import { attachWheelRig, syncWheelRigs, type WheelRigItem } from "./WheelRig.ts";

export interface DriveInput {
  throttle: number; // -1 (reverse) to +1 (forward)
  steer: number; // -1 (right) to +1 (left)
  handbrake: boolean;
}

export interface VehicleTelemetry {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speedMps: number;
  speedKmh: number;
  steerAngle: number;
  throttleSmoothed: number;
  groundedWheels: number;
  isFlipped: boolean;
  isSubmerged: boolean;
  inMud: boolean;
}

function moveTowards(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export class VehicleController {
  readonly config: VehicleConfig;
  readonly physics: PhysicsWorld;
  readonly chassis: RAPIER.RigidBody;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
  readonly modelRoot: THREE.Group | null;
  private readonly ownColliders = new Set<number>();
  private readonly wheelRigs: WheelRigItem[] = [];
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _up = new THREE.Vector3();
  private readonly _fwd = new THREE.Vector3();
  private readonly _euler = new THREE.Euler();
  private throttleSmoothed = 0;
  private steerSmoothed = 0;
  private lastGrounded = 0;
  private flippedTimer = 0;
  private disposed = false;

  constructor(
    physics: PhysicsWorld,
    config: VehicleConfig,
    spawnPos: { x: number; y: number; z: number },
    spawnYaw: number,
    modelRoot: THREE.Group | null = null,
  ) {
    this.physics = physics;
    this.config = config;
    this.modelRoot = modelRoot;

    const half = spawnYaw * 0.5;
    this.chassis = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spawnPos.x, spawnPos.y, spawnPos.z)
        .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
        .setLinearDamping(0.08)
        .setAngularDamping(1.1)
        .setCanSleep(false),
    );

    const addBox = (b: VehicleConfig["lowerCollider"], friction: number) =>
      physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(b.halfX, b.halfY, b.halfZ)
          .setTranslation(0, b.offsetY, b.offsetZ)
          .setMass(config.massKg * b.massFraction)
          .setFriction(friction)
          .setRestitution(0.04),
        this.chassis,
      );
    this.ownColliders.add(addBox(config.lowerCollider, 0.45).handle);
    this.ownColliders.add(addBox(config.upperCollider, 0.35).handle);

    this.controller = physics.world.createVehicleController(this.chassis);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;

    const connY = config.wheelRadius + config.suspensionNominalSag;
    for (const w of config.wheels) {
      this.controller.addWheel(
        { x: w.x, y: connY, z: w.z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        config.suspensionRestLength,
        config.wheelRadius,
      );
      const i = this.controller.numWheels() - 1;
      this.controller.setWheelSuspensionStiffness(i, config.suspensionStiffness);
      this.controller.setWheelSuspensionCompression(i, config.suspensionCompression);
      this.controller.setWheelSuspensionRelaxation(i, config.suspensionRelaxation);
      this.controller.setWheelMaxSuspensionTravel(i, config.suspensionMaxTravel);
      this.controller.setWheelFrictionSlip(i, config.frictionSlip);
      this.controller.setWheelSideFrictionStiffness(i, config.sideFrictionStiffness);
      const rig = attachWheelRig(modelRoot, w.nodeName, i, w.x, connY, w.z, config);
      if (rig) this.wheelRigs.push(rig);
    }
    this.syncVisuals();
  }

  fixedUpdate(dt: number, input: DriveInput): void {
    if (this.disposed) return;
    const cfg = this.config;
    const pos = this.chassis.translation();
    const rot = this.chassis.rotation();
    this._quat.set(rot.x, rot.y, rot.z, rot.w);
    const speed = this.controller.currentVehicleSpeed();
    const absSpeed = Math.abs(speed);
    const inMud = this.physics.isInsideMudBasin(pos.x, pos.z);

    // 1. Anti-jerk throttle ramping
    const rampRate =
      Math.abs(input.throttle) > Math.abs(this.throttleSmoothed) && Math.sign(input.throttle) === Math.sign(this.throttleSmoothed || input.throttle)
        ? cfg.throttleRampUp
        : cfg.throttleRampDown;
    this.throttleSmoothed = moveTowards(this.throttleSmoothed, input.throttle, rampRate * dt);

    // 2. Speed-sensitive steering (agile low-speed turn-in, steady high-speed tracking)
    const speedFrac = Math.min(1, absSpeed / cfg.maxSpeedMps);
    const maxSteerNow = cfg.maxSteerRad * (1 - speedFrac * (1 - cfg.highSpeedSteerFactor));
    const targetSteer = input.steer * maxSteerNow;
    this.steerSmoothed = moveTowards(this.steerSmoothed, targetSteer, 2.8 * dt);

    // 3. Engine force, braking, reverse transition, and gentle slope-hold
    const wantReverse = this.throttleSmoothed < -0.04;
    const wantForward = this.throttleSmoothed > 0.04;
    let engine = 0;
    let brake = 0;
    if (input.handbrake) {
      brake = cfg.handbrakeForce;
    } else if (wantForward && speed < -1.0) {
      brake = cfg.maxBrakeForce * 1.15;
    } else if (wantReverse && speed > 1.0) {
      brake = cfg.maxBrakeForce * 1.15;
    } else if (wantForward) {
      const cap = Math.max(0, 1 - Math.max(0, speed - (cfg.maxSpeedMps - 2.5)) / 2.5);
      engine = cfg.maxEngineForce * this.throttleSmoothed * cap * (inMud ? cfg.mudDragMultiplier : 1);
    } else if (wantReverse) {
      const cap = Math.max(0, 1 - Math.max(0, -speed - (cfg.maxReverseSpeedMps - 2.0)) / 2.0);
      engine = cfg.reverseEngineForce * this.throttleSmoothed * cap * (inMud ? cfg.mudDragMultiplier : 1);
    } else if (absSpeed < 1.35) {
      brake = 42; // Gentle slope-hold brake so vehicles rest cleanly on hills.
    } else {
      brake = 4.5; // Light rolling resistance.
    }

    const slip = cfg.frictionSlip * (inMud ? cfg.mudGripMultiplier : 1);
    const count = this.controller.numWheels();
    for (let i = 0; i < count; i++) {
      const w = cfg.wheels[i];
      this.controller.setWheelFrictionSlip(i, slip);
      this.controller.setWheelEngineForce(i, w.isDriven ? engine : 0);
      this.controller.setWheelBrake(i, input.handbrake && !w.isFront ? brake * 1.25 : brake);
      if (w.isFront) this.controller.setWheelSteering(i, this.steerSmoothed);
    }

    this.controller.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, (col) => !this.ownColliders.has(col.handle));

    // 4. Level-landing suspension cushion & forgiving anti-roll stability
    let grounded = 0;
    for (let i = 0; i < count; i++) if (this.controller.wheelIsInContact(i)) grounded++;
    this._up.set(0, 1, 0).applyQuaternion(this._quat);
    const linVel = this.chassis.linvel();
    if (this.lastGrounded === 0 && grounded > 0 && linVel.y < -3.0) {
      this.chassis.setLinvel({ x: linVel.x, y: linVel.y * 0.62, z: linVel.z }, true);
    }
    this.lastGrounded = grounded;
    if (grounded > 0 && this._up.y > 0.25) {
      this._fwd.set(0, 0, 1).applyQuaternion(this._quat);
      const angVel = this.chassis.angvel();
      const rollRate = angVel.x * this._fwd.x + angVel.y * this._fwd.y + angVel.z * this._fwd.z;
      this._euler.setFromQuaternion(this._quat, "YXZ");
      const rollCorr = (-this._euler.z * 3.8 - rollRate * 0.9) * cfg.massKg * dt;
      this.chassis.applyTorqueImpulse({ x: this._fwd.x * rollCorr, y: this._fwd.y * rollCorr, z: this._fwd.z * rollCorr }, true);
    }
    this.flippedTimer = this._up.y < 0.35 && absSpeed < 2.2 ? this.flippedTimer + dt : 0;
  }

  syncVisuals(): void {
    if (!this.modelRoot || this.disposed) return;
    const t = this.chassis.translation();
    const r = this.chassis.rotation();
    this.modelRoot.position.set(t.x, t.y, t.z);
    this.modelRoot.quaternion.set(r.x, r.y, r.z, r.w);
    syncWheelRigs(this.wheelRigs, this.controller, this.config.suspensionRestLength);
  }

  recover(target: { x: number; y: number; z: number }, yaw: number): void {
    const half = yaw * 0.5;
    this.chassis.setTranslation({ x: target.x, y: target.y + 1.2, z: target.z }, true);
    this.chassis.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
    this.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.throttleSmoothed = 0;
    this.steerSmoothed = 0;
    this.flippedTimer = 0;
    this.syncVisuals();
  }

  getTelemetry(): VehicleTelemetry {
    const t = this.chassis.translation();
    const r = this.chassis.rotation();
    this._pos.set(t.x, t.y, t.z);
    this._quat.set(r.x, r.y, r.z, r.w);
    this._fwd.set(0, 0, 1).applyQuaternion(this._quat);
    const lv = this.chassis.linvel();
    const speedMps = lv.x * this._fwd.x + lv.y * this._fwd.y + lv.z * this._fwd.z;
    let groundedWheels = 0;
    for (let i = 0; i < this.controller.numWheels(); i++) {
      if (this.controller.wheelIsInContact(i)) groundedWheels++;
    }
    return {
      position: this._pos,
      quaternion: this._quat,
      speedMps,
      speedKmh: Math.round(Math.abs(speedMps) * 3.6),
      steerAngle: this.steerSmoothed,
      throttleSmoothed: this.throttleSmoothed,
      groundedWheels,
      isFlipped: this.flippedTimer > 1.8,
      isSubmerged: this.physics.isSubmergedInWater(t.x, t.y + 0.35, t.z),
      inMud: this.physics.isInsideMudBasin(t.x, t.z),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.physics.world.removeVehicleController(this.controller);
    this.physics.world.removeRigidBody(this.chassis);
    this.modelRoot?.removeFromParent();
  }
}
