import * as THREE from "three";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import type { MountainAudioExtras } from "./MountainAudioExtras.ts";
import { MountainTrafficLogic, type NpcKind, type NpcTrafficUnit } from "./MountainTrafficLogic.ts";
import type { MountainSplineSample } from "./MountainTypes.ts";

interface NpcVisual {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  beamMat: THREE.MeshBasicMaterial;
  hazardMat: THREE.MeshStandardMaterial;
}

function buildHeadlightCone(kind: NpcKind): { group: THREE.Group; mat: THREE.MeshBasicMaterial } {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffeeb0,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coneGeo = new THREE.ConeGeometry(kind === "bus" ? 2.1 : 1.7, 13, 12, 1, true);
  coneGeo.rotateX(Math.PI * 0.5);
  coneGeo.translate(0, 0, 6.5);
  const group = new THREE.Group();
  for (const sx of [-0.6, 0.6]) {
    const c = new THREE.Mesh(coneGeo, mat);
    c.position.set(sx, 0.9, kind === "bus" ? 2.7 : 1.9);
    group.add(c);
  }
  return { group, mat };
}

/** Three.js + audio runtime wrapper around pure MountainTrafficLogic. */
export class MountainTrafficManager {
  readonly logic: MountainTrafficLogic;
  readonly group = new THREE.Group();
  private readonly visuals = new Map<number, NpcVisual>();
  private readonly loader: ValleySceneLoader;
  private readonly audio: MountainAudioExtras;
  private busProto: THREE.Group | null = null;
  private vanProto: THREE.Group | null = null;
  private blinkTime = 0;

  constructor(spline: readonly MountainSplineSample[], loader: ValleySceneLoader, audio: MountainAudioExtras) {
    this.logic = new MountainTrafficLogic(spline);
    this.loader = loader;
    this.audio = audio;
    this.group.name = "mountain_npc_traffic";
  }

  async init(): Promise<void> {
    const [bus, van] = await Promise.all([
      this.loader.loadGltf("public/assets/models/mountain/npc_mountain_bus.glb"),
      this.loader.loadGltf("public/assets/models/mountain/npc_cargo_van.glb"),
    ]);
    this.busProto = bus.scene;
    this.vanProto = van.scene;
  }

  reset(): void {
    this.logic.reset();
    for (const v of this.visuals.values()) v.root.removeFromParent();
    this.visuals.clear();
  }

  onPlayerHorn(playerS: number): number {
    const replies = this.logic.onPlayerHorn(playerS);
    for (const r of replies) {
      this.audio.playMountainHorn(r.kind, r.distM, true);
    }
    return replies.length;
  }

  getUnits(): readonly NpcTrafficUnit[] {
    return this.logic.units;
  }

  update(
    dt: number,
    playerS: number,
    playerLateralLeft: number,
    playerWidthM: number,
    playerLengthM: number,
    allowSpawn: boolean,
  ): { oncomingWarning: boolean; oncomingDistM: number | null; mirrorScrapes: number; hitPlayer: boolean } {
    this.blinkTime += dt;
    const ev = this.logic.step(dt, playerS, playerLateralLeft, playerWidthM, playerLengthM, allowSpawn);
    for (const h of ev.npcHorns) this.audio.playMountainHorn(h.kind, h.distM, h.echo);

    const aliveIds = new Set<number>();
    const blinkOn = Math.sin(this.blinkTime * 11) > 0;

    for (const u of this.logic.units) {
      aliveIds.add(u.id);
      let vis = this.visuals.get(u.id);
      if (!vis) {
        vis = this.spawnVisual(u);
        this.visuals.set(u.id, vis);
      }
      vis.root.position.set(u.x, u.y, u.z);
      vis.root.rotation.y = u.yaw;
      for (const w of vis.wheels) w.rotation.x = u.wheelSpin;
      vis.beamMat.opacity = u.flashHeadlights ? (blinkOn ? 0.34 : 0.06) : 0.16;
      vis.hazardMat.emissiveIntensity = u.hazardBlink && blinkOn ? 2.4 : 0.25;
    }

    for (const [id, vis] of this.visuals) {
      if (!aliveIds.has(id)) {
        vis.root.removeFromParent();
        this.visuals.delete(id);
      }
    }

    return {
      oncomingWarning: ev.oncomingWarning,
      oncomingDistM: ev.oncomingDistM,
      mirrorScrapes: ev.mirrorScrapes,
      hitPlayer: ev.collisions.length > 0,
    };
  }

  private spawnVisual(u: NpcTrafficUnit): NpcVisual {
    const proto = u.kind === "bus" ? this.busProto : this.vanProto;
    const root = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    if (proto) {
      const clone = proto.clone(true);
      enhanceModelMaterials(clone);
      clone.traverse((o) => {
        if (o.name.startsWith("wheel_")) wheels.push(o);
      });
      root.add(clone);
    }
    const { group: beams, mat: beamMat } = buildHeadlightCone(u.kind);
    root.add(beams);

    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xffaa18, emissive: 0xff8800, emissiveIntensity: 0.25 });
    const hGeo = new THREE.SphereGeometry(0.14, 8, 6);
    for (const sx of [-0.82, 0.82]) {
      const h = new THREE.Mesh(hGeo, hazardMat);
      h.position.set(sx, 1.32, u.lengthM * 0.5 + 0.02);
      root.add(h);
    }
    this.group.add(root);
    return { root, wheels, beamMat, hazardMat };
  }

  dispose(): void {
    this.reset();
    this.group.removeFromParent();
  }
}
