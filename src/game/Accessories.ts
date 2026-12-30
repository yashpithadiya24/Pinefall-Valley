import * as THREE from "three";
import type { AccessoryId, VehicleId } from "../core/EventBus.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";

export interface AccessoryConfig {
  id: AccessoryId;
  label: string;
  shortLabel: string;
  modelPath: string;
  costCoins: number;
  perkLabel: string;
}

export interface AccessoryAnchor {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export const ACCESSORY_ORDER: readonly AccessoryId[] = [
  "roof_lightbar",
  "snorkel_exhaust",
  "heavy_bullbar",
];

export const ACCESSORY_CONFIGS: Record<AccessoryId, AccessoryConfig> = {
  roof_lightbar: {
    id: "roof_lightbar",
    label: "Roof Lightbar",
    shortLabel: "Lightbar",
    modelPath: "public/models/roof_lightbar.glb",
    costCoins: 200,
    perkLabel: "Wider, brighter storm beam",
  },
  snorkel_exhaust: {
    id: "snorkel_exhaust",
    label: "Overland Snorkel",
    shortLabel: "Snorkel",
    modelPath: "public/models/snorkel_exhaust.glb",
    costCoins: 250,
    perkLabel: "-40% mud-rut drag penalty",
  },
  heavy_bullbar: {
    id: "heavy_bullbar",
    label: "Heavy Bullbar",
    shortLabel: "Bullbar",
    modelPath: "public/models/heavy_bullbar.glb",
    costCoins: 300,
    perkLabel: "Smash anytime · -50% shock",
  },
};

// Calibrated from vehicle GLB node bounds (unscaled vehicle-local Y-up space, +Z forward).
export const ACCESSORY_ANCHORS: Record<VehicleId, Record<AccessoryId, AccessoryAnchor>> = {
  trail_pickup: {
    roof_lightbar: { x: 0, y: 1.74, z: 0.24, scale: 0.94 },
    snorkel_exhaust: { x: -0.83, y: 0.82, z: 0.62, scale: 0.80 },
    heavy_bullbar: { x: 0, y: 0.40, z: 2.05, scale: 1.00 },
  },
  mud_buggy: {
    roof_lightbar: { x: 0, y: 1.73, z: 0.44, scale: 0.86 },
    snorkel_exhaust: { x: -0.71, y: 0.90, z: 0.60, scale: 0.74 },
    heavy_bullbar: { x: 0, y: 0.48, z: 1.82, scale: 0.88 },
  },
  timber_truck: {
    roof_lightbar: { x: 0, y: 2.45, z: 1.36, scale: 1.08 },
    snorkel_exhaust: { x: -0.96, y: 1.35, z: 1.54, scale: 0.96 },
    heavy_bullbar: { x: 0, y: 0.48, z: 3.10, scale: 1.15 },
  },
};

export interface AccessoryPerks {
  floodlightBoost: boolean;
  mudDragPenaltyMult: number;
  bullbarEquipped: boolean;
  collisionShockMult: number;
}

export function computeAccessoryPerks(equipped: readonly AccessoryId[]): AccessoryPerks {
  const has = (id: AccessoryId) => equipped.includes(id);
  const bullbar = has("heavy_bullbar");
  return {
    floodlightBoost: has("roof_lightbar"),
    mudDragPenaltyMult: has("snorkel_exhaust") ? 0.60 : 1.0,
    bullbarEquipped: bullbar,
    collisionShockMult: bullbar ? 0.50 : 1.0,
  };
}

export function isValidAccessoryId(v: unknown): v is AccessoryId {
  return v === "roof_lightbar" || v === "snorkel_exhaust" || v === "heavy_bullbar";
}

/** Attaches or replaces equipped Pass 2A accessory .glb meshes on a vehicle root node. */
export async function syncVehicleAccessories(
  loader: ValleySceneLoader,
  modelRoot: THREE.Group | null,
  vehicleId: VehicleId,
  equipped: readonly AccessoryId[],
): Promise<void> {
  if (!modelRoot) return;
  const prev = modelRoot.getObjectByName("vehicle_accessories_group");
  if (prev) prev.removeFromParent();
  if (equipped.length === 0) return;

  const group = new THREE.Group();
  group.name = "vehicle_accessories_group";
  for (const id of equipped) {
    const cfg = ACCESSORY_CONFIGS[id];
    const anchor = ACCESSORY_ANCHORS[vehicleId][id];
    const gltf = await loader.loadGltf(cfg.modelPath);
    const raw = gltf.scene.clone(true);
    raw.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
        o.material = o.material.clone();
      }
    });
    enhanceModelMaterials(raw);
    const batched = batchStaticWorld(raw, `acc_${id}`);
    batched.position.set(anchor.x, anchor.y, anchor.z);
    batched.scale.setScalar(anchor.scale);
    batched.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = false; } });
    group.add(batched);
  }
  modelRoot.add(group);
}

