import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";

interface DebrisEntry {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  age: number;
}

/** Real Rapier Dynamic cargo crates that detach from the truck bed & tumble down the cliffside! */
export class DynamicDebrisCrates {
  readonly group = new THREE.Group();
  private readonly world: RAPIER.World;
  private readonly entries: DebrisEntry[] = [];
  private proto: THREE.Group | null = null;
  private readonly maxActive = 12;

  constructor(world: RAPIER.World) {
    this.world = world;
    this.group.name = "dynamic_debris_crates";
  }

  async init(loader: ValleySceneLoader): Promise<void> {
    const gltf = await loader.loadGltf("public/models/supply_crate.glb");
    this.proto = gltf.scene;
  }

  spawnTumblingCrate(
    pos: { x: number; y: number; z: number },
    vel: { x: number; y: number; z: number },
    lateralKickX = 1.6,
    lateralKickZ = 0,
  ): void {
    if (!this.proto) return;
    if (this.entries.length >= this.maxActive) {
      const oldest = this.entries.shift()!;
      this.removeEntry(oldest);
    }
    const mesh = this.proto.clone(true);
    enhanceModelMaterials(mesh);
    mesh.scale.setScalar(0.62);
    this.group.add(mesh);

    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y + 1.25, pos.z)
        .setLinvel(vel.x + lateralKickX, Math.max(1.8, vel.y + 2.2), vel.z + lateralKickZ)
        .setAngvel({ x: (Math.random() - 0.5) * 5, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 5 })
        .setLinearDamping(0.08)
        .setAngularDamping(0.18),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.28, 0.28, 0.28).setMass(38).setFriction(0.62).setRestitution(0.22),
      body,
    );
    this.entries.push({ body, mesh, age: 0 });
  }

  update(dt: number): void {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      e.age += dt;
      const t = e.body.translation();
      const r = e.body.rotation();
      e.mesh.position.set(t.x, t.y - 0.28, t.z);
      e.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (e.age > 24 || t.y < -42) {
        this.removeEntry(e);
        this.entries.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const e of this.entries) this.removeEntry(e);
    this.entries.length = 0;
  }

  private removeEntry(e: DebrisEntry): void {
    e.mesh.removeFromParent();
    this.world.removeRigidBody(e.body);
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
  }
}
