import RAPIER from "@dimforge/rapier3d-compat";
import type { HeightfieldSpec, ModelPlacement, ValleyLayout } from "../map/ValleyTypes.ts";
import { buildSolidPropColliders, type PropColliderCounts } from "./PropColliders.ts";

export type { PropColliderCounts } from "./PropColliders.ts";

export const BRIDGE_DECK_TOP_OFFSET = 0.96;
export const LOG_BEAM_DECK_TOP_OFFSET = 0.76;
export const STEEL_BRIDGE_DECK_TOP_OFFSET = 0.72;
export const DOCK_DECK_TOP_OFFSET = 1.0;
export const WATER_RESET_DEPTH = 0.9;
export const RAMP_SLOPE_RAD = (16.0 * Math.PI) / 180;

// Convert row-major JSON heights [iz * cols + ix] into Rapier column-major [iz + ix * rows].
export function toRapierHeightfieldArray(hf: HeightfieldSpec): Float32Array {
  const out = new Float32Array(hf.rows * hf.cols);
  for (let iz = 0; iz < hf.rows; iz++) {
    for (let ix = 0; ix < hf.cols; ix++) {
      out[iz + ix * hf.rows] = hf.heights[iz * hf.cols + ix];
    }
  }
  return out;
}

export function sampleHeightfieldBilinear(hf: HeightfieldSpec, x: number, z: number): number {
  const fx = Math.max(0, Math.min(hf.cols - 1.0001, (x - hf.originX) / hf.cellSize));
  const fz = Math.max(0, Math.min(hf.rows - 1.0001, (z - hf.originZ) / hf.cellSize));
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const h00 = hf.heights[iz * hf.cols + ix];
  const h10 = hf.heights[iz * hf.cols + ix + 1];
  const h01 = hf.heights[(iz + 1) * hf.cols + ix];
  const h11 = hf.heights[(iz + 1) * hf.cols + ix + 1];
  const h0 = h00 + (h10 - h00) * tx;
  const h1 = h01 + (h11 - h01) * tx;
  return h0 + (h1 - h0) * tz;
}

function quatFromYaw(rotY: number): RAPIER.Quaternion {
  const half = rotY * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

function rotateLocalXZ(lx: number, lz: number, rotY: number): [number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [lx * c + lz * s, -lx * s + lz * c];
}

function quatFromYawPitch(rotY: number, pitchX: number): RAPIER.Quaternion {
  const hy = rotY * 0.5;
  const hx = pitchX * 0.5;
  const cy = Math.cos(hy), sy = Math.sin(hy);
  const cx = Math.cos(hx), sx = Math.sin(hx);
  return { x: cy * sx, y: sy * cx, z: -sy * sx, w: cy * cx };
}

function addStaticBox(
  world: RAPIER.World,
  x: number,
  y: number,
  z: number,
  rotY: number,
  hx: number,
  hy: number,
  hz: number,
  friction = 1.0,
  isSensor = false,
  pitchX = 0,
): RAPIER.Collider {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation(pitchX === 0 ? quatFromYaw(rotY) : quatFromYawPitch(rotY, pitchX)),
  );
  const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(friction).setSensor(isSensor);
  return world.createCollider(desc, body);
}

export interface StaticWorldBuildResult {
  waterSensorHandles: Set<number>;
  propCounts: PropColliderCounts;
  bargeBody: RAPIER.RigidBody | null;
}

export function buildStaticWorldColliders(
  world: RAPIER.World,
  layout: ValleyLayout,
): StaticWorldBuildResult {
  const hf = layout.heightfield;
  const width = (hf.cols - 1) * hf.cellSize;
  const depth = (hf.rows - 1) * hf.cellSize;
  const staticBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const hfDesc = RAPIER.ColliderDesc.heightfield(
    hf.rows - 1,
    hf.cols - 1,
    toRapierHeightfieldArray(hf),
    { x: width, y: 1.0, z: depth },
  )
    .setTranslation(hf.originX + width * 0.5, 0, hf.originZ + depth * 0.5)
    .setFriction(1.1);
  world.createCollider(hfDesc, staticBody);

  // Continuous static box collider for each 24 m wooden bridge (flush at deck_top_y = y + 0.96 m).
  const bridges = new Map<string, ModelPlacement[]>();
  let curbRails = 0;
  for (const h of layout.hazards) {
    if (h.role === "bridge") {
      const prefix = h.id.replace(/_\d+$/, "");
      const arr = bridges.get(prefix) ?? [];
      arr.push(h);
      bridges.set(prefix, arr);
    } else if (h.role === "log_beam") {
      const deckTopY = h.y + LOG_BEAM_DECK_TOP_OFFSET;
      addStaticBox(world, h.x, deckTopY - 0.18, h.z, h.rotY, 1.56, 0.18, 5.0, 1.05);
      for (const side of [-1.56, 1.56]) {
        const [rx, rz] = rotateLocalXZ(side, 0, h.rotY);
        addStaticBox(world, h.x + rx, deckTopY + 0.08, h.z + rz, h.rotY, 0.12, 0.08, 4.94, 0.45);
        curbRails++;
      }
    } else if (h.role === "ramp_jump") {
      const halfT = 0.14;
      const [ox, oz] = rotateLocalXZ(0, -0.55, h.rotY);
      const cy = h.y + 0.86 - halfT * Math.cos(RAMP_SLOPE_RAD);
      addStaticBox(world, h.x + ox, cy, h.z + oz, h.rotY, 2.25, halfT, 3.05, 1.05, false, -RAMP_SLOPE_RAD);
      for (const side of [-2.18, 2.18]) {
        const [cx, cz] = rotateLocalXZ(side, -0.55, h.rotY);
        addStaticBox(world, h.x + cx, h.y + 0.98, h.z + cz, h.rotY, 0.12, 0.12, 3.0, 0.4, false, -RAMP_SLOPE_RAD);
        curbRails++;
      }
    }
  }
  for (const segs of bridges.values()) {
    const avgX = segs.reduce((s, p) => s + p.x, 0) / segs.length;
    const avgZ = segs.reduce((s, p) => s + p.z, 0) / segs.length;
    const rotY = segs[0].rotY;
    const deckTopY = segs[0].y + BRIDGE_DECK_TOP_OFFSET;
    const dirX = Math.sin(rotY);
    const dirZ = Math.cos(rotY);
    let minP = Infinity;
    let maxP = -Infinity;
    for (const seg of segs) {
      const proj = (seg.x - avgX) * dirX + (seg.z - avgZ) * dirZ;
      if (proj < minP) minP = proj;
      if (proj > maxP) maxP = proj;
    }
    const halfT = 0.22;
    const halfLen = (maxP - minP) * 0.5 + 3.05;
    addStaticBox(world, avgX, deckTopY - halfT, avgZ, rotY, 2.2, halfT, halfLen, 1.05);
    // Low wooden bridge curb rails (0.42 m high, 0.22 m thick along +-2.05 m deck edges).
    for (const side of [-2.05, 2.05]) {
      const [rx, rz] = rotateLocalXZ(side, 0, rotY);
      addStaticBox(world, avgX + rx, deckTopY + 0.21, avgZ + rz, rotY, 0.11, 0.21, halfLen, 0.4);
      curbRails++;
    }
  }

  for (const s of layout.structures) {
    if (s.role === "dock") {
      addStaticBox(world, s.x, s.y + DOCK_DECK_TOP_OFFSET - 0.5, s.z, s.rotY, 4.79, 0.5, 2.88, 1.0);
    } else if (s.role === "outpost") {
      const [ox, oz] = rotateLocalXZ(-0.09, 0.04, s.rotY);
      addStaticBox(world, s.x + ox, s.y + 2.0, s.z + oz, s.rotY, 3.05, 2.0, 2.3, 0.6);
    } else if (s.role === "checkpost_river") {
      const [ox, oz] = rotateLocalXZ(-0.12, 0.21, s.rotY);
      addStaticBox(world, s.x + ox, s.y + 1.9, s.z + oz, s.rotY, 2.15, 1.9, 1.85, 0.6);
    } else if (s.role === "checkpost_pine") {
      const [ox, oz] = rotateLocalXZ(-1.22, 0.1, s.rotY);
      addStaticBox(world, s.x + ox, s.y + 1.9, s.z + oz, s.rotY, 1.94, 1.9, 1.8, 0.6);
      const [px, pz] = rotateLocalXZ(1.52, -0.78, s.rotY);
      addStaticBox(world, s.x + px, s.y + 0.66, s.z + pz, s.rotY, 0.28, 0.66, 0.26, 0.6);
    } else if (s.role === "checkpost_mill") {
      const [ox, oz] = rotateLocalXZ(0, 0.1, s.rotY);
      addStaticBox(world, s.x + ox, s.y + 2.1, s.z + oz, s.rotY, 3.3, 2.1, 2.2, 0.6);
    } else if (s.role === "checkpost_summit") {
      const [ox, oz] = rotateLocalXZ(0.13, 0, s.rotY);
      addStaticBox(world, s.x + ox, s.y + 2.2, s.z + oz, s.rotY, 2.5, 2.2, 2.2, 0.6);
    } else if (s.role === "crane") {
      const sc = s.scale ?? 1.0;
      addStaticBox(world, s.x, s.y + 1.25 * sc, s.z, s.rotY, 1.1 * sc, 1.25 * sc, 1.1 * sc, 0.6);
    } else if (s.role === "watchtower") {
      addStaticBox(world, s.x, s.y + 2.9, s.z, s.rotY, 2.05, 2.9, 2.05, 0.7);
    }
  }

  const waterSensorHandles = new Set<number>();
  const { lowerPoints, lowerWaterY, upperWaterY, waterfallPoint, widthM } = layout.river;
  const hw = widthM * 0.5;
  for (let i = 0; i < lowerPoints.length - 1; i++) {
    const a = lowerPoints[i];
    const b = lowerPoints[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const col = addStaticBox(
      world,
      (a.x + b.x) * 0.5,
      lowerWaterY - WATER_RESET_DEPTH - 0.6,
      (a.z + b.z) * 0.5,
      Math.atan2(dx, dz),
      hw * 0.92,
      0.6,
      len * 0.54,
      0,
      true,
    );
    waterSensorHandles.add(col.handle);
  }
  const pool = addStaticBox(world, waterfallPoint.x, upperWaterY - WATER_RESET_DEPTH - 0.6, waterfallPoint.z - 12.7, 0, 6.8, 0.6, 9.5, 0, true);
  waterSensorHandles.add(pool.handle);
  const { counts: propCounts, bargeBody } = buildSolidPropColliders(world, layout);
  propCounts.curbRails = curbRails;
  return { waterSensorHandles, propCounts, bargeBody };
}
