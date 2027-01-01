import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DRIVE_HUD_HTML } from "../src/game/DriveHudTemplate.ts";
import { MountainTrafficLogic } from "../src/world/MountainTrafficLogic.ts";
import type { MountainLayout } from "../src/world/MountainTypes.ts";

const layout = JSON.parse(fs.readFileSync(path.resolve("public/data/mountain_pass_layout.json"), "utf8")) as MountainLayout;

describe("Dynamic NPC AI, cliff-fall physics, narrow roads & zero warning badges", () => {
  it("enforces narrow 3.8-4.2 m standard road widths with zero wide shoulders", () => {
    const standard = layout.spline.filter((s) => s.edge === 1 && s.bay === 0 && s.hairpin === 0);
    expect(standard.length).toBeGreaterThan(100);
    for (const s of standard) {
      expect(s.inW + s.outW).toBeGreaterThanOrEqual(3.75);
      expect(s.inW + s.outW).toBeLessThanOrEqual(4.25);
    }
  });

  it("enforces >= 35 m minimum NPC spawn spacing, independent speeds & autonomous unblock/reverse escape", () => {
    const ai = new MountainTrafficLogic(layout.spline);
    const a = ai.spawnAhead(200, "bus", 60);
    expect(a).not.toBeNull();
    // Reject spawn closer than 35 m
    expect(ai.spawnAhead(200, "van", 75)).toBeNull();
    const b = ai.spawnAhead(200, "van", 105);
    expect(b).not.toBeNull();
    expect(Math.abs(a!.s - b!.s)).toBeGreaterThanOrEqual(35);
    expect(a!.cruiseSpeedMps).toBeGreaterThanOrEqual(5.5);
    expect(a!.cruiseSpeedMps).toBeLessThanOrEqual(8.0);

    // Block unit A dead-ahead -> >1.8s triggers unblock_steer, >3.5s triggers 2.0s unblock_reverse!
    ai.reset();
    const pinned = ai.spawnAhead(300, "bus", 10)!;
    const s300 = layout.spline.find((p) => p.s >= 300)!;
    pinned.laneOffsetLeft = 0;
    for (let i = 0; i < 21; i++) ai.step(0.1, 300, 0, 1.65, 3.4, false);
    expect(pinned.behavior).toBe("unblock_steer");
    for (let i = 0; i < 18; i++) ai.step(0.1, 300, 0, 1.65, 3.4, false);
    expect(pinned.behavior).toBe("unblock_reverse");
    expect(pinned.targetSpeedMps).toBeLessThan(0);
    expect(pinned.reverseTimer).toBeGreaterThan(1.0);
    void s300;
  });

  it("detects NPC cliff-fall ragdoll state below roadY - 12 m and emits cliffFalls event", () => {
    const ai = new MountainTrafficLogic(layout.spline);
    const u = ai.spawnAhead(400, "van", 50)!;
    u.y -= 15.0;
    const ev = ai.step(0.1, 400, 0, 1.65, 3.4, false);
    expect(u.fallingOffCliff).toBe(true);
    expect(u.behavior).toBe("falling");
    expect(ev.cliffFalls.length).toBe(1);
    expect(ev.cliffFalls[0].id).toBe(u.id);
  });

  it("renders zero floating HUD warning badges in DRIVE_HUD_HTML", () => {
    expect(DRIVE_HUD_HTML).not.toContain("sign-banner");
    expect(DRIVE_HUD_HTML).not.toContain("hazard-sign");
    expect(DRIVE_HUD_HTML).not.toContain("combo-popup-layer");
  });
});
