import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { VEHICLE_WORLD_SCALE, type VehicleConfig } from "../game/VehicleConfigs.ts";
import type { PhysicsWorld } from "./PhysicsWorld.ts";
import { attachWheelRig, syncWheelRigs, type WheelRigItem } from "./WheelRig.ts";

export interface DriveInput {
  throttle: number; // -1 (reverse) to +1 (forward)
  steer: number; // -1 (right) to +1 (left)
  handbrake: boolean;
  boost?: boolean;
  winch?: boolean;
}

export interface VehicleTelemetry {
  position: THREE.Vector3; quaternion: THREE.Quaternion; speedMps: number; speedKmh: number;
  pitchDeg: number; rollDeg: number; lateralAccel: number; longAccel: number; verticalAccel: number;
  steerAngle: number; throttleSmoothed: number; groundedWheels: number;
  isFlipped: boolean; isSubmerged: boolean; inMud: boolean;
  boostLevel: number; boosting: boolean;
}

function moveTowards(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export class VehicleController {
  readonly config: VehicleConfig; readonly physics: PhysicsWorld; readonly chassis: RAPIER.RigidBody;
  readonly controller: RAPIER.DynamicRayCastVehicleController; readonly modelRoot: THREE.Group | null;
  readonly worldScale = VEHICLE_WORLD_SCALE;
  private readonly ownColliders = new Set<number>(); private readonly wheelRigs: WheelRigItem[] = [];
  private readonly _pos = new THREE.Vector3(); private readonly _quat = new THREE.Quaternion();
  private readonly _prevPos = new THREE.Vector3(); private readonly _prevQuat = new THREE.Quaternion();
  private readonly _interpPos = new THREE.Vector3(); private readonly _interpQuat = new THREE.Quaternion();
  private readonly _up = new THREE.Vector3(); private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3(); private readonly _prevVel = new THREE.Vector3();
  private readonly _euler = new THREE.Euler();
  private throttleSmoothed = 0; private steerSmoothed = 0; private lastGrounded = 0; private flippedTimer = 0;
  private cargoLoadMult = 1.0; private hazardMudDragExtra = 0; private hazardGripMult = 1.0;
  private mudDragReduction = 0; private wetGripBonus = 1.0; private uphillTorqueMult = 1.0; private topSpeedMult = 1.0;
  private snorkelMudPenaltyMult = 1.0; private boostRechargeMult = 1.0; private boostEnergy = 1.0; private boosting = false;
  private latAccel = 0; private longAccel = 0; private vertAccel = 0; private disposed = false;

  constructor(physics: PhysicsWorld, config: VehicleConfig, spawnPos: { x: number; y: number; z: number }, spawnYaw: number, modelRoot: THREE.Group | null = null) {
    this.physics = physics; this.config = config; this.modelRoot = modelRoot;
    const sc = this.worldScale;
    modelRoot?.scale.setScalar(sc);
    const half = spawnYaw * 0.5;
    this.chassis = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(spawnPos.x, spawnPos.y, spawnPos.z)
        .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
        .setLinearDamping(0.12).setAngularDamping(1.2).setCanSleep(false),
    );

    const addBox = (b: VehicleConfig["lowerCollider"], friction: number) =>
      physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(b.halfX * sc, b.halfY * sc, b.halfZ * sc)
          .setTranslation(0, b.offsetY * sc, b.offsetZ * sc)
          .setMass(config.massKg * b.massFraction).setFriction(friction).setRestitution(0.04),
        this.chassis,
      );
    this.ownColliders.add(addBox(config.lowerCollider, 0.45).handle);
    this.ownColliders.add(addBox(config.upperCollider, 0.35).handle);
    this.controller = physics.world.createVehicleController(this.chassis);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;
    const localConnY = config.wheelRadius + config.suspensionNominalSag;
    for (const w of config.wheels) {
      this.controller.addWheel({ x: w.x * sc, y: localConnY * sc, z: w.z * sc }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, config.suspensionRestLength * sc, config.wheelRadius * sc);
      const i = this.controller.numWheels() - 1;
      this.controller.setWheelSuspensionStiffness(i, config.suspensionStiffness / sc);
      this.controller.setWheelSuspensionCompression(i, config.suspensionCompression);
      this.controller.setWheelSuspensionRelaxation(i, config.suspensionRelaxation);
      this.controller.setWheelMaxSuspensionTravel(i, config.suspensionMaxTravel * sc);
      this.controller.setWheelFrictionSlip(i, config.frictionSlip);
      this.controller.setWheelSideFrictionStiffness(i, config.sideFrictionStiffness);
      const rig = attachWheelRig(modelRoot, w.nodeName, i, w.x, localConnY, w.z, config, sc);
      if (rig) this.wheelRigs.push(rig);
    }
    this._prevPos.set(spawnPos.x, spawnPos.y, spawnPos.z);
    this._prevQuat.set(0, Math.sin(half), 0, Math.cos(half));
    this.syncVisuals(1);
  }

  capturePrevPose(): void {
    const t = this.chassis.translation(); const r = this.chassis.rotation();
    this._prevPos.set(t.x, t.y, t.z); this._prevQuat.set(r.x, r.y, r.z, r.w);
  }

  getInterpolatedPose(alpha: number, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const t = this.chassis.translation(); const r = this.chassis.rotation();
    this._pos.set(t.x, t.y, t.z); this._quat.set(r.x, r.y, r.z, r.w);
    outPos.lerpVectors(this._prevPos, this._pos, alpha);
    outQuat.slerpQuaternions(this._prevQuat, this._quat, alpha);
  }

  setCargoLoadMultiplier(mult: number): void { this.cargoLoadMult = Math.max(0.7, Math.min(1.3, mult)); }
  setHazardModifiers(mudDragExtra: number, gripMultiplier: number): void {
    this.hazardMudDragExtra = Math.max(0, Math.min(0.45, mudDragExtra));
    this.hazardGripMult = Math.max(0.5, Math.min(1.0, gripMultiplier));
  }
  setPerkModifiers(mudPenaltyMult: number, boostRechargeMult: number): void { this.snorkelMudPenaltyMult = mudPenaltyMult; this.boostRechargeMult = boostRechargeMult; }
  setUpgradeLevels(mudTires: number, turboLowGear: number): void {
    const mt = Math.max(0, Math.min(3, Math.round(mudTires))); const tg = Math.max(0, Math.min(3, Math.round(turboLowGear)));
    this.mudDragReduction = 0.15 * mt; this.wetGripBonus = 1 + 0.08 * mt;
    this.uphillTorqueMult = 1 + 0.12 * tg; this.topSpeedMult = 1 + 0.07 * tg;
  }
  applyBumpJolt(strength: number): void {
    const lv = this.chassis.linvel();
    this.chassis.setLinvel({ x: lv.x, y: lv.y + 0.55 * strength, z: lv.z }, true);
    this.vertAccel += 13.5 * strength; this.latAccel += (Math.random() < 0.5 ? -1 : 1) * 8.5 * strength;
  }
  applyLoadImpulse(strength = 1.0): void {
    this.chassis.applyImpulse({ x: 0, y: -this.config.massKg * 0.42 * strength, z: 0 }, true);
  }

  fixedUpdate(dt: number, input: DriveInput): void {
    if (this.disposed) return;
    const cfg = this.config;
    const pos = this.chassis.translation();
    const rot = this.chassis.rotation();
    this._quat.set(rot.x, rot.y, rot.z, rot.w);
    this._fwd.set(0, 0, 1).applyQuaternion(this._quat);
    this._up.set(0, 1, 0).applyQuaternion(this._quat);
    this._right.set(1, 0, 0).applyQuaternion(this._quat);
    const lv = this.chassis.linvel();
    const speed = lv.x * this._fwd.x + lv.y * this._fwd.y + lv.z * this._fwd.z;
    const absSpeed = Math.abs(speed);
    const inMud = this.physics.isInsideMudBasin(pos.x, pos.z);
    const pitchDeg = (Math.asin(THREE.MathUtils.clamp(this._fwd.y, -1, 1)) * 180) / Math.PI;

    // 1. Anti-jerk throttle ramping & speed-sensitive steering
    const rampRate = Math.abs(input.throttle) > Math.abs(this.throttleSmoothed) && Math.sign(input.throttle) === Math.sign(this.throttleSmoothed || input.throttle) ? cfg.throttleRampUp : cfg.throttleRampDown;
    this.throttleSmoothed = moveTowards(this.throttleSmoothed, input.throttle, rampRate * dt);
    const speedFrac = Math.min(1, absSpeed / (cfg.maxSpeedMps * this.topSpeedMult));
    this.steerSmoothed = moveTowards(this.steerSmoothed, input.steer * cfg.maxSteerRad * (1 - speedFrac * (1 - cfg.highSpeedSteerFactor)), 2.8 * dt);

    // 2. Overdrive boost (Shift): 3.5 s burn, 5.0 s recharge, +45% torque & +35% speed cap
    const wantBoost = Boolean(input.boost) && this.throttleSmoothed > 0.1 && !input.handbrake && this.boostEnergy > 0.04;
    this.boosting = wantBoost;
    this.boostEnergy = wantBoost ? Math.max(0, this.boostEnergy - dt / 3.5) : Math.min(1, this.boostEnergy + (dt / 5.0) * this.boostRechargeMult);
    const boostTorque = wantBoost ? 1.45 : 1.0;
    const boostSpeed = wantBoost ? 1.35 : 1.0;

    // 3. Full low-gear uphill torque + smooth speed-proportional governor near top speed
    const uphillT = THREE.MathUtils.clamp((pitchDeg - 3.0) / 10.0, 0, 1);
    const rawMud = inMud ? Math.max(0.35, cfg.mudDragMultiplier * (1 - this.hazardMudDragExtra)) : 1.0;
    const mudDrag = inMud ? Math.min(1.0, 1 - (1 - rawMud) * (1 - this.mudDragReduction) * this.snorkelMudPenaltyMult) : 1.0;
    const targetSpeed = THREE.MathUtils.lerp(cfg.maxSpeedMps, cfg.uphillCrawlMps, uphillT * this.cargoLoadMult) * this.topSpeedMult * boostSpeed * mudDrag;
    const wantFwd = this.throttleSmoothed > 0.04; const wantRev = this.throttleSmoothed < -0.04;
    let engine = 0; let brake = 0;
    if (input.handbrake) brake = cfg.handbrakeForce;
    else if ((wantFwd && speed < -0.6) || (wantRev && speed > 0.6)) brake = cfg.maxBrakeForce * 1.15;
    else if (wantFwd) {
      const gov = speed - (targetSpeed - 1.8) <= 0 ? 1.0 : Math.max(0, 1 - (speed - (targetSpeed - 1.8)) / 1.8);
      const lowGearBoost = (1.0 + uphillT * 0.25) * THREE.MathUtils.lerp(1.0, this.uphillTorqueMult, uphillT);
      engine = cfg.maxEngineForce * this.throttleSmoothed * gov * lowGearBoost * boostTorque * (inMud ? Math.max(0.72, mudDrag) : 1.0);
    } else if (wantRev) {
      engine = cfg.reverseEngineForce * this.throttleSmoothed * Math.max(0, Math.min(1, (cfg.maxReverseSpeedMps + speed) / 1.4));
    } else brake = absSpeed < 1.1 ? 48 : 8.0; // Slope-hold when stopped, gentle engine drag coasting.

    const wet = inMud || this.hazardGripMult < 0.999;
    const slip = cfg.frictionSlip * (inMud ? cfg.mudGripMultiplier : 1) * this.hazardGripMult * (wet ? this.wetGripBonus : 1);
    const count = this.controller.numWheels();
    for (let i = 0; i < count; i++) {
      const w = cfg.wheels[i];
      this.controller.setWheelFrictionSlip(i, slip);
      this.controller.setWheelEngineForce(i, w.isDriven ? engine : 0);
      this.controller.setWheelBrake(i, input.handbrake && !w.isFront ? brake * 1.25 : brake);
      if (w.isFront) this.controller.setWheelSteering(i, this.steerSmoothed);
    }
    this.controller.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, (col) => !this.ownColliders.has(col.handle));

    // 3. Level-landing cushion, forgiving anti-roll, and shock acceleration sampling
    let grounded = 0;
    for (let i = 0; i < count; i++) if (this.controller.wheelIsInContact(i)) grounded++;
    const afterLv = this.chassis.linvel();
    if (this.lastGrounded === 0 && grounded > 0 && afterLv.y < -2.6) {
      this.chassis.setLinvel({ x: afterLv.x, y: afterLv.y * 0.58, z: afterLv.z }, true);
    }
    this.lastGrounded = grounded;
    if (grounded > 0 && this._up.y > 0.25) {
      const av = this.chassis.angvel();
      const rollRate = av.x * this._fwd.x + av.y * this._fwd.y + av.z * this._fwd.z;
      this._euler.setFromQuaternion(this._quat, "YXZ");
      const rollCorr = (-this._euler.z * 4.2 - rollRate * 1.0) * cfg.massKg * dt;
      this.chassis.applyTorqueImpulse({ x: this._fwd.x * rollCorr, y: this._fwd.y * rollCorr, z: this._fwd.z * rollCorr }, true);
    }
    const dvx = (afterLv.x - this._prevVel.x) / dt;
    const dvy = (afterLv.y - this._prevVel.y) / dt;
    const dvz = (afterLv.z - this._prevVel.z) / dt;
    this.latAccel = dvx * this._right.x + dvy * this._right.y + dvz * this._right.z;
    this.longAccel = dvx * this._fwd.x + dvy * this._fwd.y + dvz * this._fwd.z;
    this.vertAccel = dvx * this._up.x + dvy * this._up.y + dvz * this._up.z;
    this._prevVel.set(afterLv.x, afterLv.y, afterLv.z);
    this.flippedTimer = this._up.y < 0.35 && absSpeed < 2.2 ? this.flippedTimer + dt : 0;
  }

  syncVisuals(alpha = 1): void {
    if (!this.modelRoot || this.disposed) return;
    this.getInterpolatedPose(alpha, this._interpPos, this._interpQuat);
    this.modelRoot.position.copy(this._interpPos);
    this.modelRoot.quaternion.copy(this._interpQuat);
    syncWheelRigs(this.wheelRigs, this.controller, this.config.suspensionRestLength * this.worldScale, this.config.wheelRadius * this.worldScale);
  }

  recover(target: { x: number; y: number; z: number }, yaw: number, liftOffset = 1.2): void {
    const half = yaw * 0.5;
    this.chassis.setTranslation({ x: target.x, y: target.y + liftOffset, z: target.z }, true);
    this.chassis.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
    this.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this._prevPos.set(target.x, target.y + liftOffset, target.z); this._prevQuat.set(0, Math.sin(half), 0, Math.cos(half));
    this._prevVel.set(0, 0, 0);
    this.latAccel = this.longAccel = this.vertAccel = 0;
    this.throttleSmoothed = this.steerSmoothed = this.flippedTimer = 0;
    this.syncVisuals(1);
  }

  getTelemetry(): VehicleTelemetry {
    const t = this.chassis.translation(); const r = this.chassis.rotation();
    this._pos.set(t.x, t.y, t.z); this._quat.set(r.x, r.y, r.z, r.w);
    this._fwd.set(0, 0, 1).applyQuaternion(this._quat);
    this._euler.setFromQuaternion(this._quat, "YXZ");
    const lv = this.chassis.linvel();
    const speedMps = lv.x * this._fwd.x + lv.y * this._fwd.y + lv.z * this._fwd.z;
    let groundedWheels = 0;
    for (let i = 0; i < this.controller.numWheels(); i++) if (this.controller.wheelIsInContact(i)) groundedWheels++;
    return {
      position: this._pos, quaternion: this._quat, speedMps, speedKmh: Math.round(Math.abs(speedMps) * 3.6),
      pitchDeg: (Math.asin(THREE.MathUtils.clamp(this._fwd.y, -1, 1)) * 180) / Math.PI, rollDeg: (this._euler.z * 180) / Math.PI,
      lateralAccel: this.latAccel, longAccel: this.longAccel, verticalAccel: this.vertAccel,
      steerAngle: this.steerSmoothed, throttleSmoothed: this.throttleSmoothed, groundedWheels,
      isFlipped: this.flippedTimer > 1.8, isSubmerged: this.physics.isSubmergedInWater(t.x, t.y + 0.3, t.z), inMud: this.physics.isInsideMudBasin(t.x, t.z),
      boostLevel: this.boostEnergy, boosting: this.boosting,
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
