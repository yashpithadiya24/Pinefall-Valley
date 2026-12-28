import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { VehicleConfig } from "../game/VehicleConfigs.ts";

export interface WheelRigItem {
  index: number;
  connX: number;
  connY: number;
  connZ: number;
  steerSuspPivot: THREE.Object3D;
  spinPivot: THREE.Object3D;
}

// Wraps exported GLB wheel nodes in steer/suspension + spin pivots so original right-wheel
// 180 deg Y rotations stay intact while both sides spin forward around local +X.
export function attachWheelRig(
  root: THREE.Group | null,
  nodeName: string,
  index: number,
  connX: number,
  connY: number,
  connZ: number,
  cfg: VehicleConfig,
): WheelRigItem | null {
  if (!root) return null;
  const node = root.getObjectByName(nodeName);
  if (!node || !node.parent) return null;
  const parent = node.parent;
  const steerSuspPivot = new THREE.Object3D();
  steerSuspPivot.name = `${nodeName}_steer_susp`;
  steerSuspPivot.position.set(
    connX,
    connY - (cfg.suspensionRestLength - cfg.suspensionNominalSag),
    connZ,
  );
  const spinPivot = new THREE.Object3D();
  spinPivot.name = `${nodeName}_spin`;
  node.position.set(0, 0, 0);
  spinPivot.add(node);
  steerSuspPivot.add(spinPivot);
  parent.add(steerSuspPivot);
  return { index, connX, connY, connZ, steerSuspPivot, spinPivot };
}

export function syncWheelRigs(
  rigs: WheelRigItem[],
  controller: RAPIER.DynamicRayCastVehicleController,
  restLength: number,
): void {
  for (const rig of rigs) {
    const susp = controller.wheelSuspensionLength(rig.index) ?? restLength;
    const steer = controller.wheelSteering(rig.index) ?? 0;
    const spin = controller.wheelRotation(rig.index) ?? 0;
    rig.steerSuspPivot.position.set(rig.connX, rig.connY - susp, rig.connZ);
    rig.steerSuspPivot.rotation.set(0, steer, 0);
    rig.spinPivot.rotation.set(spin, 0, 0);
  }
}
