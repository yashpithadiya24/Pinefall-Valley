// Builds indexed 3D vertex/normal/color/index buffers for the spiral mountain pass world.
// Exports separate meshes for road deck, cliff walls, retaining walls, snow banks & core peaks.

function pushQuad(arr, a, b, c, d) {
  arr.push(a, b, c, a, c, d);
}

function zoneColor(y, role) {
  if (y > 176) {
    // Sky Peak: crisp snow banks & slate granite
    if (role === "road") return [0.76, 0.78, 0.80];
    if (role === "cliff") return [0.46, 0.49, 0.54];
    if (role === "snow") return [0.95, 0.96, 0.98];
    return [0.60, 0.63, 0.66];
  }
  if (y > 118) {
    // Cloud Ridge: high alpine grey granite & ochre gravel
    if (role === "road") return [0.63, 0.57, 0.48];
    if (role === "cliff") return [0.40, 0.40, 0.42];
    if (role === "snow") return [0.80, 0.82, 0.84];
    return [0.52, 0.48, 0.42];
  }
  if (y > 58) {
    // Gorge Tunnel: warm terracotta rock & dusty red-ochre shale
    if (role === "road") return [0.66, 0.50, 0.36];
    if (role === "cliff") return [0.54, 0.36, 0.28];
    if (role === "snow") return [0.62, 0.44, 0.34];
    return [0.46, 0.34, 0.28];
  }
  // Foothill Base: mossy olive pine cliffs & sandy dirt track
  if (role === "road") return [0.69, 0.56, 0.40];
  if (role === "cliff") return [0.44, 0.41, 0.35];
  if (role === "snow") return [0.32, 0.44, 0.26];
  return [0.48, 0.44, 0.38];
}

function finalizeNormals(buf) {
  const vCount = buf.pos.length / 3;
  const nrm = new Float32Array(vCount * 3);
  for (let i = 0; i < buf.idx.length; i += 3) {
    const a = buf.idx[i] * 3;
    const b = buf.idx[i + 1] * 3;
    const c = buf.idx[i + 2] * 3;
    const abx = buf.pos[b] - buf.pos[a];
    const aby = buf.pos[b + 1] - buf.pos[a + 1];
    const abz = buf.pos[b + 2] - buf.pos[a + 2];
    const acx = buf.pos[c] - buf.pos[a];
    const acy = buf.pos[c + 1] - buf.pos[a + 1];
    const acz = buf.pos[c + 2] - buf.pos[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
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

function addVertex(buf, x, y, z, r, g, b, u = 0, v = 0) {
  const id = buf.pos.length / 3;
  buf.pos.push(x, y, z);
  buf.col.push(r, g, b);
  buf.uv.push(u, v);
  return id;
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
    const vCoord = p.s * 0.14;
    const jitter = Math.sin(p.s * 0.19) * 1.4 + Math.cos(p.s * 0.08) * 1.8;

    // 4-point cross-section across road: inner cliff edge, inner center, outer center, outer lip
    const rc = zoneColor(p.y, "road");
    const isSlick = widths.isWetSlick[i] === 1;
    const isEdge = widths.isEdgeCrumble[i] === 1;
    const roadRgb = isSlick ? [0.34, 0.44, 0.48] : rc;
    const lipRgb = isEdge ? [0.76, 0.54, 0.36] : [roadRgb[0] * 0.90, roadRgb[1] * 0.90, roadRgb[2] * 0.90];

    const iL = addVertex(road, p.x + p.lx * inW, p.y, p.z + p.lz * inW, roadRgb[0] * 0.88, roadRgb[1] * 0.88, roadRgb[2] * 0.88, 0, vCoord);
    const iM = addVertex(road, p.x, p.y + 0.04, p.z, roadRgb[0] * 1.04, roadRgb[1] * 1.04, roadRgb[2] * 1.04, 0.5, vCoord);
    const iO = addVertex(road, p.x - p.lx * (outW - 0.45), p.y + 0.01, p.z - p.lz * (outW - 0.45), roadRgb[0] * 0.94, roadRgb[1] * 0.94, roadRgb[2] * 0.94, 0.9, vCoord);
    const iR = addVertex(road, p.x - p.lx * outW, p.y - 0.06, p.z - p.lz * outW, lipRgb[0], lipRgb[1], lipRgb[2], 1.0, vCoord);

    // Inner steep rock face (driver's LEFT, rising up +16..28 m)
    const cc = zoneColor(p.y, "cliff");
    const wallH = p.tag === "tunnel" ? 7.5 : 18 + Math.max(0, jitter * 2.1);
    const cl0 = addVertex(cliff, p.x + p.lx * inW, p.y - 0.2, p.z + p.lz * inW, cc[0], cc[1], cc[2], 0, vCoord);
    const cl1 = addVertex(cliff, p.x + p.lx * (inW + 2.8), p.y + wallH * 0.48, p.z + p.lz * (inW + 2.8), cc[0] * 0.92, cc[1] * 0.92, cc[2] * 0.92, 0.5, vCoord);
    const cl2 = addVertex(cliff, p.x + p.lx * (inW + 8.5 + jitter), p.y + wallH, p.z + p.lz * (inW + 8.5 + jitter), cc[0] * 1.12, cc[1] * 1.12, cc[2] * 1.12, 1.0, vCoord);

    // Outer abyss drop / stacked stone retaining wall (driver's RIGHT, dropping -36 m)
    const wc = p.isHairpin || p.tag.startsWith("cp_") ? [0.56, 0.53, 0.49] : zoneColor(p.y, "retaining");
    const dropD = 38 + Math.abs(jitter) * 3.0;
    const wl0 = addVertex(wall, p.x - p.lx * outW, p.y - 0.06, p.z - p.lz * outW, wc[0], wc[1], wc[2], 0, vCoord);
    const wl1 = addVertex(wall, p.x - p.lx * (outW + 3.2), p.y - 8.5, p.z - p.lz * (outW + 3.2), wc[0] * 0.84, wc[1] * 0.84, wc[2] * 0.84, 0.4, vCoord);
    const wl2 = addVertex(wall, p.x - p.lx * (outW + 14.0), p.y - dropD, p.z - p.lz * (outW + 14.0), wc[0] * 0.62, wc[1] * 0.64, wc[2] * 0.68, 1.0, vCoord);

    // Zoji La snow bank walls on Sky Peak outer/inner lip (>= 176 m)
    if (p.y >= 174) {
      const sc = zoneColor(p.y, "snow");
      const hIn = 2.6 + Math.abs(Math.sin(p.s * 0.23)) * 1.4;
      const s0 = addVertex(snow, p.x + p.lx * (inW - 0.1), p.y, p.z + p.lz * (inW - 0.1), sc[0], sc[1], sc[2], 0, vCoord);
      const s1 = addVertex(snow, p.x + p.lx * (inW + 1.4), p.y + hIn, p.z + p.lz * (inW + 1.4), 0.99, 0.99, 1.0, 1, vCoord);
      const s2 = addVertex(snow, p.x - p.lx * (outW - 0.15), p.y, p.z - p.lz * (outW - 0.15), sc[0] * 0.94, sc[1] * 0.96, sc[2], 0, vCoord);
      const s3 = addVertex(snow, p.x - p.lx * (outW + 0.55), p.y + 0.65, p.z - p.lz * (outW + 0.55), 0.96, 0.97, 0.99, 1, vCoord);
      if (i > 0 && samples[i - 1].y >= 174) {
        const b = snow.pos.length / 3 - 8;
        pushQuad(snow.idx, b, b + 4, b + 5, b + 1);
        pushQuad(snow.idx, b + 6, b + 2, b + 3, b + 7);
      }
      void s0; void s1; void s2; void s3;
    }

    if (i > 0) {
      // Connect road quads (counter-clockwise upward normals: +Y)
      const prev = (i - 1) * 4;
      pushQuad(road.idx, prev + 0, prev + 1, iM, iL);
      pushQuad(road.idx, prev + 1, prev + 2, iO, iM);
      pushQuad(road.idx, prev + 2, prev + 3, iR, iO);

      // Inner cliff wall faces outward toward road (-left)
      const cp0 = (i - 1) * 3;
      pushQuad(cliff.idx, cl0, cp0 + 0, cp0 + 1, cl1);
      pushQuad(cliff.idx, cl1, cp0 + 1, cp0 + 2, cl2);

      // Outer drop faces outward toward abyss (-left)
      const wp0 = (i - 1) * 3;
      pushQuad(wall.idx, wp0 + 0, wl0, wl1, wp0 + 1);
      pushQuad(wall.idx, wp0 + 1, wl1, wl2, wp0 + 2);
    }
  }

  // Central layered dramatic Himalayan mountain core cone + 3 distant backdrop peaks
  const core = buildMountainCore();
  return {
    road_surface: finalizeNormals(road),
    cliff_walls: finalizeNormals(cliff),
    retaining_walls: finalizeNormals(wall),
    snow_banks: snow.pos.length > 0 ? finalizeNormals(snow) : null,
    mountain_core: finalizeNormals(core),
  };
}

function buildMountainCore() {
  const buf = { pos: [], col: [], uv: [], idx: [] };
  const addCone = (cx, cz, baseY, peakY, baseR, segs, rings, tint) => {
    const startIdx = buf.pos.length / 3;
    for (let r = 0; r <= rings; r++) {
      const f = r / rings;
      const y = baseY + (peakY - baseY) * Math.pow(f, 0.92);
      const rad = baseR * (1 - f * 0.96);
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const ridge = 1 + 0.14 * Math.sin(a * 5 + r * 0.8) + 0.08 * Math.cos(a * 3 - r * 0.5);
        const col = f > 0.72 ? [0.93, 0.95, 0.98] : f > 0.45 ? [0.46 * tint, 0.47 * tint, 0.50 * tint] : [0.34 * tint, 0.36 * tint, 0.31 * tint];
        addVertex(buf, cx + Math.cos(a) * rad * ridge, y, cz + Math.sin(a) * rad * ridge, col[0], col[1], col[2], s / segs, f);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const s2 = (s + 1) % segs;
        const a = startIdx + r * segs + s;
        const b = startIdx + r * segs + s2;
        const c = startIdx + (r + 1) * segs + s2;
        const d = startIdx + (r + 1) * segs + s;
        pushQuad(buf.idx, a, b, c, d);
      }
    }
  };

  // Core mountain rising cleanly INSIDE the spiral road loop (peaks behind Sky Peak at +272 m!)
  addCone(-2, 4, -40, 272, 168, 28, 12, 1.0);
  // Dramatic neighboring alpine peaks framing the sky horizon above the cloud sea
  addCone(-310, -240, -60, 295, 190, 18, 8, 0.88);
  addCone(290, -260, -60, 265, 175, 18, 8, 0.92);
  addCone(-40, 340, -60, 238, 180, 16, 7, 0.86);
  return buf;
}
