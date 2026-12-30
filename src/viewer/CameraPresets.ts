import type { Vec3 } from "../map/ValleyTypes.ts";

export interface CameraPreset {
  id: string;
  hotkey: "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
  label: string;
  position: Vec3;
  target: Vec3;
}

export const VALLEY_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: "overview",
    hotkey: "1",
    label: "Valley Overview",
    position: { x: 185, y: 175, z: 245 },
    target: { x: -8, y: 14, z: -24 },
  },
  {
    id: "basecamp",
    hotkey: "2",
    label: "Basecamp Dock",
    position: { x: 26, y: 16, z: 198 },
    target: { x: 4, y: 3.5, z: 168 },
  },
  {
    id: "waterfall_bridge",
    hotkey: "3",
    label: "Waterfall Bridge",
    position: { x: -20, y: 18, z: 10 },
    target: { x: -43, y: 5.0, z: -28 },
  },
  {
    id: "mud_fork",
    hotkey: "4",
    label: "Mud Basin & Fork",
    position: { x: 58, y: 16, z: 132 },
    target: { x: 28, y: 3.0, z: 102 },
  },
  {
    id: "landslide_shelf",
    hotkey: "5",
    label: "Landslide Shelf",
    position: { x: -34, y: 38, z: -42 },
    target: { x: -6, y: 21.0, z: -89 },
  },
  {
    id: "summit_camp",
    hotkey: "6",
    label: "Summit Camp",
    position: { x: 152, y: 42, z: -64 },
    target: { x: 118, y: 28.5, z: -96 },
  },
  {
    id: "firewatch_peak",
    hotkey: "7",
    label: "Firewatch Peak",
    position: { x: 18, y: 58, z: -138 },
    target: { x: -20, y: 42.5, z: -182 },
  },
  {
    id: "ramp_log_crossing",
    hotkey: "8",
    label: "Ramp Jump & Log Crossing",
    position: { x: 32, y: 32, z: 14 },
    target: { x: 38, y: 12.5, z: -30 },
  },
  {
    id: "timber_mill_gorge",
    hotkey: "9",
    label: "Timber Mill & East Gorge",
    position: { x: 178, y: 40, z: 112 },
    target: { x: 118, y: 10.5, z: 68 },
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
