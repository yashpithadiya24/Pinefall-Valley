import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { ValleyLayout } from "../map/ValleyTypes.ts";

export const WINCH_MAX_RANGE_M = 24.0;
export const WINCH_RELEASE_DIST_M = 2.6;

export interface WinchAnchor {
  x: number;
  y: number;
  z: number;
  kind: "pine" | "rock" | "post";
}

export function collectWinchAnchors(layout: ValleyLayout): WinchAnchor[] {
  const out: WinchAnchor[] = [];
  for (const p of layout.instances.pine_tree_a) out.push({ x: p.x, y: p.y + 1.1, z: p.z, kind: "pine" });
  for (const p of layout.instances.pine_tree_b) out.push({ x: p.x, y: p.y + 1.1, z: p.z, kind: "pine" });
  for (const r of layout.instances.cliff_rock) out.push({ x: r.x, y: r.y + 0.55, z: r.z, kind: "rock" });
  for (const s of layout.structures) {
    if (s.model.includes("fork_signpost") || s.model.includes("bridge_segment")) {
      out.push({ x: s.x, y: s.y + 1.0, z: s.z, kind: "post" });
    }
  }
  return out;
}

export function findBestWinchAnchor(
  anchors: WinchAnchor[],
  px: number, py: number, pz: number,
  fwdX: number, fwdZ: number,
  maxRange = WINCH_MAX_RANGE_M,
): WinchAnchor | null {
  const fl = Math.hypot(fwdX, fwdZ) || 1;
  const fx = fwdX / fl;
  const fz = fwdZ / fl;
  let best: WinchAnchor | null = null;
  let bestScore = Infinity;

  for (const a of anchors) {
    const dx = a.x - px;
    const dz = a.z - pz;
    const dy = a.y - py;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 3.2 || dist > maxRange) continue;
    const hDist = Math.hypot(dx, dz) || 1;
    const dot = (dx * fx + dz * fz) / hDist;
    if (dot < -0.25) continue; // Only front and side arcs feel natural.
    const kindBonus = a.kind === "pine" ? 0 : a.kind === "rock" ? 1.5 : 1.0;
    const score = dist + (1 - dot) * 11 + kindBonus;
    if (score < bestScore) {
      bestScore = score;
      best = a;
    }
  }
  return best;
}

export function computeWinchPullForce(
  vx: number, vy: number, vz: number,
  ax: number, ay: number, az: number,
  massKg: number,
): { fx: number; fy: number; fz: number } {
  const dx = ax - vx;
  const dy = ay - vy;
  const dz = az - vz;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return { fx: 0, fy: 0, fz: 0 };
  const mag = massKg * 12.2; // Strong SnowRunner-style pull (~1.25g equivalent)
  return {
    fx: (dx / len) * mag,
    fy: Math.max(-0.2, Math.min(0.45, dy / len)) * mag * 0.65,
    fz: (dz / len) * mag,
  };
}

function playWinchLatchSfx(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    g.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.12);
    osc.connect(g);
    osc.start(now);
    osc.stop(now + 0.17);
    window.setTimeout(() => void ctx.close(), 260);
  } catch { /* headless */ }
}

export class WinchSystem {
  private readonly anchors: WinchAnchor[];
  private readonly cable: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _bumper = new THREE.Vector3();
  private readonly _anchorV = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _mid = new THREE.Vector3();
  private readonly _fwd = new THREE.Vector3();
  private activeAnchor: WinchAnchor | null = null;
  private startDist = 0;
  private helpedHardSpot = false;
  private muted = false;
  private onLatch?: () => void;
  private time = 0;

  constructor(scene: THREE.Scene, layout: ValleyLayout) {
    this.anchors = collectWinchAnchors(layout);
    const cableGeo = new THREE.CylinderGeometry(0.036, 0.036, 1, 6, 1);
    const cableMat = new THREE.MeshBasicMaterial({ color: 0xf7c948 });
    this.cable = new THREE.Mesh(cableGeo, cableMat);
    this.cable.name = "winch_cable";
    this.cable.visible = false;

    const ringGeo = new THREE.RingGeometry(0.55, 0.85, 20);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf7c948, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.name = "winch_anchor_ring";
    this.ring.visible = false;

    scene.add(this.cable, this.ring);
  }

  setMuted(muted: boolean): void { this.muted = muted; }
  setLatchCallback(cb: (() => void) | undefined): void { this.onLatch = cb; }
  isAttached(): boolean { return this.activeAnchor !== null; }
  getActiveAnchor(): WinchAnchor | null { return this.activeAnchor; }

  detach(onSave?: () => void): void {
    if (!this.activeAnchor) return;
    this.activeAnchor = null;
    this.cable.visible = false;
    this.ring.visible = false;
    if (this.helpedHardSpot) onSave?.();
    this.helpedHardSpot = false;
  }

  update(
    dt: number,
    wantWinch: boolean,
    vehPos: THREE.Vector3,
    vehQuat: THREE.Quaternion,
    chassis: RAPIER.RigidBody,
    massKg: number,
    inMud: boolean,
    pitchDeg: number,
    onWinchSave?: () => void,
  ): void {
    this.time += dt;
    this._fwd.set(0, 0, 1).applyQuaternion(vehQuat);
    this._bumper.copy(vehPos).addScaledVector(this._fwd, 1.45);
    this._bumper.y += 0.42;

    if (!wantWinch) {
      this.detach(onWinchSave);
      return;
    }

    if (!this.activeAnchor) {
      const found = findBestWinchAnchor(this.anchors, vehPos.x, vehPos.y, vehPos.z, this._fwd.x, this._fwd.z);
      if (!found) return;
      this.activeAnchor = found;
      this.startDist = Math.hypot(found.x - vehPos.x, found.z - vehPos.z);
      this.helpedHardSpot = false;
      if (this.onLatch) { if (!this.muted) this.onLatch(); }
      else if (!this.muted) playWinchLatchSfx();
    }

    const a = this.activeAnchor;
    const dist = Math.hypot(a.x - vehPos.x, a.z - vehPos.z);
    if (dist <= WINCH_RELEASE_DIST_M || dist > WINCH_MAX_RANGE_M + 4) {
      this.detach(onWinchSave);
      return;
    }

    const force = computeWinchPullForce(vehPos.x, vehPos.y, vehPos.z, a.x, a.y, a.z, massKg);
    chassis.applyImpulse({ x: force.fx * dt, y: force.fy * dt, z: force.fz * dt }, true);
    if ((inMud || Math.abs(pitchDeg) > 6.5) && this.startDist - dist >= 1.8) {
      this.helpedHardSpot = true;
    }

    // Update taut yellow-steel cable & pulsing anchor ring.
    this._anchorV.set(a.x, a.y, a.z);
    this._dir.subVectors(this._anchorV, this._bumper);
    const len = this._dir.length();
    this._mid.copy(this._bumper).addScaledVector(this._dir, 0.5);
    this.cable.position.copy(this._mid);
    this.cable.scale.set(1, Math.max(0.1, len), 1);
    this.cable.quaternion.setFromUnitVectors(this._up, this._dir.normalize());
    this.cable.visible = true;

    this.ring.position.set(a.x, a.y - 0.55, a.z);
    const pulse = 1 + 0.14 * Math.sin(this.time * 9);
    this.ring.scale.setScalar(pulse);
    this.ring.visible = true;
  }

  dispose(): void {
    this.cable.removeFromParent();
    this.ring.removeFromParent();
    this.cable.geometry.dispose();
    (this.cable.material as THREE.Material).dispose();
    this.ring.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
  }
}
