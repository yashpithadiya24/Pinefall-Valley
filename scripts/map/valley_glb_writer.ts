import { Document, NodeIO } from "@gltf-transform/core";
import type { HeightfieldSpec, RouteSpline, Vec3 } from "../../src/map/ValleyTypes.ts";
import {
  HF_CELL,
  HF_COLS,
  evalTerrainAt,
  type RiverSampled,
} from "./valley_heightfield.ts";
import { LOWER_WATER_Y, OUTPOSTS, UPPER_WATER_Y } from "./valley_routes.ts";

function srgbToLinearByte(c: number): number {
  const lin = Math.pow(Math.max(0, Math.min(1, c)), 2.2);
  return Math.round(lin * 255);
}

function rgb(r: number, g: number, b: number): [number, number, number, number] {
  return [srgbToLinearByte(r), srgbToLinearByte(g), srgbToLinearByte(b), 255];
}

// Toy-craft concept board vertex color palette (linearized for glTF COLOR_0)
function colorForFacet(
  cx: number,
  cy: number,
  cz: number,
  ny: number,
  routes: RouteSpline[],
  river: RiverSampled,
): [number, number, number, number] {
  const ev = evalTerrainAt(cx, cz, routes, river);

  // Riverbed sand
  if (ev.riverDist < 6.8 && cy < UPPER_WATER_Y + 0.6) {
    if (cy < LOWER_WATER_Y + 0.6 || (cz < -30 && cy < UPPER_WATER_Y + 0.4)) {
      return rgb(0.76, 0.69, 0.54);
    }
  }
  // Outpost gravel pads
  for (const op of OUTPOSTS) {
    if (Math.hypot(cx - op.x, cz - op.z) < op.padRadius + 1.0) {
      return rgb(0.78, 0.67, 0.49);
    }
  }
  // Mud basin shortcut
  if (ev.mudWeight > 0.35 && ev.roadDist < 9.5 && ev.nearestRoadTier === "risky") {
    return rgb(0.41, 0.29, 0.19);
  }
  // Sandy-ochre dirt roads (skip gorge riverbed directly under bridges)
  if (!ev.inBridgeGap && ev.roadDist < 4.5) {
    return ev.nearestRoadTier === "risky" ? rgb(0.68, 0.52, 0.34) : rgb(0.80, 0.66, 0.44);
  }
  // Snow-capped outer rim mountain peaks
  if (cy > 28.5) return rgb(0.92, 0.94, 0.96);
  if (cy > 24.5 && ny > 0.72) return rgb(0.80, 0.83, 0.86);
  // Steep faceted cliffs & rock walls
  if (ny < 0.78) return rgb(0.58, 0.54, 0.47);
  if (cy > 18.5) return rgb(0.47, 0.54, 0.37); // alpine sage-green
  if (cy > 10.5) return rgb(0.39, 0.52, 0.29); // pine ridge deep meadow
  return rgb(0.49, 0.60, 0.32); // warm sunlit meadow olive-green
}

function buildWaterRibbon(
  pts: Vec3[],
  y: number,
  halfWidth: number,
  posOut: number[],
  normOut: number[],
): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = (-tz / len) * halfWidth;
    const nz = (tx / len) * halfWidth;
    const clamp = (v: number) => Math.max(-160, Math.min(160, v));
    const aL: [number, number, number] = [clamp(a.x + nx), y, clamp(a.z + nz)];
    const aR: [number, number, number] = [clamp(a.x - nx), y, clamp(a.z - nz)];
    const bL: [number, number, number] = [clamp(b.x + nx), y, clamp(b.z + nz)];
    const bR: [number, number, number] = [clamp(b.x - nx), y, clamp(b.z - nz)];
    // Upward CCW winding (+Y normal)
    posOut.push(...aL, ...bL, ...aR, ...aR, ...bL, ...bR);
    for (let k = 0; k < 6; k++) normOut.push(0, 1, 0);
  }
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

  // Sample exact stride-2 subset (65 x 65 = 5.0 m cells) of the 129 x 129 heightfield
  // -> crisp chunky toy-craft facets, zero visual drift at vertices, ~0.70 MB uncompressed!
  const stride = 2;
  const gN = (HF_COLS - 1) / stride; // 64
  const quadCount = gN * gN;
  const vertCount = quadCount * 6;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Uint8Array(vertCount * 4);

  const getP = (gx: number, gz: number): [number, number, number] => {
    const ix = gx * stride;
    const iz = gz * stride;
    return [
      hf.originX + ix * HF_CELL,
      hf.heights[iz * hf.cols + ix],
      hf.originZ + iz * HF_CELL,
    ];
  };

  let v = 0;
  const pushTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
  ) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const cx = (p0[0] + p1[0] + p2[0]) / 3;
    const cy = (p0[1] + p1[1] + p2[1]) / 3;
    const cz = (p0[2] + p1[2] + p2[2]) / 3;
    const col = colorForFacet(cx, cy, cz, ny, routes, river);
    for (const p of [p0, p1, p2]) {
      positions[v * 3] = p[0];
      positions[v * 3 + 1] = p[1];
      positions[v * 3 + 2] = p[2];
      normals[v * 3] = nx;
      normals[v * 3 + 1] = ny;
      normals[v * 3 + 2] = nz;
      colors[v * 4] = col[0];
      colors[v * 4 + 1] = col[1];
      colors[v * 4 + 2] = col[2];
      colors[v * 4 + 3] = col[3];
      v++;
    }
  };

  for (let gz = 0; gz < gN; gz++) {
    for (let gx = 0; gx < gN; gx++) {
      const p00 = getP(gx, gz);
      const p10 = getP(gx + 1, gz);
      const p01 = getP(gx, gz + 1);
      const p11 = getP(gx + 1, gz + 1);
      // Alternating diagonal creates nicer low-poly organic facets
      if ((gx + gz) % 2 === 0) {
        pushTri(p00, p01, p10);
        pushTri(p10, p01, p11);
      } else {
        pushTri(p00, p01, p11);
        pushTri(p00, p11, p10);
      }
    }
  }

  const terrainMat = doc
    .createMaterial("terrain_vertex_mat")
    .setBaseColorFactor([1, 1, 1, 1])
    .setMetallicFactor(0.0)
    .setRoughnessFactor(0.92);

  const terrainPrim = doc
    .createPrimitive()
    .setMaterial(terrainMat)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(positions).setBuffer(buf))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(normals).setBuffer(buf))
    .setAttribute(
      "COLOR_0",
      doc.createAccessor().setType("VEC4").setNormalized(true).setArray(colors).setBuffer(buf),
    );

  const terrainNode = doc
    .createNode("terrain_surface")
    .setMesh(doc.createMesh("terrain_surface").addPrimitive(terrainPrim));
  scene.addChild(terrainNode);

  // Separate stylized turquoise water surface (upper pool + lower river)
  const wPos: number[] = [];
  const wNorm: number[] = [];
  buildWaterRibbon(river.upper, UPPER_WATER_Y, 8.2, wPos, wNorm);
  buildWaterRibbon(river.lower, LOWER_WATER_Y, 10.5, wPos, wNorm);

  const waterMat = doc
    .createMaterial("river_water")
    .setBaseColorFactor([0.05, 0.45, 0.56, 0.88])
    .setMetallicFactor(0.12)
    .setRoughnessFactor(0.14)
    .setAlphaMode("BLEND");

  const waterPrim = doc
    .createPrimitive()
    .setMaterial(waterMat)
    .setAttribute(
      "POSITION",
      doc.createAccessor().setType("VEC3").setArray(new Float32Array(wPos)).setBuffer(buf),
    )
    .setAttribute(
      "NORMAL",
      doc.createAccessor().setType("VEC3").setArray(new Float32Array(wNorm)).setBuffer(buf),
    );

  const waterNode = doc
    .createNode("water_surface")
    .setMesh(doc.createMesh("water_surface").addPrimitive(waterPrim));
  scene.addChild(waterNode);

  const io = new NodeIO();
  await io.write(outputPath, doc);
  return { tris: quadCount * 2 + wPos.length / 9, verts: vertCount + wPos.length / 3 };
}
