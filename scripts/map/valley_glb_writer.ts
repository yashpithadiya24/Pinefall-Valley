import { Document, NodeIO } from "@gltf-transform/core";
import type { HeightfieldSpec, RouteSpline, Vec3 } from "../../src/map/ValleyTypes.ts";
import { HF_CELL, HF_COLS, evalTerrainAt, fbm, sampleHeightfield, type RiverSampled } from "./valley_heightfield.ts";
import { LOWER_WATER_Y, OUTPOSTS, UPPER_WATER_Y, queryNearestOnPolyline } from "./valley_routes.ts";

const srgbByte = (c: number) => Math.round(Math.pow(Math.max(0, Math.min(1, c)), 2.2) * 255);
const rgb = (r: number, g: number, b: number): [number, number, number, number] => [srgbByte(r), srgbByte(g), srgbByte(b), 255];

function colorForFacet(cx: number, cy: number, cz: number, ny: number, routes: RouteSpline[], river: RiverSampled): [number, number, number, number] {
  const ev = evalTerrainAt(cx, cz, routes, river);
  if (ev.riverDist < 8.4 && cy < UPPER_WATER_Y + 0.5) {
    if (cy < LOWER_WATER_Y + 0.5 || (cz < -30 && cy < UPPER_WATER_Y + 0.4)) return rgb(0.70, 0.63, 0.47);
  }
  for (const op of OUTPOSTS) {
    if (Math.hypot(cx - op.x, cz - op.z) < op.padRadius + 1.0) return rgb(0.79, 0.68, 0.49);
  }
  if (ev.mudWeight > 0.35 && ev.roadDist < 10.5 && ev.nearestRoadTier === "risky") return rgb(0.39, 0.27, 0.17);
  if (cy > 28.0) return rgb(0.92, 0.94, 0.96);
  if (cy > 24.0 && ny > 0.72) return rgb(0.79, 0.82, 0.86);
  if (ny < 0.78) return rgb(0.58, 0.54, 0.46);
  if (cy > 18.0) return rgb(0.45, 0.54, 0.34);
  if (cy > 10.0) return rgb(0.36, 0.51, 0.27);
  return rgb(0.47, 0.60, 0.30);
}

function buildWaterRibbon(pts: Vec3[], y: number, halfW: number, pos: number[], norm: number[], uv: number[]): void {
  const clamp = (v: number) => Math.max(-160, Math.min(160, v));
  let dist = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = (-(b.z - a.z) / segLen) * halfW, nz = ((b.x - a.x) / segLen) * halfW;
    const v0 = dist / 14, v1 = (dist + segLen) / 14;
    dist += segLen;
    pos.push(
      clamp(a.x + nx), y, clamp(a.z + nz), clamp(b.x + nx), y, clamp(b.z + nz), clamp(a.x - nx), y, clamp(a.z - nz),
      clamp(a.x - nx), y, clamp(a.z - nz), clamp(b.x + nx), y, clamp(b.z + nz), clamp(b.x - nx), y, clamp(b.z - nz),
    );
    uv.push(0, v0, 0, v1, 1, v0, 1, v0, 0, v1, 1, v1);
    for (let k = 0; k < 6; k++) norm.push(0, 1, 0);
  }
}

function buildRoadRibbon(hf: HeightfieldSpec, routes: RouteSpline[], river: RiverSampled) {
  const pos: number[] = [], norm: number[] = [], uv: number[] = [];
  const pushQuad = (a0: Vec3, a1: Vec3, b0: Vec3, b1: Vec3, u0: number, u1: number, v0: number, v1: number) => {
    const ux = b0.x - a0.x, uy = b0.y - a0.y, uz = b0.z - a0.z;
    const vx = a1.x - a0.x, vy = a1.y - a0.y, vz = a1.z - a0.z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    pos.push(a0.x, a0.y, a0.z, b0.x, b0.y, b0.z, a1.x, a1.y, a1.z, a1.x, a1.y, a1.z, b0.x, b0.y, b0.z, b1.x, b1.y, b1.z);
    uv.push(u0, v0, u0, v1, u1, v0, u1, v0, u0, v1, u1, v1);
    for (let k = 0; k < 6; k++) norm.push(nx, ny, nz);
  };

  for (const rt of routes) {
    const hw = 3.1; // 6.2 m smooth drivable road ribbon
    const pts = rt.samples;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
      const riverD = queryNearestOnPolyline(mx, mz, river.lower).dist;
      const skipBridge =
        (rt.id === "leg2_risky" && riverD < 9.5 && Math.abs(mz + 8) < 9.0) ||
        (rt.id === "leg2_safe" && riverD < 9.5 && Math.abs(mz - 30) < 8.5);
      if (skipBridge) continue;

      const nxA = -a.tangentZ, nzA = a.tangentX, nxB = -b.tangentZ, nzB = b.tangentX;
      const lift = 0.085;
      const row = (s: typeof a, nx: number, nz: number): [Vec3, Vec3, Vec3, Vec3] => {
        const lx = s.x + nx * hw, lz = s.z + nz * hw;
        const rx = s.x - nx * hw, rz = s.z - nz * hw;
        const lox = s.x + nx * (hw + 0.55), loz = s.z + nz * (hw + 0.55);
        const rox = s.x - nx * (hw + 0.55), roz = s.z - nz * (hw + 0.55);
        return [
          { x: lox, y: sampleHeightfield(hf, lox, loz) - 0.14, z: loz },
          { x: lx, y: sampleHeightfield(hf, lx, lz) + lift, z: lz },
          { x: rx, y: sampleHeightfield(hf, rx, rz) + lift, z: rz },
          { x: rox, y: sampleHeightfield(hf, rox, roz) - 0.14, z: roz },
        ];
      };
      const ra = row(a, nxA, nzA), rb = row(b, nxB, nzB);
      const v0 = a.dist / 8, v1 = b.dist / 8;
      pushQuad(ra[0], ra[1], rb[0], rb[1], 0.0, 0.1, v0, v1);
      pushQuad(ra[1], ra[2], rb[1], rb[2], 0.1, 0.9, v0, v1);
      pushQuad(ra[2], ra[3], rb[2], rb[3], 0.9, 1.0, v0, v1);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv) };
}

function buildHorizonSkirt(hf: HeightfieldSpec) {
  // Extends seamless distant mountains from +-160 m outward to +-340 m so Preset 1 never shows a floating slab!
  const segs = 48;
  const pos: number[] = [], norm: number[] = [], col: number[] = [];
  const edgePt = (i: number, r: number): [number, number] => {
    const a = (i / segs) * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const m = Math.max(Math.abs(dx), Math.abs(dz)) || 1;
    return [(dx / m) * r, (dz / m) * r];
  };
  const pushTri = (p0: [number, number, number], p1: [number, number, number], p2: [number, number, number]) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const cy = (p0[1] + p1[1] + p2[1]) / 3;
    const c = cy > 44 ? rgb(0.90, 0.93, 0.97) : cy > 26 ? rgb(0.60, 0.64, 0.67) : rgb(0.45, 0.54, 0.36);
    for (const p of [p0, p1, p2]) { pos.push(...p); norm.push(nx, ny, nz); col.push(...c); }
  };
  for (let i = 0; i < segs; i++) {
    const [ix0, iz0] = edgePt(i, 160), [ix1, iz1] = edgePt(i + 1, 160);
    const [mx0, mz0] = edgePt(i, 235), [mx1, mz1] = edgePt(i + 1, 235);
    const [ox0, oz0] = edgePt(i, 340), [ox1, oz1] = edgePt(i + 1, 340);
    const midY = (x: number, z: number) => 22 + fbm(x * 0.012 + 2.3, z * 0.012 + 5.1, 2) * 34;
    const a0: [number, number, number] = [ix0, sampleHeightfield(hf, ix0, iz0), iz0];
    const a1: [number, number, number] = [ix1, sampleHeightfield(hf, ix1, iz1), iz1];
    const b0: [number, number, number] = [mx0, midY(mx0, mz0), mz0];
    const b1: [number, number, number] = [mx1, midY(mx1, mz1), mz1];
    const c0: [number, number, number] = [ox0, 4 + fbm(ox0 * 0.01, oz0 * 0.01, 2) * 14, oz0];
    const c1: [number, number, number] = [ox1, 4 + fbm(ox1 * 0.01, oz1 * 0.01, 2) * 14, oz1];
    pushTri(a0, b0, a1); pushTri(a1, b0, b1);
    pushTri(b0, c0, b1); pushTri(b1, c0, c1);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), col: new Uint8Array(col) };
}

export async function writeValleyGlb(
  outputPath: string,
  hf: HeightfieldSpec,
  routes: RouteSpline[],
  river: RiverSampled,
): Promise<{ tris: number; verts: number }> {
  const doc = new Document();
  const buf = doc.createBuffer("valley");
  const scene = doc.createScene("pinefall_valley");

  // 1. Flat-shaded faceted terrain_surface (65 x 65 exact stride-2 subset with world-space UVs)
  const stride = 2, gN = (HF_COLS - 1) / stride;
  const vertCount = gN * gN * 6;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Uint8Array(vertCount * 4);
  const tUv = new Float32Array(vertCount * 2);
  const getP = (gx: number, gz: number): [number, number, number] => [
    hf.originX + gx * stride * HF_CELL,
    hf.heights[gz * stride * hf.cols + gx * stride],
    hf.originZ + gz * stride * HF_CELL,
  ];
  let v = 0;
  const pushTri = (p0: [number, number, number], p1: [number, number, number], p2: [number, number, number]) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const col = colorForFacet((p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3, (p0[2] + p1[2] + p2[2]) / 3, ny, routes, river);
    for (const p of [p0, p1, p2]) {
      positions.set(p, v * 3); normals.set([nx, ny, nz], v * 3); colors.set(col, v * 4);
      tUv[v * 2] = p[0] / 24; tUv[v * 2 + 1] = p[2] / 24; v++;
    }
  };
  for (let gz = 0; gz < gN; gz++) for (let gx = 0; gx < gN; gx++) {
    const p00 = getP(gx, gz), p10 = getP(gx + 1, gz), p01 = getP(gx, gz + 1), p11 = getP(gx + 1, gz + 1);
    if ((gx + gz) % 2 === 0) { pushTri(p00, p01, p10); pushTri(p10, p01, p11); }
    else { pushTri(p00, p01, p11); pushTri(p00, p11, p10); }
  }
  const terrainMat = doc.createMaterial("terrain_vertex_mat").setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.92);
  const tPrim = doc.createPrimitive().setMaterial(terrainMat)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(positions).setBuffer(buf))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(normals).setBuffer(buf))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(tUv).setBuffer(buf))
    .setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setNormalized(true).setArray(colors).setBuffer(buf));
  scene.addChild(doc.createNode("terrain_surface").setMesh(doc.createMesh("terrain_surface").addPrimitive(tPrim)));

  // 2. Smooth spline road_surface ribbon (zero sawtooth zigzags, clean UVs!)
  const road = buildRoadRibbon(hf, routes, river);
  const roadMat = doc.createMaterial("road_dirt_mat").setBaseColorFactor([0.82, 0.68, 0.45, 1]).setMetallicFactor(0).setRoughnessFactor(0.94);
  const rPrim = doc.createPrimitive().setMaterial(roadMat)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(road.pos).setBuffer(buf))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(road.norm).setBuffer(buf))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(road.uv).setBuffer(buf));
  scene.addChild(doc.createNode("road_surface").setMesh(doc.createMesh("road_surface").addPrimitive(rPrim)));

  // 3. Stylized turquoise water_surface (with flow UVs)
  const wPos: number[] = [], wNorm: number[] = [], wUv: number[] = [];
  buildWaterRibbon(river.upper, UPPER_WATER_Y, 6.2, wPos, wNorm, wUv);
  buildWaterRibbon(river.lower, LOWER_WATER_Y, 8.6, wPos, wNorm, wUv);
  const waterMat = doc.createMaterial("river_water").setBaseColorFactor([0.06, 0.50, 0.62, 0.86]).setMetallicFactor(0.14).setRoughnessFactor(0.11).setAlphaMode("BLEND");
  const wPrim = doc.createPrimitive().setMaterial(waterMat)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(wPos)).setBuffer(buf))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(wNorm)).setBuffer(buf))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(wUv)).setBuffer(buf));
  scene.addChild(doc.createNode("water_surface").setMesh(doc.createMesh("water_surface").addPrimitive(wPrim)));

  // 4. Distant mountain horizon_skirt
  const skirt = buildHorizonSkirt(hf);
  const sMat = doc.createMaterial("horizon_skirt_mat").setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.95);
  const sPrim = doc.createPrimitive().setMaterial(sMat)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(skirt.pos).setBuffer(buf))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(skirt.norm).setBuffer(buf))
    .setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setNormalized(true).setArray(skirt.col).setBuffer(buf));
  scene.addChild(doc.createNode("horizon_skirt").setMesh(doc.createMesh("horizon_skirt").addPrimitive(sPrim)));

  await new NodeIO().write(outputPath, doc);
  return {
    tris: Math.round((vertCount + road.pos.length / 3 + wPos.length / 3 + skirt.pos.length / 3) / 3),
    verts: Math.round(vertCount + road.pos.length / 3 + wPos.length / 3 + skirt.pos.length / 3),
  };
}
