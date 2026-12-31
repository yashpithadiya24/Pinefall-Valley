import { Document, NodeIO } from "@gltf-transform/core";
import type { HeightfieldSpec, RouteSpline, Vec3 } from "../../src/map/ValleyTypes.ts";
import { HF_CELL, HF_COLS, HF_ROWS, evalTerrainAt, fbm, sampleHeightfield, type RiverSampled } from "./valley_heightfield.ts";
import {
  BRIDGE_SPECS, CANYON_JUMP_SPEC, HALF_WORLD, LOG_BEAM_SPEC, LOWER_WATER_Y, OUTPOSTS,
  STEEL_BRIDGE_SPEC, UPPER_POOL_CX, UPPER_POOL_CZ, UPPER_WATER_Y,
} from "./valley_routes.ts";

const srgbByte = (c: number) => Math.round(Math.pow(Math.max(0, Math.min(1, c)), 2.2) * 255);
const rgb = (r: number, g: number, b: number): [number, number, number, number] => [srgbByte(r), srgbByte(g), srgbByte(b), 255];
const lerp3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

function colorForVertex(x: number, y: number, z: number, ny: number, routes: RouteSpline[], river: RiverSampled): [number, number, number, number] {
  const ev = evalTerrainAt(x, z, routes, river);
  const slopeDeg = (Math.acos(Math.max(-1, Math.min(1, ny))) * 180) / Math.PI;
  if (ev.riverDist < 8.4 && y < LOWER_WATER_Y + 0.55) return rgb(0.46, 0.38, 0.28);
  if (Math.hypot((x - UPPER_POOL_CX) / 9.2, (z - UPPER_POOL_CZ) / 12.2) < 1.15 && y < UPPER_WATER_Y + 0.7) return rgb(0.42, 0.36, 0.28);
  for (const op of OUTPOSTS) {
    if (Math.hypot(x - op.x, z - op.z) < op.padRadius + 1.4) return rgb(0.95, 0.85, 0.64);
  }
  if (ev.mudWeight > 0.22 && ev.roadDist < 12.5 && ev.nearestRoadTier === "risky") return rgb(0.36, 0.26, 0.18);
  if (y > 35.5) return rgb(0.96, 0.97, 1.0); // Snow-dusted alpine peaks (Firewatch Peak + rim!)
  if (slopeDeg > 22) {
    const band = 0.5 + 0.5 * Math.sin(y * 1.15 + fbm(x * 0.08, z * 0.08, 2) * 3.0);
    const c = lerp3([0.48, 0.46, 0.44], [0.68, 0.60, 0.48], band);
    return rgb(c[0], c[1], c[2]);
  }
  if (y > 29.0 && ny > 0.76) return rgb(0.76, 0.79, 0.82); // High alpine scree dusting
  const grove = fbm(x * 0.028 + 11.4, z * 0.028 + 5.7, 2);
  const c = lerp3([0.84, 0.92, 0.66], [0.46, 0.50, 0.34], ev.roadDist < 6.0 ? 0.18 : Math.max(0, Math.min(1, (grove - 0.18) / 0.55)));
  return rgb(c[0], c[1], c[2]);
}

function appendWeldedRiverRibbon(pts: Vec3[], y: number, halfW: number, pos: number[], norm: number[], uv: number[], indices: number[]): void {
  const clamp = (v: number) => Math.max(-HALF_WORLD, Math.min(HALF_WORLD, v));
  const baseVert = pos.length / 3;
  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)], curr = pts[i], next = pts[Math.min(pts.length - 1, i + 1)];
    if (i > 0) dist += Math.hypot(curr.x - prev.x, curr.z - prev.z);
    const tx = next.x - prev.x, tz = next.z - prev.z, tl = Math.hypot(tx, tz) || 1;
    const nx = (-tz / tl) * halfW, nz = (tx / tl) * halfW, vc = dist / 14;
    pos.push(clamp(curr.x + nx), y, clamp(curr.z + nz), clamp(curr.x - nx), y, clamp(curr.z - nz));
    norm.push(0, 1, 0, 0, 1, 0);
    uv.push(0, vc, 1, vc);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const l0 = baseVert + i * 2, r0 = l0 + 1, l1 = l0 + 2, r1 = l0 + 3;
    indices.push(l0, l1, r0, r0, l1, r1);
  }
}

function appendOrganicUpperPool(y: number, pos: number[], norm: number[], uv: number[], indices: number[]): void {
  const cx = UPPER_POOL_CX, cz = UPPER_POOL_CZ, rx = 7.6, rz = 10.6, segs = 28;
  const frontLipZ = cz + 11.92;
  const base = pos.length / 3;
  pos.push(cx, y, cz); norm.push(0, 1, 0); uv.push(0.5, 0.5);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const w = 1.0 + 0.08 * Math.sin(a * 3 + 0.6) + 0.05 * Math.cos(a * 5);
    let px = cx + Math.cos(a) * rx * w, pz = cz + Math.sin(a) * rz * w;
    if (pz > cz + 7.2) { pz = Math.min(frontLipZ, pz); px = cx + Math.max(-2.0, Math.min(2.0, (px - cx) * 0.44)); }
    pos.push(px, y, pz); norm.push(0, 1, 0); uv.push(0.5 + (px - cx) / 16, 0.5 + (pz - cz) / 16);
  }
  for (let i = 0; i < segs; i++) indices.push(base, base + 1 + ((i + 1) % segs), base + 1 + i);
}

function buildRoadRibbon(hf: HeightfieldSpec, routes: RouteSpline[]) {
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], col: number[] = [];
  const pushQuad = (a0: Vec3, a1: Vec3, b0: Vec3, b1: Vec3, u0: number, u1: number, v0: number, v1: number, ca0: number, ca1: number, cb0: number, cb1: number) => {
    const ux = b0.x - a0.x, uy = b0.y - a0.y, uz = b0.z - a0.z;
    const vx = a1.x - a0.x, vy = a1.y - a0.y, vz = a1.z - a0.z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const bA = (a: number) => Math.round(Math.max(0, Math.min(1, a)) * 255);
    pos.push(a0.x, a0.y, a0.z, b0.x, b0.y, b0.z, a1.x, a1.y, a1.z, a1.x, a1.y, a1.z, b0.x, b0.y, b0.z, b1.x, b1.y, b1.z);
    uv.push(u0, v0, u0, v1, u1, v0, u1, v0, u0, v1, u1, v1);
    col.push(255,255,255,bA(ca0), 255,255,255,bA(cb0), 255,255,255,bA(ca1), 255,255,255,bA(ca1), 255,255,255,bA(cb0), 255,255,255,bA(cb1));
    for (let k = 0; k < 6; k++) norm.push(nx, ny, nz);
  };
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  for (const rt of routes) {
    const hw = rt.tier === "shortcut" ? 2.4 : 3.1, pts = rt.samples;
    const mudStart = rt.lengthM * 0.5 - 16.8, mudEnd = rt.lengthM * 0.5 + 16.8;
    const alphaLift = (d: number): [number, number] => {
      let al = Math.min(clamp01(d / 3.5), clamp01((rt.lengthM - d) / 3.5)), lift = 0.07;
      if (rt.id === "leg1_risky") {
        if (d >= mudStart - 3.5 && d <= mudStart) { const k = (mudStart - d) / 3.5; al = Math.min(al, k); lift = -0.05 + k * 0.12; }
        else if (d >= mudEnd && d <= mudEnd + 3.5) { const k = (d - mudEnd) / 3.5; al = Math.min(al, k); lift = -0.05 + k * 0.12; }
      }
      return [al, lift];
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5, dMid = (a.dist + b.dist) * 0.5;
      const skipBridge =
        BRIDGE_SPECS.some((br) => rt.id === br.routeId && Math.abs((mx - br.cx) * br.dirX + (mz - br.cz) * br.dirZ) < 11.2) ||
        (rt.id === "shortcut_ravine" && Math.abs((mx - LOG_BEAM_SPEC.cx) * LOG_BEAM_SPEC.dirX + (mz - LOG_BEAM_SPEC.cz) * LOG_BEAM_SPEC.dirZ) < 4.7) ||
        (rt.id === "leg5_risky" && Math.abs((mx - CANYON_JUMP_SPEC.cx) * CANYON_JUMP_SPEC.dirX + (mz - CANYON_JUMP_SPEC.cz) * CANYON_JUMP_SPEC.dirZ) < 12.2) ||
        (rt.id === "express_steel" && Math.abs((mx - STEEL_BRIDGE_SPEC.cx) * STEEL_BRIDGE_SPEC.dirX + (mz - STEEL_BRIDGE_SPEC.cz) * STEEL_BRIDGE_SPEC.dirZ) < 5.9);
      if (skipBridge || (rt.id === "leg1_risky" && dMid > mudStart && dMid < mudEnd)) continue;
      const row = (s: typeof a) => {
        const [al, lift] = alphaLift(s.dist), nx = -s.tangentZ, nz = s.tangentX;
        const lx = s.x + nx * hw, lz = s.z + nz * hw, rx = s.x - nx * hw, rz = s.z - nz * hw;
        const lox = s.x + nx * (hw + 0.5), loz = s.z + nz * (hw + 0.5), rox = s.x - nx * (hw + 0.5), roz = s.z - nz * (hw + 0.5);
        return { al, p: [
          { x: lox, y: sampleHeightfield(hf, lox, loz) - 0.14, z: loz }, { x: lx, y: sampleHeightfield(hf, lx, lz) + lift, z: lz },
          { x: rx, y: sampleHeightfield(hf, rx, rz) + lift, z: rz }, { x: rox, y: sampleHeightfield(hf, rox, roz) - 0.14, z: roz },
        ] as [Vec3, Vec3, Vec3, Vec3] };
      };
      const ra = row(a), rb = row(b), v0 = a.dist / 6, v1 = b.dist / 6;
      pushQuad(ra.p[0], ra.p[1], rb.p[0], rb.p[1], 0.0, 0.1, v0, v1, 0, ra.al, 0, rb.al);
      pushQuad(ra.p[1], ra.p[2], rb.p[1], rb.p[2], 0.1, 0.9, v0, v1, ra.al, ra.al, rb.al, rb.al);
      pushQuad(ra.p[2], ra.p[3], rb.p[2], rb.p[3], 0.9, 1.0, v0, v1, ra.al, 0, rb.al, 0);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), col: new Uint8Array(col) };
}

function buildHorizonSkirt(hf: HeightfieldSpec) {
  const segs = 48, pos: number[] = [], norm: number[] = [], col: number[] = [];
  const edgePt = (i: number, r: number): [number, number] => {
    const a = (i / segs) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), m = Math.max(Math.abs(dx), Math.abs(dz)) || 1;
    return [(dx / m) * r, (dz / m) * r];
  };
  const pushTri = (p0: [number, number, number], p1: [number, number, number], p2: [number, number, number]) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const cy = (p0[1] + p1[1] + p2[1]) / 3;
    const c = cy > 52 ? rgb(0.92, 0.94, 0.97) : cy > 32 ? rgb(0.50, 0.54, 0.56) : rgb(0.32, 0.42, 0.28);
    for (const p of [p0, p1, p2]) { pos.push(...p); norm.push(nx, ny, nz); col.push(...c); }
  };
  for (let i = 0; i < segs; i++) {
    const [ix0, iz0] = edgePt(i, HALF_WORLD), [ix1, iz1] = edgePt(i + 1, HALF_WORLD);
    const [mx0, mz0] = edgePt(i, HALF_WORLD + 95), [mx1, mz1] = edgePt(i + 1, HALF_WORLD + 95);
    const [ox0, oz0] = edgePt(i, HALF_WORLD + 220), [ox1, oz1] = edgePt(i + 1, HALF_WORLD + 220);
    const midY = (x: number, z: number) => 30 + fbm(x * 0.01 + 2.3, z * 0.01 + 5.1, 2) * 42;
    const a0: [number, number, number] = [ix0, sampleHeightfield(hf, ix0, iz0), iz0];
    const a1: [number, number, number] = [ix1, sampleHeightfield(hf, ix1, iz1), iz1];
    const b0: [number, number, number] = [mx0, midY(mx0, mz0), mz0], b1: [number, number, number] = [mx1, midY(mx1, mz1), mz1];
    const c0: [number, number, number] = [ox0, 8 + fbm(ox0 * 0.008, oz0 * 0.008, 2) * 16, oz0];
    const c1: [number, number, number] = [ox1, 8 + fbm(ox1 * 0.008, oz1 * 0.008, 2) * 16, oz1];
    pushTri(a0, b0, a1); pushTri(a1, b0, b1); pushTri(b0, c0, b1); pushTri(b1, c0, c1);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), col: new Uint8Array(col) };
}

export async function writeValleyGlb(outputPath: string, hf: HeightfieldSpec, routes: RouteSpline[], river: RiverSampled) {
  const doc = new Document();
  const buf = doc.createBuffer("valley");
  const scene = doc.createScene("pinefall_valley");
  const vCount = HF_ROWS * HF_COLS;
  const positions = new Float32Array(vCount * 3), normals = new Float32Array(vCount * 3);
  const colors = new Uint8Array(vCount * 4), tUv = new Float32Array(vCount * 2);
  const indices = new Uint16Array((HF_ROWS - 1) * (HF_COLS - 1) * 6);
  const hAt = (ix: number, iz: number) => hf.heights[Math.max(0, Math.min(HF_ROWS - 1, iz)) * HF_COLS + Math.max(0, Math.min(HF_COLS - 1, ix))];

  for (let iz = 0; iz < HF_ROWS; iz++) {
    for (let ix = 0; ix < HF_COLS; ix++) {
      const idx = iz * HF_COLS + ix, x = hf.originX + ix * HF_CELL, z = hf.originZ + iz * HF_CELL, y = hAt(ix, iz);
      const dx = (hAt(ix + 1, iz) - hAt(ix - 1, iz)) / (2 * HF_CELL), dz = (hAt(ix, iz + 1) - hAt(ix, iz - 1)) / (2 * HF_CELL);
      const nl = Math.hypot(-dx, 1, -dz) || 1, ny = 1 / nl;
      positions.set([x, y, z], idx * 3); normals.set([-dx / nl, ny, -dz / nl], idx * 3);
      tUv[idx * 2] = x / 12; tUv[idx * 2 + 1] = z / 12;
      colors.set(colorForVertex(x, y, z, ny, routes, river), idx * 4);
    }
  }
  let k = 0;
  for (let iz = 0; iz < HF_ROWS - 1; iz++) for (let ix = 0; ix < HF_COLS - 1; ix++) {
    const i00 = iz * HF_COLS + ix, i10 = i00 + 1, i01 = i00 + HF_COLS, i11 = i01 + 1;
    indices[k++] = i00; indices[k++] = i01; indices[k++] = i10; indices[k++] = i10; indices[k++] = i01; indices[k++] = i11;
  }
  const tMat = doc.createMaterial("terrain_vertex_mat").setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.96);
  scene.addChild(doc.createNode("terrain_surface").setMesh(doc.createMesh("terrain_surface").addPrimitive(
    doc.createPrimitive().setMaterial(tMat).setIndices(doc.createAccessor().setType("SCALAR").setArray(indices).setBuffer(buf))
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(positions).setBuffer(buf))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(normals).setBuffer(buf))
      .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(tUv).setBuffer(buf))
      .setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setNormalized(true).setArray(colors).setBuffer(buf)),
  )));
  const road = buildRoadRibbon(hf, routes);
  const rMat = doc.createMaterial("road_dirt_mat").setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.95).setAlphaMode("BLEND");
  scene.addChild(doc.createNode("road_surface").setMesh(doc.createMesh("road_surface").addPrimitive(
    doc.createPrimitive().setMaterial(rMat)
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(road.pos).setBuffer(buf))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(road.norm).setBuffer(buf))
      .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(road.uv).setBuffer(buf))
      .setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setNormalized(true).setArray(road.col).setBuffer(buf)),
  )));
  const wPos: number[] = [], wNorm: number[] = [], wUv: number[] = [], wIdx: number[] = [];
  appendOrganicUpperPool(UPPER_WATER_Y, wPos, wNorm, wUv, wIdx);
  appendWeldedRiverRibbon(river.lower, LOWER_WATER_Y, 8.8, wPos, wNorm, wUv, wIdx);
  const wMat = doc.createMaterial("river_water").setBaseColorFactor([0.06, 0.50, 0.62, 0.86]).setMetallicFactor(0.14).setRoughnessFactor(0.11).setAlphaMode("BLEND");
  scene.addChild(doc.createNode("water_surface").setMesh(doc.createMesh("water_surface").addPrimitive(
    doc.createPrimitive().setMaterial(wMat).setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(wIdx)).setBuffer(buf))
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(wPos)).setBuffer(buf))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(wNorm)).setBuffer(buf))
      .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(wUv)).setBuffer(buf)),
  )));
  const skirt = buildHorizonSkirt(hf);
  const sMat = doc.createMaterial("horizon_skirt_mat").setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.96);
  scene.addChild(doc.createNode("horizon_skirt").setMesh(doc.createMesh("horizon_skirt").addPrimitive(
    doc.createPrimitive().setMaterial(sMat)
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(skirt.pos).setBuffer(buf))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(skirt.norm).setBuffer(buf))
      .setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setNormalized(true).setArray(skirt.col).setBuffer(buf)),
  )));
  await new NodeIO().write(outputPath, doc);
  return { tris: Math.round((indices.length + wIdx.length) / 3 + (road.pos.length + skirt.pos.length) / 9), verts: vCount + Math.round((road.pos.length + wPos.length + skirt.pos.length) / 3) };
}
