import type { AccessoryId, VehicleId } from "../core/EventBus.ts";
import { ACCESSORY_CONFIGS, ACCESSORY_ORDER } from "./Accessories.ts";
import type { WalletBalance } from "./DeliveryLoop.ts";
import { closeModalEl, openModalEl } from "./ModalAnim.ts";
import { PAINT_ORDER, PAINT_SWATCHES, type PaintId } from "./PaintSwatches.ts";
import { UPGRADE_CONFIGS, UPGRADE_KEYS, VEHICLE_UNLOCK_COSTS, type ProgressionSnapshot, type UpgradeKey } from "./ProgressionStore.ts";
import { emptySnapshot } from "./ProgressionTypes.ts";
import { uiAudio } from "./UiAudio.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "./VehicleConfigs.ts";

const UPG_ICONS: Record<UpgradeKey, string> = {
  mudTires: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>`,
  cargoStraps: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1"><rect x="4" y="6" width="16" height="12" rx="2"/><path d="M9 6v12M15 6v12"/></svg>`,
  turboLowGear: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M12 19V5M6 11l6-6 6 6"/></svg>`,
};

export interface GarageCallbacks {
  onPreviewVehicle(vehicleId: VehicleId): void;
  onEquipVehicle(vehicleId: VehicleId): void;
  onUnlockVehicle(vehicleId: VehicleId): void;
  onBuyUpgrade(key: UpgradeKey): void;
  onSelectPaint(vehicleId: VehicleId, paintId: PaintId): void;
  onBuyOrToggleAccessory(vehicleId: VehicleId, accessoryId: AccessoryId): void;
  onToggleSandboxUnlock(enabled: boolean): void;
  onCloseGarage(equippedVehicleId: VehicleId): void;
  onOpenContractsFromGarage(): void;
}

export class GarageModal {
  private readonly host: HTMLDivElement;
  private readonly cb: GarageCallbacks;
  private previewVehicle: VehicleId = "trail_pickup";
  private equippedVehicle: VehicleId = "trail_pickup";
  private wallet: WalletBalance = { coins: 0, timber: 0 };
  private prog: ProgressionSnapshot = emptySnapshot();
  private open = false;

  constructor(parent: HTMLElement, cb: GarageCallbacks) {
    this.cb = cb; this.host = document.createElement("div");
    this.host.className = "showroom-overlay hidden"; parent.appendChild(this.host);
  }
  getPreviewVehicle(): VehicleId { return this.previewVehicle; }

  show(activeVehicle: VehicleId, wallet: WalletBalance, prog: ProgressionSnapshot): void {
    this.equippedVehicle = activeVehicle; this.previewVehicle = activeVehicle; this.wallet = wallet; this.prog = prog;
    this.render(); if (!this.open) uiAudio.playPanelOpen(); this.open = true; openModalEl(this.host);
  }
  refresh(equippedVehicle: VehicleId, wallet: WalletBalance, prog: ProgressionSnapshot, previewVehicle?: VehicleId): void {
    this.equippedVehicle = equippedVehicle; if (previewVehicle) this.previewVehicle = previewVehicle;
    this.wallet = wallet; this.prog = prog; if (this.open) this.render();
  }
  hide(silent = false): void { if (!this.open) return; if (!silent) uiAudio.playPanelClose(); this.open = false; closeModalEl(this.host); }
  isOpen(): boolean { return this.open; }

  private render(): void {
    const pv = this.previewVehicle; const cfg = VEHICLE_CONFIGS[pv];
    const unlocked = this.prog.sandboxUnlockAll || this.prog.unlockedVehicles.includes(pv);
    const cost = VEHICLE_UNLOCK_COSTS[pv];
    const canAffordUnlock = this.wallet.coins >= cost.coins && this.wallet.timber >= cost.timber;
    const primaryCta = unlocked
      ? `<button class="btn play-cta" id="btn-sr-equip" type="button">${pv === this.equippedVehicle ? "DRIVE" : "EQUIP"}</button>`
      : `<button class="btn play-cta unlock-cta" id="btn-sr-unlock" ${canAffordUnlock ? "" : "disabled"} type="button">UNLOCK · ${cost.coins}c ${cost.timber}t</button>`;

    const upgItems = UPGRADE_KEYS.map((key) => {
      const u = UPGRADE_CONFIGS[key]; const lvl = this.prog.upgrades[key];
      const nextCost: number | null = lvl === 3 ? null : u.costs[lvl];
      const pips = [0, 1, 2].map((i) => `<i class="upg-pip${i < lvl ? " on" : ""}"></i>`).join("");
      return `<div class="sr-upg-item"><div class="sr-upg-top"><span class="sr-upg-ico">${UPG_ICONS[key]}</span><strong>${u.label}</strong></div><div class="sr-upg-row"><span class="upg-pips">${pips}</span><button class="btn sr-upg-btn${nextCost === null ? " maxed" : ""}" data-upgrade="${key}" ${nextCost !== null && this.wallet.coins >= nextCost ? "" : "disabled"} type="button">${nextCost === null ? "MAX" : `${nextCost}c`}</button></div></div>`;
    }).join("");

    const accItems = ACCESSORY_ORDER.map((id) => {
      const a = ACCESSORY_CONFIGS[id];
      const own = this.prog.sandboxUnlockAll || this.prog.unlockedAccessories.includes(id);
      const on = (this.prog.equippedAccessories[pv] ?? []).includes(id);
      const canBuy = own || this.wallet.coins >= a.costCoins;
      return `<div class="sr-acc-item"><div class="sr-acc-meta"><strong>${a.shortLabel}</strong><small>${a.perkLabel}</small></div><button class="btn sr-acc-btn${on ? " equipped" : ""}" data-acc="${id}" ${canBuy ? "" : "disabled"} type="button">${own ? (on ? "ON" : "EQUIP") : `${a.costCoins}c`}</button></div>`;
    }).join("");

    const activePaint = this.prog.paintByVehicle[pv] ?? "classic";
    const swatches = PAINT_ORDER.map((pid) => `<button class="sr-swatch${pid === activePaint ? " active" : ""}" data-paint="${pid}" title="${PAINT_SWATCHES[pid].label}" type="button" style="background:${PAINT_SWATCHES[pid].previewHex}"></button>`).join("");
    const bottomCards = VEHICLE_ORDER.map((id) => {
      const vc = VEHICLE_CONFIGS[id]; const isU = this.prog.sandboxUnlockAll || this.prog.unlockedVehicles.includes(id);
      const c = VEHICLE_UNLOCK_COSTS[id];
      return `<button class="sr-veh-card${id === pv ? " selected" : ""}${isU ? "" : " locked"}" data-preview="${id}" type="button"><div class="sr-veh-title">${isU ? "" : "🔒 "}${vc.shortLabel}</div><div class="sr-veh-sub">${isU ? (id === this.equippedVehicle ? "EQUIPPED" : `${vc.wheels.length}WD`) : `${c.coins}c · ${c.timber}t`}</div></button>`;
    }).join("");

    this.host.innerHTML = `
      <div class="showroom-top-strip sr-interactive">
        <div class="wallet-pill"><span class="gold">${this.wallet.coins} c</span><span class="sep">·</span><span class="pine">${this.wallet.timber} t</span></div>
        <label class="sr-sandbox-pill"><input type="checkbox" id="chk-sandbox-unlock"${this.prog.sandboxUnlockAll ? " checked" : ""}/> Sandbox</label>
        <div class="sr-top-actions">${primaryCta}<button class="icon-btn" id="btn-sr-close" type="button" aria-label="Close Garage">✕</button></div>
      </div>
      <div class="showroom-rail showroom-left sr-interactive">
        <div class="sr-rail-title">UPGRADES</div>${upgItems}
        <div class="sr-rail-title" style="margin-top:6px">ACCESSORIES</div>${accItems}
      </div>
      <div class="showroom-rail showroom-right sr-interactive">
        <div class="sr-rail-title"><span>PAINT</span></div><div class="sr-paint-grid">${swatches}</div>
        <div class="sr-rail-title" style="margin-top:8px">${cfg.shortLabel.toUpperCase()}</div>
        <div class="veh-stats">
          <span class="k">PWR</span><div class="stat-bar"><div class="stat-fill power" style="width:${cfg.stats.power * 10}%"></div></div>
          <span class="k">GRP</span><div class="stat-bar"><div class="stat-fill" style="width:${cfg.stats.grip * 10}%"></div></div>
          <span class="k">CRG</span><div class="stat-bar"><div class="stat-fill cargo" style="width:${cfg.stats.cargo * 10}%"></div></div>
        </div>
        <button class="btn sr-contracts-btn" id="btn-sr-contracts" type="button">CONTRACTS</button>
      </div>
      <div class="showroom-bottom-strip sr-interactive">${bottomCards}</div>`;

    this.host.querySelector("#btn-sr-close")?.addEventListener("click", () => { this.hide(); this.cb.onCloseGarage(this.equippedVehicle); });
    this.host.querySelector("#btn-sr-contracts")?.addEventListener("click", () => { uiAudio.playClick(); this.hide(true); this.cb.onOpenContractsFromGarage(); });
    this.host.querySelector("#btn-sr-equip")?.addEventListener("click", () => { uiAudio.playClick(); this.cb.onEquipVehicle(pv); this.hide(); this.cb.onCloseGarage(pv); });
    this.host.querySelector("#btn-sr-unlock")?.addEventListener("click", () => this.cb.onUnlockVehicle(pv));
    this.host.querySelectorAll<HTMLElement>("[data-preview]").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.dataset.preview as VehicleId; if (id === this.previewVehicle) return;
        uiAudio.playClick(); this.previewVehicle = id; this.render(); this.cb.onPreviewVehicle(id);
      });
    });
    this.host.querySelectorAll<HTMLElement>("[data-upgrade]").forEach((el) => el.addEventListener("click", () => this.cb.onBuyUpgrade(el.dataset.upgrade as UpgradeKey)));
    this.host.querySelectorAll<HTMLElement>("[data-acc]").forEach((el) => el.addEventListener("click", () => this.cb.onBuyOrToggleAccessory(pv, el.dataset.acc as AccessoryId)));
    this.host.querySelectorAll<HTMLElement>("[data-paint]").forEach((el) => el.addEventListener("click", () => this.cb.onSelectPaint(pv, el.dataset.paint as PaintId)));
    this.host.querySelector<HTMLInputElement>("#chk-sandbox-unlock")?.addEventListener("change", (e) => { uiAudio.playClick(); this.cb.onToggleSandboxUnlock((e.target as HTMLInputElement).checked); });
  }
}
