import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import type { ValleyProjectsStore } from "./ValleyProjectsStore.ts";

function quatY(rotY: number): RAPIER.Quaternion { const h = rotY * 0.5; return { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }; }
function rotXZ(lx: number, lz: number, r: number): [number, number] { return [lx * Math.cos(r) + lz * Math.sin(r), -lx * Math.sin(r) + lz * Math.cos(r)]; }

export class RebuildWorldController {
  private readonly scene: THREE.Scene;
  private readonly physics: PhysicsWorld;
  private readonly store: ValleyProjectsStore;
  private readonly bridgeGroup = new THREE.Group();
  private readonly sawhorseGroup = new THREE.Group();
  private readonly piersGroup = new THREE.Group();
  private readonly rockslideGroup = new THREE.Group();
  private readonly basecampUpgradeGroup = new THREE.Group();
  private bridgeBodies: RAPIER.RigidBody[] = [];
  private sawhorseBodies: RAPIER.RigidBody[] = [];
  private rockslideBodies: RAPIER.RigidBody[] = [];
  private bridgePlacement: ModelPlacement | null = null;
  private sawhorsePlacements: ModelPlacement[] = [];
  private rockslidePlacements: ModelPlacement[] = [];

  constructor(scene: THREE.Scene, loader: ValleySceneLoader, layout: ValleyLayout, physics: PhysicsWorld, store: ValleyProjectsStore) {
    this.scene = scene;
    this.physics = physics;
    this.store = store;
    this.bridgeGroup.name = "rebuild_east_gorge_bridge";
    this.sawhorseGroup.name = "rebuild_gorge_sawhorses";
    this.piersGroup.name = "rebuild_gorge_piers";
    this.rockslideGroup.name = "rebuild_summit_rockslide";
    this.basecampUpgradeGroup.name = "rebuild_basecamp_overhaul";
    scene.add(this.piersGroup, this.bridgeGroup, this.sawhorseGroup, this.rockslideGroup, this.basecampUpgradeGroup);

    this.bridgePlacement = layout.structures.find((s) => s.role === "steel_bridge") ?? null;
    this.sawhorsePlacements = layout.hazards.filter((h) => h.role === "gorge_sawhorse");
    this.rockslidePlacements = layout.hazards.filter((h) => h.role === "boulder");

    this.buildStaticPiers();
    this.buildBasecampDecor(layout);
    this.loadMeshes(loader);
    this.syncAll();
  }

  private buildStaticPiers(): void {
    if (!this.bridgePlacement) return;
    const p = this.bridgePlacement;
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x86817a, roughness: 0.94, metalness: 0.0 });
    for (const sgn of [-1, 1]) {
      const [ox, oz] = rotXZ(0, sgn * 5.85, p.rotY);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(5.1, 4.4, 1.4), pierMat);
      mesh.position.set(p.x + ox, p.y - 2.05, p.z + oz);
      mesh.rotation.y = p.rotY;
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.piersGroup.add(mesh);
    }
  }

  private buildBasecampDecor(layout: ValleyLayout): void {
    const camp = layout.outposts.find((o) => o.id === "basecamp");
    const bx = camp?.x ?? 0; const by = camp?.y ?? 3.0; const bz = camp?.z ?? 172;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.65, metalness: 0.45 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff0b8, emissive: 0xffc65a, emissiveIntensity: 1.8, roughness: 0.2 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xd9482e, roughness: 0.72, side: THREE.DoubleSide });
    for (const [dx, dz] of [[-9.5, -8.5], [9.5, -8.5], [-9.5, 8.5], [9.5, 8.5]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 8), poleMat);
      pole.position.set(bx + dx, by + 2.6, bz + dz);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.36), lampMat);
      lamp.position.set(bx + dx, by + 5.25, bz + dz);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.0), flagMat);
      banner.position.set(bx + dx + (dx < 0 ? 0.65 : -0.65), by + 3.6, bz + dz);
      this.basecampUpgradeGroup.add(pole, lamp, banner);
    }
  }

  private loadMeshes(loader: ValleySceneLoader): void {
    const addClone = (p: ModelPlacement, target: THREE.Group) => {
      const pathKey = "/" + p.model.replace(/^public\//, "");
      const g = loader.cache.get(pathKey);
      if (!g) return;
      const raw = g.scene.clone(true);
      enhanceModelMaterials(raw);
      const batched = batchStaticWorld(raw, p.id);
      batched.position.set(p.x, p.y, p.z);
      batched.rotation.set(0, p.rotY, 0);
      if (p.scale && p.scale !== 1) batched.scale.setScalar(p.scale);
      batched.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
      target.add(batched);
    };
    if (this.bridgePlacement) addClone(this.bridgePlacement, this.bridgeGroup);
    for (const s of this.sawhorsePlacements) addClone(s, this.sawhorseGroup);
    for (const r of this.rockslidePlacements) addClone(r, this.rockslideGroup);
  }

  private clearBodies(list: RAPIER.RigidBody[]): void {
    for (const b of list) { try { this.physics.world.removeRigidBody(b); } catch { /* ignore */ } }
    list.length = 0;
  }

  syncAll(): void {
    const bridgeBuilt = this.store.isBuilt("east_gorge_bridge");
    this.bridgeGroup.visible = bridgeBuilt;
    this.sawhorseGroup.visible = !bridgeBuilt;
    this.clearBodies(this.bridgeBodies);
    this.clearBodies(this.sawhorseBodies);

    if (bridgeBuilt && this.bridgePlacement) {
      const p = this.bridgePlacement;
      const deckTopY = p.y + 0.72;
      const deckB = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, deckTopY - 0.2, p.z).setRotation(quatY(p.rotY)));
      this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(2.15, 0.2, 6.1).setFriction(1.05), deckB);
      this.bridgeBodies.push(deckB);
      for (const side of [-2.18, 2.18]) {
        const [rx, rz] = rotXZ(side, 0, p.rotY);
        const railB = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x + rx, deckTopY + 1.2, p.z + rz).setRotation(quatY(p.rotY)));
        this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.16, 1.2, 5.95).setFriction(0.5), railB);
        this.bridgeBodies.push(railB);
      }
    } else if (!bridgeBuilt) {
      for (const s of this.sawhorsePlacements) {
        const b = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(s.x, s.y + 0.475, s.z).setRotation(quatY(s.rotY)));
        this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(1.6, 0.55, 0.45).setFriction(0.7), b);
        this.sawhorseBodies.push(b);
      }
    }

    const slideCleared = this.store.isBuilt("summit_rockslide");
    this.rockslideGroup.visible = !slideCleared;
    this.clearBodies(this.rockslideBodies);
    if (!slideCleared) {
      for (const h of this.rockslidePlacements) {
        const sc = h.scale ?? 1;
        const isA = h.model.includes("boulder_a");
        const hy = (isA ? 0.62 : 0.4) * sc;
        const b = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(h.x, h.y + hy, h.z).setRotation(quatY(h.rotY)));
        this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid((isA ? 0.72 : 0.56) * sc, hy, (isA ? 0.62 : 0.44) * sc).setFriction(0.85), b);
        this.rockslideBodies.push(b);
      }
    }

    this.basecampUpgradeGroup.visible = this.store.isBuilt("basecamp_overhaul");
  }

  dispose(): void {
    this.clearBodies(this.bridgeBodies);
    this.clearBodies(this.sawhorseBodies);
    this.clearBodies(this.rockslideBodies);
    this.piersGroup.removeFromParent();
    this.bridgeGroup.removeFromParent();
    this.sawhorseGroup.removeFromParent();
    this.rockslideGroup.removeFromParent();
    this.basecampUpgradeGroup.removeFromParent();
  }
}
