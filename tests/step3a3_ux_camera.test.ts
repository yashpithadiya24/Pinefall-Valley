import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ChaseCamera } from "../src/game/ChaseCamera.ts";
import type { StorageLike } from "../src/game/DeliveryLoop.ts";
import { OUTPOST_SHORT_LABELS, projectHeadingUp } from "../src/game/MiniMap.ts";
import { ProgressionStore } from "../src/game/ProgressionStore.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "../src/game/VehicleConfigs.ts";

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
}

describe("Step 3A-3 — GPS radar, multi-mode orbit camera & showroom unlock guard", () => {
  it("defines HOOD & INTERIOR offsets for all 3 vehicles, cycles CHASE -> HOOD -> INTERIOR -> CHASE & clamps pitch", () => {
    for (const id of VEHICLE_ORDER) {
      const cfg = VEHICLE_CONFIGS[id];
      expect(cfg.hoodCameraOffset.y).toBeGreaterThan(1.0);
      expect(cfg.hoodCameraOffset.z).toBeGreaterThan(0.5);
      expect(cfg.interiorCameraOffset.y).toBeGreaterThan(cfg.hoodCameraOffset.y - 0.05);
      expect(cfg.interiorCameraOffset.z).toBeLessThan(cfg.hoodCameraOffset.z);
    }

    const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.4, 480);
    const chase = new ChaseCamera(cam, () => 0);
    expect(chase.getMode()).toBe("CHASE");
    expect(chase.cycleCameraMode()).toBe("HOOD");
    expect(cam.near).toBeCloseTo(0.12, 4);
    expect(chase.cycleCameraMode()).toBe("INTERIOR");
    chase.onOrbitDrag(0, 9999);
    expect(chase.getOrbitPitch()).toBeLessThanOrEqual(0.38);
    chase.onOrbitDrag(0, -9999);
    expect(chase.getOrbitPitch()).toBeGreaterThanOrEqual(-0.38);
    expect(chase.cycleCameraMode()).toBe("CLIFF-EDGE");
    expect(chase.cycleCameraMode()).toBe("CHASE");
    expect(cam.near).toBeCloseTo(0.4, 4);
    chase.onOrbitDrag(0, 9999);
    expect(chase.getOrbitPitch()).toBeLessThanOrEqual(0.88);
    chase.onOrbitDrag(0, -9999);
    expect(chase.getOrbitPitch()).toBeGreaterThanOrEqual(-0.22);

    // Verify showroom toggle engages cleanly without breaking drive mode.
    chase.setShowroomMode(true);
    expect(chase.isShowroom()).toBe(true);
    chase.setShowroomMode(false);
    expect(chase.isShowroom()).toBe(false);
  });

  it("exposes all 6 named outposts (incl. FIREWATCH & TIMBER MILL) and rotates radar coordinates heading-up accurately", () => {
    expect(OUTPOST_SHORT_LABELS).toEqual({
      basecamp: "BASECAMP",
      river_station: "RIVER STN",
      pine_ridge: "PINE RIDGE",
      summit_camp: "SUMMIT",
      firewatch_peak: "FIREWATCH",
      timber_mill: "TIMBER MILL",
    });

    // At Basecamp facing -Z (fwd = (0, -1)), ahead (-Z) maps UP (y < cy) and driver's right (+X) maps RIGHT (x > cx).
    const ahead = projectHeadingUp(0, 16, 0, 116, 0, -1, 1.0, 94, 78);
    expect(ahead.x).toBeCloseTo(94, 5);
    expect(ahead.y).toBeCloseTo(-22, 5);

    const right = projectHeadingUp(20, 116, 0, 116, 0, -1, 1.0, 94, 78);
    expect(right.x).toBeCloseTo(114, 5);
    expect(right.y).toBeCloseTo(78, 5);

    // Facing +Z (fwd = (0, 1)), ahead (+Z) maps UP (y < cy) and driver's right (-X) maps RIGHT (x > cx).
    const aheadSouth = projectHeadingUp(0, 136, 0, 116, 0, 1, 1.0, 94, 78);
    expect(aheadSouth.x).toBeCloseTo(94, 5);
    expect(aheadSouth.y).toBeCloseTo(58, 5);
    const rightSouth = projectHeadingUp(-20, 116, 0, 116, 0, 1, 1.0, 94, 78);
    expect(rightSouth.x).toBeCloseTo(114, 5);
    expect(rightSouth.y).toBeCloseTo(78, 5);
  });

  it("keeps locked vehicles locked during showroom preview until explicitly unlocked", () => {
    const storage = new MemoryStorage();
    const store = new ProgressionStore(storage);
    expect(store.isVehicleUnlocked("trail_pickup")).toBe(true);
    expect(store.isVehicleUnlocked("mud_buggy")).toBe(false);
    expect(store.isVehicleUnlocked("timber_truck")).toBe(false);

    // Failed unlock attempt leaves vehicle locked.
    expect(store.unlockVehicle("timber_truck", () => false)).toBe(false);
    expect(store.isVehicleUnlocked("timber_truck")).toBe(false);

    // Successful unlock updates status permanently.
    expect(store.unlockVehicle("mud_buggy", () => true)).toBe(true);
    expect(store.isVehicleUnlocked("mud_buggy")).toBe(true);
    expect(store.isVehicleUnlocked("timber_truck")).toBe(false);
  });
});
