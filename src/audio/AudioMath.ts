import type { ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";

export type SurfaceKind = "dirt" | "mud" | "wood_bridge" | "steel_bridge" | "airborne";

export interface AmbientMix {
  forestGain: number;
  birdChanceScale: number;
  alpineGain: number;
  alpineFreqHz: number;
  riverGain: number;
  waterfallGain: number;
  rainGain: number;
}

function insideOrientedBox(
  px: number, pz: number,
  cx: number, cz: number,
  rotY: number,
  halfW: number, halfL: number,
): boolean {
  const dx = px - cx;
  const dz = pz - cz;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= halfW && Math.abs(lz) <= halfL;
}

/** Pure surface classifier used by SurfaceFoleyAudio and unit tests. */
export function detectSurfaceType(
  layout: ValleyLayout,
  x: number,
  z: number,
  groundedWheels: number,
  inMud: boolean,
  steelBridgeBuilt: boolean,
): SurfaceKind {
  if (groundedWheels === 0) return "airborne";

  if (steelBridgeBuilt) {
    const sb = layout.structures.find((s) => s.role === "steel_bridge");
    if (sb && insideOrientedBox(x, z, sb.x, sb.z, sb.rotY, 2.7, 6.2)) return "steel_bridge";
  }

  for (const h of layout.hazards as ModelPlacement[]) {
    if (h.role === "bridge" && insideOrientedBox(x, z, h.x, h.z, h.rotY, 2.4, 3.2)) return "wood_bridge";
    if (h.role === "log_beam" && insideOrientedBox(x, z, h.x, h.z, h.rotY, 2.0, 5.2)) return "wood_bridge";
  }

  if (inMud) return "mud";
  const mudZone = layout.hazardZones.find((hz) => hz.type === "mud_basin");
  if (mudZone && Math.hypot(x - mudZone.x, z - mudZone.z) <= mudZone.radius * 0.85) return "mud";

  return "dirt";
}

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }

/** Pure environmental mix computation for elevation wind, forest floor, river, waterfall & storm. */
export function computeAmbientMix(
  elevationY: number,
  riverDistM: number,
  waterfallDistM: number,
  stormActive: boolean,
): AmbientMix {
  const elevNorm = clamp01((elevationY - 12) / 28);
  const forestGain = 0.052 * (1 - elevNorm * 0.65);
  const birdChanceScale = stormActive ? 0.12 : clamp01(1 - (elevationY - 10) / 20);
  const alpineGain = 0.015 + elevNorm * 0.075 + (stormActive ? 0.032 : 0);
  const alpineFreqHz = 560 + elevNorm * 580 + (stormActive ? 140 : 0);

  const riverT = clamp01(1 - riverDistM / 52);
  const riverGain = riverT * riverT * 0.10;

  const wfT = clamp01(1 - waterfallDistM / 34);
  const waterfallGain = wfT * wfT * 0.145;

  const rainGain = stormActive ? 0.095 : 0;
  return { forestGain, birdChanceScale, alpineGain, alpineFreqHz, riverGain, waterfallGain, rainGain };
}
