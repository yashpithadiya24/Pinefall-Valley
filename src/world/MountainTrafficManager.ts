import * as THREE from "three";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import type { MountainAudioExtras } from "./MountainAudioExtras.ts";
import { MountainTrafficLogic, type NpcKind, type NpcTrafficUnit } from "./MountainTrafficLogic.ts";
import type { MountainArchProp, MountainSplineSample } from "./MountainTypes.ts";

interface NpcVisual {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  beams: THREE.Group;
  beamMat: THREE.MeshBasicMaterial;
  hazardMat: THREE.MeshStandardMaterial;
}

/** Headlight cone strictly aligned forward along +Z (apex at lens, widening outward along driving axis). */
function buildHeadlightCone(kind: NpcKind): { group: THREE.Group; mat: THREE.MeshBasicMaterial } {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfff0c2,
    transparent: true,
    opacity: 0.065,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const len = kind === "bus" ? 10.5 : 8.5;
  const rad = kind === "bus" ? 1.35 : 1.05;
  const coneGeo = new THREE.ConeGeometry(rad, len, 14, 1, true);
  // Tip sits at +Y, base at -Y -> rotateX(-PI/2) puts tip at -Z and base at +Z (widening forward along +Z!).
  coneGeo.rotateX(-Math.PI * 0.5);
  coneGeo.translate(0, 0, len * 0.5);
  const group = new THREE.Group();
  const lensZ = kind === "bus" ? 2.78 : 1.98;
  const lensX = kind === "bus" ? 0.66 : 0.56;
  for (const sx of [-lensX, lensX]) {
    const c = new THREE.Mesh(coneGeo, mat);
    c.position.set(sx, 0.86, lensZ);
    group.add(c);
  }
  group.visible = false; // hidden during clear daytime!
  return { group, mat };
}

/** Three.js + audio runtime wrapper around pure MountainTrafficLogic. */
export class MountainTrafficManager {
  readonly logic: MountainTrafficLogic;
  readonly group = new THREE.Group();
  private readonly visuals = new Map<number, NpcVisual>();
  private readonly loader: ValleySceneLoader;
  private readonly audio: MountainAudioExtras;
  private readonly archRanges: Array<{ minS: number; maxS: number }>;
  private busProto: THREE.Group | null = null;
  private vanProto: THREE.Group | null = null;
  private blinkTime = 0;

  constructor(
    spline: readonly MountainSplineSample[],
    archProps: readonly MountainArchProp[],
    loader: ValleySceneLoader,
    audio: MountainAudioExtras,
  ) {
    this.logic = new MountainTrafficLogic(spline);
    this.archRanges = archProps.map((a) => ({ minS: a.s - 9, maxS: a.s + 9 }));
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
    for (const r of replies) this.audio.playMountainHorn(r.kind, r.distM, true);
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
    duskStorm = false,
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
      vis.root.position.set(u.x, u.y + 0.035, u.z);
      vis.root.rotation.order = "YXZ";
      vis.root.rotation.set(u.pitchRad, u.yaw, 0);
      for (const w of vis.wheels) w.rotation.x = u.wheelSpin;

      const inShadowArch = this.archRanges.some((r) => u.s >= r.minS && u.s <= r.maxS);
      vis.beams.visible = inShadowArch || duskStorm;
      vis.beamMat.opacity = u.flashHeadlights ? (blinkOn ? 0.08 : 0.025) : 0.065;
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
    const hGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const hz = u.kind === "bus" ? 2.75 : 1.98;
    const hx = u.kind === "bus" ? 0.82 : 0.72;
    for (const sx of [-hx, hx]) {
      const h = new THREE.Mesh(hGeo, hazardMat);
      h.position.set(sx, 1.15, hz);
      root.add(h);
    }
    this.group.add(root);
    return { root, wheels, beams, beamMat, hazardMat };
  }

  dispose(): void {
    this.reset();
    this.group.removeFromParent();
  }
}
