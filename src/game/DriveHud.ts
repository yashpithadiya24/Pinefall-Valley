import type { VehicleId } from "../core/EventBus.ts";
import { DELIVERY_CONTRACTS } from "./Contracts.ts";
import type { DeliverySnapshot } from "./DeliveryLoop.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "./VehicleConfigs.ts";

export interface DriveHudCallbacks {
  onOpenViewer(): void;
  onOpenBasecamp(): void;
  onTogglePerfLite(lite: boolean): void;
  onSwapVehicle(id: VehicleId): void;
  onHorn(): void;
  onRecover(): void;
}

export interface DrivePerfStats {
  fps: number;
  drawCalls: number;
  triangles: number;
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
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
  private readonly perfBtn: HTMLButtonElement;
  private readonly basecampBtn: HTMLButtonElement;
  private readonly progPanel: HTMLDivElement;
  private readonly progTitleEl: HTMLSpanElement;
  private readonly progTimerEl: HTMLSpanElement;
  private readonly progFillEl: HTMLDivElement;
  private readonly truckMarkerEl: HTMLDivElement;
  private readonly cargoBoxEl: HTMLDivElement;
  private readonly coinsEl: HTMLSpanElement;
  private readonly timberEl: HTMLSpanElement;
  private readonly fpsEl: HTMLSpanElement;
  private readonly callsEl: HTMLSpanElement;
  private readonly trisEl: HTMLSpanElement;
  private readonly loadingEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private liteMode = false;
  private hornTimeout = 0;
  private toastTimeout = 0;
  private wobbleTimeout = 0;

  constructor(root: HTMLElement, cb: DriveHudCallbacks) {
    root.innerHTML = `
      <div class="hud-panel hud-top-left drive-top-left">
        <div class="hud-brand">
          <h1>Pinefall Valley</h1>
          <span id="drive-veh-cat">Compact</span>
        </div>
        <div class="hud-top-row">
          <button class="btn" id="btn-open-viewer">Map Viewer</button>
          <button class="btn" id="btn-perf-lite">Perf: High</button>
        </div>
        <button class="btn hidden" id="btn-open-basecamp">Basecamp</button>
        <div class="vehicle-pills" id="vehicle-pills"></div>
        <div class="veh-stats">
          <span class="k">Power</span><div class="stat-bar"><div class="stat-fill power" id="stat-power"></div></div>
          <span class="k">Grip</span><div class="stat-bar"><div class="stat-fill" id="stat-grip"></div></div>
          <span class="k">Cargo</span><div class="stat-bar"><div class="stat-fill cargo" id="stat-cargo"></div></div>
        </div>
        <div class="hud-hint drive-hint-desktop">WASD / Arrows: Drive · Space: Brake · H: Horn · R: Recover · 1–3: Swap</div>
      </div>

      <div class="hud-panel delivery-top-center hidden" id="delivery-bar">
        <div class="progress-col">
          <div class="progress-head">
            <strong id="prog-title">OUTBOUND ROUTE</strong>
            <span id="prog-timer">00:00</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" id="prog-fill" style="width:0%"></div>
            <div class="truck-marker" id="truck-marker" style="left:0%"></div>
          </div>
        </div>
        <div class="cargo-hud-box" id="cargo-box" title="Cargo Integrity"></div>
        <div class="wallet-mini">
          <span class="gold" id="w-coins">0 c</span>
          <span class="pine" id="w-timber">0 t</span>
        </div>
      </div>

      <div class="hud-panel hud-top-right">
        <div class="perf-stat"><span class="label">FPS</span><span class="val" id="d-fps">--</span></div>
        <div class="perf-stat"><span class="label">Draw</span><span class="val" id="d-calls">--</span></div>
        <div class="perf-stat"><span class="label">Tris</span><span class="val" id="d-tris">--</span></div>
      </div>

      <div class="hud-panel drive-bottom-center">
        <div class="speed-gauge"><span class="speed-num" id="d-speed">0</span><span class="speed-unit">km/h</span></div>
        <div class="drive-divider"></div>
        <div class="drive-route-box"><span class="drive-route-label">Location</span><span class="drive-route-name" id="d-route">Basecamp</span></div>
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
    this.perfBtn = root.querySelector("#btn-perf-lite")!;
    this.basecampBtn = root.querySelector("#btn-open-basecamp")!;
    this.progPanel = root.querySelector("#delivery-bar")!;
    this.progTitleEl = root.querySelector("#prog-title")!;
    this.progTimerEl = root.querySelector("#prog-timer")!;
    this.progFillEl = root.querySelector("#prog-fill")!;
    this.truckMarkerEl = root.querySelector("#truck-marker")!;
    this.cargoBoxEl = root.querySelector("#cargo-box")!;
    this.coinsEl = root.querySelector("#w-coins")!;
    this.timberEl = root.querySelector("#w-timber")!;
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
    this.basecampBtn.addEventListener("click", () => cb.onOpenBasecamp());
    this.perfBtn.addEventListener("click", () => {
      this.liteMode = !this.liteMode;
      this.perfBtn.classList.toggle("active", this.liteMode);
      this.perfBtn.textContent = this.liteMode ? "Perf: Lite" : "Perf: High";
      cb.onTogglePerfLite(this.liteMode);
    });
    this.hornBtn.addEventListener("click", () => cb.onHorn());
    root.querySelector("#btn-recover")!.addEventListener("click", () => cb.onRecover());
    this.setActiveVehicle("trail_pickup");
  }

  setActiveVehicle(id: VehicleId): void {
    const cfg = VEHICLE_CONFIGS[id];
    for (const [k, btn] of this.pillButtons) btn.classList.toggle("active", k === id);
    this.catEl.textContent = cfg.category;
    this.powerFill.style.width = `${cfg.stats.power * 10}%`;
    this.gripFill.style.width = `${cfg.stats.grip * 10}%`;
    this.cargoFill.style.width = `${cfg.stats.cargo * 10}%`;
  }

  updateDelivery(snap: DeliverySnapshot, atBasecamp: boolean): void {
    const active = snap.phase === "OUTBOUND" || snap.phase === "RETURN";
    this.progPanel.classList.toggle("hidden", !active);
    this.basecampBtn.classList.toggle("hidden", !(atBasecamp && active));
    if (!active) return;

    const isReturn = snap.phase === "RETURN";
    const dest = DELIVERY_CONTRACTS[snap.contractId].label;
    this.progTitleEl.textContent = isReturn ? "RETURN TRIP · Basecamp" : `OUTBOUND ROUTE · ${dest}`;
    this.progTimerEl.textContent = formatTimer(snap.elapsedSec);
    this.progFillEl.style.width = `${snap.progressPct}%`;
    this.progFillEl.classList.toggle("return", isReturn);
    this.truckMarkerEl.style.left = `${snap.progressPct}%`;
    this.coinsEl.textContent = `${snap.wallet.coins} c`;
    this.timberEl.textContent = `${snap.wallet.timber} t`;

    const pips: string[] = [];
    for (let i = 0; i < snap.cargoTotal; i++) {
      pips.push(`<span class="crate-pip${i >= snap.cargoIntact ? " lost" : ""}"></span>`);
    }
    this.cargoBoxEl.innerHTML = pips.length > 0 ? pips.join("") : `<span class="hud-hint">Empty</span>`;
  }

  pulseWobble(): void {
    window.clearTimeout(this.wobbleTimeout);
    this.cargoBoxEl.classList.add("wobble");
    this.wobbleTimeout = window.setTimeout(() => this.cargoBoxEl.classList.remove("wobble"), 240);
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
    this.loadingEl.classList.toggle("hidden", !msg);
    if (msg) this.loadingEl.textContent = msg;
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
    window.clearTimeout(this.wobbleTimeout);
  }
}
