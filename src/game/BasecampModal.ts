import type { ContractId, VehicleId } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import { renderBasecampHtml, renderSummaryHtml } from "./BasecampModalHtml.ts";
import { DELIVERY_CONTRACTS } from "./Contracts.ts";
import type { DeliverySummary, WalletBalance } from "./DeliveryLoop.ts";
import type { ProgressionSnapshot, UpgradeKey } from "./ProgressionStore.ts";

export interface ModalCallbacks {
  onStartDelivery(vehicleId: VehicleId, contractId: ContractId): void;
  onUnlockVehicle(vehicleId: VehicleId): void;
  onBuyUpgrade(key: UpgradeKey): void;
  onToggleSandboxUnlock(enabled: boolean): void;
  onChooseReturn(loadSalvage: boolean): void;
  onNextDelivery(): void;
}

export class BasecampModal {
  private readonly host: HTMLDivElement;
  private readonly cb: ModalCallbacks;
  private layout: ValleyLayout | null = null;
  private selectedVehicle: VehicleId = "trail_pickup";
  private selectedContract: ContractId = "river_station";
  private wallet: WalletBalance = { coins: 0, timber: 0 };
  private prog: ProgressionSnapshot = {
    unlockedVehicles: ["trail_pickup"],
    sandboxUnlockAll: false,
    upgrades: { mudTires: 0, cargoStraps: 0, turboLowGear: 0 },
    contractRecords: {
      river_station: { stars: 0, bestTimeSec: null },
      pine_ridge: { stars: 0, bestTimeSec: null },
      summit_camp: { stars: 0, bestTimeSec: null },
    },
  };

  constructor(parent: HTMLElement, cb: ModalCallbacks) {
    this.cb = cb;
    this.host = document.createElement("div");
    this.host.className = "overlay-backdrop hidden";
    parent.appendChild(this.host);
  }

  setLayout(layout: ValleyLayout): void {
    this.layout = layout;
  }

  showBasecamp(
    vehicleId: VehicleId,
    contractId: ContractId,
    wallet: WalletBalance,
    prog: ProgressionSnapshot,
  ): void {
    this.selectedVehicle = vehicleId;
    this.selectedContract = contractId;
    this.wallet = wallet;
    this.prog = prog;
    this.renderBasecamp();
    this.host.classList.remove("hidden");
  }

  refreshProgression(wallet: WalletBalance, prog: ProgressionSnapshot): void {
    this.wallet = wallet;
    this.prog = prog;
    if (this.isOpen() && this.host.querySelector(".basecamp-card")) {
      this.renderBasecamp();
    }
  }

  showUnloadChoice(contractId: ContractId, intact: number, total: number): void {
    const c = DELIVERY_CONTRACTS[contractId];
    const pct = total > 0 ? Math.round((intact / total) * 100) : 100;
    const bonusCoins = Math.round(c.rewardCoins * 1.4);
    const bonusTimber = Math.round(c.rewardTimber * 1.4);
    this.host.innerHTML = `
      <div class="parchment-card compact-card">
        <div class="modal-kicker">Arrived at ${c.label}</div>
        <h2>Cargo Unloaded — ${pct}% Intact</h2>
        <p class="modal-sub">Choose your return haul back to Basecamp:</p>
        <div class="choice-stack">
          <button class="btn choice-btn primary" id="btn-salvage" type="button">
            <strong>Load Return Salvage (+40% Bonus)</strong>
            <span>Carry salvage crates back · Up to ${bonusCoins} Coins / ${bonusTimber} Timber</span>
          </button>
          <button class="btn choice-btn" id="btn-light" type="button">
            <strong>Return Light (Standard Payout)</strong>
            <span>Empty bed, faster climb · Up to ${c.rewardCoins} Coins / ${c.rewardTimber} Timber</span>
          </button>
        </div>
      </div>
    `;
    this.host.querySelector("#btn-salvage")?.addEventListener("click", () => {
      this.hide();
      this.cb.onChooseReturn(true);
    });
    this.host.querySelector("#btn-light")?.addEventListener("click", () => {
      this.hide();
      this.cb.onChooseReturn(false);
    });
    this.host.classList.remove("hidden");
  }

  showSummary(summary: DeliverySummary, wallet: WalletBalance, stars: number, bestTimeSec: number | null): void {
    this.host.innerHTML = renderSummaryHtml(summary, wallet, stars, bestTimeSec);
    this.host.querySelector("#btn-next-delivery")?.addEventListener("click", () => this.cb.onNextDelivery());
    this.host.classList.remove("hidden");
  }

  hide(): void {
    this.host.classList.add("hidden");
  }

  isOpen(): boolean {
    return !this.host.classList.contains("hidden");
  }

  private renderBasecamp(): void {
    this.host.innerHTML = renderBasecampHtml(this.layout, this.selectedVehicle, this.selectedContract, this.prog, this.wallet);

    this.host.querySelectorAll<HTMLElement>("[data-unlock]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this.cb.onUnlockVehicle(el.dataset.unlock as VehicleId);
      });
    });
    this.host.querySelectorAll<HTMLElement>("[data-vehicle]").forEach((el) => {
      el.addEventListener("click", () => {
        this.selectedVehicle = el.dataset.vehicle as VehicleId;
        this.renderBasecamp();
      });
    });
    this.host.querySelectorAll<HTMLElement>("[data-contract]").forEach((el) => {
      el.addEventListener("click", () => {
        this.selectedContract = el.dataset.contract as ContractId;
        this.renderBasecamp();
      });
    });
    this.host.querySelectorAll<HTMLElement>("[data-upgrade]").forEach((el) => {
      el.addEventListener("click", () => this.cb.onBuyUpgrade(el.dataset.upgrade as UpgradeKey));
    });
    this.host.querySelector<HTMLInputElement>("#chk-sandbox-unlock")?.addEventListener("change", (e) => {
      this.cb.onToggleSandboxUnlock((e.target as HTMLInputElement).checked);
    });
    this.host.querySelector("#btn-play-delivery")?.addEventListener("click", () => {
      if (!this.prog.sandboxUnlockAll && !this.prog.unlockedVehicles.includes(this.selectedVehicle)) return;
      this.hide();
      this.cb.onStartDelivery(this.selectedVehicle, this.selectedContract);
    });
  }
}
