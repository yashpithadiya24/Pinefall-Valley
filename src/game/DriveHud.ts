import type { CameraMode } from "./ChaseCamera.ts";
import type { ComboPopupEvent } from "./ComboSystem.ts";
import { DELIVERY_CONTRACTS } from "./Contracts.ts";
import type { DeliverySnapshot } from "./DeliveryLoop.ts";
import { DRIVE_HUD_HTML, ICON_VOL_OFF, ICON_VOL_ON } from "./DriveHudTemplate.ts";
import { closeModalEl, openModalEl } from "./ModalAnim.ts";
import { uiAudio } from "./UiAudio.ts";

export type SignKind = "warn" | "danger" | "info" | "ok";

export interface DriveHudCallbacks {
  onOpenViewer(): void;
  onOpenContracts(): void;
  onOpenGarage(): void;
  onOpenRebuild(): void;
  onReturnBasecamp(): void;
  onCycleCamera(): void;
  onTogglePerfLite(lite: boolean): void;
  onToggleMute(): void;
  onCycleEngineAudio?(): string;
  onTogglePause(): void;
  onResetSave(): void;
  onHorn(): void;
  onRecover(): void;
  onWinchHold(held: boolean): void;
}

export interface DrivePerfStats { fps: number; drawCalls: number; triangles: number; }
function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export class DriveHud {
  readonly touchContainer: HTMLDivElement; readonly miniMapSlot: HTMLDivElement;
  private readonly basecampPills: HTMLDivElement; private readonly speedEl: HTMLSpanElement; private readonly routeEl: HTMLSpanElement;
  private readonly hornBtn: HTMLButtonElement; private readonly winchBtn: HTMLButtonElement; private readonly boostFillEl: HTMLDivElement;
  private readonly comboMultEl: HTMLDivElement; private readonly comboLayerEl: HTMLDivElement;
  private readonly camBtn: HTMLButtonElement; private readonly perfBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement; private readonly pauseOverlay: HTMLDivElement; private readonly fpsBadge: HTMLDivElement;
  private readonly progPanel: HTMLDivElement; private readonly progTitleEl: HTMLSpanElement; private readonly progTimerEl: HTMLSpanElement;
  private readonly progFillEl: HTMLDivElement; private readonly truckMarkerEl: HTMLDivElement; private readonly cargoBoxEl: HTMLDivElement;
  private readonly compassPillEl: HTMLDivElement; private readonly compassArrowEl: HTMLSpanElement; private readonly compassTextEl: HTMLSpanElement;
  private readonly coinsEl: HTMLSpanElement; private readonly timberEl: HTMLSpanElement;
  private readonly fpsEl: HTMLSpanElement; private readonly callsEl: HTMLSpanElement; private readonly trisEl: HTMLSpanElement;
  private readonly loadingEl: HTMLDivElement; private readonly signEl: HTMLDivElement;
  private readonly signIconEl: HTMLSpanElement; private readonly signTextEl: HTMLSpanElement; private readonly mistEl: HTMLDivElement;
  private liteMode = false; private hornTimeout = 0; private signTimeout = 0; private wobbleTimeout = 0;
  private transientSign: { kind: SignKind; word: string } | null = null;
  private liveWildlife: string | null = null; private liveBay: string | null = null; private liveWobble = false; private liveSpray = false; private liveMud = false;
  private currentSignKey = "";

  constructor(root: HTMLElement, cb: DriveHudCallbacks) {
    root.innerHTML = DRIVE_HUD_HTML;
    this.touchContainer = root.querySelector("#touch-layer")!; this.miniMapSlot = root.querySelector("#minimap-slot")!;
    this.basecampPills = root.querySelector("#basecamp-pills")!; this.speedEl = root.querySelector("#d-speed")!; this.routeEl = root.querySelector("#d-route")!;
    this.hornBtn = root.querySelector("#btn-horn")!; this.winchBtn = root.querySelector("#btn-winch")!;
    this.boostFillEl = root.querySelector("#boost-fill")!; this.comboMultEl = root.querySelector("#combo-mult")!;
    this.comboLayerEl = root.querySelector("#combo-popup-layer")!; this.camBtn = root.querySelector("#btn-camera")!;
    this.perfBtn = root.querySelector("#btn-perf-lite")!; this.muteBtn = root.querySelector("#btn-mute")!;
    this.pauseOverlay = root.querySelector("#pause-overlay")!; this.fpsBadge = root.querySelector("#fps-badge")!;
    this.progPanel = root.querySelector("#delivery-bar")!; this.progTitleEl = root.querySelector("#prog-title")!;
    this.progTimerEl = root.querySelector("#prog-timer")!; this.progFillEl = root.querySelector("#prog-fill")!;
    this.truckMarkerEl = root.querySelector("#truck-marker")!; this.cargoBoxEl = root.querySelector("#cargo-box")!;
    this.compassPillEl = root.querySelector("#compass-pill")!; this.compassArrowEl = root.querySelector("#compass-arrow")!;
    this.compassTextEl = root.querySelector("#compass-text")!; this.coinsEl = root.querySelector("#w-coins")!; this.timberEl = root.querySelector("#w-timber")!;
    this.fpsEl = root.querySelector("#d-fps")!; this.callsEl = root.querySelector("#d-calls")!; this.trisEl = root.querySelector("#d-tris")!;
    this.loadingEl = root.querySelector("#d-loading")!; this.signEl = root.querySelector("#sign-banner")!;
    this.signIconEl = root.querySelector("#sign-icon")!; this.signTextEl = root.querySelector("#sign-text")!; this.mistEl = root.querySelector("#mist-overlay")!;

    root.querySelector("#btn-open-contracts")!.addEventListener("click", () => { uiAudio.playClick(); cb.onOpenContracts(); });
    root.querySelector("#btn-open-garage")!.addEventListener("click", () => { uiAudio.playClick(); cb.onOpenGarage(); });
    root.querySelector("#btn-open-rebuild")!.addEventListener("click", () => { uiAudio.playClick(); cb.onOpenRebuild(); });
    root.querySelector("#btn-return-basecamp")!.addEventListener("click", () => { uiAudio.playClick(); cb.onReturnBasecamp(); });
    this.camBtn.addEventListener("click", () => { uiAudio.playClick(); cb.onCycleCamera(); });
    this.muteBtn.addEventListener("click", () => { cb.onToggleMute(); uiAudio.playClick(); });
    this.perfBtn.addEventListener("click", () => {
      uiAudio.playClick();
      this.liteMode = !this.liteMode;
      this.perfBtn.classList.toggle("active", this.liteMode);
      this.perfBtn.title = this.liteMode ? "Graphics: Lite" : "Graphics: High";
      cb.onTogglePerfLite(this.liteMode);
    });
    this.hornBtn.addEventListener("click", () => cb.onHorn());
    const winchDown = () => cb.onWinchHold(true); const winchUp = () => cb.onWinchHold(false);
    this.winchBtn.addEventListener("pointerdown", winchDown); this.winchBtn.addEventListener("pointerup", winchUp);
    this.winchBtn.addEventListener("pointercancel", winchUp); this.winchBtn.addEventListener("pointerleave", winchUp);
    root.querySelector("#btn-recover")!.addEventListener("click", () => { uiAudio.playClick(); cb.onRecover(); });
    root.querySelector("#btn-pause")!.addEventListener("click", () => cb.onTogglePause());
    root.querySelector("#btn-close-pause")!.addEventListener("click", () => cb.onTogglePause());
    root.querySelector("#btn-resume")!.addEventListener("click", () => cb.onTogglePause());
    root.querySelector("#btn-pause-contracts")!.addEventListener("click", () => { cb.onTogglePause(); cb.onOpenContracts(); });
    root.querySelector("#btn-pause-garage")!.addEventListener("click", () => { cb.onTogglePause(); cb.onOpenGarage(); });
    root.querySelector("#btn-pause-viewer")!.addEventListener("click", () => { uiAudio.playClick(); cb.onOpenViewer(); });
    root.querySelector("#btn-reset-save")!.addEventListener("click", () => { uiAudio.playClick(); cb.onResetSave(); });
    const engBtn = root.querySelector<HTMLButtonElement>("#btn-engine-audio");
    engBtn?.addEventListener("click", () => { uiAudio.playClick(); const n = cb.onCycleEngineAudio?.() ?? "soft"; engBtn.querySelector("strong")!.textContent = `Engine: ${n[0].toUpperCase()}${n.slice(1)}`; });
    root.querySelector<HTMLInputElement>("#chk-show-fps")!.addEventListener("change", (e) => {
      uiAudio.playClick();
      this.fpsBadge.classList.toggle("hidden", !(e.target as HTMLInputElement).checked);
    });
  }

  setCameraModeLabel(mode: CameraMode): void {
    const label = mode === "CHASE" ? "Chase" : mode === "HOOD" ? "Hood" : "Interior";
    this.camBtn.title = `Camera: ${label} (C)`;
    this.camBtn.classList.toggle("active", mode !== "CHASE");
  }

  setMuted(muted: boolean): void {
    this.muteBtn.classList.toggle("active", muted);
    this.muteBtn.innerHTML = muted ? ICON_VOL_OFF : ICON_VOL_ON;
    this.muteBtn.title = muted ? "Unmute (M)" : "Mute (M)";
  }

  setPaused(paused: boolean): void {
    if (paused) { uiAudio.playPanelOpen(); openModalEl(this.pauseOverlay); }
    else { uiAudio.playPanelClose(); closeModalEl(this.pauseOverlay); }
  }

  setBasecampPillsVisible(visible: boolean): void {
    this.basecampPills.classList.toggle("hidden", !visible);
  }

  setCompass(angleRad: number | null, label: string, distM: number): void {
    this.compassPillEl.classList.toggle("hidden", angleRad === null);
    if (angleRad === null) return;
    this.compassArrowEl.style.transform = `rotate(${((angleRad * 180) / Math.PI).toFixed(1)}deg)`;
    this.compassTextEl.textContent = `${label.toUpperCase()} · ${Math.max(0, Math.round(distM))} m`;
  }

  updateDelivery(snap: DeliverySnapshot, atBasecamp: boolean): void {
    const active = snap.phase === "OUTBOUND" || snap.phase === "RETURN";
    this.progPanel.classList.toggle("hidden", !active);
    this.setBasecampPillsVisible(!active || atBasecamp);
    if (!active) return;

    const isReturn = snap.phase === "RETURN";
    const rush = snap.rushTimeLeftSec;
    this.progTitleEl.textContent = isReturn ? "RETURN TRIP" : `OUTBOUND · ${DELIVERY_CONTRACTS[snap.contractId].label.toUpperCase()}`;
    this.progTimerEl.textContent = rush !== null ? `⏱ ${formatTimer(rush)}` : formatTimer(snap.elapsedSec);
    this.progTimerEl.classList.toggle("rush-low", rush !== null && rush < 25);
    this.progFillEl.style.width = `${snap.progressPct}%`;
    this.progFillEl.classList.toggle("return", isReturn);
    this.truckMarkerEl.style.left = `${snap.progressPct}%`;
    this.coinsEl.textContent = `${snap.wallet.coins} c`;
    this.timberEl.textContent = `${snap.wallet.timber} t`;
    const pips: string[] = [];
    for (let i = 0; i < snap.cargoTotal; i++) pips.push(`<span class="crate-pip${i >= snap.cargoIntact ? " lost" : ""}"></span>`);
    this.cargoBoxEl.innerHTML = pips.length > 0 ? pips.join("") : "";
  }

  showSign(kind: SignKind, word: string, durationMs = 1700): void {
    window.clearTimeout(this.signTimeout);
    this.transientSign = { kind, word: word.toUpperCase() };
    this.refreshSign();
    this.signTimeout = window.setTimeout(() => { this.transientSign = null; this.refreshSign(); }, durationMs);
  }

  private readonly showMaps: Array<[RegExp, SignKind, string]> = [
    [/BASECAMP|CAMP/, "ok", "CAMP"], [/LOAD|SALVAGE/, "ok", "LOADED"], [/UNLOCK/, "ok", "UNLOCKED"],
    [/SAFE|RESET|EQUIP/, "ok", "SAFE"], [/ROCK/, "danger", "ROCKFALL"], [/BRIDGE/, "warn", "BRIDGE"],
    [/MUD/, "warn", "MUD"], [/SPRAY/, "info", "SPRAY"], [/SHIFT|FLIP|WOBBLE/, "warn", "WOBBLE"],
    [/LOCKED|NEED/, "warn", "LOCKED"], [/LITE/, "info", "LITE"], [/HIGH/, "info", "HIGH"],
  ];

  showToast(message: string, durationMs = 1600): void {
    const m = message.toUpperCase();
    for (const [re, kind, word] of this.showMaps) if (re.test(m)) { this.showSign(kind, word, durationMs); return; }
    this.showSign("ok", m.split(/\s+/)[0] || "OK", durationMs);
  }

  showTrailToast(token: string, durationMs = 2400): void {
    const t = token.toUpperCase();
    for (const [re, kind, word] of this.showMaps) if (re.test(t)) { this.showSign(kind, word, durationMs); return; }
    this.showSign("warn", t, durationMs);
  }

  private refreshSign(): void {
    const pick =
      this.transientSign ??
      (this.liveBay ? { kind: this.liveBay === "STOP" ? "warn" as SignKind : this.liveBay === "PARK" ? "info" as SignKind : "ok" as SignKind, word: this.liveBay } :
      this.liveWobble ? { kind: "warn" as SignKind, word: "WOBBLE" } :
      this.liveWildlife ? { kind: "warn" as SignKind, word: this.liveWildlife } :
      this.liveSpray ? { kind: "info" as SignKind, word: "SPRAY" } :
      this.liveMud ? { kind: "warn" as SignKind, word: "MUD" } : null);
    if (!pick) { this.signEl.classList.add("hidden"); this.currentSignKey = ""; return; }
    const key = `${pick.kind}:${pick.word}`;
    this.signEl.className = `hazard-sign ${pick.kind}`;
    this.signIconEl.textContent = pick.kind === "ok" ? "✓" : pick.kind === "info" ? "◆" : "⚠";
    this.signTextEl.textContent = pick.word;
    if (key !== this.currentSignKey) {
      this.currentSignKey = key;
      this.signEl.classList.remove("pop");
      void this.signEl.offsetWidth;
      this.signEl.classList.add("pop");
    }
  }

  pulseWobble(): void {
    window.clearTimeout(this.wobbleTimeout);
    this.cargoBoxEl.classList.add("wobble");
    this.liveWobble = true;
    this.refreshSign();
    this.wobbleTimeout = window.setTimeout(() => { this.cargoBoxEl.classList.remove("wobble"); this.liveWobble = false; this.refreshSign(); }, 340);
  }

  pulseHorn(): void {
    window.clearTimeout(this.hornTimeout);
    this.hornBtn.classList.add("pulse");
    this.hornTimeout = window.setTimeout(() => this.hornBtn.classList.remove("pulse"), 260);
  }

  setBoostLevel(level: number, boosting: boolean): void {
    this.boostFillEl.style.width = `${Math.max(0, Math.min(100, Math.round(level * 100)))}%`;
    this.boostFillEl.classList.toggle("active", boosting);
  }
  setWinchActive(active: boolean): void { this.winchBtn.classList.toggle("active", active); }
  setComboMultiplier(mult: number): void {
    this.comboMultEl.classList.toggle("hidden", mult <= 1.01);
    this.comboMultEl.textContent = `×${mult.toFixed(2).replace(/\.00$/, ".0")}`;
  }
  showComboPopup(ev: ComboPopupEvent): void {
    const el = document.createElement("div");
    el.className = "combo-popup";
    el.textContent = `${ev.label} +${ev.awardedCoins}c`;
    this.comboLayerEl.appendChild(el);
    window.setTimeout(() => el.remove(), 1150);
  }
  setBayBadge(word: string | null): void { if (this.liveBay !== word) { this.liveBay = word; this.refreshSign(); } }
  setWildlifePrompt(text: string | null): void { this.liveWildlife = text; this.refreshSign(); }
  setWaterfallMist(active: boolean): void { this.mistEl.classList.toggle("hidden", !active); this.liveSpray = active; this.refreshSign(); }
  setLoading(msg: string | null): void { this.loadingEl.classList.toggle("hidden", !msg); if (msg) this.loadingEl.textContent = msg; }
  updateTelemetry(speedKmh: number, locationLabel: string, inMud: boolean): void {
    this.speedEl.textContent = String(speedKmh);
    this.routeEl.textContent = inMud ? `${locationLabel} · Mud` : locationLabel;
    if (this.liveMud !== inMud) { this.liveMud = inMud; this.refreshSign(); }
  }
  updatePerf(stats: DrivePerfStats): void {
    this.fpsEl.textContent = String(Math.round(stats.fps));
    this.callsEl.textContent = String(stats.drawCalls);
    this.trisEl.textContent = stats.triangles >= 1000 ? `${(stats.triangles / 1000).toFixed(1)}k` : String(stats.triangles);
  }
  dispose(): void { window.clearTimeout(this.hornTimeout); window.clearTimeout(this.signTimeout); window.clearTimeout(this.wobbleTimeout); }
}
