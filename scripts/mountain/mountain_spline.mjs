// True Himalayan / Tianmen-style stacked switchback mountain road spline (~1,650 m, 0 -> +220 m).
// 9 zig-zag legs climbing North (-Z mountain peak) above South (+Z deep river gorge at Y = -45 m).
// 8 tight 160-180 deg hairpins + blind S-bends so lower switchbacks & oncoming trucks stay visible below!

import { buildSwitchbackControlPoints } from "./mountain_control_points.mjs";

export const ZONE_BOUNDS = [
  { id: "foothill_base", label: "FOOTHILL BASE", minY: -5, maxY: 42, mult: 1.0 },
  { id: "chai_point", label: "CHAI POINT", minY: 42, maxY: 88, mult: 1.0 },
  { id: "gorge_tunnel", label: "GORGE TUNNEL", minY: 88, maxY: 138, mult: 1.7 },
  { id: "cloud_ridge", label: "CLOUD RIDGE", minY: 138, maxY: 190, mult: 2.5 },
  { id: "sky_peak", label: "SKY PEAK", minY: 190, maxY: 260, mult: 4.0 },
];

export const CLOUD_SEA_Y = 104;

function catmullRom3(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), z: f(p0.z, p1.z, p2.z, p3.z) };
}

export function generateMountainSpline(targetStepM = 2.0) {
  const cps = buildSwitchbackControlPoints();
  const dense = [];
  const subPerSeg = 22;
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
  dense.push({ ...cps[cps.length - 1] });

  const cum = [0];
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const totalLen = cum[cum.length - 1];
  const n = Math.max(240, Math.round(totalLen / targetStepM));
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

  const smoothedY = raw.map((pt, i) => {
    let sum = 0;
    let cnt = 0;
    const rad = i < 16 || i > raw.length - 16 ? 2 : 10;
    for (let k = Math.max(0, i - rad); k <= Math.min(raw.length - 1, i + rad); k++) {
      sum += raw[k].y;
      cnt++;
    }
    return sum / cnt;
  });
  for (let i = 0; i < raw.length; i++) raw[i].y = smoothedY[i];
  raw[0].y = 0;
  raw[raw.length - 1].y = 220;

  const samples = raw.map((pt, i) => {
    const pPrev = raw[Math.max(0, i - 2)];
    const pNext = raw[Math.min(raw.length - 1, i + 2)];
    const dx = pNext.x - pPrev.x;
    const dy = pNext.y - pPrev.y;
    const dz = pNext.z - pPrev.z;
    const lenH = Math.hypot(dx, dz) || 1;
    const tx = dx / lenH;
    const tz = dz / lenH;
    // Left horizontal perpendicular: Up x T = (tz, 0, -tx)
    const lx = tz;
    const lz = -tx;
    // innerSign: +1 when LEFT faces mountain (-Z), -1 when RIGHT faces mountain (-Z)
    const innerSign = lz <= 0 ? 1 : -1;
    const gradeDeg = Math.atan2(dy, lenH) * (180 / Math.PI);
    return { s: pt.s, x: pt.x, y: pt.y, z: pt.z, tx, tz, lx, lz, innerSign, gradeDeg, tag: pt.tag };
  });

  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 4)];
    const b = samples[Math.min(samples.length - 1, i + 4)];
    const ds = Math.max(1e-3, b.s - a.s);
    const dot = Math.max(-1, Math.min(1, a.tx * b.tx + a.tz * b.tz));
    samples[i].curvature = Math.acos(dot) / ds;
    samples[i].isHairpin = samples[i].tag === "hairpin" || samples[i].curvature > 0.036;
  }

  return { samples, totalLengthM: totalLen };
}

export function locateFeatureIndices(samples) {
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

  // Carved inner-wall passing bays spaced ~115 m along straighter ledges
  const totalLen = samples[samples.length - 1].s;
  const passingBays = [];
  for (let dist = 115; dist < totalLen - 65; dist += 118) {
    const idx = samples.findIndex((p) => p.s >= dist);
    if (idx < 0) continue;
    const p = samples[idx];
    if (p.tag.startsWith("cp_") || p.tag === "base" || p.tag === "tunnel" || p.tag === "overhang" || p.isHairpin) continue;
    if (checkpoints.some((cp) => Math.abs(samples[cp.idx].s - p.s) < 34)) continue;
    passingBays.push({
      id: `bay_${passingBays.length + 1}`, s: p.s, idx, x: p.x, y: p.y, z: p.z,
      lx: p.lx * p.innerSign, lz: p.lz * p.innerSign, tx: p.tx, tz: p.tz,
    });
  }

  // Place 3 contiguous Guoliang rock gallery segments on the eastbound tunnel leg (facing SOUTH abyss!)
  const tunnelMid = samples.map((s, i) => (s.tag === "tunnel" && s.tx > 0.65 ? i : -1)).filter((i) => i >= 0);
  const tStart = tunnelMid.length > 14 ? tunnelMid[Math.floor(tunnelMid.length * 0.25)] : findMid("tunnel");
  const tunnelIdxs = [tStart, tStart + 7, tStart + 14].filter((i) => i < samples.length - 16);

  const overhangIdx = findMid("overhang");
  const waterfallIdx = findMid("waterfall");
  const hairpins = [];
  for (let i = 10; i < samples.length - 10; i++) {
    if (samples[i].curvature > 0.045) {
      let peak = i;
      while (i + 1 < samples.length - 10 && samples[i + 1].curvature > 0.032) {
        i++;
        if (samples[i].curvature > samples[peak].curvature) peak = i;
      }
      if (hairpins.every((h) => Math.abs(samples[h].s - samples[peak].s) > 45)) hairpins.push(peak);
    }
  }
  const rockfalls = samples.map((p, i) => (p.tag === "ridge" ? i : -1)).filter((i) => i >= 0);
  const rfList = rockfalls.length >= 4 ? [rockfalls[Math.floor(rockfalls.length * 0.35)], rockfalls[Math.floor(rockfalls.length * 0.72)]] : [];

  return { checkpoints, passingBays, overhangIdx, waterfallIdx, tunnelIdxs, hairpins, rockfalls: rfList };
}

export function computeRoadWidths(samples, features) {
  const n = samples.length;
  const innerW = new Float32Array(n); // left width (+left) when innerSign=+1, kept unified via leftW/rightW
  const outerW = new Float32Array(n);
  const isEdgeCrumble = new Uint8Array(n);
  const isWetSlick = new Uint8Array(n);
  const isPassingBay = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const p = samples[i];
    const baseHalf = p.y > 170 ? 1.9 : p.y > 108 ? 2.0 : 2.1; // 3.8-4.2 m narrow cliff road!
    let inW = baseHalf;
    let outW = baseHalf;
    let guarded = false;

    if (p.isHairpin) { inW = Math.max(inW, 3.6); outW = Math.max(outW, 3.6); guarded = true; } // 7.2 m hairpin aprons
    for (const bay of features.passingBays) {
      const ds = Math.abs(p.s - bay.s);
      if (ds < 14) {
        const w = Math.cos((ds / 14) * Math.PI * 0.5);
        inW = Math.max(inW, baseHalf + 2.3 * w * w); // widens cleanly to 6.4 m total on inner cliff side
        if (ds < 8.5) isPassingBay[i] = 1;
        guarded = true;
      }
    }
    for (const cp of features.checkpoints) {
      const ds = Math.abs(p.s - samples[cp.idx].s);
      if (ds < 20) {
        const w = Math.min(1, (20 - ds) / 8);
        const s = w * w * (3 - 2 * w);
        inW = Math.max(inW, 7.2 * s + baseHalf * (1 - s));
        outW = Math.max(outW, 5.4 * s + baseHalf * (1 - s));
        guarded = true;
      }
    }
    if (p.tag === "tunnel") { inW = 2.65; outW = 2.65; guarded = true; }
    if (Math.abs(p.s - samples[features.waterfallIdx].s) < 15) isWetSlick[i] = 1;

    innerW[i] = inW;
    outerW[i] = outW;
    isEdgeCrumble[i] = !guarded && p.s > 35 && p.s < samples[n - 1].s - 30 ? 1 : 0;
  }
  return { innerW, outerW, isEdgeCrumble, isWetSlick, isPassingBay };
}
