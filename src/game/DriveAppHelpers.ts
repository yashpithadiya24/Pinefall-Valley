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
  hud: DriveHud,
): void {
  const curTel = vehicle.getTelemetry();
  const bargeRes = barge?.update(dt, curTel.position.x, curTel.position.z);
  if (bargeRes) physics.setBargePose(bargeRes.pose.x, bargeRes.pose.y, bargeRes.pose.z, bargeRes.pose.rotY);

  if (bargeRes?.pose.ridingVehiclePos) {
    const rp = bargeRes.pose.ridingVehiclePos;
    const h = rp.yaw * 0.5;
    vehicle.chassis.setTranslation({ x: rp.x, y: rp.y, z: rp.z }, true);
    vehicle.chassis.setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }, true);
    vehicle.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
    vehicle.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    vehicle.capturePrevPose();
    vehicle.syncVisuals(1);
    return;
  }
  if (bargeRes?.arrivedLand) {
    const al = bargeRes.arrivedLand;
    vehicle.recover({ x: al.landX, y: al.landY, z: al.landZ }, al.landYaw, 0.65);
    hud.showTrailToast("Disembarked from River Barge!", 2400);
    return;
  }
  physics.step(dt, (subDt) => {
    vehicle.capturePrevPose();
    vehicle.fixedUpdate(subDt, inp);
    if (!open) cargo.update(subDt, vehicle.getTelemetry());
  });
  vehicle.syncVisuals(physics.getInterpolationAlpha());
}
