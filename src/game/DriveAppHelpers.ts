import * as THREE from "three";
import type { OutpostPlacement } from "../map/ValleyTypes.ts";
import type { BargeFerry } from "./BargeFerry.ts";
import type { CargoManager } from "./CargoManager.ts";
import type { DriveHud } from "./DriveHud.ts";
import { computeCompassHeading, type DriveJuice } from "./DriveJuice.ts";
import { VEHICLE_WORLD_SCALE, type VehicleConfig } from "./VehicleConfigs.ts";
import type { DriveInput, VehicleController, VehicleTelemetry } from "../physics/VehicleController.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { updateFoliageCulling } from "../viewer/InstancedPropBuilder.ts";
import type { LightingRig } from "../viewer/LightingRig.ts";
import type { LoadedValley } from "../viewer/ValleySceneLoader.ts";

const _fwd = new THREE.Vector3();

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

export function updateCheckpostFrame(
  cp: import("./CheckpostRuntime.ts").CheckpostRuntime | null,
  loaded: LoadedValley | null,
  physics: PhysicsWorld,
  fun: import("./FunRuntime.ts").FunRuntime | null,
  projects: import("./ValleyProjectsStore.ts").ValleyProjectsStore,
  hud: DriveHud,
  tel: VehicleTelemetry,
  phase: "BASECAMP" | "OUTBOUND" | "UNLOAD_CHOICE" | "RETURN" | "SUMMARY",
  targetId: import("../core/EventBus.ts").OutpostId | null,
  hold: boolean,
  dt: number,
): boolean {
  if (!cp || !loaded) return true;
  const wf = loaded.layout.river.waterfallPoint;
  const badge = cp.update({
    dt, x: tel.position.x, y: tel.position.y, z: tel.position.z, speedMps: tel.speedMps,
    groundedWheels: tel.groundedWheels, inMud: tel.inMud, boosting: tel.boosting,
    winchActive: fun?.winch.isAttached() ?? false,
    riverDistM: physics.distanceToRiver(tel.position.x, tel.position.z),
    waterfallDistM: Math.hypot(tel.position.x - wf.x, tel.position.z - wf.z),
    stormActive: fun?.weather.getMode() === "dusk_storm",
    steelBridgeBuilt: projects.isBuilt("east_gorge_bridge"),
    targetOutpostId: targetId, phase, hold,
  });
  hud.setBayBadge(badge);
  return cp.isBayAlignedForArrival();
}

export function updateJuiceAndCompass(
  dt: number,
  juice: DriveJuice | null,
  hud: DriveHud,
  iPos: THREE.Vector3,
  iQuat: THREE.Quaternion,
  tel: VehicleTelemetry,
  cfg: VehicleConfig,
  target: OutpostPlacement | null,
  inSpray: boolean,
  isDeliveryActive: boolean,
): void {
  if (juice) {
    const halfTrack = cfg.lowerCollider.halfX * 0.92 * VEHICLE_WORLD_SCALE;
    const rearOff = (cfg.lowerCollider.halfZ + 0.25) * VEHICLE_WORLD_SCALE;
    juice.update(dt, iPos, iQuat, tel.speedKmh, tel.groundedWheels, tel.inMud, inSpray, halfTrack, rearOff);
  }
  if (isDeliveryActive && target) {
    _fwd.set(0, 0, 1).applyQuaternion(iQuat);
    const dx = target.x - iPos.x;
    const dz = target.z - iPos.z;
    hud.setCompass(computeCompassHeading(_fwd.x, _fwd.z, dx, dz), target.label, Math.hypot(dx, dz));
  } else {
    hud.setCompass(null, "", 0);
  }
}
