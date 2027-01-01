export type MountainVehicleId = "kei_climber" | "mountain_jeep" | "alpine_lorry";
export type MountainCheckpointId =
  | "foothill_base"
  | "chai_point"
  | "gorge_tunnel"
  | "cloud_ridge"
  | "sky_peak";

export interface MountainSplineSample {
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  lx: number;
  lz: number;
  innerSign?: number; // +1 when LEFT (+lx,+lz) faces mountain (-Z), -1 when RIGHT faces mountain
  inW: number;
  outW: number;
  grade: number;
  hairpin: number;
  edge: number;
  slick: number;
  bay: number;
}

export interface MountainCheckpoint {
  id: MountainCheckpointId;
  label: string;
  bayLabel: string;
  multiplier: number;
  s: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  craneX: number;
  craneZ: number;
  palletX: number;
  palletZ: number;
}

export interface MountainPassingBay {
  id: string;
  s: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  signX: number;
  signZ: number;
  innerOffsetX: number;
  innerOffsetZ: number;
}

export interface MountainArchProp {
  id: string;
  model: string;
  role: "overhang" | "tunnel";
  s: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface MountainHairpinSign {
  id: string;
  s: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  turnRight: boolean;
}

export interface MountainSurfaceGrid {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  nx: number;
  nz: number;
  dx: number;
  dz: number;
  heights: number[];
}

export interface MountainLayout {
  version: number;
  worldModel: string;
  totalLengthM: number;
  elevationGainM: number;
  cloudSeaY: number;
  surfaceGrid?: MountainSurfaceGrid;
  assetManifest: string[];
  checkpoints: MountainCheckpoint[];
  passingBays: MountainPassingBay[];
  hairpins?: MountainHairpinSign[];
  archProps: MountainArchProp[];
  waterfallPoint: { s: number; x: number; y: number; z: number };
  rockfallZones: Array<{ id: string; s: number; x: number; y: number; z: number }>;
  spline: MountainSplineSample[];
}

export interface NearestSplineHit {
  index: number;
  sample: MountainSplineSample;
  distSq: number;
  horizDist: number;
  lateralLeft: number; // + = inner cliff side, - = outer abyss side
}

/** Finds closest sample along the multi-turn spiral, using yHint / sHint to avoid snapping to wrong turns. */
export function findNearestSplineSample(
  spline: readonly MountainSplineSample[],
  x: number,
  z: number,
  yHint?: number,
  sHint?: number,
  sWindowM = 90,
): NearestSplineHit {
  let bestIdx = 0;
  let bestScore = Infinity;
  const search = (restrictS: boolean) => {
    for (let i = 0; i < spline.length; i++) {
      const p = spline[i];
      if (restrictS && sHint !== undefined && Math.abs(p.s - sHint) > sWindowM) continue;
      const dx = x - p.x;
      const dz = z - p.z;
      const dy = !restrictS && yHint !== undefined ? (yHint - p.y) * 2.8 : 0;
      const score = dx * dx + dz * dz + dy * dy;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
  };
  search(sHint !== undefined);
  if (!Number.isFinite(bestScore)) search(false);
  const s = spline[bestIdx];
  const dx = x - s.x;
  const dz = z - s.z;
  return {
    index: bestIdx,
    sample: s,
    distSq: dx * dx + dz * dz,
    horizDist: Math.hypot(dx, dz),
    lateralLeft: dx * s.lx + dz * s.lz,
  };
}

/** Linearly interpolates a pose & frame at exact spline arc-length s (meters). */
export function sampleSplineAtS(spline: readonly MountainSplineSample[], s: number): MountainSplineSample {
  if (spline.length === 0) {
    return { s: 0, x: 0, y: 0, z: 0, tx: 0, tz: 1, lx: 1, lz: 0, inW: 2.5, outW: 2.5, grade: 0, hairpin: 0, edge: 0, slick: 0, bay: 0 };
  }
  const clamped = Math.max(spline[0].s, Math.min(spline[spline.length - 1].s, s));
  let lo = 0;
  let hi = spline.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (spline[mid].s <= clamped) lo = mid;
    else hi = mid;
  }
  const a = spline[lo];
  const b = spline[hi];
  const t = Math.max(0, Math.min(1, (clamped - a.s) / Math.max(1e-5, b.s - a.s)));
  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tl = Math.hypot(tx, tz) || 1;
  const ntx = tx / tl;
  const ntz = tz / tl;
  return {
    s: clamped,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    tx: ntx,
    tz: ntz,
    lx: ntz,
    lz: -ntx,
    innerSign: -ntx <= 0 ? 1 : -1,
    inW: a.inW + (b.inW - a.inW) * t,
    outW: a.outW + (b.outW - a.outW) * t,
    grade: a.grade + (b.grade - a.grade) * t,
    hairpin: t < 0.5 ? a.hairpin : b.hairpin,
    edge: t < 0.5 ? a.edge : b.edge,
    slick: t < 0.5 ? a.slick : b.slick,
    bay: t < 0.5 ? a.bay : b.bay,
  };
}

/** Exact analytical valley floor height matching MountainSceneryBuilder's gorge floor mesh. */
export function sampleValleyFloorY(x: number, z: number): number {
  const riverZ = 215 + Math.sin(x * 0.014) * 58;
  const distR = Math.abs(z - riverZ);
  const bankLift = Math.min(28, Math.max(0, (distR - 22) * 0.24));
  return -45 + bankLift + Math.sin(x * 0.04) * Math.cos(z * 0.035) * 5;
}

/** Samples exact solid mountain_surface height inside grid bounds, or valley floor outside. */
export function sampleMountainSurfaceY(layout: MountainLayout, x: number, z: number): number {
  const g = layout.surfaceGrid;
  if (!g || x < g.minX || x > g.maxX || z < g.minZ || z > g.maxZ) return sampleValleyFloorY(x, z);
  const fx = Math.max(0, Math.min(g.nx - 1.0001, (x - g.minX) / g.dx));
  const fz = Math.max(0, Math.min(g.nz - 1.0001, (z - g.minZ) / g.dz));
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const tx = fx - x0, tz = fz - z0;
  const i00 = g.heights[z0 * g.nx + x0];
  const i10 = g.heights[z0 * g.nx + x0 + 1];
  const i01 = g.heights[(z0 + 1) * g.nx + x0];
  const i11 = g.heights[(z0 + 1) * g.nx + x0 + 1];
  return (i00 * (1 - tx) + i10 * tx) * (1 - tz) + (i01 * (1 - tx) + i11 * tx) * tz;
}

/** Computes local terrain slope angle in degrees using central finite differences. */
export function sampleMountainSlopeDeg(layout: MountainLayout, x: number, z: number, eps = 1.5): number {
  const hx = (sampleMountainSurfaceY(layout, x + eps, z) - sampleMountainSurfaceY(layout, x - eps, z)) / (2 * eps);
  const hz = (sampleMountainSurfaceY(layout, x, z + eps) - sampleMountainSurfaceY(layout, x, z - eps)) / (2 * eps);
  const ny = 1 / Math.sqrt(1 + hx * hx + hz * hz);
  return Math.acos(Math.max(-1, Math.min(1, ny))) * (180 / Math.PI);
}
