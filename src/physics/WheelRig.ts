import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { VehicleConfig } from "../game/VehicleConfigs.ts";

export interface WheelRigItem {
  index: number;
  localX: number;
  localConnY: number;
  localZ: number;
  worldScale: number;
  steerSuspPivot: THREE.Object3D;
  spinPivot: THREE.Object3D;
}

// Wraps exported GLB wheel nodes inside the scaled modelRoot (scale = worldScale)
// so original right-wheel 180 deg Y rotations stay intact while both sides spin forward around +X.
export function attachWheelRig(
  root: THREE.Group | null,
  nodeName: string,
  index: number,
  localX: number,
  localConnY: number,
  localZ: number,
  cfg: VehicleConfig,
  worldScale: number,
): WheelRigItem | null {
  if (!root) return null;
  const node = root.getObjectByName(nodeName);
  if (!node || !node.parent) return null;
  const parent = node.parent;
  const steerSuspPivot = new THREE.Object3D();
  steerSuspPivot.name = `${nodeName}_steer_susp`;
  steerSuspPivot.position.set(
    localX,
    localConnY - (cfg.suspensionRestLength - cfg.suspensionNominalSag),
    localZ,
  );
  const spinPivot = new THREE.Object3D();
  spinPivot.name = `${nodeName}_spin`;
  node.position.set(0, 0, 0);
  spinPivot.add(node);
  steerSuspPivot.add(spinPivot);
  parent.add(steerSuspPivot);
  return { index, localX, localConnY, localZ, worldScale, steerSuspPivot, spinPivot };
}

// Aligns visual tire bottoms flush against live Rapier wheel contact distance (0.00 m visual gap).
export function syncWheelRigs(
  rigs: WheelRigItem[],
  controller: RAPIER.DynamicRayCastVehicleController,
  scaledRestLength: number,
  _scaledWheelRadius: number,
): void {
  for (const rig of rigs) {
    const suspWorld = controller.wheelSuspensionLength(rig.index) ?? scaledRestLength;
    const suspLocal = Math.max(0, suspWorld) / rig.worldScale;
    const steer = controller.wheelSteering(rig.index) ?? 0;
    const spin = controller.wheelRotation(rig.index) ?? 0;
    rig.steerSuspPivot.position.set(rig.localX, rig.localConnY - suspLocal, rig.localZ);
    rig.steerSuspPivot.rotation.set(0, steer, 0);
    rig.spinPivot.rotation.set(spin, 0, 0);
  }
}
