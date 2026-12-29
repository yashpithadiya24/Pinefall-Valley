import * as THREE from "three";
import type { EventBus, VehicleId } from "../core/EventBus.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import {
  CargoStabilitySim,
  OUTBOUND_CARGO_LAYOUT,
  SALVAGE_CARGO_LAYOUT,
  type CargoShockSample,
} from "./CargoStability.ts";

export { CargoStabilitySim, WOBBLE_GRACE_SEC } from "./CargoStability.ts";

interface MountedCargoItem {
  group: THREE.Group;
  units: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  baseRotY: number;
}

export class CargoManager {
  readonly sim = new CargoStabilitySim();
  private readonly bus: EventBus;
  private readonly loader: ValleySceneLoader;
  private readonly items: MountedCargoItem[] = [];
  private cargoRoot: THREE.Group | null = null;
  private rattlePhase = 0;
  private swayZ = 0;
  private swayX = 0;
  private wobbleEmitAccum = 0;
  private onDamageSfx?: () => void;

  constructor(bus: EventBus, loader: ValleySceneLoader, onDamageSfx?: () => void) {
    this.bus = bus;
    this.loader = loader;
    this.onDamageSfx = onDamageSfx;
  }

  async mountLoad(
    modelRoot: THREE.Group,
    vehicleId: VehicleId,
    kind: "outbound" | "salvage" | "empty",
  ): Promise<void> {
    this.clear();
    const specs =
      kind === "empty"
        ? []
        : kind === "salvage"
          ? SALVAGE_CARGO_LAYOUT[vehicleId]
          : OUTBOUND_CARGO_LAYOUT[vehicleId];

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
      clone.position.set(s.x, s.y, s.z);
      clone.rotation.set(0, s.rotY, 0);
      clone.scale.setScalar(s.scale);
      root.add(clone);
      this.items.push({ group: clone, units: s.units, baseX: s.x, baseY: s.y, baseZ: s.z, baseRotY: s.rotY });
    }
    this.cargoRoot = root;
    modelRoot.add(root);
    this.syncVisibility();
  }

  update(dt: number, sample: CargoShockSample): void {
    if (!this.cargoRoot || this.items.length === 0) return;
    const res = this.sim.step(dt, sample);

    const targetSwayZ = THREE.MathUtils.clamp(-sample.lateralAccel * 0.016 - sample.rollDeg * 0.008, -0.18, 0.18);
    const targetSwayX = THREE.MathUtils.clamp(sample.longAccel * 0.01, -0.12, 0.12);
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
    this.sim.reset(0);
    this.swayX = 0;
    this.swayZ = 0;
  }
}
