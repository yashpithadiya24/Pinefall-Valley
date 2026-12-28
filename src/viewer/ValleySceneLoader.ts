import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";
import { toPublicUrl } from "./CameraPresets.ts";
import { batchStaticWorld, buildInstancedBatches } from "./InstancedPropBuilder.ts";
import {
  createAnimatedWater,
  enhanceModelMaterials,
  getRoadTextures,
  loadTerrainPbrMaps,
  type EnhancedWater,
} from "./MaterialEnhancer.ts";

export interface CraneRig {
  id: string;
  x: number;
  z: number;
  turret: THREE.Object3D | null;
  hook: THREE.Object3D | null;
  baseTurretY: number;
  baseHookY: number;
}

export interface LoadedValley {
  group: THREE.Group;
  stagedVehiclesGroup: THREE.Group;
  foliageDetailGroup: THREE.Group;
  cranes: CraneRig[];
  layout: ValleyLayout;
  cache: Map<string, GLTF>;
  loadedModelCount: number;
  water: EnhancedWater;
}

const STAGED_BASECAMP_VEHICLES: ModelPlacement[] = [
  { id: "stage_pickup", model: "public/models/trail_pickup.glb", x: -6.5, y: 3.0, z: 114, rotY: 0.25 },
  { id: "stage_buggy", model: "public/models/mud_buggy.glb", x: -2.0, y: 3.0, z: 119, rotY: -0.15 },
  { id: "stage_truck", model: "public/models/timber_truck.glb", x: 3.5, y: 3.0, z: 118, rotY: 0.08 },
];

const STAGED_BASECAMP_PROPS: ModelPlacement[] = [
  { id: "stage_crate", model: "public/models/supply_crate.glb", x: 11.5, y: 3.0, z: 113.5, rotY: 0.4 },
  { id: "stage_timber", model: "public/models/timber_bundle.glb", x: 12.2, y: 3.0, z: 116.5, rotY: Math.PI * 0.48 },
  { id: "stage_gear", model: "public/models/camp_gear_pack.glb", x: 10.2, y: 3.0, z: 113.2, rotY: -0.3 },
];

// Rich woodland multiplicative tints calibrated to baked pine/bush albedo (spruce, pine, sunlit moss, cedar)
const PINE_TINTS = [0xffffff, 0xbcd6be, 0xa8c8bd, 0xe8dfa8, 0x9ab8a0, 0xc8dab8];
const BUSH_TINTS = [0xe8ecc8, 0xb0c8a0, 0x9cb490, 0xd4dca8, 0x8ea88c];
const GRASS_TINTS = [0xf2ecc0, 0xd0e2a8, 0xbfd498, 0xe6e0a0, 0xffffff];
const ROCK_TINTS = [0xf4ece0, 0xdadfe0, 0xe4dcd0, 0xc8ccd0, 0xeee6d8];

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

    onProgress?.("Loading terrain & 27 hero assets...");
    const [terrainGltf, pbr] = await Promise.all([
      this.loadGltf(layout.terrainModel),
      loadTerrainPbrMaps(),
      ...layout.assetManifest.map((p) => this.loadGltf(p)),
    ]);

    const group = new THREE.Group();
    group.name = "pinefall_valley_world";

    const roadTex = getRoadTextures();
    const water = createAnimatedWater();

    // 1. Smooth 129x129 CC0 PBR terrain, pure warm sandy-ochre road ribbon, animated water & horizon skirt
    const terrainClone = terrainGltf.scene.clone(true);
    terrainClone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === "terrain_surface") {
        obj.material = new THREE.MeshStandardMaterial({
          vertexColors: true,
          map: pbr.grassMap,
          normalMap: pbr.grassNormal,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughness: 0.96,
          metalness: 0.0,
          flatShading: false,
          envMapIntensity: 0.12,
        });
        obj.receiveShadow = true;
        obj.castShadow = false;
      } else if (obj.name === "road_surface") {
        obj.material = new THREE.MeshStandardMaterial({
          map: roadTex.map,
          bumpMap: roadTex.bumpMap,
          bumpScale: 0.12,
          roughnessMap: roadTex.roughnessMap,
          roughness: 0.95,
          metalness: 0.0,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          envMapIntensity: 0.12,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        obj.renderOrder = 1;
        obj.receiveShadow = true;
        obj.castShadow = false;
      } else if (obj.name === "water_surface") {
        obj.material = water.material;
        obj.renderOrder = 2;
        obj.receiveShadow = true;
        obj.castShadow = false;
      } else if (obj.name === "horizon_skirt") {
        obj.material = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.96,
          metalness: 0.0,
          envMapIntensity: 0.10,
          flatShading: true,
        });
        obj.receiveShadow = false;
        obj.castShadow = false;
      }
    });
    group.add(terrainClone);

    // 2. Instanced wilderness props (~2,300+ instances -> < 20 draw calls with per-instance tinting!)
    const instSpecs = [
      { key: "pine_tree_a", path: "public/models/pine_tree_a.glb", data: layout.instances.pine_tree_a, shadow: true, tints: PINE_TINTS, seed: 11 },
      { key: "pine_tree_b", path: "public/models/pine_tree_b.glb", data: layout.instances.pine_tree_b, shadow: true, tints: PINE_TINTS, seed: 29 },
      { key: "cliff_rock", path: "public/models/cliff_rock.glb", data: layout.instances.cliff_rock, shadow: true, tints: ROCK_TINTS, seed: 47 },
      { key: "fence_post_rail", path: "public/models/fence_post_rail.glb", data: layout.instances.fence_post_rail, shadow: true, tints: undefined, seed: 1 },
      { key: "bush_cluster", path: "public/models/bush_cluster.glb", data: layout.instances.bush_cluster, shadow: true, tints: BUSH_TINTS, seed: 61 },
      { key: "grass_tuft", path: "public/models/grass_tuft.glb", data: layout.instances.grass_tuft, shadow: false, tints: GRASS_TINTS, seed: 73 },
      { key: "wildflower_patch", path: "public/models/wildflower_patch.glb", data: layout.instances.wildflower_patch, shadow: false, tints: undefined, seed: 89 },
      { key: "roadside_stone", path: "public/models/roadside_stone.glb", data: layout.instances.roadside_stone, shadow: true, tints: ROCK_TINTS, seed: 97 },
    ] as const;

    const foliageDetailGroup = new THREE.Group();
    foliageDetailGroup.name = "foliage_detail_group";
    group.add(foliageDetailGroup);

    for (const spec of instSpecs) {
      const proto = this.cache.get(toPublicUrl(spec.path));
      if (!proto) continue;
      const batch = buildInstancedBatches(proto.scene, spec.data, spec.key, spec.shadow, spec.tints ? [...spec.tints] : undefined, spec.seed);
      if (spec.key === "grass_tuft" || spec.key === "wildflower_patch") {
        foliageDetailGroup.add(batch);
      } else {
        group.add(batch);
      }
    }

    // 3. Static placed landmarks, hazards, wildlife & Basecamp props (<= 5 draw calls)
    const addPlaced = (list: ModelPlacement[], label: string): THREE.Group => {
      const raw = new THREE.Group();
      for (const p of list) {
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
        raw.add(inst);
      }
      return batchStaticWorld(raw, label);
    };
    const staticStructures = layout.structures.filter((s) => s.role !== "crane");
    group.add(addPlaced([...staticStructures, ...layout.hazards, ...layout.wildlife, ...STAGED_BASECAMP_PROPS], "valley_placed_static"));

    // Keep the 4 cargo_crane nodes live so outpost arrival animates turret yaw & hook bob.
    const cranes: CraneRig[] = [];
    for (const s of layout.structures.filter((x) => x.role === "crane")) {
      const gltf = this.cache.get(toPublicUrl(s.model));
      if (!gltf) continue;
      const inst = gltf.scene.clone(true);
      inst.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material instanceof THREE.MeshStandardMaterial) o.material = o.material.clone();
        }
      });
      enhanceModelMaterials(inst);
      inst.position.set(s.x, s.y, s.z);
      inst.rotation.set(0, s.rotY, 0);
      const turret = inst.getObjectByName("crane_turret") ?? null;
      const boom = inst.getObjectByName("crane_boom") ?? null;
      const hook = inst.getObjectByName("crane_hook") ?? null;
      if (turret && boom) turret.attach(boom);
      if (boom && hook) boom.attach(hook);
      group.add(inst);
      cranes.push({
        id: s.id,
        x: s.x,
        z: s.z,
        turret,
        hook,
        baseTurretY: turret?.rotation.y ?? 0,
        baseHookY: hook?.position.y ?? 0,
      });
    }

    const stagedVehiclesGroup = addPlaced(STAGED_BASECAMP_VEHICLES, "valley_staged_vehicles");
    group.add(stagedVehiclesGroup);

    return { group, stagedVehiclesGroup, foliageDetailGroup, cranes, layout, cache: this.cache, loadedModelCount: this.cache.size, water };
  }
}
