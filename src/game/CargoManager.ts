import * as THREE from "three";
import type { EventBus, VehicleId } from "../core/EventBus.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import {
  CargoStabilitySim,
  expandSpecsForGreed,
  OUTBOUND_CARGO_LAYOUT,
  SALVAGE_CARGO_LAYOUT,
  type CargoShockSample,
} from "./CargoStability.ts";
import type { GreedTier } from "./Contracts.ts";

export { CargoStabilitySim, WOBBLE_GRACE_SEC } from "./CargoStability.ts";

export const CARGO_DROP_HEIGHT_M = 2.4;
export const CARGO_DROP_STAGGER_SEC = 0.22;
export const CARGO_DROP_DURATION_SEC = 0.45;
export const CARGO_LOAD_TOTAL_SEC = 1.3;
export const CARGO_UNLOAD_DURATION_SEC = 0.7;

/** Pure deterministic staggered drop-in height offset with crisp toy-craft bounce settle. */
export function computeCargoDropOffset(elapsed: number, index: number): { yOffset: number; landed: boolean } {
  const u = (elapsed - index * CARGO_DROP_STAGGER_SEC) / CARGO_DROP_DURATION_SEC;
  if (u <= 0) return { yOffset: CARGO_DROP_HEIGHT_M, landed: false };
  if (u >= 1) return { yOffset: 0, landed: true };
  if (u < 0.78) {
    const p = u / 0.78;
    return { yOffset: CARGO_DROP_HEIGHT_M * (1 - p * p), landed: false };
  }
  const b = (u - 0.78) / 0.22;
  return { yOffset: Math.sin(b * Math.PI) * 0.14, landed: false };
}

interface MountedCargoItem {
  group: THREE.Group;
  units: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  baseRotY: number;
  landed: boolean;
}

export class CargoManager {
  readonly sim = new CargoStabilitySim();
  private readonly bus: EventBus;
  private readonly loader: ValleySceneLoader;
  private readonly items: MountedCargoItem[] = [];
  private readonly _worldPos = new THREE.Vector3();
  private cargoRoot: THREE.Group | null = null;
  private animMode: "idle" | "loading" | "unloading" = "idle";
  private animElapsed = 0;
  private onUnloadDone: (() => void) | null = null;
  private rattlePhase = 0;
  private swayZ = 0;
  private swayX = 0;
  private wobbleEmitAccum = 0;
  private onDamageSfx?: () => void;
  private onCrateLanded?: (worldPos: THREE.Vector3) => void;

  constructor(bus: EventBus, loader: ValleySceneLoader, onDamageSfx?: () => void) {
    this.bus = bus;
    this.loader = loader;
    this.onDamageSfx = onDamageSfx;
  }

  setLoadImpactCallback(cb: ((worldPos: THREE.Vector3) => void) | undefined): void {
    this.onCrateLanded = cb;
  }

  setCargoVisible(visible: boolean): void { if (this.cargoRoot) this.cargoRoot.visible = visible; }
  isAnimating(): boolean {
    return this.animMode !== "idle";
  }

  async mountLoad(
    modelRoot: THREE.Group,
    vehicleId: VehicleId,
    kind: "outbound" | "salvage" | "empty",
    animateDrop = false,
    greed: GreedTier = 1,
  ): Promise<void> {
    this.clear();
    this.sim.setGreedTier(greed);
    const base =
      kind === "empty" ? [] : kind === "salvage" ? SALVAGE_CARGO_LAYOUT[vehicleId] : OUTBOUND_CARGO_LAYOUT[vehicleId];
    const specs = kind === "empty" ? [] : expandSpecsForGreed(base, greed);
    const total = specs.reduce((s, x) => s + x.units, 0);
    this.sim.reset(total);
    if (specs.length === 0) return;

    const root = new THREE.Group();
    root.name = "cargo_bed_load";
    for (const s of specs) {
      const gltf = await this.loader.loadGltf(s.model);
      const raw = gltf.scene.clone(true);
      raw.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) o.material = o.material.clone();
      });
      enhanceModelMaterials(raw);
      const clone = batchStaticWorld(raw, `cargo_${s.model.split("/").pop()}`);
      clone.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = false; } });
      clone.position.set(s.x, animateDrop ? s.y + CARGO_DROP_HEIGHT_M : s.y, s.z);
      clone.rotation.set(0, s.rotY, 0);
      clone.scale.setScalar(s.scale);
      root.add(clone);
      this.items.push({
        group: clone, units: s.units, baseX: s.x, baseY: s.y, baseZ: s.z, baseRotY: s.rotY, landed: !animateDrop,
      });
    }
    this.cargoRoot = root;
    modelRoot.add(root);
    this.syncVisibility();
    if (animateDrop) {
      this.animMode = "loading";
      this.animElapsed = 0;
    }
  }

  startUnload(onComplete: () => void): void {
    const anyVisible = this.items.some((it) => it.group.visible);
    if (!this.cargoRoot || !anyVisible) {
      onComplete();
      return;
    }
    this.animMode = "unloading";
    this.animElapsed = 0;
    this.onUnloadDone = onComplete;
  }

  updateAnimationOnly(dt: number): void {
    if (this.animMode === "idle" || !this.cargoRoot) return;
    this.animElapsed += dt;
    if (this.animMode === "loading") {
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        const { yOffset, landed } = computeCargoDropOffset(this.animElapsed, i);
        it.group.position.set(it.baseX, it.baseY + yOffset, it.baseZ);
        it.group.rotation.set(0, it.baseRotY, 0);
        if (landed && !it.landed) {
          it.landed = true;
          this.onDamageSfx?.();
          it.group.getWorldPosition(this._worldPos);
          this.onCrateLanded?.(this._worldPos);
        }
      }
      if (this.animElapsed >= CARGO_LOAD_TOTAL_SEC) {
        for (const it of this.items) {
          it.group.position.set(it.baseX, it.baseY, it.baseZ);
          it.landed = true;
        }
        this.animMode = "idle";
      }
      return;
    }
    // Unload hoist-out over 0.7 s.
    const u = Math.min(1, this.animElapsed / CARGO_UNLOAD_DURATION_SEC);
    const hoist = u * u * 2.6;
    for (const it of this.items) {
      if (!it.group.visible) continue;
      it.group.position.set(it.baseX, it.baseY + hoist, it.baseZ);
    }
    if (u >= 1) {
      this.animMode = "idle";
      for (const it of this.items) it.group.visible = false;
      const done = this.onUnloadDone;
      this.onUnloadDone = null;
      done?.();
    }
  }

  update(dt: number, sample: CargoShockSample): void {
    if (!this.cargoRoot || this.items.length === 0) return;
    if (this.animMode !== "idle") {
      this.updateAnimationOnly(dt);
      return;
    }
    const res = this.sim.step(dt, sample);
    const swayMult = this.sim.getSwayMultiplier();
    const targetSwayZ = THREE.MathUtils.clamp((-sample.lateralAccel * 0.016 - sample.rollDeg * 0.008) * swayMult, -0.34, 0.34);
    const targetSwayX = THREE.MathUtils.clamp(sample.longAccel * 0.01 * swayMult, -0.22, 0.22);
    const alpha = 1 - Math.exp(-dt * 10);
    this.swayZ += (targetSwayZ - this.swayZ) * alpha;
    this.swayX += (targetSwayX - this.swayX) * alpha;
    this.rattlePhase += dt * (res.wobbling ? 34 : 14);
    const rattleAmp = res.wobbling ? 0.022 : Math.min(0.01, res.shockIntensity * 0.008);

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.group.visible) continue;
      const ph = this.rattlePhase + i * 1.7;
      it.group.position.set(
        it.baseX + Math.sin(ph) * rattleAmp,
        it.baseY + Math.abs(Math.cos(ph * 1.3)) * rattleAmp * 0.9,
        it.baseZ,
      );
      it.group.rotation.set(this.swayX, it.baseRotY, this.swayZ + Math.sin(ph * 0.9) * rattleAmp * 1.4);
    }

    this.wobbleEmitAccum += dt;
    if (res.wobbling && !res.damaged && this.wobbleEmitAccum >= 0.05) {
      this.wobbleEmitAccum = 0;
      this.bus.emit("cargo:wobble", { intensity: res.shockIntensity, graceRatio: res.graceRatio, intact: this.sim.intact, total: this.sim.total });
    }
    if (res.damaged) {
      this.syncVisibility();
      this.onDamageSfx?.();
      this.bus.emit("cargo:damaged", { intact: this.sim.intact, total: this.sim.total, reason: res.reason ?? "shock" });
    }
  }

  getItemCount(): number { return this.items.length; }
  getMaxBaseY(): number { return this.items.reduce((m, it) => Math.max(m, it.baseY), 0); }

  private syncVisibility(): void {
    let remaining = this.sim.intact;
    for (const it of this.items) {
      it.group.visible = remaining > 0;
      remaining -= it.units;
    }
  }

  clear(): void {
    this.cargoRoot?.removeFromParent();
    this.cargoRoot = null;
    this.items.length = 0;
    this.animMode = "idle";
    this.animElapsed = 0;
    this.onUnloadDone = null;
    this.sim.reset(0);
    this.swayX = 0;
    this.swayZ = 0;
  }
}
