import * as THREE from "three";
import type { DeliveryPhase, EventBus, VehicleId } from "../core/EventBus.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { LoadedValley } from "../viewer/ValleySceneLoader.ts";
import { playBridgeCreak, playEcoChime, playMudSquelch, playRockfallRumble } from "./HornAudio.ts";
import { TrailStateLedger, type FallenBoulderRecord } from "./TrailStateLedger.ts";

export interface HazardFrameOutput {
  mudDragExtra: number;
  gripMultiplier: number;
  inWaterfallSpray: boolean;
  wildlifePrompt: string | null;
  bumpJolt: number;
}

const FALLEN_BOULDERS: Array<{ dx: number; dz: number; scale: number; variant: "a" | "b"; rotY: number }> = [
  { dx: -4.5, dz: 1.4, scale: 1.25, variant: "a", rotY: 0.4 },
  { dx: 0.5, dz: -1.6, scale: 1.05, variant: "b", rotY: 1.8 },
  { dx: 4.8, dz: 1.2, scale: 1.35, variant: "a", rotY: 2.5 },
  { dx: 8.6, dz: -0.9, scale: 0.95, variant: "b", rotY: 0.9 },
];

export class HazardManager {
  readonly ledger: TrailStateLedger;
  private readonly loaded: LoadedValley;
  private readonly physics: PhysicsWorld;
  private readonly scene: THREE.Scene;
  private readonly fallenGroup = new THREE.Group();
  private readonly fallenAnim: Array<{ obj: THREE.Object3D; startY: number; targetY: number; t: number }> = [];
  private bridgeBumpCooldown = 0;

  constructor(bus: EventBus, scene: THREE.Scene, loaded: LoadedValley, physics: PhysicsWorld) {
    this.ledger = new TrailStateLedger(bus);
    this.scene = scene;
    this.loaded = loaded;
    this.physics = physics;
    this.fallenGroup.name = "landslide_fallen_boulders";
    scene.add(this.fallenGroup);
  }

  resetForNewDelivery(): void {
    this.ledger.reset();
    this.physics.clearDynamicBoulders();
    this.fallenGroup.clear();
    this.fallenAnim.length = 0;
    this.bridgeBumpCooldown = 0;

    for (const pl of this.loaded.bridgePlanks) {
      pl.pivot.position.y = pl.baseY;
      pl.pivot.rotation.set(0, 0, 0);
    }
    if (this.loaded.mudRig) {
      this.loaded.mudRig.group.position.y = this.loaded.mudRig.baseY;
      for (const m of this.loaded.mudRig.materials) m.color.setHex(0xffffff);
    }
    for (const w of this.loaded.wildlifeRigs) {
      w.trotProgress = 0;
      w.group.position.copy(w.basePos);
      w.group.rotation.y = w.baseYaw;
      w.head?.rotation.set(0, 0, 0);
    }
  }

  getFallenBoulders(): Array<{ x: number; z: number }> {
    return this.ledger.boulders.map((b) => ({ x: b.x, z: b.z }));
  }

  onHorn(pos: { x: number; y: number; z: number }): boolean {
    let shooedAny = false;
    for (const w of this.loaded.wildlifeRigs) {
      const st = this.ledger.getWildlife(w.id);
      if (!st || st.shooed) continue;
      if (Math.hypot(pos.x - w.basePos.x, pos.z - w.basePos.z) <= 28) {
        if (this.ledger.shooWildlife(w.id)) {
          playEcoChime();
          shooedAny = true;
        }
      }
    }
    return shooedAny;
  }

  update(
    dt: number,
    phase: DeliveryPhase,
    vehicleId: VehicleId,
    pos: { x: number; y: number; z: number },
    speedMps: number,
  ): HazardFrameOutput {
    this.bridgeBumpCooldown = Math.max(0, this.bridgeBumpCooldown - dt);
    let bumpJolt = 0;
    const isOutbound = phase === "OUTBOUND";
    const isReturn = phase === "RETURN";

    // 1. Wooden River Bridges (outbound wear tilts 4 planks; return crossing > 14 km/h wobbles cargo).
    for (const bz of this.loaded.layout.hazardZones) {
      if (bz.type !== "waterfall_bridge") continue;
      this.checkBridge("bridge_wf", bz.x, bz.z, 13, isOutbound, isReturn, vehicleId, pos, speedMps, (j) => { bumpJolt = Math.max(bumpJolt, j); });
    }
    this.checkBridge("bridge_safe", -17.3, 27.26, 13, isOutbound, isReturn, vehicleId, pos, speedMps, (j) => { bumpJolt = Math.max(bumpJolt, j); });

    // 2. Mud Basin (outbound deepens ruts visually + raises return mud drag by +30%).
    const mudZone = this.loaded.layout.hazardZones.find((z) => z.type === "mud_basin");
    if (mudZone && isOutbound && Math.hypot(pos.x - mudZone.x, pos.z - mudZone.z) < mudZone.radius * 0.85) {
      if (this.ledger.recordMudDeepened()) {
        playMudSquelch();
        if (this.loaded.mudRig) {
          this.loaded.mudRig.group.position.y = this.loaded.mudRig.baseY - 0.045;
          for (const m of this.loaded.mudRig.materials) m.color.setHex(0x6e6254);
        }
      }
    }

    // 3. Mountain Landslide Shelf (outbound drops 4 boulders + solid Rapier colliders).
    const lsZone = this.loaded.layout.hazardZones.find((z) => z.type === "landslide_shelf");
    if (lsZone && isOutbound && Math.hypot(pos.x - lsZone.x, pos.z - lsZone.z) < 22) {
      const records: FallenBoulderRecord[] = FALLEN_BOULDERS.map((b) => {
        const bx = lsZone.x + b.dx;
        const bz = lsZone.z + b.dz;
        return { x: bx, y: this.physics.sampleGroundHeight(bx, bz) - 0.1, z: bz, rotY: b.rotY, scale: b.scale, variant: b.variant };
      });
      if (this.ledger.recordLandslide(records)) {
        playRockfallRumble();
        this.spawnFallenBoulders(records);
      }
    }
    for (const fa of this.fallenAnim) {
      if (fa.t >= 1) continue;
      fa.t = Math.min(1, fa.t + dt * 1.9);
      const bounce = 1 - Math.pow(1 - fa.t, 3);
      fa.obj.position.y = THREE.MathUtils.lerp(fa.startY, fa.targetY, bounce);
      fa.obj.rotation.x = (1 - fa.t) * 1.6;
    }

    // 4. Waterfall Spray Zone (-25% lateral tire grip + cool HUD mist overlay).
    const wf = this.loaded.layout.river.waterfallPoint;
    const inSpray = Math.hypot(pos.x - wf.x, pos.z - wf.z) <= 18;
    this.ledger.setWaterfallSpray(inSpray);

    // 5. Wildlife Crossings (head-tracking, Honk H prompt, safe trot-away or spook jolt).
    let wildlifePrompt: string | null = null;
    for (const w of this.loaded.wildlifeRigs) {
      const st = this.ledger.getWildlife(w.id);
      if (!st) continue;
      const dist = Math.hypot(pos.x - w.basePos.x, pos.z - w.basePos.z);
      if (st.shooed && w.trotProgress < 1) {
        w.trotProgress = Math.min(1, w.trotProgress + dt * 0.42);
        const k = w.trotProgress * w.trotProgress * (3 - 2 * w.trotProgress);
        w.group.position.copy(w.basePos).addScaledVector(w.trotOffset, k);
        w.group.position.y = this.physics.sampleGroundHeight(w.group.position.x, w.group.position.z) + Math.abs(Math.sin(w.trotProgress * 18)) * 0.08;
        w.group.rotation.y = Math.atan2(w.trotOffset.x, w.trotOffset.z);
        continue;
      }
      if (!st.shooed && dist <= 28) {
        const toTruck = Math.atan2(pos.x - w.basePos.x, pos.z - w.basePos.z) - w.baseYaw;
        const clamped = THREE.MathUtils.clamp(((toTruck + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.95, 0.95);
        if (w.head) w.head.rotation.y += (clamped - w.head.rotation.y) * Math.min(1, dt * 4);
        if (dist <= 24) wildlifePrompt = `${st.label} ahead — Press H to Honk!`;
        if (dist <= 7 && (isOutbound || isReturn) && this.ledger.spookWildlife(w.id)) {
          bumpJolt = Math.max(bumpJolt, 1.0);
        }
      }
    }

    return {
      mudDragExtra: isReturn ? this.ledger.mudDragExtra : 0,
      gripMultiplier: inSpray ? 0.75 : 1.0,
      inWaterfallSpray: inSpray,
      wildlifePrompt,
      bumpJolt,
    };
  }

  private checkBridge(
    bridgeId: string,
    cx: number,
    cz: number,
    radius: number,
    isOutbound: boolean,
    isReturn: boolean,
    vehicleId: VehicleId,
    pos: { x: number; y: number; z: number },
    speedMps: number,
    onBump: (j: number) => void,
  ): void {
    if (Math.hypot(pos.x - cx, pos.z - cz) > radius) return;
    const planks = this.loaded.bridgePlanks.filter((p) => p.bridgeId === bridgeId);
    if (isOutbound && this.ledger.recordBridgeWear(bridgeId, vehicleId, planks.map((_, i) => i))) {
      playBridgeCreak();
      const wear = this.ledger.getBridge(bridgeId)?.wearLevel ?? 1;
      planks.forEach((p, idx) => {
        const sign = idx % 2 === 0 ? 1 : -1;
        p.pivot.rotation.set(sign * (0.045 * wear), 0, sign * (0.11 + (idx % 3) * 0.025) * Math.min(1.25, wear));
        p.pivot.position.y = p.baseY - (0.045 + (idx % 2) * 0.03);
      });
    } else if (isReturn && this.ledger.getBridge(bridgeId)?.crossedOutbound && Math.abs(speedMps) > 3.9 && this.bridgeBumpCooldown <= 0) {
      playBridgeCreak();
      this.bridgeBumpCooldown = 0.7;
      onBump(0.85);
    }
  }

  private spawnFallenBoulders(records: FallenBoulderRecord[]): void {
    for (const r of records) {
      const path = r.variant === "a" ? "/models/landslide_boulder_a.glb" : "/models/landslide_boulder_b.glb";
      const gltf = this.loaded.cache.get(path);
      if (!gltf) continue;
      const raw = gltf.scene.clone(true);
      enhanceModelMaterials(raw);
      const mesh = batchStaticWorld(raw, `fallen_boulder_${r.variant}`);
      mesh.position.set(r.x, r.y + 4.5, r.z);
      mesh.rotation.set(0, r.rotY, 0);
      mesh.scale.setScalar(r.scale);
      this.fallenGroup.add(mesh);
      this.fallenAnim.push({ obj: mesh, startY: r.y + 4.5, targetY: r.y, t: 0 });
      const isA = r.variant === "a";
      this.physics.addStaticBoulder(r.x, r.y, r.z, r.rotY, (isA ? 0.68 : 0.52) * r.scale, (isA ? 0.58 : 0.38) * r.scale, (isA ? 0.58 : 0.42) * r.scale);
    }
    this.scene.add(this.fallenGroup);
  }
}
