import { describe, expect, it } from "vitest";
import { verifyAllPhase1Assets } from "../scripts/verify_phase1_assets.mjs";

describe("Hero GLB read-only lock & Pass 2A asset integrity", () => {
  it("passes finite vertices, locked 436f02e bbox sizes, required nodes, and git diff lock", async () => {
    const res = await verifyAllPhase1Assets();
    expect(res.checkedFiles).toBe(36);
    expect(res.errors, res.errors.join("\n")).toEqual([]);
    const allowedNew = new Set([
      "public/models/firewatch_tower.glb",
      "public/models/log_beam_bridge.glb",
      "public/models/ramp_jump_bridge.glb",
      "public/models/steel_bridge.glb",
      "public/models/breakable_barricade.glb",
      "public/models/roof_lightbar.glb",
      "public/models/snorkel_exhaust.glb",
      "public/models/heavy_bullbar.glb",
    ]);
    for (const changed of res.changedGlbs) {
      expect(changed === "public/models/pinefall_valley_terrain.glb" || allowedNew.has(changed)).toBe(true);
    }
  });
});
