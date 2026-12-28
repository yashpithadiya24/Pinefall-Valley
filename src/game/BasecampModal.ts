import type { ContractId, VehicleId } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import { CONTRACT_ORDER, DELIVERY_CONTRACTS } from "./Contracts.ts";
import type { DeliverySummary, WalletBalance } from "./DeliveryLoop.ts";
import { renderRouteMapSvg } from "./RouteMapSvg.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "./VehicleConfigs.ts";

export interface ModalCallbacks {
  onStartDelivery(vehicleId: VehicleId, contractId: ContractId): void;
  onChooseReturn(loadSalvage: boolean): void;
  onNextDelivery(): void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export class BasecampModal {
  private readonly host: HTMLDivElement;
  private readonly cb: ModalCallbacks;
  private layout: ValleyLayout | null = null;
  private selectedVehicle: VehicleId = "trail_pickup";
  private selectedContract: ContractId = "river_station";
  private wallet: WalletBalance = { coins: 0, timber: 0 };

  constructor(parent: HTMLElement, cb: ModalCallbacks) {
    this.cb = cb;
    this.host = document.createElement("div");
    this.host.className = "overlay-backdrop hidden";
    parent.appendChild(this.host);
  }

  setLayout(layout: ValleyLayout): void {
    this.layout = layout;
  }

  showBasecamp(vehicleId: VehicleId, contractId: ContractId, wallet: WalletBalance): void {
    this.selectedVehicle = vehicleId;
    this.selectedContract = contractId;
    this.wallet = wallet;
    this.renderBasecamp();
    this.host.classList.remove("hidden");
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
          <button class="btn choice-btn primary" id="btn-salvage">
            <strong>Load Return Salvage (+40% Bonus)</strong>
            <span>Carry salvage crates back · Up to ${bonusCoins} Coins / ${bonusTimber} Timber</span>
          </button>
          <button class="btn choice-btn" id="btn-light">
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

  showSummary(summary: DeliverySummary, wallet: WalletBalance): void {
    this.host.innerHTML = `
      <div class="parchment-card compact-card">
        <div class="modal-kicker">${summary.salvage ? "Return Salvage Complete" : "Delivery Complete"}</div>
        <h2>${summary.outpostLabel} Round Trip</h2>
        <div class="summary-grid">
          <div class="sum-stat"><span class="k">Coins Earned</span><span class="v gold">+${summary.coinsEarned}</span></div>
          <div class="sum-stat"><span class="k">Timber Earned</span><span class="v pine">+${summary.timberEarned}</span></div>
          <div class="sum-stat"><span class="k">Cargo Intact</span><span class="v">${summary.intactPct}%</span></div>
          <div class="sum-stat"><span class="k">Elapsed Time</span><span class="v">${formatTime(summary.elapsedSec)}</span></div>
        </div>
        <div class="modal-wallet-note">Total Balance: <strong>${wallet.coins} Coins</strong> · <strong>${wallet.timber} Timber</strong></div>
        <button class="btn play-cta" id="btn-next-delivery">NEXT DELIVERY</button>
      </div>
    `;
    this.host.querySelector("#btn-next-delivery")?.addEventListener("click", () => {
      this.cb.onNextDelivery();
    });
    this.host.classList.remove("hidden");
  }

  hide(): void {
    this.host.classList.add("hidden");
  }

  isOpen(): boolean {
    return !this.host.classList.contains("hidden");
  }

  private renderBasecamp(): void {
    const vehCards = VEHICLE_ORDER.map((id) => {
      const cfg = VEHICLE_CONFIGS[id];
      const active = id === this.selectedVehicle ? " selected" : "";
      return `
        <button class="veh-card${active}" data-vehicle="${id}">
          <div class="veh-card-head">
            <span class="veh-card-name">${cfg.label}</span>
            <span class="veh-card-cat">${cfg.category}</span>
          </div>
          <div class="veh-stats">
            <span class="k">Power</span><div class="stat-bar"><div class="stat-fill power" style="width:${cfg.stats.power * 10}%"></div></div>
            <span class="k">Grip</span><div class="stat-bar"><div class="stat-fill" style="width:${cfg.stats.grip * 10}%"></div></div>
            <span class="k">Cargo</span><div class="stat-bar"><div class="stat-fill cargo" style="width:${cfg.stats.cargo * 10}%"></div></div>
          </div>
          <div class="veh-card-meta">${Math.round(cfg.maxSpeedMps * 3.6)} km/h · ${cfg.wheels.length}WD</div>
        </button>
      `;
    }).join("");

    const contractCards = CONTRACT_ORDER.map((id) => {
      const c = DELIVERY_CONTRACTS[id];
      const active = id === this.selectedContract ? " selected" : "";
      return `
        <button class="contract-card${active}" data-contract="${id}">
          <div class="contract-head">
            <strong>${c.label}</strong>
            <span class="badge">${c.lengthLabel} · ${c.difficulty}</span>
          </div>
          <div class="contract-routes">${c.routesSummary}</div>
          <div class="contract-reward">${c.rewardCoins} Coins · ${c.rewardTimber} Timber</div>
        </button>
      `;
    }).join("");

    const mapHtml = this.layout ? renderRouteMapSvg(this.layout, this.selectedContract) : "";

    this.host.innerHTML = `
      <div class="parchment-card basecamp-card">
        <div class="basecamp-header">
          <div>
            <div class="modal-kicker">Basecamp Outpost — Vehicle Select</div>
            <h2>Pinefall Valley Dispatch</h2>
          </div>
          <div class="wallet-pill">
            <span class="gold">${this.wallet.coins} Coins</span>
            <span class="sep">·</span>
            <span class="pine">${this.wallet.timber} Timber</span>
          </div>
        </div>
        <div class="basecamp-body">
          <div class="basecamp-col">
            <div class="section-label">1. Select Hero Vehicle</div>
            <div class="veh-card-grid">${vehCards}</div>
          </div>
          <div class="basecamp-col">
            <div class="section-label">2. Wilderness Route Map</div>
            <div class="route-picker-row">
              ${mapHtml}
              <div class="contract-list">${contractCards}</div>
            </div>
          </div>
        </div>
        <div class="basecamp-footer">
          <span class="legend-note"><i class="leg-safe"></i> Safe Road &nbsp; <i class="leg-risk"></i> Shortcut Hazard</span>
          <button class="btn play-cta" id="btn-play-delivery">PLAY</button>
        </div>
      </div>
    `;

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
    this.host.querySelector("#btn-play-delivery")?.addEventListener("click", () => {
      this.hide();
      this.cb.onStartDelivery(this.selectedVehicle, this.selectedContract);
    });
  }
}
