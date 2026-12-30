import type { ContractId, OutpostId } from "../core/EventBus.ts";
import type { OutpostPlacement, ValleyLayout } from "../map/ValleyTypes.ts";
import { DELIVERY_CONTRACTS } from "./Contracts.ts";

export const MINIMAP_SIZE_PX = 148;
export const MINIMAP_WIDTH_PX = 188;
export const MINIMAP_HEIGHT_PX = 126;
export const WORLD_HALF_EXTENT = 240;

export const OUTPOST_SHORT_LABELS: Record<OutpostId, string> = {
  basecamp: "BASECAMP",
  river_station: "RIVER STN",
  pine_ridge: "PINE RIDGE",
  summit_camp: "SUMMIT",
  firewatch_peak: "FIREWATCH",
  timber_mill: "TIMBER MILL",
};

/** Clamped projection from Pinefall Valley world (x, z) in [-240..240] into [0..size]. */
export function worldToMiniMap(x: number, z: number, size = MINIMAP_SIZE_PX): { px: number; py: number } {
  const nx = Math.max(0, Math.min(1, (x + WORLD_HALF_EXTENT) / (WORLD_HALF_EXTENT * 2)));
  const nz = Math.max(0, Math.min(1, (z + WORLD_HALF_EXTENT) / (WORLD_HALF_EXTENT * 2)));
  return { px: nx * size, py: nz * size };
}

/**
 * Heading-up GPS radar projection: truck forward (fwdX, fwdZ) maps to UP (-Y on canvas),
 * driver's right (-fwdZ, fwdX) maps to RIGHT (+X on canvas).
 */
export function projectHeadingUp(
  wx: number, wz: number, px: number, pz: number,
  fwdX: number, fwdZ: number, scale: number, cx: number, cy: number,
): { x: number; y: number } {
  const fl = Math.hypot(fwdX, fwdZ) || 1;
  const fx = fwdX / fl;
  const fz = fwdZ / fl;
  const dx = wx - px;
  const dz = wz - pz;
  const fwdComp = dx * fx + dz * fz;
  const rightComp = dx * -fz + dz * fx;
  return { x: cx + rightComp * scale, y: cy - fwdComp * scale };
}

export interface MiniMapUpdateArgs {
  dt: number;
  playerX: number;
  playerZ: number;
  fwdX: number;
  fwdZ: number;
  target: OutpostPlacement | null;
  activeContractId: ContractId | null;
  flareSpot?: { x: number; z: number } | null;
  cargoIntact: number;
  cargoTotal: number;
  wobbling: boolean;
}

export class MiniMap {
  private readonly layout: ValleyLayout;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly northEl: HTMLSpanElement;
  private readonly distEl: HTMLSpanElement;
  private readonly cargoFillEl: HTMLDivElement;
  private readonly w = MINIMAP_WIDTH_PX;
  private readonly h = MINIMAP_HEIGHT_PX;
  private readonly dpr: number;
  private pulseTime = 0;

  constructor(container: HTMLElement, layout: ValleyLayout) {
    this.layout = layout;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    container.innerHTML = `
      <div class="minimap-tilt-clip">
        <canvas class="minimap-canvas" aria-label="Pinefall Valley GPS Radar"></canvas>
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

  update(a: MiniMapUpdateArgs): void {
    this.pulseTime += a.dt;
    const c = this.ctx; const w = this.w; const h = this.h;
    const cx = w * 0.5; const cy = h * 0.62; const scale = 0.88;
    const activeRoutes = a.activeContractId ? new Set(DELIVERY_CONTRACTS[a.activeContractId].routeIds) : null;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height); c.scale(this.dpr, this.dpr);
    const bg = c.createRadialGradient(cx, cy, 10, cx, h * 0.48, w * 0.72);
    bg.addColorStop(0, "#e9efda"); bg.addColorStop(0.75, "#d8e3c1"); bg.addColorStop(1, "#bed0a5");
    c.fillStyle = bg; c.fillRect(0, 0, w, h);

    const proj = (wx: number, wz: number) => projectHeadingUp(wx, wz, a.playerX, a.playerZ, a.fwdX, a.fwdZ, scale, cx, cy);

    // Subtle elevation rings near Summit, Pine Ridge & Firewatch Peak.
    c.strokeStyle = "rgba(74, 98, 66, 0.16)";
    c.lineWidth = 1;
    for (const [rx, rz, rr] of [[118, -96, 26], [-126, -42, 24], [-16, -178, 30], [146, 38, 22]] as const) {
      const p = proj(rx, rz);
      c.beginPath();
      c.arc(p.x, p.y, rr * scale, 0, Math.PI * 2);
      c.stroke();
    }

    // Turquoise river & waterfall pool.
    c.strokeStyle = "rgba(64, 172, 198, 0.82)";
    c.lineWidth = 7;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    this.layout.river.lowerPoints.forEach((pt, i) => {
      const p = proj(pt.x, pt.z);
      if (i === 0) c.moveTo(p.x, p.y);
      else c.lineTo(p.x, p.y);
    });
    c.stroke();
    const wp = proj(this.layout.river.waterfallPoint.x, this.layout.river.waterfallPoint.z);
    c.fillStyle = "rgba(122, 210, 232, 0.9)";
    c.beginPath();
    c.arc(wp.x, wp.y, 4.8, 0, Math.PI * 2);
    c.fill();

    // Base road network (sage-green safe / ochre dashed risky).
    for (const rt of this.layout.routes) {
      const isGps = Boolean(activeRoutes && activeRoutes.has(rt.id));
      c.beginPath();
      rt.samples.forEach((s, i) => {
        const p = proj(s.x, s.z);
        if (i === 0) c.moveTo(p.x, p.y);
        else c.lineTo(p.x, p.y);
      });
      if (isGps) {
        c.setLineDash([]);
        c.strokeStyle = "rgba(124, 58, 237, 0.72)";
        c.lineWidth = 5.4;
        c.stroke();
        c.strokeStyle = "#ffe074";
        c.lineWidth = 2.6;
        c.stroke();
      } else {
        c.strokeStyle =
          rt.tier === "express" ? "rgba(44, 122, 204, 0.72)" :
          rt.tier === "shortcut" ? "rgba(182, 54, 102, 0.58)" :
          rt.tier === "risky" ? "rgba(201, 106, 36, 0.65)" : "rgba(61, 111, 68, 0.68)";
        c.lineWidth = rt.tier === "shortcut" ? 1.8 : rt.tier === "risky" ? 2.0 : 2.3;
        c.setLineDash(rt.tier === "shortcut" ? [2.2, 3.2] : rt.tier === "express" ? [4.5, 3.0] : rt.tier === "risky" ? [3.5, 3] : []);
        c.stroke();
      }
    }
    c.setLineDash([]);

    // Upright named markers for all 4 Outposts (clamped inside frame edges so every name is findable).
    const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 5.2);
    for (const op of this.layout.outposts) {
      const raw = proj(op.x, op.z);
      const isTarget = a.target?.id === op.id;
      const mx = Math.max(24, Math.min(w - 24, raw.x));
      const my = Math.max(14, Math.min(h - 16, raw.y));
      if (isTarget) {
        c.strokeStyle = `rgba(244, 182, 63, ${0.5 + 0.45 * (1 - pulse)})`;
        c.lineWidth = 2.2;
        c.beginPath();
        c.arc(mx, my, 5.2 + pulse * 5.2, 0, Math.PI * 2);
        c.stroke();
      }
      c.fillStyle = isTarget ? "#f4b63f" : op.id === "basecamp" ? "#3d6f44" : "#fffdf7";
      c.strokeStyle = isTarget ? "#7c3aed" : "#2c2620";
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(mx, my, isTarget ? 3.8 : 3.0, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      const label = OUTPOST_SHORT_LABELS[op.id];
      c.font = "800 8px system-ui, sans-serif";
      c.textAlign = "center";
      c.lineWidth = 3;
      c.strokeStyle = "rgba(255, 252, 242, 0.9)";
      c.strokeText(label, mx, my - 6.5);
      c.fillStyle = isTarget ? "#6b21a8" : "#2c2620";
      c.fillText(label, mx, my - 6.5);
    }

    // Center heading-up player arrow (always pointing straight UP).
    if (a.flareSpot) {
      const fp = proj(a.flareSpot.x, a.flareSpot.z);
      const fx = Math.max(12, Math.min(w - 12, fp.x)); const fy = Math.max(12, Math.min(h - 14, fp.y));
      c.fillStyle = "#ff7b1c"; c.strokeStyle = "#fffdf7"; c.lineWidth = 1.5;
      c.beginPath(); c.arc(fx, fy, 6.2, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = "#fffdf7"; c.font = "900 9px system-ui, sans-serif"; c.textAlign = "center"; c.fillText("?", fx, fy + 3);
    }
    c.translate(cx, cy);
    c.fillStyle = "#1f2b1e";
    c.strokeStyle = "#fffdf7";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(0, -7.2);
    c.lineTo(5.0, 5.2);
    c.lineTo(0, 2.5);
    c.lineTo(-5.0, 5.2);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();

    // Floating N compass pip orbiting frame rim toward world North (0, -1).
    const fl = Math.hypot(a.fwdX, a.fwdZ) || 1;
    const fx = a.fwdX / fl;
    const fz = a.fwdZ / fl;
    const nFwd = -fz;
    const nRight = -fx;
    const nAngle = Math.atan2(nRight, nFwd);
    this.northEl.style.left = `${(cx + Math.sin(nAngle) * (w * 0.45)).toFixed(1)}px`;
    this.northEl.style.top = `${(h * 0.5 - Math.cos(nAngle) * (h * 0.44)).toFixed(1)}px`;

    // Distance pill.
    if (a.target) {
      const distM = Math.round(Math.hypot(a.target.x - a.playerX, a.target.z - a.playerZ));
      this.distEl.textContent = `↑ ${distM} m`;
      this.distEl.classList.remove("hidden");
    } else {
      this.distEl.classList.add("hidden");
    }

    // Tucked Cargo Integrity bar.
    const pct = a.cargoTotal > 0 ? Math.max(0, Math.min(100, Math.round((a.cargoIntact / a.cargoTotal) * 100))) : 100;
    this.cargoFillEl.style.width = `${pct}%`;
    this.cargoFillEl.classList.toggle("wobble", a.wobbling);
    this.cargoFillEl.classList.toggle("low", pct <= 50 && a.cargoTotal > 0);
  }

  dispose(): void {
    this.canvas.remove();
  }
}
