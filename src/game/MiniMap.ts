import type { OutpostPlacement, ValleyLayout } from "../map/ValleyTypes.ts";

export const MINIMAP_SIZE_PX = 148;
export const WORLD_HALF_EXTENT = 160;

/** Clamped projection from Pinefall Valley world (x, z) in [-160..160] into [0..size]. */
export function worldToMiniMap(x: number, z: number, size = MINIMAP_SIZE_PX): { px: number; py: number } {
  const nx = Math.max(0, Math.min(1, (x + WORLD_HALF_EXTENT) / (WORLD_HALF_EXTENT * 2)));
  const nz = Math.max(0, Math.min(1, (z + WORLD_HALF_EXTENT) / (WORLD_HALF_EXTENT * 2)));
  return { px: nx * size, py: nz * size };
}

export class MiniMap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly backdrop: HTMLCanvasElement;
  private readonly size = MINIMAP_SIZE_PX;
  private readonly dpr: number;
  private pulseTime = 0;

  constructor(container: HTMLElement, layout: ValleyLayout) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas = document.createElement("canvas");
    this.canvas.className = "minimap-canvas";
    this.canvas.width = Math.round(this.size * this.dpr);
    this.canvas.height = Math.round(this.size * this.dpr);
    this.canvas.style.width = `${this.size}px`;
    this.canvas.style.height = `${this.size}px`;
    this.canvas.setAttribute("aria-label", "Pinefall Valley Minimap");
    this.ctx = this.canvas.getContext("2d")!;

    this.backdrop = document.createElement("canvas");
    this.backdrop.width = Math.round(this.size * this.dpr);
    this.backdrop.height = Math.round(this.size * this.dpr);
    this.bakeBackdrop(layout);

    container.innerHTML = "";
    container.appendChild(this.canvas);
  }

  private bakeBackdrop(layout: ValleyLayout): void {
    const c = this.backdrop.getContext("2d")!;
    const sz = this.size;
    c.save();
    c.scale(this.dpr, this.dpr);

    // Warm sunlit alpine terrain tone matching RouteMapSvg.
    const bg = c.createRadialGradient(sz * 0.5, sz * 0.45, 10, sz * 0.5, sz * 0.5, sz * 0.72);
    bg.addColorStop(0, "#e9efda");
    bg.addColorStop(0.7, "#dae5c4");
    bg.addColorStop(1, "#c4d4ad");
    c.fillStyle = bg;
    c.fillRect(0, 0, sz, sz);

    // Subtle elevation ridge rings near summit & pine ridge for GTA-style map texture.
    c.strokeStyle = "rgba(84, 108, 72, 0.16)";
    c.lineWidth = 1;
    for (const [rx, rz, rr] of [[84, -94, 24], [84, -94, 38], [-92, -48, 22], [-32, -44, 14]] as const) {
      const p = worldToMiniMap(rx, rz, sz);
      c.beginPath();
      c.arc(p.px, p.py, rr, 0, Math.PI * 2);
      c.stroke();
    }

    // Turquoise river & waterfall plunge pool.
    c.strokeStyle = "rgba(74, 174, 200, 0.78)";
    c.lineWidth = 6.5;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    layout.river.lowerPoints.forEach((pt, i) => {
      const p = worldToMiniMap(pt.x, pt.z, sz);
      if (i === 0) c.moveTo(p.px, p.py);
      else c.lineTo(p.px, p.py);
    });
    c.stroke();
    const wp = worldToMiniMap(layout.river.waterfallPoint.x, layout.river.waterfallPoint.z, sz);
    c.fillStyle = "rgba(116, 204, 224, 0.85)";
    c.beginPath();
    c.arc(wp.px, wp.py, 5.2, 0, Math.PI * 2);
    c.fill();

    // Roads: Safe (sage-green) & Risky (ochre dashed).
    c.lineCap = "round";
    c.lineJoin = "round";
    for (const rt of layout.routes) {
      c.strokeStyle = rt.tier === "risky" ? "rgba(201, 106, 36, 0.88)" : "rgba(61, 111, 68, 0.88)";
      c.lineWidth = rt.tier === "risky" ? 2.1 : 2.3;
      c.setLineDash(rt.tier === "risky" ? [3.2, 2.6] : []);
      c.beginPath();
      rt.samples.forEach((s, i) => {
        const p = worldToMiniMap(s.x, s.z, sz);
        if (i === 0) c.moveTo(p.px, p.py);
        else c.lineTo(p.px, p.py);
      });
      c.stroke();
    }
    c.setLineDash([]);

    // 4 Outpost markers.
    for (const op of layout.outposts) {
      const p = worldToMiniMap(op.x, op.z, sz);
      const isBase = op.id === "basecamp";
      c.fillStyle = isBase ? "#3d6f44" : "#fffdf7";
      c.strokeStyle = isBase ? "#fffdf7" : "#4a3f34";
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(p.px, p.py, isBase ? 4.2 : 3.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      c.fillStyle = "rgba(44, 38, 32, 0.82)";
      c.font = "800 7.5px system-ui, sans-serif";
      c.textAlign = "center";
      const label = op.id === "basecamp" ? "BC" : op.id === "river_station" ? "RS" : op.id === "pine_ridge" ? "PR" : "SC";
      c.fillText(label, p.px, p.py + (op.z > 90 ? -6.5 : 10.5));
    }
    c.restore();
  }

  update(dt: number, playerX: number, playerZ: number, fwdX: number, fwdZ: number, target: OutpostPlacement | null): void {
    this.pulseTime += dt;
    const c = this.ctx;
    const sz = this.size;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.drawImage(this.backdrop, 0, 0);
    c.scale(this.dpr, this.dpr);

    // Pulsing golden ring on active destination (or Basecamp on return).
    if (target) {
      const tp = worldToMiniMap(target.x, target.z, sz);
      const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 5.2);
      c.strokeStyle = `rgba(244, 182, 63, ${0.55 + 0.4 * (1 - pulse)})`;
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(tp.px, tp.py, 5.5 + pulse * 5.8, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = "#f4b63f";
      c.beginPath();
      c.arc(tp.px, tp.py, 3.0, 0, Math.PI * 2);
      c.fill();
    }

    // Player directional pointer arrow matching world heading (+X right, +Z down).
    const pp = worldToMiniMap(playerX, playerZ, sz);
    const angle = Math.atan2(fwdZ, fwdX);
    c.translate(pp.px, pp.py);
    c.rotate(angle);
    c.fillStyle = "#1f2b1e";
    c.strokeStyle = "#fffdf7";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(7.0, 0);
    c.lineTo(-4.8, 4.4);
    c.lineTo(-2.6, 0);
    c.lineTo(-4.8, -4.4);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }

  dispose(): void {
    this.canvas.remove();
  }
}
