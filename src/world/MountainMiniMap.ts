import { MINIMAP_HEIGHT_PX, MINIMAP_WIDTH_PX, projectHeadingUp } from "../game/MiniMap.ts";
import type { NpcTrafficUnit } from "./MountainTrafficLogic.ts";
import type { MountainCheckpoint, MountainLayout } from "./MountainTypes.ts";

export interface MountainMiniMapArgs {
  dt: number;
  playerX: number;
  playerZ: number;
  playerS: number;
  fwdX: number;
  fwdZ: number;
  target: MountainCheckpoint | null;
  npcUnits: readonly NpcTrafficUnit[];
  cargoIntact: number;
  cargoTotal: number;
  wobbling: boolean;
}

/** GTA-style heading-up mountain GPS radar displaying spiral spline slice, bays, checkpoints & red oncoming NPC arrows. */
export class MountainMiniMap {
  private readonly layout: MountainLayout;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly northEl: HTMLSpanElement;
  private readonly distEl: HTMLSpanElement;
  private readonly cargoFillEl: HTMLDivElement;
  private readonly w = MINIMAP_WIDTH_PX;
  private readonly h = MINIMAP_HEIGHT_PX;
  private readonly dpr: number;
  private pulse = 0;

  constructor(container: HTMLElement, layout: MountainLayout) {
    this.layout = layout;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    container.innerHTML = `
      <div class="minimap-tilt-clip">
        <canvas class="minimap-canvas" aria-label="Mountain Trail GPS Radar"></canvas>
      </div>
      <span class="minimap-north" id="mm-north">N</span>
      <span class="minimap-dist hidden" id="mm-dist">↑ 0 m</span>
      <div class="minimap-cargo-track"><div class="minimap-cargo-fill" id="mm-cargo-fill" style="width:100%"></div></div>
    `;
    this.canvas = container.querySelector("canvas")!;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.ctx = this.canvas.getContext("2d")!;
    this.northEl = container.querySelector("#mm-north")!;
    this.distEl = container.querySelector("#mm-dist")!;
    this.cargoFillEl = container.querySelector("#mm-cargo-fill")!;
  }

  update(a: MountainMiniMapArgs): void {
    this.pulse += a.dt;
    const c = this.ctx;
    const w = this.w;
    const h = this.h;
    const cx = w * 0.5;
    const cy = h * 0.64;
    const scale = 1.05;
    const proj = (wx: number, wz: number) =>
      projectHeadingUp(wx, wz, a.playerX, a.playerZ, a.fwdX, a.fwdZ, scale, cx, cy);

    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.scale(this.dpr, this.dpr);

    const bg = c.createRadialGradient(cx, cy, 8, cx, h * 0.45, w * 0.72);
    bg.addColorStop(0, "#24303e");
    bg.addColorStop(1, "#141b24");
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);

    // Draw local road spline window around playerS (-90 m .. +220 m)
    c.lineCap = "round";
    c.lineJoin = "round";
    const sMin = a.playerS - 90;
    const sMax = a.playerS + 230;
    c.beginPath();
    let started = false;
    for (const p of this.layout.spline) {
      if (p.s < sMin || p.s > sMax) continue;
      const pt = proj(p.x, p.z);
      if (!started) { c.moveTo(pt.x, pt.y); started = true; }
      else c.lineTo(pt.x, pt.y);
    }
    c.strokeStyle = "#f5b82e";
    c.lineWidth = 4.6;
    c.stroke();
    c.strokeStyle = "#485666";
    c.lineWidth = 2.6;
    c.stroke();

    // Passing bays (cyan notches)
    for (const bay of this.layout.passingBays) {
      if (Math.abs(bay.s - a.playerS) > 220) continue;
      const pt = proj(bay.x, bay.z);
      c.fillStyle = "#38e0f0";
      c.beginPath();
      c.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      c.fill();
    }

    // Target checkpoint beacon (pulsing gold ring clamped to radar rim)
    if (a.target) {
      const raw = proj(a.target.x, a.target.z);
      const tx = Math.max(14, Math.min(w - 14, raw.x));
      const ty = Math.max(14, Math.min(h - 16, raw.y));
      const p = 0.5 + 0.5 * Math.sin(this.pulse * 6);
      c.strokeStyle = `rgba(245, 184, 46, ${0.5 + 0.5 * (1 - p)})`;
      c.lineWidth = 2.0;
      c.beginPath();
      c.arc(tx, ty, 5 + p * 5, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = "#ffe074";
      c.beginPath();
      c.arc(tx, ty, 3.8, 0, Math.PI * 2);
      c.fill();
    }

    // Moving red arrows for oncoming NPC traffic!
    for (const npc of a.npcUnits) {
      const raw = proj(npc.x, npc.z);
      const nx = Math.max(12, Math.min(w - 12, raw.x));
      const ny = Math.max(12, Math.min(h - 14, raw.y));
      c.save();
      c.translate(nx, ny);
      c.fillStyle = "#ff3b30";
      c.strokeStyle = "#fffdf7";
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(0, 6.2); // pointing down toward player!
      c.lineTo(4.6, -4.4);
      c.lineTo(-4.6, -4.4);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }

    // Center player arrow (pointing straight UP)
    c.translate(cx, cy);
    c.fillStyle = "#38bdf8";
    c.strokeStyle = "#fffdf7";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(0, -7.2);
    c.lineTo(5.0, 5.2);
    c.lineTo(0, 2.4);
    c.lineTo(-5.0, 5.2);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();

    // Orbiting N compass pip
    const fl = Math.hypot(a.fwdX, a.fwdZ) || 1;
    const nAngle = Math.atan2(-(a.fwdX / fl), -(a.fwdZ / fl));
    this.northEl.style.left = `${(cx + Math.sin(nAngle) * (w * 0.45)).toFixed(1)}px`;
    this.northEl.style.top = `${(h * 0.5 - Math.cos(nAngle) * (h * 0.44)).toFixed(1)}px`;

    if (a.target) {
      this.distEl.textContent = `↑ ${Math.max(0, Math.round(a.target.s - a.playerS))} m`;
      this.distEl.classList.remove("hidden");
    } else this.distEl.classList.add("hidden");

    const pct = a.cargoTotal > 0 ? Math.max(0, Math.min(100, Math.round((a.cargoIntact / a.cargoTotal) * 100))) : 100;
    this.cargoFillEl.style.width = `${pct}%`;
    this.cargoFillEl.classList.toggle("wobble", a.wobbling);
    this.cargoFillEl.classList.toggle("low", pct <= 50 && a.cargoTotal > 0);
  }

  dispose(): void {
    this.canvas.remove();
  }
}
