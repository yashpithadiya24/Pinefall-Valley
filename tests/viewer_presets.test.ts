import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { HERO_ASSET_MANIFEST } from "../src/map/ValleyAssets.ts";
import {
  VALLEY_CAMERA_PRESETS,
  assetDisplayName,
  isSpecialNodeName,
  toPublicUrl,
} from "../src/viewer/CameraPresets.ts";
import { composeInstanceMatrix } from "../src/viewer/InstancedPropBuilder.ts";

describe("Step 1D Viewer configuration & helpers", () => {
  it("defines all 9 unique camera presets (hotkeys 1-9) inside 480x480m world bounds", () => {
    expect(VALLEY_CAMERA_PRESETS.length).toBe(9);
    const keys = VALLEY_CAMERA_PRESETS.map((p) => p.hotkey);
    expect(new Set(keys)).toEqual(new Set(["1", "2", "3", "4", "5", "6", "7", "8", "9"]));
    for (const p of VALLEY_CAMERA_PRESETS) {
      expect(p.label.length).toBeGreaterThan(2);
      expect(p.position.y).toBeGreaterThan(p.target.y);
      expect(Math.abs(p.target.x)).toBeLessThanOrEqual(240);
      expect(Math.abs(p.target.z)).toBeLessThanOrEqual(240);
    }
  });

  it("covers all 35 unique Hero & Environment GLB assets and maps public URLs cleanly", () => {
    expect(HERO_ASSET_MANIFEST.length).toBe(35);
    expect(new Set(HERO_ASSET_MANIFEST).size).toBe(35);
    for (const rel of HERO_ASSET_MANIFEST) {
      expect(fs.existsSync(path.resolve(rel)), `Missing ${rel}`).toBe(true);
      expect(toPublicUrl(rel)).toMatch(/^\/models\/.+\.glb$/);
      expect(assetDisplayName(rel)).not.toContain(".glb");
    }
  });

  it("identifies animated/mutating special node names accurately", () => {
    for (const name of [
      "wheel_fl",
      "wheel_rr2",
      "plank_01",
      "plank_10",
      "ramp_front",
      "crane_turret",
      "crane_boom",
      "crane_hook",
      "head",
      "head_antlers",
      "water_sheet",
      "foam_base",
      "puddle_surface",
    ]) {
      expect(isSpecialNodeName(name), name).toBe(true);
    }
    expect(isSpecialNodeName("body_lower")).toBe(false);
    expect(isSpecialNodeName("outer_frame")).toBe(false);
  });

  it("composes instanced transform matrices with exact translation, yaw, and uniform scale", () => {
    const m = composeInstanceMatrix({ x: 12, y: 4.5, z: -28, rotY: Math.PI / 2, scale: 1.25 });
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    m.decompose(pos, quat, scl);
    expect(pos.x).toBeCloseTo(12, 4);
    expect(pos.y).toBeCloseTo(4.5, 4);
    expect(pos.z).toBeCloseTo(-28, 4);
    expect(scl.x).toBeCloseTo(1.25, 4);
    expect(scl.y).toBeCloseTo(1.25, 4);
    expect(scl.z).toBeCloseTo(1.25, 4);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
    expect(fwd.x).toBeCloseTo(1, 4);
    expect(fwd.z).toBeCloseTo(0, 4);
  });
});
