import { GREED_TIERS, type GreedTier } from "../game/Contracts.ts";
import { closeModalEl, openModalEl } from "../game/ModalAnim.ts";
import { uiAudio } from "../game/UiAudio.ts";
import type { AscentSummary } from "./MountainAscentLoop.ts";
import type { MountainCheckpoint, MountainVehicleId } from "./MountainTypes.ts";
import { MOUNTAIN_VEHICLE_CONFIGS, MOUNTAIN_VEHICLE_ORDER } from "./MountainVehicles.ts";

export interface MountainModalCallbacks {
  onStartAscent(vehicleId: MountainVehicleId, greed: GreedTier): void;
  onOpenGarage(): void;
  onBankAndDeliver(): void;
  onPushHigher(): void;
  onNextRun(): void;
}

export class MountainModals {
  private readonly host: HTMLDivElement;
  private readonly cb: MountainModalCallbacks;
  private open = false;
  private selectedVehicle: MountainVehicleId = "kei_climber";
  private selectedGreed: GreedTier = 1;

  constructor(parent: HTMLElement, cb: MountainModalCallbacks) {
    this.cb = cb;
    this.host = document.createElement("div");
    this.host.className = "overlay-backdrop hidden";
    parent.appendChild(this.host);
  }

  isOpen(): boolean {
    return this.open;
  }

  hide(silent = false): void {
    if (!this.open) return;
    if (!silent) uiAudio.playPanelClose();
    this.open = false;
    closeModalEl(this.host);
  }

  showDispatch(activeVehicle: MountainVehicleId, coins: number, unlocked: ReadonlySet<MountainVehicleId>, sandboxAll: boolean): void {
    this.selectedVehicle = activeVehicle;
    this.renderDispatch(coins, unlocked, sandboxAll);
    uiAudio.playPanelOpen();
    this.open = true;
    openModalEl(this.host);
  }

  private renderDispatch(coins: number, unlocked: ReadonlySet<MountainVehicleId>, sandboxAll: boolean): void {
    const vehCards = MOUNTAIN_VEHICLE_ORDER.map((id) => {
      const cfg = MOUNTAIN_VEHICLE_CONFIGS[id];
      const ok = sandboxAll || unlocked.has(id);
      return `<button class="btn choice-btn${id === this.selectedVehicle ? " primary" : ""}" data-mveh="${id}" ${ok ? "" : "disabled"} type="button">
        <strong>${ok ? "" : "🔒 "}${cfg.label}</strong>
        <span>${cfg.category} · Bed ${cfg.cargoBedFloorY.toFixed(2)} m · ${ok ? "Ready" : "Unlock in Garage"}</span>
      </button>`;
    }).join("");

    const greedBtns = ([1, 2, 3] as GreedTier[]).map((tier) => {
      const g = GREED_TIERS[tier];
      return `<button class="btn sr-upg-btn${tier === this.selectedGreed ? " equipped" : ""}" data-mgreed="${tier}" type="button">${g.label} ${g.mult}x</button>`;
    }).join("");

    this.host.innerHTML = `
      <div class="parchment-card compact-card">
        <div class="modal-kicker">FOOTHILL BASE · 0 m → +220 m</div>
        <h2>Mountain Trail Cargo Delivery</h2>
        <p class="modal-sub">Narrow 4.8 m cliff ascent · Honk (H) at blind corners · Wallet: <strong>${coins} c</strong></p>
        <div class="choice-stack">${vehCards}</div>
        <div style="display:flex;gap:8px;margin:12px 0;justify-content:center">${greedBtns}</div>
        <div style="display:flex;gap:10px;justify-content:space-between">
          <button class="btn" id="btn-mt-garage" type="button">GARAGE SHOWROOM</button>
          <button class="btn play-cta" id="btn-mt-launch" type="button">START CLIMB</button>
        </div>
      </div>`;

    this.host.querySelectorAll<HTMLElement>("[data-mveh]").forEach((el) => {
      el.addEventListener("click", () => {
        uiAudio.playClick();
        this.selectedVehicle = el.dataset.mveh as MountainVehicleId;
        this.renderDispatch(coins, unlocked, sandboxAll);
      });
    });
    this.host.querySelectorAll<HTMLElement>("[data-mgreed]").forEach((el) => {
      el.addEventListener("click", () => {
        uiAudio.playClick();
        this.selectedGreed = Number(el.dataset.mgreed) as GreedTier;
        this.renderDispatch(coins, unlocked, sandboxAll);
      });
    });
    this.host.querySelector("#btn-mt-garage")?.addEventListener("click", () => {
      uiAudio.playClick();
      this.hide(true);
      this.cb.onOpenGarage();
    });
    this.host.querySelector("#btn-mt-launch")?.addEventListener("click", () => {
      uiAudio.playClick();
      this.hide(true);
      this.cb.onStartAscent(this.selectedVehicle, this.selectedGreed);
    });
  }

  showCheckpointChoice(
    cp: MountainCheckpoint,
    nextCp: MountainCheckpoint | null,
    greed: GreedTier,
    intactPct: number,
    bankCoinsNow: number,
    projectedNextCoins: number | null,
  ): void {
    const isSummit = nextCp === null;
    this.host.innerHTML = `
      <div class="parchment-card compact-card">
        <div class="modal-kicker">${cp.label} · ${Math.round(cp.y)} m · ${cp.multiplier}x</div>
        <h2>${isSummit ? "SKY PEAK SUMMIT REACHED!" : "Sub-Checkpoint Reached"}</h2>
        <p class="modal-sub">Load: ${GREED_TIERS[greed].label} ${greed}x · Cargo Intact: <strong>${intactPct}%</strong></p>
        <div class="choice-stack">
          <button class="btn choice-btn primary" id="btn-mt-bank" type="button">
            <strong>DELIVER & BANK (+${bankCoinsNow} c)</strong>
            <span>${isSummit ? "Claim Summit Jackpot & unload cargo via crane" : "Run crane unload now & end ascent safely"}</span>
          </button>
          ${isSummit ? "" : `<button class="btn choice-btn" id="btn-mt-push" type="button">
            <strong>PUSH HIGHER → ${nextCp.label} (${nextCp.multiplier}x)</strong>
            <span>Tighten straps & climb to ${Math.round(nextCp.y)} m · Potential ${projectedNextCoins ?? 0} c</span>
          </button>`}
        </div>
      </div>`;

    this.host.querySelector("#btn-mt-bank")?.addEventListener("click", () => {
      uiAudio.playClick();
      this.hide(true);
      this.cb.onBankAndDeliver();
    });
    this.host.querySelector("#btn-mt-push")?.addEventListener("click", () => {
      uiAudio.playClick();
      this.hide(true);
      this.cb.onPushHigher();
    });
    uiAudio.playPanelOpen();
    this.open = true;
    openModalEl(this.host);
  }

  showSummary(summary: AscentSummary, walletCoins: number): void {
    this.host.innerHTML = `
      <div class="parchment-card compact-card">
        <div class="modal-kicker">${summary.summitReached ? "SUMMIT JACKPOT" : "DELIVERY BANKED"}</div>
        <h2>${summary.checkpointLabel} · +${summary.totalCoins} c</h2>
        <p class="modal-sub">
          ${GREED_TIERS[summary.greedTier].label} ${summary.greedTier}x × ${summary.checkpointMult}x · ${summary.intactPct}% Intact · ${summary.elapsedSec.toFixed(1)} s<br/>
          Mirror Scrapes: <strong>${summary.scrapeCount}</strong> (+${summary.scrapeBonus} c) · Falls: ${summary.falls}<br/>
          Total Wallet: <strong>${walletCoins} c</strong>
        </p>
        <div style="display:flex;gap:10px;justify-content:center">
          <button class="btn" id="btn-sum-garage" type="button">GARAGE</button>
          <button class="btn play-cta" id="btn-sum-again" type="button">CLIMB AGAIN</button>
        </div>
      </div>`;
    this.host.querySelector("#btn-sum-garage")?.addEventListener("click", () => {
      uiAudio.playClick();
      this.hide(true);
      this.cb.onOpenGarage();
    });
    this.host.querySelector("#btn-sum-again")?.addEventListener("click", () => {
      uiAudio.playClick();
      this.hide(true);
      this.cb.onNextRun();
    });
    uiAudio.playSuccessChime();
    this.open = true;
    openModalEl(this.host);
  }

  dispose(): void {
    this.host.remove();
  }
}
