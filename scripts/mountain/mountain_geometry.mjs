// Pierce-free switchback road deck, world-space rock retaining skirt, short inner bank & solid mountain surface mesh.
// Uses world-position UVs ((x+z)*0.12, y*0.18) on all rock/cliffs (ZERO stretched oval streaks!)
// and arc-length UVs (s/7.0, lateral/5.0) on the road deck.

import { buildMountainSurfaceGrid, cragNoise } from "./mountain_surface.mjs";

function pushQuad(arr, a, b, c, d) { arr.push(a, b, c, a, c, d); }
function smoothstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

function zoneColor(y, role, noise = 0) {
  const n = noise * 0.045;
  if (y > 170) {
    if (role === "road") return [0.76 + n, 0.78 + n, 0.81 + n];
    if (role === "slope") return [0.84 + n, 0.87 + n, 0.92 + n];
    if (role === "snow") return [0.95, 0.97, 0.99];
    return [0.50 + n, 0.52 + n, 0.56 + n];
  }
  if (y > 110) {
    if (role === "road") return [0.64 + n, 0.55 + n, 0.44 + n];
    if (role === "slope") return [0.46 + n, 0.44 + n, 0.41 + n];
    return [0.45 + n, 0.43 + n, 0.41 + n];
  }
  if (y > 48) {
    if (role === "road") return [0.66 + n, 0.49 + n, 0.35 + n];
    if (role === "slope") return [0.42 + n, 0.34 + n, 0.27 + n];
    return [0.46 + n, 0.36 + n, 0.29 + n];
  }
  if (role === "road") return [0.68 + n, 0.54 + n, 0.39 + n];
  if (role === "slope") return [0.28 + n, 0.35 + n, 0.23 + n];
  return [0.42 + n, 0.39 + n, 0.33 + n];
}

function finalizeNormals(buf) {
  const vCount = buf.pos.length / 3;
  const nrm = new Float32Array(vCount * 3);
  for (let i = 0; i < buf.idx.length; i += 3) {
    const a = buf.idx[i] * 3, b = buf.idx[i + 1] * 3, c = buf.idx[i + 2] * 3;
    const abx = buf.pos[b] - buf.pos[a], aby = buf.pos[b + 1] - buf.pos[a + 1], abz = buf.pos[b + 2] - buf.pos[a + 2];
    const acx = buf.pos[c] - buf.pos[a], acy = buf.pos[c + 1] - buf.pos[a + 1], acz = buf.pos[c + 2] - buf.pos[a + 2];
    const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz;
    nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz;
    nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
  }
  for (let i = 0; i < vCount; i++) {
    const k = i * 3;
    const len = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1;
    nrm[k] /= len; nrm[k + 1] /= len; nrm[k + 2] /= len;
  }
  return {
    positions: new Float32Array(buf.pos),
    normals: nrm,
    colors: new Float32Array(buf.col),
    uvs: new Float32Array(buf.uv),
    indices: new Uint32Array(buf.idx),
  };
}

function addV(buf, x, y, z, rgb, u, v) {
  const id = buf.pos.length / 3;
  buf.pos.push(x, y, z);
  buf.col.push(Math.max(0.08, Math.min(1, rgb[0])), Math.max(0.08, Math.min(1, rgb[1])), Math.max(0.08, Math.min(1, rgb[2])));
  buf.uv.push(u, v);
  return id;
}

function rockUV(x, y, z) {
  return [(x + z) * 0.12, y * 0.18];
}

export function buildMountainMeshes(samples, widths) {
  const grid = buildMountainSurfaceGrid(samples, widths);
  const road = { pos: [], col: [], uv: [], idx: [] };
  const cliff = { pos: [], col: [], uv: [], idx: [] };
  const wall = { pos: [], col: [], uv: [], idx: [] };
  const snow = { pos: [], col: [], uv: [], idx: [] };
  const n = samples.length;

  // Build clean road deck + world-space oriented retaining skirt (downhill/+Z) & low rock-cut curb bank (uphill/-Z)
  for (let i = 0; i < n; i++) {
    const p = samples[i];
    const inW = widths.innerW[i];
    const outW = widths.outerW[i];
    const innerSign = p.innerSign ?? (p.lz <= 0 ? 1 : -1);
    const leftW = innerSign > 0 ? inW : outW;
    const rightW = innerSign > 0 ? outW : inW;
    const uRoad = p.s / 7.0;
    const rNoise = cragNoise(p.x, p.z) * 0.08;
    const rc = widths.isWetSlick[i] === 1 ? [0.36, 0.45, 0.50] : zoneColor(p.y, "road", rNoise);
    const lipRgb = widths.isEdgeCrumble[i] === 1 ? [0.76, 0.54, 0.36] : [rc[0] * 0.90, rc[1] * 0.90, rc[2] * 0.90];

    const lX = p.x + p.lx * leftW, lZ = p.z + p.lz * leftW;
    const rX = p.x - p.lx * rightW, rZ = p.z - p.lz * rightW;
    // Exact road UVs: (arcLength / 7.0, lateralOffset / 5.0)
    const iL = addV(road, lX, p.y - 0.03, lZ, innerSign > 0 ? rc : lipRgb, uRoad, -leftW / 5.0);
    const iM = addV(road, p.x, p.y + 0.03, p.z, [rc[0] * 1.03, rc[1] * 1.03, rc[2] * 1.03], uRoad, 0.0);
    const iR = addV(road, rX, p.y - 0.03, rZ, innerSign < 0 ? rc : lipRgb, uRoad, rightW / 5.0);

    // World-space mountain/valley exposure per side (never flips across switchbacks!)
    // Downhill (+Z) AND outer hairpin noses get clean retaining walls; Uphill (-Z) gets low rock-cut bank (< 7 m).
    const leftIsValley = smoothstep(-0.28, 0.28, p.lz);
    const rightIsValley = smoothstep(-0.28, 0.28, -p.lz);
    const isHairpin = p.isHairpin;

    // Tiny 0.25 m bevelled outer lip -> IMMEDIATE near-vertical ~82-deg sheer drop (18 m down, 2.4 m out)!
    const stoneL = isHairpin ? [0.58, 0.54, 0.48] : zoneColor(p.y, "wall", rNoise);
    const dropL = 6.0 + leftIsValley * 14.0;
    const outL = 0.25 + leftIsValley * 2.15;
    const lLipX = lX + p.lx * 0.25, lLipZ = lZ + p.lz * 0.25;
    const lBotX = lX + p.lx * outL, lBotZ = lZ + p.lz * outL;
    const [lu0, lv0] = rockUV(lX, p.y - 0.04, lZ);
    const [luM, lvM] = rockUV(lLipX, p.y - 0.14, lLipZ);
    const [lu1, lv1] = rockUV(lBotX, p.y - dropL, lBotZ);
    addV(wall, lX, p.y - 0.04, lZ, stoneL, lu0, lv0);
    addV(wall, lLipX, p.y - 0.14, lLipZ, [stoneL[0] * 0.90, stoneL[1] * 0.88, stoneL[2] * 0.86], luM, lvM);
    addV(wall, lBotX, p.y - dropL, lBotZ, [stoneL[0] * 0.62, stoneL[1] * 0.60, stoneL[2] * 0.58], lu1, lv1);

    const dropR = 6.0 + rightIsValley * 14.0;
    const outR = 0.25 + rightIsValley * 2.15;
    const rLipX = rX - p.lx * 0.25, rLipZ = rZ - p.lz * 0.25;
    const rBotX = rX - p.lx * outR, rBotZ = rZ - p.lz * outR;
    const [ru0, rv0] = rockUV(rX, p.y - 0.04, rZ);
    const [ruM, rvM] = rockUV(rLipX, p.y - 0.14, rLipZ);
    const [ru1, rv1] = rockUV(rBotX, p.y - dropR, rBotZ);
    addV(wall, rX, p.y - 0.04, rZ, stoneL, ru0, rv0);
    addV(wall, rLipX, p.y - 0.14, rLipZ, [stoneL[0] * 0.90, stoneL[1] * 0.88, stoneL[2] * 0.86], ruM, rvM);
    addV(wall, rBotX, p.y - dropR, rBotZ, [stoneL[0] * 0.62, stoneL[1] * 0.60, stoneL[2] * 0.58], ru1, rv1);

    // Compact rock-cut inner cliff bank STRICTLY on the uphill (-Z) side, capped at <= 6.2 m so it NEVER pierces upper tiers!
    const bankH_L = p.tag === "tunnel" ? 6.5 : (1 - leftIsValley) * (4.2 + Math.abs(Math.sin(p.s * 0.14)) * 2.0);
    const bankH_R = p.tag === "tunnel" ? 6.5 : (1 - rightIsValley) * (4.2 + Math.abs(Math.cos(p.s * 0.14)) * 2.0);
    const cCol = zoneColor(p.y, "slope", rNoise);
    const [clu0, clv0] = rockUV(lX, p.y - 0.25, lZ);
    const [clu1, clv1] = rockUV(lX + p.lx * 3.6, p.y + bankH_L, lZ + p.lz * 3.6);
    addV(cliff, lX, p.y - 0.25, lZ, cCol, clu0, clv0);
    addV(cliff, lX + p.lx * 3.6, p.y + bankH_L, lZ + p.lz * 3.6, [cCol[0] * 0.9, cCol[1] * 0.9, cCol[2] * 0.9], clu1, clv1);

    const [cru0, crv0] = rockUV(rX, p.y - 0.25, rZ);
    const [cru1, crv1] = rockUV(rX - p.lx * 3.6, p.y + bankH_R, rZ - p.lz * 3.6);
    addV(cliff, rX, p.y - 0.25, rZ, cCol, cru0, crv0);
    addV(cliff, rX - p.lx * 3.6, p.y + bankH_R, rZ - p.lz * 3.6, [cCol[0] * 0.9, cCol[1] * 0.9, cCol[2] * 0.9], cru1, crv1);

    if (p.y >= 172) {
      const sc = zoneColor(p.y, "snow");
      const [su0, sv0] = rockUV(lX, p.y, lZ);
      const [su1, sv1] = rockUV(lX + p.lx * 1.4, p.y + 1.4, lZ + p.lz * 1.4);
      addV(snow, lX, p.y, lZ, sc, su0, sv0);
      addV(snow, lX + p.lx * 1.4, p.y + (1 - leftIsValley) * 1.8 + 0.35, lZ + p.lz * 1.4, sc, su1, sv1);
      addV(snow, rX, p.y, rZ, sc, su0, sv0);
      addV(snow, rX - p.lx * 1.4, p.y + (1 - rightIsValley) * 1.8 + 0.35, rZ - p.lz * 1.4, sc, su1, sv1);
      if (i > 0 && samples[i - 1].y >= 172) {
        const b = snow.pos.length / 3 - 8;
        pushQuad(snow.idx, b, b + 4, b + 5, b + 1);
        pushQuad(snow.idx, b + 6, b + 2, b + 3, b + 7);
      }
    }

    if (i > 0) {
      const pr = (i - 1) * 3;
      pushQuad(road.idx, pr + 0, pr + 1, iM, iL);
      pushQuad(road.idx, pr + 1, pr + 2, iR, iM);

      const wb = i * 6, wp0 = (i - 1) * 6;
      pushQuad(wall.idx, wb + 0, wp0 + 0, wp0 + 1, wb + 1);
      pushQuad(wall.idx, wb + 1, wp0 + 1, wp0 + 2, wb + 2);
      pushQuad(wall.idx, wp0 + 3, wb + 3, wb + 4, wp0 + 4);
      pushQuad(wall.idx, wp0 + 4, wb + 4, wb + 5, wp0 + 5);

      const cb = i * 4, cp0 = (i - 1) * 4;
      pushQuad(cliff.idx, cp0 + 0, cb + 0, cb + 1, cp0 + 1);
      pushQuad(cliff.idx, cb + 2, cp0 + 2, cp0 + 3, cb + 3);
    }
  }

  // Unified solid terraced mountain backing mesh directly from the cleared grid (world-space UVs!)
  const surf = { pos: [], col: [], uv: [], idx: [] };
  for (let iz = 0; iz < grid.nz; iz++) {
    const z = grid.minZ + iz * grid.dz;
    for (let ix = 0; ix < grid.nx; ix++) {
      const x = grid.minX + ix * grid.dx;
      const y = grid.heights[iz * grid.nx + ix];
      const [su, sv] = rockUV(x, y, z);
      addV(surf, x, y, z, zoneColor(y, "slope", cragNoise(x, z) * 0.1), su, sv);
    }
  }
  for (let iz = 0; iz < grid.nz - 1; iz++) {
    for (let ix = 0; ix < grid.nx - 1; ix++) {
      const a = iz * grid.nx + ix;
      const b = a + 1;
      const c = a + grid.nx + 1;
      const d = a + grid.nx;
      pushQuad(surf.idx, a, d, c, b);
    }
  }

  return {
    meshes: {
      road_surface: finalizeNormals(road),
      cliff_walls: finalizeNormals(cliff),
      retaining_walls: finalizeNormals(wall),
      snow_banks: snow.pos.length > 0 ? finalizeNormals(snow) : null,
      mountain_core: finalizeNormals(surf),
    },
    grid,
  };
}
