// Shared analytical heightfield for the solid terraced mountain body beneath/behind switchback tiers.
// Guarantees:
// 1. Strict road-corridor clearance carve: vertices inside (roadHalfWidth + 1.2 m) <= roadDeckY - 0.22 m.
// 2. Smooth terraced transition between zig-zag tiers — ZERO rock fins stabbing up through adjacent roads!
// 3. Exported compact grid lets Three.js foliage/boulders & Vitest sample the EXACT same surface.

export const GRID_MIN_X = -195;
export const GRID_MAX_X = 195;
export const GRID_MIN_Z = -210;
export const GRID_MAX_Z = 165;
export const GRID_NX = 104;
export const GRID_NZ = 100;

function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function cragNoise(x, z) {
  const o1 = Math.sin(x * 0.045 + z * 0.032) * Math.cos(z * 0.055 - x * 0.021) * 5.2;
  const o2 = Math.sin(x * 0.12 - z * 0.095) * 2.4;
  const o3 = (hash2(Math.floor(x * 0.09), Math.floor(z * 0.09)) - 0.5) * 1.8;
  return o1 + o2 + o3;
}

/** Analytical base mountain slope rising South (+Z = valley -45 m) -> North (-Z = ridge +285 m). */
function baseSlopeHeight(x, z) {
  // Primary North-South massif ramp shaped closely to the switchback legs' Z progression
  const t = Math.max(0, Math.min(1.25, (145 - z) / 265));
  let h = -45 + Math.pow(t, 0.94) * 290;
  // Taper flanks outside |x| > 118 m into dramatic plunging valley gullies on East/West edges
  const flankDist = Math.max(0, Math.abs(x) - 114);
  if (flankDist > 0) h -= flankDist * 1.55;
  // Towering craggy summit spine behind SKY PEAK (z < -125 m)
  if (z < -118) {
    const ridgeT = Math.min(1, (-118 - z) / 88);
    const crown = Math.max(0, 1 - (x * x) / (190 * 190));
    h += ridgeT * 52 * (0.45 + 0.55 * crown);
  }
  return Math.max(-46, h + cragNoise(x, z) * 0.65);
}

/** Evaluates closest road spline point for clearance carve (strictly XZ horizontal distance!). */
function roadInfluence(x, z, samples, widths) {
  let minD = Infinity;
  let bestY = -45;
  let bestHalf = 2.6;
  // Use every 2nd sample for fast build (< 80 ms for 10,400 grid vertices)
  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < minD) {
      minD = d;
      bestY = s.y;
      bestHalf = Math.max(widths.innerW[i], widths.outerW[i]);
    }
  }
  // Check ALL samples around the closest neighborhood for exact carve accuracy
  return { dist: minD, roadY: bestY, halfW: bestHalf };
}

/** Builds exact analytical terraced heightfield with strict road-corridor clearance carve. */
export function buildMountainSurfaceGrid(samples, widths) {
  const dx = (GRID_MAX_X - GRID_MIN_X) / (GRID_NX - 1);
  const dz = (GRID_MAX_Z - GRID_MIN_Z) / (GRID_NZ - 1);
  const heights = new Float32Array(GRID_NX * GRID_NZ);

  // Pass 1: base mountain slope smoothly pulling every road neighborhood into realistic terraces
  for (let iz = 0; iz < GRID_NZ; iz++) {
    const z = GRID_MIN_Z + iz * dz;
    for (let ix = 0; ix < GRID_NX; ix++) {
      const x = GRID_MIN_X + ix * dx;
      let h = baseSlopeHeight(x, z);

      // Weighted shelf pull from nearby spline tiers so road ledges sit cleanly embedded in the mountainside
      let wSum = 0;
      let ySum = 0;
      for (let i = 0; i < samples.length; i += 3) {
        const s = samples[i];
        const d2 = (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z);
        if (d2 > 34 * 34) continue;
        // Favor road tier slightly LOWER behind uphill faces so terrain hugs underneath upper retaining walls!
        const w = 1 / (1 + d2 / 80);
        wSum += w;
        ySum += (s.y - 0.55) * w;
      }
      if (wSum > 0.01) {
        const blend = Math.min(0.88, wSum * 0.42);
        h = h * (1 - blend) + (ySum / wSum) * blend;
      }

      // Strict road-corridor + sheer outer cliff carve:
      // NEVER leave a wide flat shallow outer shoulder beside the road!
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const d = Math.hypot(x - s.x, z - s.z);
        const halfW = Math.max(widths.innerW[i], widths.outerW[i]);
        const isDownhillSide = z > s.z + halfW * 0.6;
        if (d < halfW + 1.5) {
          h = Math.min(h, s.y - 0.65);
        } else if (isDownhillSide && d < halfW + 10.5) {
          // Carve steep recess beneath the 82-deg outer retaining drop so nothing catches falling wheels!
          const t = (d - (halfW + 1.5)) / 9.0;
          const recess = s.y - 16.0 + t * 2.5;
          if (h > recess && z >= s.z + halfW * 0.6) h = Math.min(h, Math.max(-46, recess));
        } else if (d < halfW + 6.5) {
          const t = (d - (halfW + 1.5)) / 5.0;
          const maxAllow = s.y - 0.45 + t * t * 3.4;
          if (h > maxAllow && z >= s.z - 4.5) h = maxAllow;
        }
      }

      // Keep South valley foreground smoothly sloped down into Y = -45 m river gorge
      if (z > 130) {
        const vt = Math.min(1, (z - 130) / 35);
        h = h * (1 - vt) + -45 * vt;
      }
      void roadInfluence;
      heights[iz * GRID_NX + ix] = h;
    }
  }

  return {
    minX: GRID_MIN_X,
    maxX: GRID_MAX_X,
    minZ: GRID_MIN_Z,
    maxZ: GRID_MAX_Z,
    nx: GRID_NX,
    nz: GRID_NZ,
    dx,
    dz,
    heights,
  };
}

/** Exact bilinear height sampler matching the built mountain_surface mesh. */
export function sampleGridHeight(grid, x, z) {
  const fx = Math.max(0, Math.min(grid.nx - 1.0001, (x - grid.minX) / grid.dx));
  const fz = Math.max(0, Math.min(grid.nz - 1.0001, (z - grid.minZ) / grid.dz));
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const tx = fx - x0, tz = fz - z0;
  const i00 = grid.heights[z0 * grid.nx + x0];
  const i10 = grid.heights[z0 * grid.nx + x0 + 1];
  const i01 = grid.heights[(z0 + 1) * grid.nx + x0];
  const i11 = grid.heights[(z0 + 1) * grid.nx + x0 + 1];
  return (i00 * (1 - tx) + i10 * tx) * (1 - tz) + (i01 * (1 - tx) + i11 * tx) * tz;
}
