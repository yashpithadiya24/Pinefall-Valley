import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { EventBus } from "../core/EventBus.ts";
import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import type { DriveJuice } from "./DriveJuice.ts";
import { playBarricadeCrash } from "./HornAudio.ts";

export const BARRICADE_SMASH_BONUS_COINS = 40;
export const BARRICADE_SMASH_SPEED_MPS = 7.0;

interface ShardItem {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  ang: THREE.Vector3;
  life: number;
}

interface BarricadeEntry {
  placement: ModelPlacement;
  group: THREE.Group;
  body: RAPIER.RigidBody | null;
  smashed: boolean;
  warnCooldown: number;
}

export function shouldSmashBarricade(speedMps: number, boosting: boolean, hasBullbar: boolean): boolean {
  return hasBullbar || boosting || Math.abs(speedMps) > BARRICADE_SMASH_SPEED_MPS;
}

export class BarricadeManager {
  private readonly bus: EventBus;
  private readonly physics: PhysicsWorld;
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly entries: BarricadeEntry[] = [];
  private readonly shards: ShardItem[] = [];
  private readonly protoScene: THREE.Object3D | null;

  constructor(bus: EventBus, scene: THREE.Scene, loader: ValleySceneLoader, layout: ValleyLayout, physics: PhysicsWorld) {
    this.bus = bus;
    this.scene = scene;
    this.physics = physics;
    this.root.name = "smashable_barricades";
    this.protoScene = loader.cache.get("/models/breakable_barricade.glb")?.scene ?? null;
    scene.add(this.root);

    for (const h of layout.hazards) {
      if (h.role !== "barricade") continue;
      this.spawnBarricade(h);
    }
  }

  private spawnBarricade(p: ModelPlacement): void {
    const group = new THREE.Group();
    group.name = p.id;
    group.position.set(p.x, p.y, p.z);
    group.rotation.set(0, p.rotY, 0);
    if (this.protoScene) {
      const clone = this.protoScene.clone(true);
      clone.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
          o.material = o.material.clone();
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      enhanceModelMaterials(clone);
      group.add(clone);
    }
    this.root.add(group);
    const half = p.rotY * 0.5;
    const body = this.physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(p.x, p.y + 0.7, p.z)
        .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
    );
    this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(2.1, 0.7, 0.25).setFriction(0.65), body);
    this.entries.push({ placement: p, group, body, smashed: false, warnCooldown: 0 });
  }

  resetForNewDelivery(): void {
    for (const s of this.shards) s.obj.removeFromParent();
    this.shards.length = 0;
    for (const e of this.entries) {
      if (e.body) { try { this.physics.world.removeRigidBody(e.body); } catch { /* ignore */ } }
      e.group.removeFromParent();
    }
    const placements = this.entries.map((e) => e.placement);
    this.entries.length = 0;
    for (const p of placements) this.spawnBarricade(p);
  }

  getCount(): number { return this.entries.length; }

  update(
    dt: number,
    pos: { x: number; y: number; z: number },
    speedMps: number,
    boosting: boolean,
    hasBullbar: boolean,
    juice: DriveJuice | null,
    onSlowBump: () => void,
    onSmashed: (id: string, bonusCoins: number) => void,
  ): void {
    for (const e of this.entries) {
      if (e.smashed) continue;
      e.warnCooldown = Math.max(0, e.warnCooldown - dt);
      const dist = Math.hypot(pos.x - e.placement.x, pos.z - e.placement.z);
      if (dist > 3.6) continue;
      if (shouldSmashBarricade(speedMps, boosting, hasBullbar)) {
        this.smash(e, pos, juice, onSmashed);
      } else if (dist < 2.8 && e.warnCooldown <= 0) {
        e.warnCooldown = 1.4;
        onSlowBump();
      }
    }

    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.life -= dt;
      if (sh.life <= 0) { sh.obj.removeFromParent(); this.shards.splice(i, 1); continue; }
      sh.vel.y -= 16.5 * dt;
      sh.obj.position.addScaledVector(sh.vel, dt);
      sh.obj.rotation.x += sh.ang.x * dt;
      sh.obj.rotation.y += sh.ang.y * dt;
      sh.obj.rotation.z += sh.ang.z * dt;
    }
  }

  private smash(e: BarricadeEntry, hitPos: { x: number; y: number; z: number }, juice: DriveJuice | null, onSmashed: (id: string, coins: number) => void): void {
    e.smashed = true;
    if (e.body) { this.physics.world.removeRigidBody(e.body); e.body = null; }
    playBarricadeCrash();
    const dirX = e.placement.x - hitPos.x;
    const dirZ = e.placement.z - hitPos.z;
    const dl = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / dl; const nz = dirZ / dl;

    const pieces: THREE.Object3D[] = [];
    e.group.updateMatrixWorld(true);
    e.group.traverse((o) => { if (o instanceof THREE.Mesh) pieces.push(o); });
    for (const p of pieces) {
      this.scene.attach(p);
      this.shards.push({
        obj: p,
        vel: new THREE.Vector3(nx * (6 + Math.random() * 5) + (Math.random() - 0.5) * 4, 3.8 + Math.random() * 4.2, nz * (6 + Math.random() * 5) + (Math.random() - 0.5) * 4),
        ang: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8),
        life: 2.2,
      });
    }
    e.group.removeFromParent();
    juice?.spawnBurst(e.placement.x, e.placement.y + 0.8, e.placement.z, 18, "dirt");
    this.bus.emit("barricade:smashed", { id: e.placement.id, bonusCoins: BARRICADE_SMASH_BONUS_COINS });
    this.bus.emit("hazard:mutated", { kind: "barricade", id: e.placement.id, message: "SMASH!" });
    onSmashed(e.placement.id, BARRICADE_SMASH_BONUS_COINS);
  }

  dispose(): void {
    for (const e of this.entries) if (e.body) { try { this.physics.world.removeRigidBody(e.body); } catch { /* ignore */ } }
    this.root.removeFromParent();
    for (const s of this.shards) s.obj.removeFromParent();
    this.shards.length = 0;
  }
}
