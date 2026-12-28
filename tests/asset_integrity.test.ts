import { describe, expect, it } from "vitest";
import { verifyAllPhase1Assets } from "../scripts/verify_phase1_assets.mjs";

describe("Phase 1 Hero GLB read-only lock & asset integrity", () => {
  it("passes finite vertices, locked 436f02e bbox sizes, required nodes, and git diff lock", async () => {
    const res = await verifyAllPhase1Assets();
    expect(res.checkedFiles).toBe(28);
    expect(res.errors, res.errors.join("\n")).toEqual([]);
    for (const changed of res.changedGlbs) {
      expect(changed).toBe("public/models/pinefall_valley_terrain.glb");
    }
  });
});
