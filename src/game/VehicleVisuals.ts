import * as THREE from "three";
import type { RecoveryReason } from "../core/EventBus.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";

export async function loadVehicleMesh(
  loader: ValleySceneLoader,
  modelPath: string,
): Promise<THREE.Group> {
  const gltf = await loader.loadGltf(modelPath);
  const root = gltf.scene.clone(true);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material instanceof THREE.MeshStandardMaterial) {
        o.material = o.material.clone();
      }
    }
  });
  enhanceModelMaterials(root);
  return root;
}

export function resolveRecoveryTarget(
  physics: PhysicsWorld,
  pos: THREE.Vector3,
  quat: THREE.Quaternion,
  reason: RecoveryReason,
): { x: number; y: number; z: number; yaw: number } {
  if (reason === "water") {
    return physics.findNearestSafeRoadPoint(pos.x, pos.z);
  }
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
  return {
    x: pos.x,
    y: Math.max(pos.y, physics.sampleGroundHeight(pos.x, pos.z)),
    z: pos.z,
    yaw: Math.atan2(fwd.x, fwd.z),
  };
}
