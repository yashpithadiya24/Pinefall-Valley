import type { VehicleId } from "../core/EventBus.ts";
import { DELIVERY_CONTRACTS } from "./Contracts.ts";
import type { DeliverySnapshot } from "./DeliveryLoop.ts";
import { DRIVE_HUD_HTML } from "./DriveHudTemplate.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "./VehicleConfigs.ts";

export interface DriveHudCallbacks {
  onOpenViewer(): void;
  onOpenBasecamp(): void;
  onTogglePerfLite(lite: boolean): void;
  onToggleMute(): void;
  onTogglePause(): void;
  onResetSave(): void;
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
  private readonly powerFill: HTMLDivElement; private readonly gripFill: HTMLDivElement; private readonly cargoFill: HTMLDivElement;
  private readonly catEl: HTMLSpanElement; private readonly speedEl: HTMLSpanElement; private readonly routeEl: HTMLSpanElement;
  private readonly hornBtn: HTMLButtonElement; private readonly perfBtn: HTMLButtonElement; private readonly muteBtn: HTMLButtonElement;
  private readonly pauseOverlay: HTMLDivElement; private readonly basecampBtn: HTMLButtonElement;
  private readonly progPanel: HTMLDivElement; private readonly progTitleEl: HTMLSpanElement; private readonly progTimerEl: HTMLSpanElement;
  private readonly progFillEl: HTMLDivElement; private readonly truckMarkerEl: HTMLDivElement; private readonly cargoBoxEl: HTMLDivElement;
  private readonly compassPillEl: HTMLDivElement; private readonly compassArrowEl: HTMLSpanElement; private readonly compassTextEl: HTMLSpanElement;
  private readonly coinsEl: HTMLSpanElement; private readonly timberEl: HTMLSpanElement;
  private readonly fpsEl: HTMLSpanElement; private readonly callsEl: HTMLSpanElement; private readonly trisEl: HTMLSpanElement;
  private readonly loadingEl: HTMLDivElement; private readonly toastEl: HTMLDivElement; private readonly trailToastEl: HTMLDivElement;
  private readonly wildlifeEl: HTMLDivElement; private readonly mistEl: HTMLDivElement;
  private liteMode = false; private hornTimeout = 0; private toastTimeout = 0; private trailToastTimeout = 0; private wobbleTimeout = 0;

  constructor(root: HTMLElement, cb: DriveHudCallbacks) {
    root.innerHTML = DRIVE_HUD_HTML;

    this.catEl = root.querySelector("#drive-veh-cat")!;
    this.powerFill = root.querySelector("#stat-power")!;
    this.gripFill = root.querySelector("#stat-grip")!;
    this.cargoFill = root.querySelector("#stat-cargo")!;
    this.speedEl = root.querySelector("#d-speed")!;
    this.routeEl = root.querySelector("#d-route")!;
    this.hornBtn = root.querySelector("#btn-horn")!;
    this.perfBtn = root.querySelector("#btn-perf-lite")!;
    this.muteBtn = root.querySelector("#btn-mute")!;
    this.pauseOverlay = root.querySelector("#pause-overlay")!;
    this.basecampBtn = root.querySelector("#btn-open-basecamp")!;
    this.progPanel = root.querySelector("#delivery-bar")!;
    this.progTitleEl = root.querySelector("#prog-title")!;
    this.progTimerEl = root.querySelector("#prog-timer")!;
    this.progFillEl = root.querySelector("#prog-fill")!;
    this.truckMarkerEl = root.querySelector("#truck-marker")!;
    this.cargoBoxEl = root.querySelector("#cargo-box")!;
    this.compassPillEl = root.querySelector("#compass-pill")!;
    this.compassArrowEl = root.querySelector("#compass-arrow")!;
    this.compassTextEl = root.querySelector("#compass-text")!;
    this.coinsEl = root.querySelector("#w-coins")!;
    this.timberEl = root.querySelector("#w-timber")!;
    this.fpsEl = root.querySelector("#d-fps")!;
    this.callsEl = root.querySelector("#d-calls")!;
    this.trisEl = root.querySelector("#d-tris")!;
    this.loadingEl = root.querySelector("#d-loading")!;
    this.toastEl = root.querySelector("#drive-toast")!;
    this.trailToastEl = root.querySelector("#trail-toast")!;
    this.wildlifeEl = root.querySelector("#wildlife-prompt")!;
    this.mistEl = root.querySelector("#mist-overlay")!;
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
    this.muteBtn.addEventListener("click", () => cb.onToggleMute());
    root.querySelector("#btn-pause")!.addEventListener("click", () => cb.onTogglePause());
    root.querySelector("#btn-resume")!.addEventListener("click", () => cb.onTogglePause());
    root.querySelector("#btn-pause-basecamp")!.addEventListener("click", () => { cb.onTogglePause(); cb.onOpenBasecamp(); });
    root.querySelector("#btn-reset-save")!.addEventListener("click", () => cb.onResetSave());
    root.querySelector("#btn-recover")!.addEventListener("click", () => cb.onRecover());
    this.setActiveVehicle("trail_pickup");
  }

  setMuted(muted: boolean): void {
    this.muteBtn.classList.toggle("active", muted);
    this.muteBtn.textContent = muted ? "Unmute (M)" : "Mute (M)";
  }

  setPaused(paused: boolean): void {
    this.pauseOverlay.classList.toggle("hidden", !paused);
  }

  setVehicleUnlocks(map: Record<VehicleId, boolean>): void {
    for (const [id, btn] of this.pillButtons) {
      btn.classList.toggle("locked", !map[id]);
    }
  }

  setCompass(angleRad: number | null, label: string, distM: number): void {
    this.compassPillEl.classList.toggle("hidden", angleRad === null);
    if (angleRad === null) return;
    const deg = (angleRad * 180) / Math.PI;
    this.compassArrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    this.compassTextEl.textContent = `${label.toUpperCase()} · ${Math.max(0, Math.round(distM))} m`;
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

  showTrailToast(message: string, durationMs = 3500): void {
    window.clearTimeout(this.trailToastTimeout);
    this.trailToastEl.textContent = message;
    this.trailToastEl.classList.remove("hidden");
    this.trailToastTimeout = window.setTimeout(() => this.trailToastEl.classList.add("hidden"), durationMs);
  }

  setWildlifePrompt(text: string | null): void {
    this.wildlifeEl.classList.toggle("hidden", !text);
    if (text) this.wildlifeEl.textContent = text;
  }

  setWaterfallMist(active: boolean): void {
    this.mistEl.classList.toggle("hidden", !active);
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
    window.clearTimeout(this.trailToastTimeout);
    window.clearTimeout(this.wobbleTimeout);
  }
}
