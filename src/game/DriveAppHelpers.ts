import type * as THREE from "three";
import type { BargeFerry } from "./BargeFerry.ts";
import type { CargoManager } from "./CargoManager.ts";
import type { DriveHud } from "./DriveHud.ts";
import type { DriveInput, VehicleController } from "../physics/VehicleController.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { updateFoliageCulling } from "../viewer/InstancedPropBuilder.ts";
import type { LightingRig } from "../viewer/LightingRig.ts";
import type { LoadedValley } from "../viewer/ValleySceneLoader.ts";

export function applyPerfLiteSettings(
  renderer: THREE.WebGLRenderer,
  lighting: LightingRig,
  loaded: LoadedValley | null,
  hud: DriveHud,
  lite: boolean,
  focusPos?: THREE.Vector3,
): void {
  if (loaded) {
    loaded.foliageDetailGroup.visible = !lite;
    if (focusPos) updateFoliageCulling(loaded.foliageChunks, focusPos, lite);
    else for (const m of loaded.pineShadowMeshes) m.castShadow = !lite;
  }
  renderer.setPixelRatio(lite ? 1.0 : Math.min(window.devicePixelRatio || 1, 2));
  lighting.setShadowSize(lite ? 1024 : 2048);
  hud.showToast(lite ? "Perf: Lite (1024 shadows, DPR 1, no grass/pine shadow)" : "Perf: High (2048 shadows)", 1800);
}

export function stepVehicleAndBarge(
  dt: number,
  open: boolean,
  inp: DriveInput,
  physics: PhysicsWorld,
  vehicle: VehicleController,
  cargo: CargoManager,
  barge: BargeFerry | null,
): void {
  if (barge) {
    const pose = barge.update(dt);
    physics.setBargePose(pose.x, pose.y, pose.z, pose.rotY);
  }
  physics.step(dt, (subDt) => {
    vehicle.capturePrevPose();
    vehicle.fixedUpdate(subDt, inp);
    if (!open) cargo.update(subDt, vehicle.getTelemetry());
  });
  vehicle.syncVisuals(physics.getInterpolationAlpha());
}
