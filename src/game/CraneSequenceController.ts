import * as THREE from "three";
import type { OutpostId } from "../core/EventBus.ts";
import type { CraneRig } from "../viewer/ValleySceneLoader.ts";
import { CHECKPOST_SPECS } from "./CheckpostSpecs.ts";
import {
  createIdleCraneState,
  startCraneState,
  stepCraneState,
  type CraneEvent,
} from "./ParkingBayLogic.ts";

export interface CraneSequenceCallbacks {
  onEvent(event: CraneEvent, mode: "load" | "unload"): void;
  onImpactDip(): void;
  onComplete(mode: "load" | "unload"): void;
}

/** Animates the beside-bay cargo crane through a 3-stage (~2.2 s) load/unload arc with visible cable & cargo. */
export class CraneSequenceController {
  readonly group = new THREE.Group();
  private readonly cranes = new Map<string, CraneRig>();
  private readonly cable: THREE.Mesh;
  private readonly cableMat: THREE.MeshBasicMaterial;
  private readonly hoistedCargo: THREE.Group;
  private readonly crateMat: THREE.MeshStandardMaterial;
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _top = new THREE.Vector3();
  private readonly _bot = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _mid = new THREE.Vector3();

  private state = createIdleCraneState();
  private activeCrane: CraneRig | null = null;
  private srcPos = new THREE.Vector3();
  private dstPos = new THREE.Vector3();
  private liftY = 5.4;
  private cb: CraneSequenceCallbacks | null = null;

  constructor(cranes: CraneRig[]) {
    this.group.name = "crane_sequence_fx";
    for (const c of cranes) this.cranes.set(c.id, c);

    const cableGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 6);
    this.cableMat = new THREE.MeshBasicMaterial({ color: 0x262a30 });
    this.cable = new THREE.Mesh(cableGeo, this.cableMat);
    this.cable.visible = false;
    this.group.add(this.cable);

    this.hoistedCargo = new THREE.Group();
    this.crateMat = new THREE.MeshStandardMaterial({ color: 0xd99148, roughness: 0.78, metalness: 0.05 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.5, metalness: 0.4 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.82, 0.92), this.crateMat);
    box.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.96), strapMat);
    this.hoistedCargo.add(box, band);
    this.hoistedCargo.visible = false;
    this.group.add(this.hoistedCargo);
  }

  isActive(): boolean { return this.state.active; }

  getHudBadge(): "LOADING" | "UNLOADING" | null {
    if (!this.state.active) return null;
    return this.state.mode === "load" ? "LOADING" : "UNLOADING";
  }

  start(
    outpostId: OutpostId,
    mode: "load" | "unload",
    truckPos: { x: number; y: number; z: number },
    palletY: number,
    greedTier: 1 | 2 | 3,
    cb: CraneSequenceCallbacks,
  ): boolean {
    const spec = CHECKPOST_SPECS[outpostId];
    const rig = this.cranes.get(spec.craneId);
    if (!rig) {
      cb.onComplete(mode);
      return false;
    }
    this.activeCrane = rig;
    this.cb = cb;
    const pallet = new THREE.Vector3(spec.palletX, palletY + 0.55, spec.palletZ);
    const bed = new THREE.Vector3(truckPos.x, truckPos.y + 0.95, truckPos.z);
    this.srcPos.copy(mode === "load" ? pallet : bed);
    this.dstPos.copy(mode === "load" ? bed : pallet);
    this.liftY = Math.max(rig.y + 3.6 * rig.scale, Math.max(pallet.y, bed.y) + 2.5);
    this.hoistedCargo.scale.setScalar(0.88 + (greedTier - 1) * 0.14);
    this.hoistedCargo.visible = false;
    this.cable.visible = true;
    this.state = startCraneState(mode);
    return true;
  }

  cancel(): void {
    this.state = createIdleCraneState();
    this.activeCrane = null;
    this.cable.visible = false;
    this.hoistedCargo.visible = false;
    this.cb = null;
  }

  update(dt: number): void {
    if (!this.state.active || !this.activeCrane) return;
    const rig = this.activeCrane;
    const { events, stageProgress: p } = stepCraneState(this.state, dt);

    for (const ev of events) {
      this.cb?.onEvent(ev, this.state.mode);
      if (ev === "release") this.cb?.onImpactDip();
    }

    const yawSrc = Math.atan2(this.srcPos.x - rig.x, this.srcPos.z - rig.z);
    const yawDst = Math.atan2(this.dstPos.x - rig.x, this.dstPos.z - rig.z);
    const rootYaw = rig.turret?.parent?.rotation.y ?? 0;

    let hookWorld = this.srcPos.clone();
    let carryCargo = false;

    if (this.state.stage === "approach") {
      if (rig.turret) {
        const targetLocal = yawSrc - rootYaw;
        rig.turret.rotation.y += this.shortestAngle(rig.turret.rotation.y, targetLocal) * Math.min(1, dt * 8);
      }
      const ease = p * p * (3 - 2 * p);
      hookWorld.set(this.srcPos.x, THREE.MathUtils.lerp(this.liftY, this.srcPos.y + 0.35, ease), this.srcPos.z);
      if (rig.hook) rig.hook.position.y = rig.baseHookY - ease * 1.1;
    } else if (this.state.stage === "lift_slew") {
      carryCargo = true;
      const smooth = p * p * (3 - 2 * p);
      const liftPhase = Math.min(1, p * 2.4);
      const slewPhase = Math.max(0, (p - 0.25) / 0.75);
      const slewEase = slewPhase * slewPhase * (3 - 2 * slewPhase);
      if (rig.turret) {
        const targetLocal = yawSrc + this.shortestAngle(yawSrc, yawDst) * slewEase - rootYaw;
        rig.turret.rotation.y = targetLocal;
      }
      const curX = THREE.MathUtils.lerp(this.srcPos.x, this.dstPos.x, slewEase);
      const curZ = THREE.MathUtils.lerp(this.srcPos.z, this.dstPos.z, slewEase);
      const curY = THREE.MathUtils.lerp(this.srcPos.y + 0.35, this.liftY, liftPhase);
      hookWorld.set(curX, curY, curZ);
      this.hoistedCargo.position.set(curX, curY - 0.45, curZ);
      if (rig.hook) rig.hook.position.y = rig.baseHookY - (1 - smooth) * 0.9;
    } else if (this.state.stage === "lower_release") {
      if (rig.turret) rig.turret.rotation.y = yawDst - rootYaw;
      if (p < 0.45) {
        carryCargo = true;
        const drop = p / 0.45;
        const e = drop * drop;
        const curY = THREE.MathUtils.lerp(this.liftY, this.dstPos.y + 0.35, e);
        hookWorld.set(this.dstPos.x, curY, this.dstPos.z);
        this.hoistedCargo.position.set(this.dstPos.x, curY - 0.45, this.dstPos.z);
      } else {
        const rise = (p - 0.45) / 0.55;
        const curY = THREE.MathUtils.lerp(this.dstPos.y + 0.35, this.liftY, rise);
        hookWorld.set(this.dstPos.x, curY, this.dstPos.z);
        if (rig.hook) rig.hook.position.y = rig.baseHookY - (1 - rise) * 1.05;
      }
    }

    this.hoistedCargo.visible = carryCargo;
    if (this.state.active) {
      this._top.set(hookWorld.x, this.liftY + 0.9, hookWorld.z);
      this._bot.copy(hookWorld);
      this._dir.subVectors(this._top, this._bot);
      const len = Math.max(0.2, this._dir.length());
      this._mid.copy(this._bot).addScaledVector(this._dir, 0.5);
      this.cable.position.copy(this._mid);
      this.cable.scale.set(1, len, 1);
      this.cable.quaternion.setFromUnitVectors(this._up, this._dir.normalize());
      this.cable.visible = true;
    } else {
      this.cable.visible = false;
      this.hoistedCargo.visible = false;
      if (rig.hook) rig.hook.position.y = rig.baseHookY;
      const doneCb = this.cb;
      const mode = this.state.mode;
      this.activeCrane = null;
      this.cb = null;
      doneCb?.onComplete(mode);
    }
  }

  private shortestAngle(a: number, b: number): number {
    return ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  }

  dispose(): void {
    this.cancel();
    this.group.removeFromParent();
    this.cable.geometry.dispose();
    this.cableMat.dispose();
    this.crateMat.dispose();
  }
}
