import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import type { DriveJuice } from "./DriveJuice.ts";
import { playRockfallRumble } from "./HornAudio.ts";

interface RollingBoulder {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  life: number;
  dustAccum: number;
}

export class RollingBoulderSystem {
  private readonly scene: THREE.Scene;
  private readonly loader: ValleySceneLoader;
  private readonly physics: PhysicsWorld;
  private readonly shelfCenter: { x: number; z: number; radius: number } | null;
  private readonly boulders: RollingBoulder[] = [];
  private triggerCooldown = 0;
  private onRumble?: () => void;

  setRumbleCallback(cb: (() => void) | undefined): void { this.onRumble = cb; }

  constructor(scene: THREE.Scene, loader: ValleySceneLoader, layout: ValleyLayout, physics: PhysicsWorld) {
    this.scene = scene;
    this.loader = loader;
    this.physics = physics;
    const z = layout.hazardZones.find((hz) => hz.type === "landslide_shelf");
    this.shelfCenter = z ? { x: z.x, z: z.z, radius: z.radius } : null;
  }

  clearAll(): void {
    for (const b of this.boulders) {
      b.mesh.removeFromParent();
      try { this.physics.world.removeRigidBody(b.body); } catch { /* ignore */ }
    }
    this.boulders.length = 0;
    this.triggerCooldown = 0;
  }

  update(
    dt: number,
    rockslideCleared: boolean,
    pos: { x: number; y: number; z: number },
    juice: DriveJuice | null,
    onTriggered: () => void,
  ): void {
    if (rockslideCleared) {
      if (this.boulders.length > 0) this.clearAll();
      return;
    }
    this.triggerCooldown = Math.max(0, this.triggerCooldown - dt);
    if (this.shelfCenter && this.triggerCooldown <= 0 && this.boulders.length === 0) {
      const d = Math.hypot(pos.x - this.shelfCenter.x, pos.z - this.shelfCenter.z);
      if (d <= this.shelfCenter.radius * 0.78) {
        this.spawnPair(pos);
        this.triggerCooldown = 14.0;
        if (this.onRumble) this.onRumble();
        else playRockfallRumble();
        onTriggered();
      }
    }

    for (let i = this.boulders.length - 1; i >= 0; i--) {
      const b = this.boulders[i];
      b.life -= dt;
      const t = b.body.translation();
      const r = b.body.rotation();
      b.mesh.position.set(t.x, t.y - 0.75, t.z);
      b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      b.dustAccum += dt;
      if (b.dustAccum >= 0.14) { b.dustAccum = 0; juice?.spawnBurst(t.x, t.y - 0.4, t.z, 2, "dirt"); }
      if (b.life <= 0 || (this.shelfCenter && Math.hypot(t.x - this.shelfCenter.x, t.z - this.shelfCenter.z) > 42)) {
        b.mesh.removeFromParent();
        try { this.physics.world.removeRigidBody(b.body); } catch { /* ignore */ }
        this.boulders.splice(i, 1);
      }
    }
  }

  private spawnPair(playerPos: { x: number; y: number; z: number }): void {
    const specs: Array<{ dx: number; dz: number; variant: "a" | "b"; scale: number }> = [
      { dx: -6, dz: 14, variant: "a", scale: 1.35 },
      { dx: 7, dz: 16, variant: "b", scale: 1.55 },
    ];
    for (const s of specs) {
      const x = playerPos.x + s.dx;
      const z = playerPos.z + s.dz;
      const y = this.physics.sampleGroundHeight(x, z) + 5.2;
      const gltf = this.loader.cache.get(s.variant === "a" ? "/models/landslide_boulder_a.glb" : "/models/landslide_boulder_b.glb");
      if (!gltf) continue;
      const raw = gltf.scene.clone(true);
      enhanceModelMaterials(raw);
      const mesh = batchStaticWorld(raw, `rolling_boulder_${s.variant}`);
      mesh.scale.setScalar(s.scale);
      mesh.traverse((m) => { if (m instanceof THREE.Mesh) m.castShadow = true; });
      this.scene.add(mesh);

      const radius = 0.72 * s.scale;
      const body = this.physics.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, y, z)
          .setLinearDamping(0.08)
          .setAngularDamping(0.1),
      );
      this.physics.world.createCollider(
        RAPIER.ColliderDesc.ball(radius).setMass(950).setRestitution(0.28).setFriction(0.75),
        body,
      );
      body.setLinvel({ x: (Math.random() - 0.5) * 2.0, y: -1.5, z: -9.5 }, true);
      this.boulders.push({ body, mesh, life: 10.0, dustAccum: 0 });
    }
  }

  dispose(): void { this.clearAll(); }
}
