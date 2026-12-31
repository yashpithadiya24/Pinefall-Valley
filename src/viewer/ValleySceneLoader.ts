import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";
import { CHECKPOST_MODEL_PATHS } from "../game/CheckpostSpecs.ts";
import { buildLiveBarge, type LiveBargeRig } from "./BargeMeshBuilder.ts";
import { toPublicUrl } from "./CameraPresets.ts";
import { batchStaticWorld, buildInstancedBatches, collectFoliageChunks, type FoliageChunkEntry } from "./InstancedPropBuilder.ts";
import {
  buildLiveBridgeSegment, buildLiveCrane, buildLiveMudPuddles, buildLiveWildlife,
  type CraneRig, type LiveBridgePlank, type LiveMudRig, type LiveWildlifeRig,
} from "./LivePropsBuilder.ts";
import {
  createAnimatedWater, enhanceModelMaterials, getRoadTextures, loadTerrainPbrMaps, type EnhancedWater,
} from "./MaterialEnhancer.ts";

export type { CraneRig, LiveBargeRig, LiveBridgePlank, LiveMudRig, LiveWildlifeRig };

export interface LoadedValley {
  group: THREE.Group;
  stagedVehiclesGroup: THREE.Group;
  foliageDetailGroup: THREE.Group;
  foliageChunks: FoliageChunkEntry[];
  pineShadowMeshes: THREE.Mesh[];
  bargeRig: LiveBargeRig | null;
  cranes: CraneRig[];
  bridgePlanks: LiveBridgePlank[];
  mudRig: LiveMudRig | null;
  wildlifeRigs: LiveWildlifeRig[];
  layout: ValleyLayout;
  cache: Map<string, GLTF>;
  loadedModelCount: number;
  water: EnhancedWater;
}

const STAGED_BASECAMP_VEHICLES: ModelPlacement[] = [
  { id: "stage_pickup", model: "public/models/trail_pickup.glb", x: -6.5, y: 3.0, z: 170, rotY: 0.25 },
  { id: "stage_buggy", model: "public/models/mud_buggy.glb", x: -2.0, y: 3.0, z: 175, rotY: -0.15 },
  { id: "stage_truck", model: "public/models/timber_truck.glb", x: 3.5, y: 3.0, z: 174, rotY: 0.08 },
];

const STAGED_BASECAMP_PROPS: ModelPlacement[] = [
  { id: "stage_crate", model: "public/models/supply_crate.glb", x: 11.5, y: 3.0, z: 169.5, rotY: 0.4 },
  { id: "stage_timber", model: "public/models/timber_bundle.glb", x: 12.2, y: 3.0, z: 172.5, rotY: Math.PI * 0.48 },
  { id: "stage_gear", model: "public/models/camp_gear_pack.glb", x: 10.2, y: 3.0, z: 169.2, rotY: -0.3 },
];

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

  async loadValley(onProgress?: (msg: string) => void, opts?: { includeDynamicSetPieces?: boolean }): Promise<LoadedValley> {
    const includeDyn = opts?.includeDynamicSetPieces ?? true;
    onProgress?.("Loading Pinefall Valley layout...");
    const res = await fetch(toPublicUrl("public/data/pinefall_valley_layout.json"));
    if (!res.ok) throw new Error(`Failed to fetch layout JSON: ${res.status}`);
    const layout = (await res.json()) as ValleyLayout;

    onProgress?.("Loading terrain & 39 hero assets...");
    const [terrainGltf, pbr] = await Promise.all([
      this.loadGltf(layout.terrainModel),
      loadTerrainPbrMaps(),
      ...layout.assetManifest.map((p) => this.loadGltf(p)),
      ...CHECKPOST_MODEL_PATHS.map((p) => this.loadGltf(p)),
    ]);

    const group = new THREE.Group();
    group.name = "pinefall_valley_world";
    const roadTex = getRoadTextures();
    const water = createAnimatedWater();

    // 1. Smooth 193x193 CC0 PBR terrain, elevated road ribbon (+0.07 m), welded water & skirt
    const terrainClone = terrainGltf.scene.clone(true);
    terrainClone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === "terrain_surface") {
        obj.material = new THREE.MeshStandardMaterial({
          vertexColors: true, map: pbr.grassMap, normalMap: pbr.grassNormal,
          normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.96, metalness: 0.0,
          flatShading: false, envMapIntensity: 0.12,
        });
        obj.receiveShadow = true; obj.castShadow = false;
      } else if (obj.name === "road_surface") {
        obj.material = new THREE.MeshStandardMaterial({
          map: roadTex.map, bumpMap: roadTex.bumpMap, bumpScale: 0.12,
          roughnessMap: roadTex.roughnessMap, roughness: 0.95, metalness: 0.0,
          vertexColors: true, transparent: true, depthWrite: false, envMapIntensity: 0.12,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        });
        obj.renderOrder = 1; obj.receiveShadow = true; obj.castShadow = false;
      } else if (obj.name === "water_surface") {
        obj.material = water.material; obj.renderOrder = 2; obj.receiveShadow = true; obj.castShadow = false;
      } else if (obj.name === "horizon_skirt") {
        obj.material = new THREE.MeshStandardMaterial({
          vertexColors: true, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.10, flatShading: true,
        });
        obj.receiveShadow = false; obj.castShadow = false;
      }
    });
    group.add(terrainClone);

    // 2. 6x6 spatially chunked frustum-culled forest & undergrowth layers across 480x480 m.
    const instSpecs = [
      { key: "pine_tree_a", path: "public/models/pine_tree_a.glb", data: layout.instances.pine_tree_a, shadow: true, tints: PINE_TINTS, seed: 11, grid: 6 },
      { key: "pine_tree_b", path: "public/models/pine_tree_b.glb", data: layout.instances.pine_tree_b, shadow: true, tints: PINE_TINTS, seed: 29, grid: 6 },
      { key: "cliff_rock", path: "public/models/cliff_rock.glb", data: layout.instances.cliff_rock, shadow: true, tints: ROCK_TINTS, seed: 47, grid: 1 },
      { key: "fence_post_rail", path: "public/models/fence_post_rail.glb", data: layout.instances.fence_post_rail, shadow: true, tints: undefined, seed: 1, grid: 1 },
      { key: "bush_cluster", path: "public/models/bush_cluster.glb", data: layout.instances.bush_cluster, shadow: false, tints: BUSH_TINTS, seed: 61, grid: 6 },
      { key: "grass_tuft", path: "public/models/grass_tuft.glb", data: layout.instances.grass_tuft, shadow: false, tints: GRASS_TINTS, seed: 73, grid: 6 },
      { key: "wildflower_patch", path: "public/models/wildflower_patch.glb", data: layout.instances.wildflower_patch, shadow: false, tints: undefined, seed: 89, grid: 6 },
      { key: "roadside_stone", path: "public/models/roadside_stone.glb", data: layout.instances.roadside_stone, shadow: false, tints: ROCK_TINTS, seed: 97, grid: 6 },
    ] as const;

    const foliageDetailGroup = new THREE.Group();
    foliageDetailGroup.name = "foliage_detail_group";
    group.add(foliageDetailGroup);
    const pineShadowMeshes: THREE.Mesh[] = [];
    const foliageChunks: FoliageChunkEntry[] = [];

    for (const spec of instSpecs) {
      const proto = this.cache.get(toPublicUrl(spec.path));
      if (!proto) continue;
      const batch = buildInstancedBatches(proto.scene, spec.data, spec.key, spec.shadow, spec.tints ? [...spec.tints] : undefined, spec.seed, spec.grid);
      if (spec.grid > 1) foliageChunks.push(...collectFoliageChunks(batch, spec.key));
      if (spec.key === "pine_tree_a" || spec.key === "pine_tree_b") {
        batch.traverse((m) => { if (m instanceof THREE.Mesh) pineShadowMeshes.push(m); });
      }
      if (spec.key === "grass_tuft" || spec.key === "wildflower_patch") foliageDetailGroup.add(batch);
      else group.add(batch);
    }

    // 3. Static placed landmarks & live mutating props (cranes, bridges, mud, wildlife, river barge).
    const staticRaw = new THREE.Group();
    const appendStatic = (p: ModelPlacement) => {
      const gltf = this.cache.get(toPublicUrl(p.model));
      if (!gltf) return;
      const inst = gltf.scene.clone(true);
      inst.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) o.material = o.material.clone();
      });
      enhanceModelMaterials(inst, { warmWindows: p.role === "outpost" || p.role === "watchtower" || (p.role?.startsWith("checkpost_") ?? false) });
      inst.position.set(p.x, p.y, p.z); inst.rotation.set(0, p.rotY, 0);
      if (p.scale && p.scale !== 1) inst.scale.setScalar(p.scale);
      staticRaw.add(inst);
    };

    const cranes: CraneRig[] = [];
    let bargeRig: LiveBargeRig | null = null;
    for (const s of layout.structures) {
      if (s.role === "crane") {
        const g = this.cache.get(toPublicUrl(s.model));
        if (!g) continue;
        const rig = buildLiveCrane(g.scene, s, staticRaw);
        if (rig.turret?.parent) group.add(rig.turret.parent);
        cranes.push(rig);
      } else if (s.role === "ferry") {
        const g = this.cache.get(toPublicUrl(s.model));
        if (!g) continue;
        bargeRig = buildLiveBarge(g.scene, s);
        group.add(bargeRig.group);
      } else if (s.role === "steel_bridge" && !includeDyn) {
        continue;
      } else appendStatic(s);
    }

    const bridgePlanks: LiveBridgePlank[] = [];
    const mudPlacements: ModelPlacement[] = [];
    for (const h of layout.hazards) {
      if (h.role === "bridge") {
        const g = this.cache.get(toPublicUrl(h.model));
        if (!g) continue;
        for (const pl of buildLiveBridgeSegment(g.scene, h, staticRaw)) {
          const wrap = (pl.pivot.userData as { worldWrapper?: THREE.Group }).worldWrapper;
          if (wrap) group.add(wrap);
          bridgePlanks.push(pl);
        }
      } else if (h.role === "mud") mudPlacements.push(h);
      else if (!includeDyn && (h.role === "barricade" || h.role === "gorge_sawhorse" || h.role === "boulder")) continue;
      else appendStatic(h);
    }

    const mudProto = this.cache.get(toPublicUrl("public/models/mud_rut_patch.glb"));
    const mudRig = mudProto && mudPlacements.length > 0 ? buildLiveMudPuddles(mudProto.scene, mudPlacements, staticRaw) : null;
    if (mudRig) group.add(mudRig.group);

    const wildlifeRigs: LiveWildlifeRig[] = [];
    for (const w of layout.wildlife) {
      const g = this.cache.get(toPublicUrl(w.model));
      if (!g) continue;
      const rig = buildLiveWildlife(g.scene, w);
      group.add(rig.group);
      wildlifeRigs.push(rig);
    }
    for (const p of STAGED_BASECAMP_PROPS) appendStatic(p);
    group.add(batchStaticWorld(staticRaw, "valley_placed_static"));

    const stagedRaw = new THREE.Group();
    for (const p of STAGED_BASECAMP_VEHICLES) {
      const g = this.cache.get(toPublicUrl(p.model));
      if (!g) continue;
      const inst = g.scene.clone(true);
      enhanceModelMaterials(inst);
      inst.position.set(p.x, p.y, p.z); inst.rotation.set(0, p.rotY, 0);
      stagedRaw.add(inst);
    }
    const stagedVehiclesGroup = batchStaticWorld(stagedRaw, "valley_staged_vehicles");
    group.add(stagedVehiclesGroup);

    return { group, stagedVehiclesGroup, foliageDetailGroup, foliageChunks, pineShadowMeshes, bargeRig, cranes, bridgePlanks, mudRig, wildlifeRigs, layout, cache: this.cache, loadedModelCount: this.cache.size, water };
  }
}
