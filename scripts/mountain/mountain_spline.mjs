// Parametric continuous spiral mountain road spline (0 m Foothill Base -> +220 m Sky Peak).
// World: Y-up meters. Ascending CCW keeps mountain core on driver's LEFT (+local X)
// and sheer abyss on driver's RIGHT (-local X), matching Sculta overhang/tunnel assets.

export const ZONE_BOUNDS = [
  { id: "foothill_base", label: "FOOTHILL BASE", minY: -5, maxY: 38, mult: 1.0 },
  { id: "chai_point", label: "CHAI POINT", minY: 38, maxY: 92, mult: 1.0 },
  { id: "gorge_tunnel", label: "GORGE TUNNEL", minY: 92, maxY: 148, mult: 1.7 },
  { id: "cloud_ridge", label: "CLOUD RIDGE", minY: 148, maxY: 202, mult: 2.5 },
  { id: "sky_peak", label: "SKY PEAK", minY: 202, maxY: 260, mult: 4.0 },
];

export const CLOUD_SEA_Y = 128;

function catmullRom3(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), z: f(p0.z, p1.z, p2.z, p3.z) };
}

function buildControlPoints() {
  // Dramatic ~2.26-turn CCW spiral ascent (0 -> 14.2 rad) tapering R: 185 m -> 30 m.
  // Total arc length ~1,580-1,650 m, elevation 0 m -> +220 m, grades strictly ~8-12 deg!
  const specs = [
    // 1. FOOTHILL BASE (0 m -> ~320 m road)
    [0.00, 185, 0.0, "base"],
    [0.14, 185, 0.0, "base"],
    [0.32, 182, 4.0, "foothill"],
    [0.68, 174, 14.0, "foothill"],
    [1.06, 184, 24.0, "hairpin"],
    [1.42, 160, 34.0, "foothill"],
    [1.82, 158, 44.0, "foothill"],
    [2.16, 170, 52.0, "hairpin"],
    [2.38, 154, 55.0, "cp_chai"], // CHAI POINT (55 m)
    [2.56, 150, 55.0, "cp_chai"],
    // 2. GORGE TUNNEL (55 m -> 115 m)
    [2.86, 144, 64.0, "gorge"],
    [3.26, 134, 75.0, "overhang"],
    [3.66, 146, 86.0, "hairpin"],
    [4.06, 128, 96.0, "waterfall"],
    [4.44, 122, 105.0, "tunnel"],
    [4.72, 120, 111.0, "tunnel"],
    [5.02, 118, 115.0, "cp_gorge"], // GORGE TUNNEL (115 m)
    [5.24, 116, 115.0, "cp_gorge"],
    // 3. CLOUD RIDGE (115 m -> 175 m, crosses Cloud Sea at 128 m)
    [5.64, 110, 125.0, "ridge"],
    [6.18, 124, 136.0, "hairpin"],
    [6.74, 98, 146.0, "ridge"],
    [7.30, 114, 156.0, "hairpin"],
    [7.86, 90, 165.0, "ridge"],
    [8.42, 84, 175.0, "cp_cloud"], // CLOUD RIDGE (175 m)
    [8.76, 80, 175.0, "cp_cloud"],
    // 4. SKY PEAK (175 m -> +220 m, Zoji La snow-walled summit climb)
    [9.40, 74, 185.0, "snow"],
    [10.22, 84, 195.0, "hairpin"],
    [11.06, 62, 203.0, "snow"],
    [11.98, 52, 211.0, "snow"],
    [12.92, 42, 217.0, "snow"],
    [13.78, 34, 220.0, "cp_sky"], // SKY PEAK (+220 m)
    [14.32, 32, 220.0, "cp_sky"],
  ];
  return specs.map(([theta, r, y, tag]) => ({
    x: r * Math.cos(theta),
    y,
    z: -r * Math.sin(theta),
    theta,
    r,
    tag,
  }));
}

export function generateMountainSpline(targetStepM = 2.0) {
  const cps = buildControlPoints();
  const dense = [];
  const subPerSeg = 24;
  for (let i = 0; i < cps.length - 1; i++) {
    const p0 = cps[Math.max(0, i - 1)];
    const p1 = cps[i];
    const p2 = cps[i + 1];
    const p3 = cps[Math.min(cps.length - 1, i + 2)];
    for (let j = 0; j < subPerSeg; j++) {
      const t = j / subPerSeg;
      const pt = catmullRom3(p0, p1, p2, p3, t);
      dense.push({ ...pt, tag: t < 0.5 ? p1.tag : p2.tag });
    }
  }
  dense.push({ x: cps[cps.length - 1].x, y: cps[cps.length - 1].y, z: cps[cps.length - 1].z, tag: "cp_sky" });

  // Arc-length table
  const cum = [0];
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const totalLen = cum[cum.length - 1];
  const n = Math.max(200, Math.round(totalLen / targetStepM));
  const raw = [];
  let cursor = 0;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * totalLen;
    while (cursor < cum.length - 2 && cum[cursor + 1] < s) cursor++;
    const segLen = Math.max(1e-6, cum[cursor + 1] - cum[cursor]);
    const t = Math.max(0, Math.min(1, (s - cum[cursor]) / segLen));
    const a = dense[cursor];
    const b = dense[cursor + 1];
    raw.push({
      s,
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      tag: t < 0.5 ? a.tag : b.tag,
    });
  }

  // Smooth tangents, frames, curvature & grade
  const samples = raw.map((pt, i) => {
    const pPrev = raw[Math.max(0, i - 2)];
    const pNext = raw[Math.min(raw.length - 1, i + 2)];
    const dx = pNext.x - pPrev.x;
    const dy = pNext.y - pPrev.y;
    const dz = pNext.z - pPrev.z;
    const len3 = Math.hypot(dx, dy, dz) || 1;
    const lenH = Math.hypot(dx, dz) || 1;
    const tx = dx / lenH;
    const tz = dz / lenH;
    // CCW ascent: driver LEFT = inner cliff wall (+local X), driver RIGHT = outer abyss (-local X).
    // left = Up x T_horiz = (0,1,0) x (tx,0,tz) = (tz, 0, -tx).
    const lx = tz;
    const lz = -tx;
    const gradeDeg = Math.atan2(dy, lenH) * (180 / Math.PI);
    return { s: pt.s, x: pt.x, y: pt.y, z: pt.z, tx, ty: dy / len3, tz, lx, lz, gradeDeg, tag: pt.tag };
  });

  // Curvature estimate for hairpins/blind corners
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 4)];
    const b = samples[Math.min(samples.length - 1, i + 4)];
    const ds = Math.max(1e-3, b.s - a.s);
    const dot = Math.max(-1, Math.min(1, a.tx * b.tx + a.tz * b.tz));
    samples[i].curvature = Math.acos(dot) / ds;
    samples[i].isHairpin = samples[i].tag === "hairpin" || samples[i].curvature > 0.032;
  }

  return { samples, totalLengthM: totalLen };
}

export function locateFeatureIndices(samples) {
  const findFirst = (tag) => samples.findIndex((s) => s.tag === tag);
  const findMid = (tag) => {
    const idxs = samples.map((s, i) => (s.tag === tag ? i : -1)).filter((i) => i >= 0);
    return idxs.length > 0 ? idxs[Math.floor(idxs.length / 2)] : Math.floor(samples.length * 0.5);
  };
  const checkpoints = [
    { id: "foothill_base", label: "FOOTHILL BASE", bayLabel: "BASE 01", multiplier: 1.0, idx: 8 },
    { id: "chai_point", label: "CHAI POINT", bayLabel: "CHAI 02", multiplier: 1.0, idx: findMid("cp_chai") },
    { id: "gorge_tunnel", label: "GORGE TUNNEL", bayLabel: "GORGE 03", multiplier: 1.7, idx: findMid("cp_gorge") },
    { id: "cloud_ridge", label: "CLOUD RIDGE", bayLabel: "CLOUD 04", multiplier: 2.5, idx: findMid("cp_cloud") },
    { id: "sky_peak", label: "SKY PEAK", bayLabel: "PEAK 05", multiplier: 4.0, idx: samples.length - 10 },
  ];

  // Carved inner-wall passing bays every ~105 m away from checkpoints & tunnel
  const totalLen = samples[samples.length - 1].s;
  const passingBays = [];
  for (let dist = 105; dist < totalLen - 70; dist += 108) {
    const idx = samples.findIndex((p) => p.s >= dist);
    if (idx < 0) continue;
    const p = samples[idx];
    if (p.tag.startsWith("cp_") || p.tag === "base" || p.tag === "tunnel" || p.tag === "overhang") continue;
    const nearCp = checkpoints.some((cp) => Math.abs(samples[cp.idx].s - p.s) < 38);
    if (nearCp) continue;
    passingBays.push({ id: `bay_${passingBays.length + 1}`, s: p.s, idx, x: p.x, y: p.y, z: p.z, lx: p.lx, lz: p.lz, tx: p.tx, tz: p.tz });
  }

  // Signature architectural anchors along spline
  const overhangIdx = Math.max(0, findMid("overhang"));
  const waterfallIdx = Math.max(0, findMid("waterfall"));
  const tunnelStart = Math.max(0, findFirst("tunnel"));
  const tunnelIdxs = [tunnelStart, tunnelStart + 7, tunnelStart + 14].filter((i) => i < samples.length - 20);
  const rockfallIdxs = samples
    .map((p, i) => (p.tag === "ridge" ? i : -1))
    .filter((i) => i >= 0);
  const rockfalls = rockfallIdxs.length >= 2 ? [rockfallIdxs[Math.floor(rockfallIdxs.length * 0.28)], rockfallIdxs[Math.floor(rockfallIdxs.length * 0.72)]] : [];

  return { checkpoints, passingBays, overhangIdx, waterfallIdx, tunnelIdxs, rockfalls };
}

export function computeRoadWidths(samples, features) {
  const n = samples.length;
  const innerW = new Float32Array(n);
  const outerW = new Float32Array(n);
  const isEdgeCrumble = new Uint8Array(n);
  const isWetSlick = new Uint8Array(n);
  const isPassingBay = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const p = samples[i];
    // Narrow razor cliff road: 4.6 - 5.2 m total!
    const baseHalf = p.y > 175 ? 2.3 : p.y > 115 ? 2.45 : 2.55;
    let inW = baseHalf;
    let outW = baseHalf;
    let guarded = false;

    // Hairpin apron widening (Tianmen 99 Bends style: 8.5 m!)
    if (p.isHairpin) { inW = Math.max(inW, 4.4); outW = Math.max(outW, 4.1); guarded = true; }
    // Passing bay widening on INNER cliff side only (7.6 m total!)
    for (const bay of features.passingBays) {
      const ds = Math.abs(p.s - bay.s);
      if (ds < 14) {
        const w = Math.cos((ds / 14) * Math.PI * 0.5);
        inW = Math.max(inW, baseHalf + 2.8 * w * w);
        if (ds < 8.5) isPassingBay[i] = 1;
        guarded = true;
      }
    }
    // Checkpoints: broad flat working aprons for bay + crane + building!
    for (const cp of features.checkpoints) {
      const ds = Math.abs(p.s - samples[cp.idx].s);
      if (ds < 22) {
        const w = Math.min(1, (22 - ds) / 9);
        const s = w * w * (3 - 2 * w);
        inW = Math.max(inW, 7.6 * s + baseHalf * (1 - s));
        outW = Math.max(outW, 5.8 * s + baseHalf * (1 - s));
        guarded = true;
      }
    }
    // Guoliang tunnel clearance (5.2 m interior)
    if (p.tag === "tunnel") { inW = 2.65; outW = 2.65; guarded = true; }
    // Waterfall-washed slick ledge
    if (Math.abs(p.s - samples[features.waterfallIdx].s) < 16) isWetSlick[i] = 1;

    innerW[i] = inW;
    outerW[i] = outW;
    // Tag outer 0.45 m strip as crumble edge on guardrail-free cliff segments!
    isEdgeCrumble[i] = !guarded && p.s > 45 && p.s < samples[n - 1].s - 35 ? 1 : 0;
  }
  return { innerW, outerW, isEdgeCrumble, isWetSlick, isPassingBay };
}
