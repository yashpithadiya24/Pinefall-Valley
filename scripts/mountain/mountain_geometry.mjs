// Multi-octave craggy faceted mountain cliff, stacked stone retaining wall, snow bank & road mesh builder.
// Smoothly transitions North cliff vs South abyss walls around 180-deg hairpins with ZERO ribbon twist!

function pushQuad(arr, a, b, c, d) { arr.push(a, b, c, a, c, d); }
function smoothstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// Deterministic 3D strata noise creating crisp geological rock ledges & angular crags.
function hash3(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}
function strataNoise(x, y, z) {
  const o1 = Math.sin(x * 0.09 + z * 0.07) * Math.cos(y * 0.14);
  const o2 = Math.sin(x * 0.24 - z * 0.19 + y * 0.31) * 0.55;
  const ledge = Math.sin(y * 0.58 + o1 * 1.4) * 0.42;
  const grit = (hash3(Math.floor(x * 0.25), Math.floor(y * 0.4), Math.floor(z * 0.25)) - 0.5) * 0.85;
  return o1 + o2 + ledge + grit;
}

function zoneColor(y, role, noise = 0) {
  const n = noise * 0.055;
  if (y > 172) {
    if (role === "road") return [0.76 + n, 0.78 + n, 0.81 + n];
    if (role === "cliff") return [0.54 + n, 0.57 + n, 0.62 + n];
    if (role === "snow") return [0.95, 0.96, 0.99];
    return [0.46 + n, 0.49 + n, 0.54 + n];
  }
  if (y > 110) {
    if (role === "road") return [0.64 + n, 0.55 + n, 0.44 + n];
    if (role === "cliff") return [0.46 + n, 0.44 + n, 0.42 + n];
    return [0.40 + n, 0.39 + n, 0.41 + n];
  }
  if (y > 54) {
    if (role === "road") return [0.66 + n, 0.48 + n, 0.34 + n];
    if (role === "cliff") return [0.52 + n, 0.36 + n, 0.27 + n];
    return [0.42 + n, 0.33 + n, 0.28 + n];
  }
  if (role === "road") return [0.68 + n, 0.54 + n, 0.38 + n];
  if (role === "cliff") return [0.36 + n, 0.34 + n, 0.29 + n];
  return [0.38 + n, 0.36 + n, 0.31 + n];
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

function addV(buf, x, y, z, rgb, u = 0, v = 0) {
  const id = buf.pos.length / 3;
  buf.pos.push(x, y, z);
  buf.col.push(Math.max(0.08, Math.min(1, rgb[0])), Math.max(0.08, Math.min(1, rgb[1])), Math.max(0.08, Math.min(1, rgb[2])));
  buf.uv.push(u, v);
  return id;
}

function emitEdgeWall(cliffBuf, wallBuf, x, y, z, nx, nz, vCoord, isOut, isHairpinOrCp, isTunnel) {
  // isOut: 0 = towering craggy mountain cliff face (+Z=North), 1 = stacked stone retaining wall + steep drop
  const j0 = strataNoise(x, y, z);
  const j1 = strataNoise(x + nx * 4, y + 6, z + nz * 4);
  const j2 = strataNoise(x + nx * 10, y + 16, z + nz * 10);

  // Upward cliff skirt (always present along North/mountain side; zero height on exposed South hairpin noses)
  const cliffH = isTunnel ? 7.5 : (1 - isOut) * (22 + Math.max(0, j1 * 6.5));
  const cc = zoneColor(y, "cliff", j0);
  const cMid = isTunnel ? cc : [cc[0] * 0.90, cc[1] * 0.88, cc[2] * 0.86];
  const cTop = y > 165 ? [0.92, 0.94, 0.97] : [cc[0] * 1.12, cc[1] * 1.08, cc[2] * 1.02];
  const cr0 = addV(cliffBuf, x, y - 0.35, z, cc, 0, vCoord);
  const cr1 = addV(cliffBuf, x + nx * (3.2 + (1 - isOut) * (1.8 + j1 * 1.4)), y + cliffH * 0.46, z + nz * (3.2 + (1 - isOut) * (1.8 + j1 * 1.4)), cMid, 0.45, vCoord);
  const cr2 = addV(cliffBuf, x + nx * (10.5 + (1 - isOut) * (4.0 + j2 * 2.5)), y + cliffH, z + nz * (10.5 + (1 - isOut) * (4.0 + j2 * 2.5)), cTop, 1.0, vCoord);

  // Downward stacked stone retaining wall + jagged sheer cliff drop (always solid support beneath road!)
  const stoneTint = isHairpinOrCp ? [0.56, 0.52, 0.47] : zoneColor(y, "retaining", j0);
  const dropD = isOut > 0.3 ? 34 + Math.abs(j2) * 8 : 22;
  const lipOut = 0.35 + isOut * 1.15;
  const wr0 = addV(wallBuf, x, y - 0.08, z, stoneTint, 0, vCoord);
  const wr1 = addV(wallBuf, x + nx * lipOut, y - 4.8, z + nz * lipOut, [stoneTint[0] * 0.88, stoneTint[1] * 0.85, stoneTint[2] * 0.82], 0.25, vCoord);
  const wr2 = addV(wallBuf, x + nx * (6.2 + isOut * 8.5 + j1 * 2.2), y - 16.0, z + nz * (6.2 + isOut * 8.5 + j1 * 2.2), [stoneTint[0] * 0.72, stoneTint[1] * 0.70, stoneTint[2] * 0.68], 0.62, vCoord);
  const wr3 = addV(wallBuf, x + nx * (18.0 + isOut * 14.0 + j2 * 3.0), y - dropD, z + nz * (18.0 + isOut * 14.0 + j2 * 3.0), [stoneTint[0] * 0.54, stoneTint[1] * 0.54, stoneTint[2] * 0.58], 1.0, vCoord);
  return { cr0, cr1, cr2, wr0, wr1, wr2, wr3 };
}

export function buildMountainMeshes(samples, widths) {
  const road = { pos: [], col: [], uv: [], idx: [] };
  const cliff = { pos: [], col: [], uv: [], idx: [] };
  const wall = { pos: [], col: [], uv: [], idx: [] };
  const snow = { pos: [], col: [], uv: [], idx: [] };
  const n = samples.length;

  for (let i = 0; i < n; i++) {
    const p = samples[i];
    const inW = widths.innerW[i];
    const outW = widths.outerW[i];
    // Assign wider width strictly to the North/mountain side (`innerSign`), narrow drop side opposite.
    const leftW = p.innerSign > 0 ? inW : outW;
    const rightW = p.innerSign > 0 ? outW : inW;
    const vCoord = p.s * 0.14;
    const rNoise = strataNoise(p.x, p.y, p.z) * 0.5;
    const rc = widths.isWetSlick[i] === 1 ? [0.36, 0.45, 0.50] : zoneColor(p.y, "road", rNoise);
    const lipRgb = widths.isEdgeCrumble[i] === 1 ? [0.76, 0.54, 0.36] : [rc[0] * 0.9, rc[1] * 0.9, rc[2] * 0.9];

    const lEdgeX = p.x + p.lx * leftW, lEdgeZ = p.z + p.lz * leftW;
    const rEdgeX = p.x - p.lx * rightW, rEdgeZ = p.z - p.lz * rightW;
    const iL = addV(road, lEdgeX, p.y - 0.04, lEdgeZ, p.innerSign > 0 ? rc : lipRgb, 0.0, vCoord);
    const iM = addV(road, p.x, p.y + 0.03, p.z, [rc[0] * 1.04, rc[1] * 1.04, rc[2] * 1.04], 0.5, vCoord);
    const iR = addV(road, rEdgeX, p.y - 0.04, rEdgeZ, p.innerSign < 0 ? rc : lipRgb, 1.0, vCoord);

    // Compute smooth valley exposure factor (`isOut`: 0 = facing North mountain, 1 = facing South abyss / hairpin nose)
    const leftOut = smoothstep(-0.32, 0.32, p.lz);
    const rightOut = smoothstep(-0.32, 0.32, -p.lz);
    const cpOrHp = p.isHairpin || p.tag.startsWith("cp_");
    const isTun = p.tag === "tunnel";

    emitEdgeWall(cliff, wall, lEdgeX, p.y, lEdgeZ, p.lx, p.lz, vCoord, leftOut, cpOrHp, isTun);
    emitEdgeWall(cliff, wall, rEdgeX, p.y, rEdgeZ, -p.lx, -p.lz, vCoord, rightOut, cpOrHp, isTun);

    if (p.y >= 172) {
      const sc = zoneColor(p.y, "snow");
      const sH = 2.0 + Math.abs(Math.sin(p.s * 0.25)) * 1.3;
      addV(snow, lEdgeX, p.y, lEdgeZ, sc, 0, vCoord);
      addV(snow, lEdgeX + p.lx * 1.4, p.y + (1 - leftOut) * sH + 0.45, lEdgeZ + p.lz * 1.4, [0.98, 0.99, 1], 1, vCoord);
      addV(snow, rEdgeX, p.y, rEdgeZ, sc, 0, vCoord);
      addV(snow, rEdgeX - p.lx * 1.4, p.y + (1 - rightOut) * sH + 0.45, rEdgeZ - p.lz * 1.4, [0.98, 0.99, 1], 1, vCoord);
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

      // Left edge: 3 cliff verts + 4 wall verts per edge -> 6 cliff + 8 wall per sample
      const cb = i * 6, cp0 = (i - 1) * 6;
      pushQuad(cliff.idx, cp0 + 0, cb + 0, cb + 1, cp0 + 1);
      pushQuad(cliff.idx, cp0 + 1, cb + 1, cb + 2, cp0 + 2);
      pushQuad(cliff.idx, cb + 3, cp0 + 3, cp0 + 4, cb + 4);
      pushQuad(cliff.idx, cb + 4, cp0 + 4, cp0 + 5, cb + 5);

      const wb = i * 8, wp0 = (i - 1) * 8;
      pushQuad(wall.idx, wb + 0, wp0 + 0, wp0 + 1, wb + 1);
      pushQuad(wall.idx, wb + 1, wp0 + 1, wp0 + 2, wb + 2);
      pushQuad(wall.idx, wb + 2, wp0 + 2, wp0 + 3, wb + 3);
      pushQuad(wall.idx, wp0 + 4, wb + 4, wb + 5, wp0 + 5);
      pushQuad(wall.idx, wp0 + 5, wb + 5, wb + 6, wp0 + 6);
      pushQuad(wall.idx, wp0 + 6, wb + 6, wb + 7, wp0 + 7);
    }
  }

  // Towering craggy parent mountain mass directly behind the North stacked switchbacks (`z ≈ -185 m`)!
  const backing = buildMountainBackdrop();
  return {
    road_surface: finalizeNormals(road),
    cliff_walls: finalizeNormals(cliff),
    retaining_walls: finalizeNormals(wall),
    snow_banks: snow.pos.length > 0 ? finalizeNormals(snow) : null,
    mountain_core: finalizeNormals(backing),
  };
}

function buildMountainBackdrop() {
  const buf = { pos: [], col: [], uv: [], idx: [] };
  const addRidge = (cx, cz, baseY, peakY, rx, rz, segs, rings, tint) => {
    const start = buf.pos.length / 3;
    for (let r = 0; r <= rings; r++) {
      const f = r / rings;
      const y = baseY + (peakY - baseY) * Math.pow(f, 0.88);
      const s = 1 - f * 0.94;
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const j = strataNoise(Math.cos(a) * 18, f * 30, Math.sin(a) * 18) * 0.14;
        const x = cx + Math.cos(a) * rx * s * (1 + j);
        const z = cz + Math.sin(a) * rz * s * (1 + j);
        const col = f > 0.66 ? [0.94, 0.96, 0.99] : f > 0.36 ? [0.46 * tint, 0.45 * tint, 0.46 * tint] : [0.30 * tint, 0.35 * tint, 0.27 * tint];
        addV(buf, x, y, z, col, k / segs, f);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let k = 0; k < segs; k++) {
        const k2 = (k + 1) % segs;
        pushQuad(buf.idx, start + r * segs + k, start + r * segs + k2, start + (r + 1) * segs + k2, start + (r + 1) * segs + k);
      }
    }
  };
  addRidge(0, -195, -45, 315, 225, 118, 28, 12, 1.0);
  addRidge(-195, -140, -45, 255, 130, 115, 18, 9, 0.90);
  addRidge(205, -135, -45, 265, 135, 115, 18, 9, 0.94);
  return buf;
}
