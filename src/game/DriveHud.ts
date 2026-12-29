import { DELIVERY_CONTRACTS } from "./Contracts.ts";
import type { DeliverySnapshot } from "./DeliveryLoop.ts";
import { DRIVE_HUD_HTML, ICON_VOL_OFF, ICON_VOL_ON } from "./DriveHudTemplate.ts";
import { closeModalEl, openModalEl } from "./ModalAnim.ts";
import { uiAudio } from "./UiAudio.ts";

export interface DriveHudCallbacks {
  onOpenViewer(): void;
  onOpenContracts(): void;
  onOpenGarage(): void;
  onReturnBasecamp(): void;
  onTogglePerfLite(lite: boolean): void;
  onToggleMute(): void;
  onTogglePause(): void;
  onResetSave(): void;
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
  readonly miniMapSlot: HTMLDivElement;
  private readonly basecampPills: HTMLDivElement;
  private readonly speedEl: HTMLSpanElement;
  private readonly routeEl: HTMLSpanElement;
  private readonly hornBtn: HTMLButtonElement;
  private readonly perfBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly pauseOverlay: HTMLDivElement;
  private readonly fpsBadge: HTMLDivElement;
  private readonly progPanel: HTMLDivElement;
  private readonly progTitleEl: HTMLSpanElement;
  private readonly progTimerEl: HTMLSpanElement;
  private readonly progFillEl: HTMLDivElement;
  private readonly truckMarkerEl: HTMLDivElement;
  private readonly cargoBoxEl: HTMLDivElement;
  private readonly compassPillEl: HTMLDivElement;
  private readonly compassArrowEl: HTMLSpanElement;
  private readonly compassTextEl: HTMLSpanElement;
  private readonly coinsEl: HTMLSpanElement;
  private readonly timberEl: HTMLSpanElement;
  private readonly fpsEl: HTMLSpanElement;
  private readonly callsEl: HTMLSpanElement;
  private readonly trisEl: HTMLSpanElement;
  private readonly loadingEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly trailToastEl: HTMLDivElement;
  private readonly wildlifeEl: HTMLDivElement;
  private readonly mistEl: HTMLDivElement;
  private liteMode = false;
  private hornTimeout = 0;
  private toastTimeout = 0;
  private trailToastTimeout = 0;
  private wobbleTimeout = 0;

  constructor(root: HTMLElement, cb: DriveHudCallbacks) {
    root.innerHTML = DRIVE_HUD_HTML;
    this.touchContainer = root.querySelector("#touch-layer")!;
    this.miniMapSlot = root.querySelector("#minimap-slot")!;
    this.basecampPills = root.querySelector("#basecamp-pills")!;
    this.speedEl = root.querySelector("#d-speed")!;
    this.routeEl = root.querySelector("#d-route")!;
    this.hornBtn = root.querySelector("#btn-horn")!;
    this.perfBtn = root.querySelector("#btn-perf-lite")!;
    this.muteBtn = root.querySelector("#btn-mute")!;
    this.pauseOverlay = root.querySelector("#pause-overlay")!;
    this.fpsBadge = root.querySelector("#fps-badge")!;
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

    root.querySelector("#btn-open-contracts")!.addEventListener("click", () => { uiAudio.playClick(); cb.onOpenContracts(); });
    root.querySelector("#btn-open-garage")!.addEventListener("click", () => { uiAudio.playClick(); cb.onOpenGarage(); });
    root.querySelector("#btn-return-basecamp")!.addEventListener("click", () => { uiAudio.playClick(); cb.onReturnBasecamp(); });
    this.muteBtn.addEventListener("click", () => { cb.onToggleMute(); uiAudio.playClick(); });
    this.perfBtn.addEventListener("click", () => {
      uiAudio.playClick();
      this.liteMode = !this.liteMode;
      this.perfBtn.classList.toggle("active", this.liteMode);
      this.perfBtn.title = this.liteMode ? "Graphics: Lite" : "Graphics: High";
      cb.onTogglePerfLite(this.liteMode);
    });
    this.hornBtn.addEventListener("click", () => cb.onHorn());
    root.querySelector("#btn-recover")!.addEventListener("click", () => { uiAudio.playClick(); cb.onRecover(); });
    root.querySelector("#btn-pause")!.addEventListener("click", () => cb.onTogglePause());
    root.querySelector("#btn-close-pause")!.addEventListener("click", () => cb.onTogglePause());
    root.querySelector("#btn-resume")!.addEventListener("click", () => cb.onTogglePause());
    root.querySelector("#btn-pause-contracts")!.addEventListener("click", () => { cb.onTogglePause(); cb.onOpenContracts(); });
    root.querySelector("#btn-pause-garage")!.addEventListener("click", () => { cb.onTogglePause(); cb.onOpenGarage(); });
    root.querySelector("#btn-pause-viewer")!.addEventListener("click", () => { uiAudio.playClick(); cb.onOpenViewer(); });
    root.querySelector("#btn-reset-save")!.addEventListener("click", () => { uiAudio.playClick(); cb.onResetSave(); });
    root.querySelector<HTMLInputElement>("#chk-show-fps")!.addEventListener("change", (e) => {
      uiAudio.playClick();
      this.fpsBadge.classList.toggle("hidden", !(e.target as HTMLInputElement).checked);
    });
  }

  setMuted(muted: boolean): void {
    this.muteBtn.classList.toggle("active", muted);
    this.muteBtn.innerHTML = muted ? ICON_VOL_OFF : ICON_VOL_ON;
    this.muteBtn.title = muted ? "Unmute (M)" : "Mute (M)";
  }

  setPaused(paused: boolean): void {
    if (paused) {
      uiAudio.playPanelOpen();
      openModalEl(this.pauseOverlay);
    } else {
      uiAudio.playPanelClose();
      closeModalEl(this.pauseOverlay);
    }
  }

  setBasecampPillsVisible(visible: boolean): void {
    this.basecampPills.classList.toggle("hidden", !visible);
  }

  setCompass(angleRad: number | null, label: string, distM: number): void {
    this.compassPillEl.classList.toggle("hidden", angleRad === null);
    if (angleRad === null) return;
    const deg = (angleRad * 180) / Math.PI;
    this.compassArrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    this.compassTextEl.textContent = `${label.toUpperCase()} · ${Math.max(0, Math.round(distM))} m`;
  }

  updateDelivery(snap: DeliverySnapshot, atBasecamp: boolean): void {
    const active = snap.phase === "OUTBOUND" || snap.phase === "RETURN";
    this.progPanel.classList.toggle("hidden", !active);
    this.setBasecampPillsVisible(!active || atBasecamp);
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
    for (let i = 0; i < snap.cargoTotal; i++) pips.push(`<span class="crate-pip${i >= snap.cargoIntact ? " lost" : ""}"></span>`);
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
    this.callsEl.textContent = String(stats.drawCalls);
    this.trisEl.textContent = stats.triangles >= 1000 ? `${(stats.triangles / 1000).toFixed(1)}k` : String(stats.triangles);
  }

  dispose(): void {
    window.clearTimeout(this.hornTimeout);
    window.clearTimeout(this.toastTimeout);
    window.clearTimeout(this.trailToastTimeout);
    window.clearTimeout(this.wobbleTimeout);
  }
}
