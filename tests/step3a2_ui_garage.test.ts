import { describe, expect, it } from "vitest";
import {
  CARGO_DROP_HEIGHT_M,
  CARGO_LOAD_TOTAL_SEC,
  computeCargoDropOffset,
} from "../src/game/CargoManager.ts";
import type { StorageLike } from "../src/game/DeliveryLoop.ts";
import { MINIMAP_SIZE_PX, worldToMiniMap } from "../src/game/MiniMap.ts";
import { PAINT_ORDER, PAINT_SWATCHES } from "../src/game/PaintSwatches.ts";
import { ProgressionStore } from "../src/game/ProgressionStore.ts";

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe("Step 3A-2 — Paint customization, MiniMap projection & 3D cargo drop-in", () => {
  it("persists per-vehicle paint customization and resets cleanly on reset()", () => {
    expect(PAINT_ORDER).toHaveLength(6);
    expect(PAINT_SWATCHES.classic.hex).toBeNull();

    const storage = new MemoryStorage();
    const store = new ProgressionStore(storage);
    expect(store.getVehiclePaint("trail_pickup")).toBe("classic");
    expect(store.getVehiclePaint("mud_buggy")).toBe("classic");
    expect(store.getVehiclePaint("timber_truck")).toBe("classic");

    store.setVehiclePaint("trail_pickup", "crimson");
    store.setVehiclePaint("mud_buggy", "alpine");
    store.setVehiclePaint("timber_truck", "sunflower");

    // Reload verifies localStorage persistence.
    const reloaded = new ProgressionStore(storage);
    expect(reloaded.getVehiclePaint("trail_pickup")).toBe("crimson");
    expect(reloaded.getVehiclePaint("mud_buggy")).toBe("alpine");
    expect(reloaded.getVehiclePaint("timber_truck")).toBe("sunflower");

    reloaded.reset();
    expect(reloaded.getVehiclePaint("trail_pickup")).toBe("classic");
    expect(reloaded.getVehiclePaint("mud_buggy")).toBe("classic");
    expect(reloaded.getVehiclePaint("timber_truck")).toBe("classic");
  });

  it("maps valley world coordinates [-240..240] strictly within MiniMap bounds [0..size]", () => {
    const center = worldToMiniMap(0, 0, MINIMAP_SIZE_PX);
    expect(center.px).toBeCloseTo(MINIMAP_SIZE_PX / 2, 5);
    expect(center.py).toBeCloseTo(MINIMAP_SIZE_PX / 2, 5);

    const minCorner = worldToMiniMap(-240, -240, MINIMAP_SIZE_PX);
    expect(minCorner).toEqual({ px: 0, py: 0 });

    const maxCorner = worldToMiniMap(240, 240, MINIMAP_SIZE_PX);
    expect(maxCorner).toEqual({ px: MINIMAP_SIZE_PX, py: MINIMAP_SIZE_PX });

    // Out-of-bounds positions clamp strictly inside canvas bounds.
    const clampedLo = worldToMiniMap(-999, -450, MINIMAP_SIZE_PX);
    expect(clampedLo).toEqual({ px: 0, py: 0 });
    const clampedHi = worldToMiniMap(999, 480, MINIMAP_SIZE_PX);
    expect(clampedHi).toEqual({ px: MINIMAP_SIZE_PX, py: MINIMAP_SIZE_PX });
  });

  it("staggers 3D cargo drop-in from +2.4 m aloft and seats every crate flush at t = 1.3 s", () => {
    // At t = 0 all crates start aloft at +2.4 m.
    for (let i = 0; i < 3; i++) {
      const start = computeCargoDropOffset(0, i);
      expect(start.yOffset).toBeCloseTo(CARGO_DROP_HEIGHT_M, 5);
      expect(start.landed).toBe(false);
    }

    // Stagger verification: at t = 0.20 s crate 0 is dropping while crate 1 & 2 wait aloft.
    const c0Mid = computeCargoDropOffset(0.20, 0);
    const c1Wait = computeCargoDropOffset(0.20, 1);
    expect(c0Mid.yOffset).toBeLessThan(CARGO_DROP_HEIGHT_M);
    expect(c1Wait.yOffset).toBeCloseTo(CARGO_DROP_HEIGHT_M, 5);

    // At t = 1.3 s (full load duration), every crate is seated cleanly at 0 offset with landed=true.
    for (let i = 0; i < 4; i++) {
      const end = computeCargoDropOffset(CARGO_LOAD_TOTAL_SEC, i);
      expect(end.yOffset).toBe(0);
      expect(end.landed).toBe(true);
    }
  });
});
