import type { VehicleId } from "../core/EventBus.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "./VehicleConfigs.ts";

export interface DriveHudCallbacks {
  onOpenViewer(): void;
  onSwapVehicle(id: VehicleId): void;
  onHorn(): void;
  onRecover(): void;
}

export interface DrivePerfStats {
  fps: number;
  drawCalls: number;
  triangles: number;
}

export class DriveHud {
  readonly touchContainer: HTMLDivElement;
  private readonly pillButtons = new Map<VehicleId, HTMLButtonElement>();
  private readonly powerFill: HTMLDivElement;
  private readonly gripFill: HTMLDivElement;
  private readonly cargoFill: HTMLDivElement;
  private readonly catEl: HTMLSpanElement;
  private readonly speedEl: HTMLSpanElement;
  private readonly routeEl: HTMLSpanElement;
  private readonly hornBtn: HTMLButtonElement;
  private readonly fpsEl: HTMLSpanElement;
  private readonly callsEl: HTMLSpanElement;
  private readonly trisEl: HTMLSpanElement;
  private readonly loadingEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private hornTimeout = 0;
  private toastTimeout = 0;

  constructor(root: HTMLElement, cb: DriveHudCallbacks) {
    root.innerHTML = `
      <div class="hud-panel hud-top-left drive-top-left">
        <div class="hud-brand">
          <h1>Pinefall Valley</h1>
          <span id="drive-veh-cat">Compact</span>
        </div>
        <button class="btn" id="btn-open-viewer">Map Viewer</button>
        <div class="vehicle-pills" id="vehicle-pills"></div>
        <div class="veh-stats">
          <span class="k">Power</span><div class="stat-bar"><div class="stat-fill power" id="stat-power"></div></div>
          <span class="k">Grip</span><div class="stat-bar"><div class="stat-fill" id="stat-grip"></div></div>
          <span class="k">Cargo</span><div class="stat-bar"><div class="stat-fill cargo" id="stat-cargo"></div></div>
        </div>
        <div class="hud-hint drive-hint-desktop">WASD / Arrows: Drive · Space: Brake · H: Horn · R: Recover · 1–3: Swap</div>
      </div>

      <div class="hud-panel hud-top-right">
        <div class="perf-stat"><span class="label">FPS</span><span class="val" id="d-fps">--</span></div>
        <div class="perf-stat"><span class="label">Draw Calls</span><span class="val" id="d-calls">--</span></div>
        <div class="perf-stat"><span class="label">Tris</span><span class="val" id="d-tris">--</span></div>
      </div>

      <div class="hud-panel drive-bottom-center">
        <div class="speed-gauge">
          <span class="speed-num" id="d-speed">0</span>
          <span class="speed-unit">km/h</span>
        </div>
        <div class="drive-divider"></div>
        <div class="drive-route-box">
          <span class="drive-route-label">Location</span>
          <span class="drive-route-name" id="d-route">Basecamp</span>
        </div>
        <div class="drive-divider"></div>
        <div class="drive-actions">
          <button class="btn btn-horn" id="btn-horn">Horn (H)</button>
          <button class="btn" id="btn-recover">Recover (R)</button>
        </div>
      </div>

      <div class="drive-toast hidden" id="drive-toast"></div>
      <div class="touch-layer" id="touch-layer"></div>
      <div class="loading-banner" id="d-loading">Initializing physics...</div>
    `;

    this.catEl = root.querySelector("#drive-veh-cat")!;
    this.powerFill = root.querySelector("#stat-power")!;
    this.gripFill = root.querySelector("#stat-grip")!;
    this.cargoFill = root.querySelector("#stat-cargo")!;
    this.speedEl = root.querySelector("#d-speed")!;
    this.routeEl = root.querySelector("#d-route")!;
    this.hornBtn = root.querySelector("#btn-horn")!;
    this.fpsEl = root.querySelector("#d-fps")!;
    this.callsEl = root.querySelector("#d-calls")!;
    this.trisEl = root.querySelector("#d-tris")!;
    this.loadingEl = root.querySelector("#d-loading")!;
    this.toastEl = root.querySelector("#drive-toast")!;
    this.touchContainer = root.querySelector("#touch-layer")!;

    const pillHost = root.querySelector("#vehicle-pills")!;
    for (const id of VEHICLE_ORDER) {
      const cfg = VEHICLE_CONFIGS[id];
      const btn = document.createElement("button");
      btn.className = "btn veh-pill";
      btn.innerHTML = `<kbd>${cfg.hotkey}</kbd><span>${cfg.shortLabel}</span>`;
      btn.addEventListener("click", () => cb.onSwapVehicle(id));
      pillHost.appendChild(btn);
      this.pillButtons.set(id, btn);
    }

    root.querySelector("#btn-open-viewer")!.addEventListener("click", () => cb.onOpenViewer());
    this.hornBtn.addEventListener("click", () => cb.onHorn());
    root.querySelector("#btn-recover")!.addEventListener("click", () => cb.onRecover());
    this.setActiveVehicle("trail_pickup");
  }

  setActiveVehicle(id: VehicleId): void {
    const cfg = VEHICLE_CONFIGS[id];
    for (const [k, btn] of this.pillButtons) {
      btn.classList.toggle("active", k === id);
    }
    this.catEl.textContent = cfg.category;
    this.powerFill.style.width = `${cfg.stats.power * 10}%`;
    this.gripFill.style.width = `${cfg.stats.grip * 10}%`;
    this.cargoFill.style.width = `${cfg.stats.cargo * 10}%`;
  }

  pulseHorn(): void {
    window.clearTimeout(this.hornTimeout);
    this.hornBtn.classList.add("pulse");
    this.hornTimeout = window.setTimeout(() => this.hornBtn.classList.remove("pulse"), 260);
  }

  showToast(message: string, durationMs = 2000): void {
    window.clearTimeout(this.toastTimeout);
    this.toastEl.textContent = message;
    this.toastEl.classList.remove("hidden");
    this.toastTimeout = window.setTimeout(() => this.toastEl.classList.add("hidden"), durationMs);
  }

  setLoading(msg: string | null): void {
    if (!msg) {
      this.loadingEl.classList.add("hidden");
    } else {
      this.loadingEl.textContent = msg;
      this.loadingEl.classList.remove("hidden");
    }
  }

  updateTelemetry(speedKmh: number, locationLabel: string, inMud: boolean): void {
    this.speedEl.textContent = String(speedKmh);
    this.routeEl.textContent = inMud ? `${locationLabel} · Mud` : locationLabel;
  }

  updatePerf(stats: DrivePerfStats): void {
    this.fpsEl.textContent = String(Math.round(stats.fps));
    this.fpsEl.className = "val " + (stats.fps >= 50 ? "good" : "warn");
    this.callsEl.textContent = String(stats.drawCalls);
    this.callsEl.className = "val " + (stats.drawCalls < 60 ? "good" : "warn");
    this.trisEl.textContent =
      stats.triangles >= 1000 ? `${(stats.triangles / 1000).toFixed(1)}k` : String(stats.triangles);
  }

  dispose(): void {
    window.clearTimeout(this.hornTimeout);
    window.clearTimeout(this.toastTimeout);
  }
}
