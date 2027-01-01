import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { NpcTrafficUnit } from "./MountainTrafficLogic.ts";
import { findNearestSplineSample, sampleSplineAtS, type MountainSplineSample } from "./MountainTypes.ts";

/**
 * Real Rapier Dynamic rigidbody NPC vehicle with 4-corner raycast suspension,
 * full physical collision impulses (player can ram/push NPCs right off the cliff!),
 * autonomous steering/throttle drive, and free-tumbling cliff-fall ragdoll mode.
 */
export class NpcPhysicsVehicle {
  readonly unit: NpcTrafficUnit;
  readonly body: RAPIER.RigidBody;
  readonly colliderHandle: number;
  readonly root: THREE.Group;
  readonly wheels: THREE.Object3D[];
  readonly beams: THREE.Group;
  readonly beamMat: THREE.MeshBasicMaterial;
  readonly hazardMat: THREE.MeshStandardMaterial;
  private readonly world: RAPIER.World;
  private readonly spline: readonly MountainSplineSample[];
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();
  private readonly _tmp = new THREE.Vector3();
  private readonly restLen = 0.72;
  private readonly springK: number;
  private readonly dampC: number;

  constructor(
    world: RAPIER.World,
    spline: readonly MountainSplineSample[],
    unit: NpcTrafficUnit,
    root: THREE.Group,
    wheels: THREE.Object3D[],
    beams: THREE.Group,
    beamMat: THREE.MeshBasicMaterial,
    hazardMat: THREE.MeshStandardMaterial,
  ) {
    this.world = world;
    this.spline = spline;
    this.unit = unit;
    this.root = root;
    this.wheels = wheels;
    this.beams = beams;
    this.beamMat = beamMat;
    this.hazardMat = hazardMat;
    this.springK = unit.massKg * 34;
    this.dampC = unit.massKg * 4.8;

    const half = unit.yaw * 0.5;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(unit.x, unit.y + 0.55, unit.z)
        .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
        .setLinearDamping(0.28)
        .setAngularDamping(1.85)
        .setCanSleep(false),
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(unit.widthM * 0.46, 0.72, unit.lengthM * 0.46)
        .setTranslation(0, 0.96, 0)
        .setMass(unit.massKg)
        .setFriction(0.65)
        .setRestitution(0.08),
      this.body,
    );
    this.colliderHandle = col.handle;
  }

  fixedUpdate(dt: number): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    this._pos.set(t.x, t.y, t.z);
    this._quat.set(r.x, r.y, r.z, r.w);
    this._fwd.set(0, 0, 1).applyQuaternion(this._quat);
    this._right.set(1, 0, 0).applyQuaternion(this._quat);
    this._up.set(0, 1, 0).applyQuaternion(this._quat);

    // Sync real rigidbody pose back to AI unit
    const hit = findNearestSplineSample(this.spline, t.x, t.z, t.y, this.unit.s, 45);
    this.unit.s = hit.sample.s;
    this.unit.laneOffsetLeft = hit.lateralLeft;
    this.unit.x = t.x;
    this.unit.y = t.y;
    this.unit.z = t.z;

    if (t.y < hit.sample.y - 12 || this._up.y < 0.25) {
      this.unit.fallingOffCliff = true;
    }
    if (this.unit.fallingOffCliff) return; // free-tumbling ragdoll physics down the mountain!

    // 4-corner raycast suspension keeps all 4 tires planted flush on road crests & dips!
    const hx = this.unit.widthM * 0.40;
    const hz = this.unit.lengthM * 0.36;
    const corners: Array<[number, number]> = [[-hx, hz], [hx, hz], [-hx, -hz], [hx, -hz]];
    const lv = this.body.linvel();
    const av = this.body.angvel();
    let grounded = 0;

    for (const [cx, cz] of corners) {
      this._tmp.set(cx, 0.55, cz).applyQuaternion(this._quat).add(this._pos);
      const ray = new RAPIER.Ray(this._tmp, { x: -this._up.x, y: -this._up.y, z: -this._up.z });
      const res = this.world.castRayAndGetNormal(
        ray, this.restLen + 0.35, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined, undefined, undefined, (c) => c.handle !== this.colliderHandle,
      );
      if (!res) continue;
      grounded++;
      const comp = Math.max(0, this.restLen - res.timeOfImpact);
      const rx = this._tmp.x - t.x, ry = this._tmp.y - t.y, rz = this._tmp.z - t.z;
      const vy = lv.y + (av.z * rx - av.x * rz);
      const force = Math.max(0, comp * this.springK - vy * this.dampC) * dt;
      this.body.applyImpulseAtPoint({ x: res.normal.x * force, y: res.normal.y * force, z: res.normal.z * force }, this._tmp, true);
    }

    if (grounded === 0) return;

    // Autonomous steering & throttle drive toward look-ahead spline point (6 m downhill)
    const lookS = Math.max(12, this.unit.s + (this.unit.targetSpeedMps < 0 ? 5.5 : -6.5));
    const goal = sampleSplineAtS(this.spline, lookS);
    const gx = goal.x + goal.lx * this.unit.targetLaneLeft;
    const gz = goal.z + goal.lz * this.unit.targetLaneLeft;
    const toGx = gx - t.x;
    const toGz = gz - t.z;
    const fwdSign = this.unit.targetSpeedMps < 0 ? -1 : 1;
    const dirDotRight = (toGx * this._right.x + toGz * this._right.z) / Math.max(1e-3, Math.hypot(toGx, toGz));
    const steerTorque = dirDotRight * fwdSign * this.unit.massKg * 6.8 - av.y * this.unit.massKg * 3.1;
    this.body.applyTorqueImpulse({ x: 0, y: steerTorque * dt, z: 0 }, true);

    const curSpeed = lv.x * this._fwd.x + lv.y * this._fwd.y + lv.z * this._fwd.z;
    const latSpeed = lv.x * this._right.x + lv.y * this._right.y + lv.z * this._right.z;
    this.unit.speedMps = curSpeed;
    this.unit.wheelSpin += curSpeed * dt * 2.4;

    // Drive force + crisp lateral tire grip
    const spdErr = this.unit.targetSpeedMps - curSpeed;
    const drive = Math.max(-1, Math.min(1, spdErr * 0.65)) * this.unit.massKg * 12.5 * dt;
    const grip = -latSpeed * this.unit.massKg * 4.5 * dt;
    this.body.applyImpulse({
      x: this._fwd.x * drive + this._right.x * grip,
      y: this._fwd.y * drive + this._right.y * grip,
      z: this._fwd.z * drive + this._right.z * grip,
    }, true);
  }

  syncVisuals(blinkOn: boolean, beamsOn: boolean): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.root.position.set(t.x, t.y, t.z);
    this.root.quaternion.set(r.x, r.y, r.z, r.w);
    for (const w of this.wheels) w.rotation.x = this.unit.wheelSpin;
    this.beams.visible = beamsOn && !this.unit.fallingOffCliff;
    this.beamMat.opacity = this.unit.flashHeadlights ? (blinkOn ? 0.08 : 0.025) : 0.065;
    this.hazardMat.emissiveIntensity = (this.unit.hazardBlink || this.unit.fallingOffCliff) && blinkOn ? 2.4 : 0.25;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.world.removeRigidBody(this.body);
  }
}
