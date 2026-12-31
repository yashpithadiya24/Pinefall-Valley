import * as THREE from "three";
import type { AccessoryId } from "../core/EventBus.ts";
import { ACCESSORY_CONFIGS } from "../game/Accessories.ts";
import type { PaintId } from "../game/PaintSwatches.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import type { MountainVehicleId } from "./MountainTypes.ts";
import { MOUNTAIN_ACCESSORY_ANCHORS } from "./MountainVehicles.ts";

export interface MountainMetaStore {
  coins: number;
  sandboxAll: boolean;
  unlocked: Set<MountainVehicleId>;
  upgrades: { mudTires: 0 | 1 | 2 | 3; cargoStraps: 0 | 1 | 2 | 3; turboLowGear: 0 | 1 | 2 | 3 };
  paints: Record<MountainVehicleId, PaintId>;
  unlockedAcc: Set<AccessoryId>;
  equippedAcc: Record<MountainVehicleId, AccessoryId[]>;
}

export function createDefaultMountainStore(): MountainMetaStore {
  return {
    coins: 120,
    sandboxAll: false,
    unlocked: new Set<MountainVehicleId>(["kei_climber"]),
    upgrades: { mudTires: 0, cargoStraps: 0, turboLowGear: 0 },
    paints: { kei_climber: "classic", mountain_jeep: "classic", alpine_lorry: "classic" },
    unlockedAcc: new Set<AccessoryId>(),
    equippedAcc: { kei_climber: [], mountain_jeep: [], alpine_lorry: [] },
  };
}

export async function syncMountainAccessories(
  loader: ValleySceneLoader,
  id: MountainVehicleId,
  equipped: readonly AccessoryId[],
  root: THREE.Group | null,
): Promise<void> {
  if (!root) return;
  root.getObjectByName("vehicle_accessories_group")?.removeFromParent();
  if (equipped.length === 0) return;
  const grp = new THREE.Group();
  grp.name = "vehicle_accessories_group";
  for (const accId of equipped) {
    const gltf = await loader.loadGltf(ACCESSORY_CONFIGS[accId].modelPath);
    const raw = gltf.scene.clone(true);
    enhanceModelMaterials(raw);
    const b = batchStaticWorld(raw, `macc_${accId}`);
    const a = MOUNTAIN_ACCESSORY_ANCHORS[id][accId];
    b.position.set(a.x, a.y, a.z);
    b.scale.setScalar(a.scale);
    grp.add(b);
  }
  root.add(grp);
}

export const LEGACY_TO_MOUNTAIN_ID = {
  trail_pickup: "kei_climber",
  mud_buggy: "mountain_jeep",
  timber_truck: "alpine_lorry",
} as const;
