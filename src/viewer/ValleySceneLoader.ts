import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";
import { toPublicUrl } from "./CameraPresets.ts";
import { batchStaticWorld, buildInstancedBatches } from "./InstancedPropBuilder.ts";

export interface LoadedValley {
  group: THREE.Group;
  layout: ValleyLayout;
  cache: Map<string, GLTF>;
  loadedModelCount: number;
}

const STAGED_AT_BASECAMP: ModelPlacement[] = [
  { id: "stage_pickup", model: "public/models/trail_pickup.glb", x: -6.5, y: 3.0, z: 114, rotY: 0.25 },
  { id: "stage_buggy", model: "public/models/mud_buggy.glb", x: -2.0, y: 3.0, z: 119, rotY: -0.15 },
  { id: "stage_truck", model: "public/models/timber_truck.glb", x: 3.5, y: 3.0, z: 118, rotY: 0.08 },
  { id: "stage_crate", model: "public/models/supply_crate.glb", x: 11.5, y: 3.0, z: 113.5, rotY: 0.4 },
  { id: "stage_timber", model: "public/models/timber_bundle.glb", x: 12.2, y: 3.0, z: 116.5, rotY: Math.PI * 0.48 },
  { id: "stage_gear", model: "public/models/camp_gear_pack.glb", x: 10.2, y: 3.0, z: 113.2, rotY: -0.3 },
];

export class ValleySceneLoader {
  private readonly gltfLoader = new GLTFLoader();
  readonly cache = new Map<string, GLTF>();

  async loadGltf(relPath: string): Promise<GLTF> {
    const key = toPublicUrl(relPath);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const gltf = await this.gltfLoader.loadAsync(key);
    this.cache.set(key, gltf);
    return gltf;
  }

  async loadValley(onProgress?: (msg: string) => void): Promise<LoadedValley> {
    onProgress?.("Loading Pinefall Valley layout...");
    const res = await fetch(toPublicUrl("public/data/pinefall_valley_layout.json"));
    if (!res.ok) throw new Error(`Failed to fetch layout JSON: ${res.status}`);
    const layout = (await res.json()) as ValleyLayout;

    onProgress?.("Loading terrain & 23 hero assets...");
    const terrainGltf = await this.loadGltf(layout.terrainModel);
    await Promise.all(layout.assetManifest.map((p) => this.loadGltf(p)));

    const group = new THREE.Group();
    group.name = "pinefall_valley_world";

    // 1. Terrain & stylized turquoise water surface (2 draw calls)
    const terrainClone = terrainGltf.scene.clone(true);
    terrainClone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === "terrain_surface" && obj.material instanceof THREE.MeshStandardMaterial) {
        obj.material = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.92,
          metalness: 0.0,
          flatShading: true,
        });
        obj.receiveShadow = true;
        obj.castShadow = false;
      } else if (obj.name === "water_surface" && obj.material instanceof THREE.MeshStandardMaterial) {
        obj.material = new THREE.MeshStandardMaterial({
          color: 0x2aa8c0,
          roughness: 0.14,
          metalness: 0.12,
          transparent: true,
          opacity: 0.86,
        });
        obj.receiveShadow = true;
        obj.castShadow = false;
      }
    });
    group.add(terrainClone);

    // 2. Instanced wilderness props (290 transforms -> ~4-6 draw calls via THREE.InstancedMesh!)
    const instSpecs = [
      { key: "pine_tree_a", path: "public/models/pine_tree_a.glb", data: layout.instances.pine_tree_a, shadow: true },
      { key: "pine_tree_b", path: "public/models/pine_tree_b.glb", data: layout.instances.pine_tree_b, shadow: true },
      { key: "cliff_rock", path: "public/models/cliff_rock.glb", data: layout.instances.cliff_rock, shadow: true },
      { key: "fence_post_rail", path: "public/models/fence_post_rail.glb", data: layout.instances.fence_post_rail, shadow: true },
    ] as const;

    for (const spec of instSpecs) {
      const proto = this.cache.get(toPublicUrl(spec.path));
      if (!proto) continue;
      group.add(buildInstancedBatches(proto.scene, spec.data, spec.key, spec.shadow));
    }

    // 3. Static placed landmarks, hazards, wildlife & Basecamp staged hero vehicles/cargo (<= 5 draw calls)
    const rawPlaced = new THREE.Group();
    const placements: ModelPlacement[] = [
      ...layout.structures,
      ...layout.hazards,
      ...layout.wildlife,
      ...STAGED_AT_BASECAMP,
    ];
    for (const p of placements) {
      const gltf = this.cache.get(toPublicUrl(p.model));
      if (!gltf) continue;
      const inst = gltf.scene.clone(true);
      inst.position.set(p.x, p.y, p.z);
      inst.rotation.set(0, p.rotY, 0);
      if (p.scale && p.scale !== 1) inst.scale.setScalar(p.scale);
      rawPlaced.add(inst);
    }
    group.add(batchStaticWorld(rawPlaced, "valley_placed_static"));

    return {
      group,
      layout,
      cache: this.cache,
      loadedModelCount: this.cache.size,
    };
  }
}
