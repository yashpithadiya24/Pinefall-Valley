import type { VehicleId } from "../core/EventBus.ts";
import type { WalletBalance } from "./DeliveryLoop.ts";
import { closeModalEl, openModalEl } from "./ModalAnim.ts";
import { PAINT_ORDER, PAINT_SWATCHES, type PaintId } from "./PaintSwatches.ts";
import {
  UPGRADE_CONFIGS,
  UPGRADE_KEYS,
  VEHICLE_UNLOCK_COSTS,
  type ProgressionSnapshot,
  type UpgradeKey,
} from "./ProgressionStore.ts";
import { uiAudio } from "./UiAudio.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "./VehicleConfigs.ts";

export interface GarageCallbacks {
  onEquipVehicle(vehicleId: VehicleId): void;
  onUnlockVehicle(vehicleId: VehicleId): void;
  onBuyUpgrade(key: UpgradeKey): void;
  onSelectPaint(vehicleId: VehicleId, paintId: PaintId): void;
  onToggleSandboxUnlock(enabled: boolean): void;
  onOpenContractsFromGarage(): void;
}

export class GarageModal {
  private readonly host: HTMLDivElement;
  private readonly cb: GarageCallbacks;
  private activeVehicle: VehicleId = "trail_pickup";
  private wallet: WalletBalance = { coins: 0, timber: 0 };
  private prog: ProgressionSnapshot = {
    unlockedVehicles: ["trail_pickup"],
    sandboxUnlockAll: false,
    upgrades: { mudTires: 0, cargoStraps: 0, turboLowGear: 0 },
    paintByVehicle: { trail_pickup: "classic", mud_buggy: "classic", timber_truck: "classic" },
    contractRecords: {
      river_station: { stars: 0, bestTimeSec: null },
      pine_ridge: { stars: 0, bestTimeSec: null },
      summit_camp: { stars: 0, bestTimeSec: null },
    },
  };
  private open = false;

  constructor(parent: HTMLElement, cb: GarageCallbacks) {
    this.cb = cb;
    this.host = document.createElement("div");
    this.host.className = "overlay-backdrop hidden";
    parent.appendChild(this.host);
  }

  show(activeVehicle: VehicleId, wallet: WalletBalance, prog: ProgressionSnapshot): void {
    this.activeVehicle = activeVehicle;
    this.wallet = wallet;
    this.prog = prog;
    this.render();
    if (!this.open) uiAudio.playPanelOpen();
    this.open = true;
    openModalEl(this.host);
  }

  refresh(activeVehicle: VehicleId, wallet: WalletBalance, prog: ProgressionSnapshot): void {
    this.activeVehicle = activeVehicle;
    this.wallet = wallet;
    this.prog = prog;
    if (this.open) this.render();
  }

  hide(silent = false): void {
    if (!this.open) return;
    if (!silent) uiAudio.playPanelClose();
    this.open = false;
    closeModalEl(this.host);
  }

  isOpen(): boolean {
    return this.open;
  }

  private render(): void {
    const vehCards = VEHICLE_ORDER.map((id) => {
      const cfg = VEHICLE_CONFIGS[id];
      const unlocked = this.prog.sandboxUnlockAll || this.prog.unlockedVehicles.includes(id);
      const equipped = id === this.activeVehicle;
      const cost = VEHICLE_UNLOCK_COSTS[id];
      const canAfford = this.wallet.coins >= cost.coins && this.wallet.timber >= cost.timber;
      const speedKmh = Math.round(cfg.maxSpeedMps * (1 + 0.07 * this.prog.upgrades.turboLowGear) * 3.6);
      const footer = unlocked
        ? `<div class="veh-lock-row"><span class="veh-card-meta">${speedKmh} km/h · ${cfg.wheels.length}WD</span><span class="equip-tag${equipped ? " on" : ""}">${equipped ? "EQUIPPED" : "DRIVE"}</span></div>`
        : `<div class="veh-lock-row"><span class="veh-price">${cost.coins} c · ${cost.timber} t</span><span class="unlock-btn${canAfford ? "" : " disabled"}" data-unlock="${id}">UNLOCK</span></div>`;
      return `
        <button class="veh-card${equipped ? " selected" : ""}${unlocked ? "" : " locked"}" data-vehicle="${id}" data-unlocked="${unlocked}" type="button">
          <div class="veh-card-head">
            <span class="veh-card-name">${unlocked ? "" : "🔒 "}${cfg.label}</span>
            <span class="veh-card-cat">${cfg.category}</span>
          </div>
          <div class="veh-stats">
            <span class="k">Power</span><div class="stat-bar"><div class="stat-fill power" style="width:${cfg.stats.power * 10}%"></div></div>
            <span class="k">Grip</span><div class="stat-bar"><div class="stat-fill" style="width:${cfg.stats.grip * 10}%"></div></div>
            <span class="k">Cargo</span><div class="stat-bar"><div class="stat-fill cargo" style="width:${cfg.stats.cargo * 10}%"></div></div>
          </div>
          ${footer}
        </button>
      `;
    }).join("");

    const upgCards = UPGRADE_KEYS.map((key: UpgradeKey) => {
      const cfg = UPGRADE_CONFIGS[key];
      const lvl = this.prog.upgrades[key];
      const nextCost: number | null = lvl === 3 ? null : cfg.costs[lvl];
      const canAfford = nextCost !== null && this.wallet.coins >= nextCost;
      const pips = [0, 1, 2].map((i) => `<i class="upg-pip${i < lvl ? " on" : ""}"></i>`).join("");
      return `
        <div class="upg-card">
          <div class="upg-head"><strong>${cfg.label}</strong><span class="upg-pips">${pips}</span></div>
          <div class="upg-effect">${cfg.effectLabel}</div>
          <button class="btn upg-btn${nextCost === null ? " maxed" : ""}" data-upgrade="${key}" ${canAfford ? "" : "disabled"} type="button">${nextCost === null ? "MAX" : `${nextCost} c`}</button>
        </div>
      `;
    }).join("");

    const activePaint = this.prog.paintByVehicle[this.activeVehicle] ?? "classic";
    const swatches = PAINT_ORDER.map((pid) => {
      const sw = PAINT_SWATCHES[pid];
      return `
        <button class="paint-swatch${pid === activePaint ? " active" : ""}" data-paint="${pid}" title="${sw.label}" type="button">
          <span class="paint-dot" style="background:${sw.previewHex}"></span>
          <span class="paint-label">${sw.label.split(" ")[0]}</span>
        </button>
      `;
    }).join("");

    this.host.innerHTML = `
      <div class="parchment-card garage-card modal-has-close">
        <button class="modal-close-x" id="btn-close-garage" type="button" aria-label="Close Garage">✕</button>
        <div class="basecamp-header">
          <div>
            <div class="modal-kicker">Basecamp Workshop</div>
            <h2>Garage &amp; Customization</h2>
          </div>
          <div class="wallet-pill">
            <span class="gold">${this.wallet.coins} Coins</span>
            <span class="sep">·</span>
            <span class="pine">${this.wallet.timber} Timber</span>
          </div>
        </div>
        <div class="basecamp-body">
          <div class="basecamp-col">
            <div class="section-label">Vehicles &amp; Unlocks</div>
            <div class="veh-card-grid">${vehCards}</div>
          </div>
          <div class="basecamp-col">
            <div class="section-label">Paint Finish · ${VEHICLE_CONFIGS[this.activeVehicle].label}</div>
            <div class="paint-grid">${swatches}</div>
            <div class="garage-section">
              <div class="section-label">Performance Upgrades</div>
              <div class="upg-grid">${upgCards}</div>
            </div>
          </div>
        </div>
        <div class="basecamp-footer">
          <label class="sandbox-toggle"><input type="checkbox" id="chk-sandbox-unlock"${this.prog.sandboxUnlockAll ? " checked" : ""}/> Sandbox: Unlock All</label>
          <button class="btn play-cta" id="btn-garage-to-contracts" type="button">CONTRACTS</button>
        </div>
      </div>
    `;

    this.host.querySelector("#btn-close-garage")?.addEventListener("click", () => this.hide());
    this.host.querySelector("#btn-garage-to-contracts")?.addEventListener("click", () => {
      uiAudio.playClick();
      this.hide(true);
      this.cb.onOpenContractsFromGarage();
    });
    this.host.querySelectorAll<HTMLElement>("[data-unlock]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this.cb.onUnlockVehicle(el.dataset.unlock as VehicleId);
      });
    });
    this.host.querySelectorAll<HTMLElement>("[data-vehicle]").forEach((el) => {
      el.addEventListener("click", () => {
        const vid = el.dataset.vehicle as VehicleId;
        if (el.dataset.unlocked === "true") {
          uiAudio.playClick();
          this.cb.onEquipVehicle(vid);
        } else {
          this.cb.onUnlockVehicle(vid);
        }
      });
    });
    this.host.querySelectorAll<HTMLElement>("[data-upgrade]").forEach((el) => {
      el.addEventListener("click", () => this.cb.onBuyUpgrade(el.dataset.upgrade as UpgradeKey));
    });
    this.host.querySelectorAll<HTMLElement>("[data-paint]").forEach((el) => {
      el.addEventListener("click", () => {
        this.cb.onSelectPaint(this.activeVehicle, el.dataset.paint as PaintId);
      });
    });
    this.host.querySelector<HTMLInputElement>("#chk-sandbox-unlock")?.addEventListener("change", (e) => {
      uiAudio.playClick();
      this.cb.onToggleSandboxUnlock((e.target as HTMLInputElement).checked);
    });
  }
}
