import type { Vec3 } from "../map/ValleyTypes.ts";

export interface CameraPreset {
  id: string;
  hotkey: "1" | "2" | "3" | "4" | "5" | "6";
  label: string;
  position: Vec3;
  target: Vec3;
}

export const VALLEY_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: "overview",
    hotkey: "1",
    label: "Valley Overview",
    position: { x: 118, y: 122, z: 162 },
    target: { x: -8, y: 8, z: -8 },
  },
  {
    id: "basecamp",
    hotkey: "2",
    label: "Basecamp Dock",
    position: { x: 24, y: 14, z: 138 },
    target: { x: 4, y: 3.5, z: 112 },
  },
  {
    id: "waterfall_bridge",
    hotkey: "3",
    label: "Waterfall Bridge",
    position: { x: -12, y: 16, z: 14 },
    target: { x: -31, y: 4.5, z: -18 },
  },
  {
    id: "mud_fork",
    hotkey: "4",
    label: "Mud Basin & Fork",
    position: { x: 42, y: 15, z: 96 },
    target: { x: 12, y: 3.0, z: 68 },
  },
  {
    id: "landslide_shelf",
    hotkey: "5",
    label: "Landslide Shelf",
    position: { x: -38, y: 34, z: -36 },
    target: { x: -8, y: 17.5, z: -78 },
  },
  {
    id: "summit_camp",
    hotkey: "6",
    label: "Summit Camp",
    position: { x: 108, y: 34, z: -64 },
    target: { x: 84, y: 22.5, z: -96 },
  },
];

const SPECIAL_NODE_PATTERNS = [
  /^wheel_/,
  /^plank_/,
  /^ramp_front$/,
  /^crane_/,
  /^head$/,
  /^head_antlers$/,
  /^water_sheet$/,
  /^foam_base$/,
  /^puddle_surface$/,
  /^spare_tire$/,
];

export function isSpecialNodeName(name: string): boolean {
  return SPECIAL_NODE_PATTERNS.some((re) => re.test(name));
}

export function assetDisplayName(glbPath: string): string {
  const base = glbPath.split("/").pop() ?? glbPath;
  return base.replace(/\.glb$/i, "");
}

export function toPublicUrl(relPath: string): string {
  return "/" + relPath.replace(/^public\//, "").replace(/^\/+/, "");
}
