import type { ContractId } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import { renderContractsModalHtml, renderSummaryHtml } from "./BasecampModalHtml.ts";
import { DELIVERY_CONTRACTS, type ContractModifier, type GreedTier } from "./Contracts.ts";
import type { DailyChallengeSpec, DailyStreakState } from "./DailyChallenge.ts";
import type { DeliverySummary, WalletBalance } from "./DeliveryLoop.ts";
import { closeModalEl, openModalEl } from "./ModalAnim.ts";
import type { ProgressionSnapshot } from "./ProgressionStore.ts";
import { emptySnapshot } from "./ProgressionTypes.ts";
import { uiAudio } from "./UiAudio.ts";
import type { WeatherMode } from "./WeatherSystem.ts";

export interface ModalCallbacks {
  onStartDelivery(contractId: ContractId, greed: GreedTier, modifier: ContractModifier, weather: WeatherMode): void;
  onStartDaily(spec: DailyChallengeSpec): void;
  onWeatherChange(weather: WeatherMode): void;
  onOpenGarageFromContracts(): void;
  onOpenRebuildFromContracts(): void;
  onCloseContracts(): void;
  onChooseReturn(loadSalvage: boolean): void;
  onNextDelivery(): void;
}

export class BasecampModal {
  private readonly host: HTMLDivElement;
  private readonly cb: ModalCallbacks;
  private layout: ValleyLayout | null = null;
  private selectedContract: ContractId = "river_station";
  private selectedGreed: GreedTier = 1;
  private selectedModifier: ContractModifier = "standard";
  private selectedWeather: WeatherMode = "sunny";
  private dailySpec: DailyChallengeSpec | null = null;
  private dailyState: DailyStreakState | null = null;
  private wallet: WalletBalance = { coins: 0, timber: 0 };
  private activeVehicleLabel = "Trail Pickup";
  private prog: ProgressionSnapshot = emptySnapshot();
  private open = false;
  private kind: "contracts" | "unload" | "summary" | null = null;

  constructor(parent: HTMLElement, cb: ModalCallbacks) {
    this.cb = cb;
    this.host = document.createElement("div");
    this.host.className = "overlay-backdrop hidden";
    parent.appendChild(this.host);
  }

  setLayout(layout: ValleyLayout): void { this.layout = layout; }
  setDaily(spec: DailyChallengeSpec, state: DailyStreakState): void { this.dailySpec = spec; this.dailyState = state; }

  showContracts(contractId: ContractId, wallet: WalletBalance, prog: ProgressionSnapshot, vehicleLabel: string): void {
    this.selectedContract = contractId; this.wallet = wallet; this.prog = prog; this.activeVehicleLabel = vehicleLabel;
    this.kind = "contracts"; this.renderContracts();
    if (!this.open) uiAudio.playPanelOpen();
    this.open = true; openModalEl(this.host);
  }

  refreshProgression(wallet: WalletBalance, prog: ProgressionSnapshot, vehicleLabel?: string): void {
    this.wallet = wallet; this.prog = prog; if (vehicleLabel) this.activeVehicleLabel = vehicleLabel;
    if (this.open && this.kind === "contracts") this.renderContracts();
  }

  showUnloadChoice(contractId: ContractId, intact: number, total: number): void {
    const c = DELIVERY_CONTRACTS[contractId];
    const pct = total > 0 ? Math.round((intact / total) * 100) : 100;
    this.kind = "unload";
    this.host.innerHTML = `
      <div class="parchment-card compact-card">
        <div class="modal-kicker">Arrived at ${c.label}</div>
        <h2>Cargo Unloaded — ${pct}% Intact</h2>
        <p class="modal-sub">Choose your return haul back to Basecamp:</p>
        <div class="choice-stack">
          <button class="btn choice-btn primary" id="btn-salvage" type="button">
            <strong>Load Return Salvage (+40% Bonus)</strong>
            <span>Carry salvage crates back · Up to ${Math.round(c.rewardCoins * 1.4)} Coins / ${Math.round(c.rewardTimber * 1.4)} Timber</span>
          </button>
          <button class="btn choice-btn" id="btn-light" type="button">
            <strong>Return Light (Standard Payout)</strong>
            <span>Empty bed, faster climb · Up to ${c.rewardCoins} Coins / ${c.rewardTimber} Timber</span>
          </button>
        </div>
      </div>`;
    this.host.querySelector("#btn-salvage")?.addEventListener("click", () => { uiAudio.playClick(); this.hide(); this.cb.onChooseReturn(true); });
    this.host.querySelector("#btn-light")?.addEventListener("click", () => { uiAudio.playClick(); this.hide(); this.cb.onChooseReturn(false); });
    uiAudio.playPanelOpen(); this.open = true; openModalEl(this.host);
  }

  showSummary(summary: DeliverySummary, wallet: WalletBalance, stars: number, bestTimeSec: number | null): void {
    this.kind = "summary";
    this.host.innerHTML = renderSummaryHtml(summary, wallet, stars, bestTimeSec);
    this.host.querySelector("#btn-next-delivery")?.addEventListener("click", () => { uiAudio.playClick(); this.cb.onNextDelivery(); });
    uiAudio.playSuccessChime(); this.open = true; openModalEl(this.host);
  }

  hide(silent = false): void {
    if (!this.open) return;
    if (!silent) uiAudio.playPanelClose();
    this.open = false; this.kind = null; closeModalEl(this.host);
  }
  canCloseWithEsc(): boolean { return this.open && this.kind === "contracts"; }
  isOpen(): boolean { return this.open; }

  private renderContracts(): void {
    this.host.innerHTML = renderContractsModalHtml(
      this.layout, this.selectedContract, this.prog, this.wallet, this.activeVehicleLabel,
      this.selectedGreed, this.selectedModifier, this.selectedWeather, this.dailySpec, this.dailyState,
    );
    this.host.querySelector("#btn-close-contracts")?.addEventListener("click", () => { this.hide(); this.cb.onCloseContracts(); });
    this.host.querySelector("#btn-contracts-to-garage")?.addEventListener("click", () => { uiAudio.playClick(); this.hide(true); this.cb.onOpenGarageFromContracts(); });
    this.host.querySelector("#btn-contracts-to-rebuild")?.addEventListener("click", () => { uiAudio.playClick(); this.hide(true); this.cb.onOpenRebuildFromContracts(); });
    this.host.querySelector("#btn-play-daily")?.addEventListener("click", () => {
      if (!this.dailySpec) return;
      uiAudio.playClick(); this.hide(true); this.cb.onStartDaily(this.dailySpec);
    });
    this.host.querySelectorAll<HTMLElement>("[data-contract]").forEach((el) => {
      el.addEventListener("click", () => { uiAudio.playClick(); this.selectedContract = el.dataset.contract as ContractId; this.renderContracts(); });
    });
    this.host.querySelectorAll<HTMLElement>("[data-greed]").forEach((el) => {
      el.addEventListener("click", () => { uiAudio.playClick(); this.selectedGreed = Number(el.dataset.greed) as GreedTier; this.renderContracts(); });
    });
    this.host.querySelectorAll<HTMLElement>("[data-mod]").forEach((el) => {
      el.addEventListener("click", () => {
        uiAudio.playClick(); this.selectedModifier = el.dataset.mod as ContractModifier;
        if (this.selectedModifier === "storm") { this.selectedWeather = "dusk_storm"; this.cb.onWeatherChange("dusk_storm"); }
        this.renderContracts();
      });
    });
    this.host.querySelectorAll<HTMLElement>("[data-weather]").forEach((el) => {
      el.addEventListener("click", () => { uiAudio.playClick(); this.selectedWeather = el.dataset.weather as WeatherMode; this.cb.onWeatherChange(this.selectedWeather); this.renderContracts(); });
    });
    this.host.querySelector("#btn-play-delivery")?.addEventListener("click", () => {
      uiAudio.playClick(); this.hide(true);
      this.cb.onStartDelivery(this.selectedContract, this.selectedGreed, this.selectedModifier, this.selectedWeather);
    });
  }
}
