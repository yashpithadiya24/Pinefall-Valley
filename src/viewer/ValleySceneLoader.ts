import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";
import { toPublicUrl } from "./CameraPresets.ts";
import { batchStaticWorld, buildInstancedBatches } from "./InstancedPropBuilder.ts";
import {
  createAnimatedWater,
  enhanceModelMaterials,
  getRoadTextures,
  getTerrainDetailTexture,
  type EnhancedWater,
} from "./MaterialEnhancer.ts";

export interface LoadedValley {
  group: THREE.Group;
  layout: ValleyLayout;
  cache: Map<string, GLTF>;
  loadedModelCount: number;
  water: EnhancedWater;
}

const STAGED_AT_BASECAMP: ModelPlacement[] = [
  { id: "stage_pickup", model: "public/models/trail_pickup.glb", x: -6.5, y: 3.0, z: 114, rotY: 0.25 },
  { id: "stage_buggy", model: "public/models/mud_buggy.glb", x: -2.0, y: 3.0, z: 119, rotY: -0.15 },
  { id: "stage_truck", model: "public/models/timber_truck.glb", x: 3.5, y: 3.0, z: 118, rotY: 0.08 },
  { id: "stage_crate", model: "public/models/supply_crate.glb", x: 11.5, y: 3.0, z: 113.5, rotY: 0.4 },
  { id: "stage_timber", model: "public/models/timber_bundle.glb", x: 12.2, y: 3.0, z: 116.5, rotY: Math.PI * 0.48 },
  { id: "stage_gear", model: "public/models/camp_gear_pack.glb", x: 10.2, y: 3.0, z: 113.2, rotY: -0.3 },
];

// Subtle per-instance multiplicative tints (deep pine, olive-sunlit, blue-spruce; warm/cool rock)
const PINE_TINTS = [0xffffff, 0xe8f2d8, 0xd8ead8, 0xf2f4d4, 0xd2e6e0, 0xe4ead0];
const ROCK_TINTS = [0xffffff, 0xf6efe2, 0xe4e8ea, 0xeee6d8, 0xdedbd4];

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

    const roadTex = getRoadTextures();
    const detailTex = getTerrainDetailTexture();
    const water = createAnimatedWater();

    // 1. Terrain, smooth road ribbon, animated turquoise water & distant mountain horizon skirt
    const terrainClone = terrainGltf.scene.clone(true);
    terrainClone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === "terrain_surface") {
        obj.material = new THREE.MeshStandardMaterial({
          vertexColors: true,
          bumpMap: detailTex,
          bumpScale: 0.08,
          roughnessMap: detailTex,
          roughness: 0.96,
          metalness: 0.0,
          flatShading: true,
          envMapIntensity: 0.45,
        });
        obj.receiveShadow = true;
        obj.castShadow = false;
      } else if (obj.name === "road_surface") {
        obj.material = new THREE.MeshStandardMaterial({
          map: roadTex.map,
          bumpMap: roadTex.bumpMap,
          bumpScale: 0.09,
          roughnessMap: roadTex.roughnessMap,
          roughness: 0.92,
          metalness: 0.0,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        obj.receiveShadow = true;
        obj.castShadow = false;
      } else if (obj.name === "water_surface") {
        obj.material = water.material;
        obj.receiveShadow = true;
        obj.castShadow = false;
      } else if (obj.name === "horizon_skirt") {
        obj.material = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.96,
          metalness: 0.0,
          flatShading: true,
          envMapIntensity: 0.35,
        });
        obj.receiveShadow = false;
        obj.castShadow = false;
      }
    });
    group.add(terrainClone);

    // 2. Instanced wilderness props (~530 instances -> ~4 draw calls with per-instance color variation!)
    const instSpecs = [
      { key: "pine_tree_a", path: "public/models/pine_tree_a.glb", data: layout.instances.pine_tree_a, tints: PINE_TINTS, seed: 11 },
      { key: "pine_tree_b", path: "public/models/pine_tree_b.glb", data: layout.instances.pine_tree_b, tints: PINE_TINTS, seed: 29 },
      { key: "cliff_rock", path: "public/models/cliff_rock.glb", data: layout.instances.cliff_rock, tints: ROCK_TINTS, seed: 47 },
      { key: "fence_post_rail", path: "public/models/fence_post_rail.glb", data: layout.instances.fence_post_rail, tints: undefined, seed: 1 },
    ] as const;

    for (const spec of instSpecs) {
      const proto = this.cache.get(toPublicUrl(spec.path));
      if (!proto) continue;
      group.add(buildInstancedBatches(proto.scene, spec.data, spec.key, true, spec.tints ? [...spec.tints] : undefined, spec.seed));
    }

    // 3. Static placed landmarks, hazards, wildlife & Basecamp staged vehicles (<= 5 draw calls)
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
      inst.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
          o.material = o.material.clone();
        }
      });
      enhanceModelMaterials(inst, { warmWindows: p.role === "outpost" });
      inst.position.set(p.x, p.y, p.z);
      inst.rotation.set(0, p.rotY, 0);
      if (p.scale && p.scale !== 1) inst.scale.setScalar(p.scale);
      rawPlaced.add(inst);
    }
    group.add(batchStaticWorld(rawPlaced, "valley_placed_static"));

    return { group, layout, cache: this.cache, loadedModelCount: this.cache.size, water };
  }
}
