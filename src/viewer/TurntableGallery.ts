import * as THREE from "three";
import { assetDisplayName, isSpecialNodeName } from "./CameraPresets.ts";
import { enhanceModelMaterials } from "./MaterialEnhancer.ts";
import type { ValleySceneLoader } from "./ValleySceneLoader.ts";

export interface AssetInspectionInfo {
  name: string;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  triangles: number;
  meshes: number;
  specialNodes: string[];
}

export class TurntableGallery {
  readonly group = new THREE.Group();
  private readonly holder = new THREE.Group();
  private readonly loader: ValleySceneLoader;
  private activeModel: THREE.Object3D | null = null;
  private spinEnabled = true;

  constructor(loader: ValleySceneLoader) {
    this.loader = loader;
    this.group.name = "turntable_gallery";

    // Clean warm-stone studio plinth disc grounded at Y = 0
    const discGeo = new THREE.CylinderGeometry(5.8, 6.1, 0.24, 48);
    const discMat = new THREE.MeshStandardMaterial({ color: 0xe6decb, roughness: 0.85, metalness: 0.02 });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = -0.12;
    disc.receiveShadow = true;
    this.group.add(disc);

    const grid = new THREE.GridHelper(11, 11, 0xb8aa92, 0xd4c9b2);
    grid.position.y = 0.002;
    this.group.add(grid);
    this.group.add(this.holder);
  }

  setSpin(enabled: boolean): void {
    this.spinEnabled = enabled;
  }

  update(dt: number): void {
    if (this.spinEnabled && this.activeModel) {
      this.holder.rotation.y += dt * 0.42;
    }
  }

  async showAsset(relPath: string): Promise<{ info: AssetInspectionInfo; frameDist: number; centerY: number }> {
    const gltf = await this.loader.loadGltf(relPath);
    if (this.activeModel) {
      this.holder.remove(this.activeModel);
      this.activeModel = null;
    }
    this.holder.rotation.set(0, 0, 0);

    const model = gltf.scene.clone(true);
    let triangles = 0;
    let meshes = 0;
    const specialSet = new Set<string>();

    model.traverse((obj) => {
      if (obj.name && isSpecialNodeName(obj.name)) {
        specialSet.add(obj.name);
      }
      if (obj instanceof THREE.Mesh) {
        meshes += 1;
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material = obj.material.clone();
        }
        const geo = obj.geometry;
        triangles += geo.index ? geo.index.count / 3 : geo.getAttribute("position").count / 3;
      }
    });
    enhanceModelMaterials(model, { warmWindows: relPath.includes("ranger_outpost") });

    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // Recenter on turntable X=0, Z=0 while preserving bottom grounded on Y=0
    model.position.set(-center.x, -box.min.y, -center.z);
    this.holder.add(model);
    this.activeModel = model;

    const maxDim = Math.max(size.x, size.y, size.z, 1);
    const frameDist = maxDim * 1.95 + 1.4;
    const centerY = size.y * 0.46;

    return {
      info: {
        name: assetDisplayName(relPath),
        sizeX: +size.x.toFixed(2),
        sizeY: +size.y.toFixed(2),
        sizeZ: +size.z.toFixed(2),
        triangles: Math.round(triangles),
        meshes,
        specialNodes: Array.from(specialSet).sort(),
      },
      frameDist,
      centerY,
    };
  }
}
