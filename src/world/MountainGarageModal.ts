import type { AccessoryId } from "../core/EventBus.ts";
import { ACCESSORY_CONFIGS, ACCESSORY_ORDER } from "../game/Accessories.ts";
import { closeModalEl, openModalEl } from "../game/ModalAnim.ts";
import { PAINT_ORDER, PAINT_SWATCHES, type PaintId } from "../game/PaintSwatches.ts";
import { UPGRADE_CONFIGS, UPGRADE_KEYS, type UpgradeKey, type UpgradeLevels } from "../game/ProgressionTypes.ts";
import { uiAudio } from "../game/UiAudio.ts";
import type { MountainVehicleId } from "./MountainTypes.ts";
import { MOUNTAIN_UNLOCK_COSTS, MOUNTAIN_VEHICLE_CONFIGS, MOUNTAIN_VEHICLE_ORDER } from "./MountainVehicles.ts";

export interface MountainGarageState {
  coins: number;
  sandboxAll: boolean;
  equipped: MountainVehicleId;
  unlocked: ReadonlySet<MountainVehicleId>;
  upgrades: UpgradeLevels;
  paints: Record<MountainVehicleId, PaintId>;
  unlockedAcc: ReadonlySet<AccessoryId>;
  equippedAcc: Record<MountainVehicleId, AccessoryId[]>;
}

export interface MountainGarageCallbacks {
  onPreview(id: MountainVehicleId): void;
  onEquip(id: MountainVehicleId): void;
  onUnlock(id: MountainVehicleId): void;
  onBuyUpgrade(key: UpgradeKey): void;
  onSelectPaint(id: MountainVehicleId, paint: PaintId): void;
  onToggleAccessory(id: MountainVehicleId, acc: AccessoryId): void;
  onToggleSandbox(enabled: boolean): void;
  onClose(equipped: MountainVehicleId): void;
}

/** Showroom Garage swapped to Kei Climber, Mountain Jeep & Alpine Lorry with upgrades, paints & accessories. */
export class MountainGarageModal {
  private readonly host: HTMLDivElement;
  private readonly cb: MountainGarageCallbacks;
  private preview: MountainVehicleId = "kei_climber";
  private open = false;
  private state: MountainGarageState | null = null;

  constructor(parent: HTMLElement, cb: MountainGarageCallbacks) {
    this.cb = cb;
    this.host = document.createElement("div");
    this.host.className = "showroom-overlay hidden";
    parent.appendChild(this.host);
  }

  isOpen(): boolean { return this.open; }

  show(state: MountainGarageState): void {
    this.state = state;
    this.preview = state.equipped;
    this.render();
    if (!this.open) uiAudio.playPanelOpen();
    this.open = true;
    openModalEl(this.host);
  }

  refresh(state: MountainGarageState): void {
    this.state = state;
    if (this.open) this.render();
  }

  hide(silent = false): void {
    if (!this.open) return;
    if (!silent) uiAudio.playPanelClose();
    this.open = false;
    closeModalEl(this.host);
  }

  private render(): void {
    const s = this.state;
    if (!s) return;
    const pv = this.preview;
    const cfg = MOUNTAIN_VEHICLE_CONFIGS[pv];
    const unlocked = s.sandboxAll || s.unlocked.has(pv);
    const cost = MOUNTAIN_UNLOCK_COSTS[pv].coins;
    const primaryCta = unlocked
      ? `<button class="btn play-cta" id="btn-mg-equip" type="button">${pv === s.equipped ? "DRIVE" : "EQUIP"}</button>`
      : `<button class="btn play-cta unlock-cta" id="btn-mg-unlock" ${s.coins >= cost ? "" : "disabled"} type="button">UNLOCK · ${cost} c</button>`;

    const upgs = UPGRADE_KEYS.map((key) => {
      const u = UPGRADE_CONFIGS[key];
      const lvl = s.upgrades[key];
      const nextCost = lvl === 3 ? null : u.costs[lvl];
      const pips = [0, 1, 2].map((i) => `<i class="upg-pip${i < lvl ? " on" : ""}"></i>`).join("");
      return `<div class="sr-upg-item"><div class="sr-upg-top"><strong>${u.label}</strong></div><div class="sr-upg-row"><span class="upg-pips">${pips}</span><button class="btn sr-upg-btn${nextCost === null ? " maxed" : ""}" data-mupg="${key}" ${nextCost !== null && s.coins >= nextCost ? "" : "disabled"} type="button">${nextCost === null ? "MAX" : `${nextCost}c`}</button></div></div>`;
    }).join("");

    const accs = ACCESSORY_ORDER.map((id) => {
      const a = ACCESSORY_CONFIGS[id];
      const own = s.sandboxAll || s.unlockedAcc.has(id);
      const on = (s.equippedAcc[pv] ?? []).includes(id);
      return `<div class="sr-acc-item"><div class="sr-acc-meta"><strong>${a.shortLabel}</strong><small>${a.perkLabel}</small></div><button class="btn sr-acc-btn${on ? " equipped" : ""}" data-macc="${id}" ${own || s.coins >= a.costCoins ? "" : "disabled"} type="button">${own ? (on ? "ON" : "EQUIP") : `${a.costCoins}c`}</button></div>`;
    }).join("");

    const swatches = PAINT_ORDER.map((pid) => `<button class="sr-swatch${pid === s.paints[pv] ? " active" : ""}" data-mpaint="${pid}" title="${PAINT_SWATCHES[pid].label}" type="button" style="background:${PAINT_SWATCHES[pid].previewHex}"></button>`).join("");
    const cards = MOUNTAIN_VEHICLE_ORDER.map((id) => {
      const vc = MOUNTAIN_VEHICLE_CONFIGS[id];
      const isU = s.sandboxAll || s.unlocked.has(id);
      return `<button class="sr-veh-card${id === pv ? " selected" : ""}${isU ? "" : " locked"}" data-mprev="${id}" type="button"><div class="sr-veh-title">${isU ? "" : "🔒 "}${vc.shortLabel}</div><div class="sr-veh-sub">${isU ? (id === s.equipped ? "EQUIPPED" : "4WD") : `${MOUNTAIN_UNLOCK_COSTS[id].coins} c`}</div></button>`;
    }).join("");

    this.host.innerHTML = `
      <div class="showroom-top-strip sr-interactive">
        <div class="wallet-pill"><span class="gold">${s.coins} c</span></div>
        <label class="sr-sandbox-pill"><input type="checkbox" id="chk-mg-sandbox"${s.sandboxAll ? " checked" : ""}/> Sandbox</label>
        <div class="sr-top-actions">${primaryCta}<button class="icon-btn" id="btn-mg-close" type="button" aria-label="Close Garage">✕</button></div>
      </div>
      <div class="showroom-rail showroom-left sr-interactive">
        <div class="sr-rail-title">UPGRADES</div>${upgs}
        <div class="sr-rail-title" style="margin-top:6px">ACCESSORIES</div>${accs}
      </div>
      <div class="showroom-rail showroom-right sr-interactive">
        <div class="sr-rail-title">PAINT</div><div class="sr-paint-grid">${swatches}</div>
        <div class="sr-rail-title" style="margin-top:8px">${cfg.shortLabel.toUpperCase()}</div>
        <div class="veh-stats">
          <span class="k">PWR</span><div class="stat-bar"><div class="stat-fill power" style="width:${cfg.stats.power * 10}%"></div></div>
          <span class="k">GRP</span><div class="stat-bar"><div class="stat-fill" style="width:${cfg.stats.grip * 10}%"></div></div>
          <span class="k">CRG</span><div class="stat-bar"><div class="stat-fill cargo" style="width:${cfg.stats.cargo * 10}%"></div></div>
        </div>
      </div>
      <div class="showroom-bottom-strip sr-interactive">${cards}</div>`;

    this.host.querySelector("#btn-mg-close")?.addEventListener("click", () => { this.hide(); this.cb.onClose(s.equipped); });
    this.host.querySelector("#btn-mg-equip")?.addEventListener("click", () => { uiAudio.playClick(); this.cb.onEquip(pv); this.hide(); this.cb.onClose(pv); });
    this.host.querySelector("#btn-mg-unlock")?.addEventListener("click", () => this.cb.onUnlock(pv));
    this.host.querySelectorAll<HTMLElement>("[data-mprev]").forEach((el) => el.addEventListener("click", () => {
      const id = el.dataset.mprev as MountainVehicleId; if (id === this.preview) return;
      uiAudio.playClick(); this.preview = id; this.render(); this.cb.onPreview(id);
    }));
    this.host.querySelectorAll<HTMLElement>("[data-mupg]").forEach((el) => el.addEventListener("click", () => this.cb.onBuyUpgrade(el.dataset.mupg as UpgradeKey)));
    this.host.querySelectorAll<HTMLElement>("[data-macc]").forEach((el) => el.addEventListener("click", () => this.cb.onToggleAccessory(pv, el.dataset.macc as AccessoryId)));
    this.host.querySelectorAll<HTMLElement>("[data-mpaint]").forEach((el) => el.addEventListener("click", () => this.cb.onSelectPaint(pv, el.dataset.mpaint as PaintId)));
    this.host.querySelector<HTMLInputElement>("#chk-mg-sandbox")?.addEventListener("change", (e) => { uiAudio.playClick(); this.cb.onToggleSandbox((e.target as HTMLInputElement).checked); });
  }

  dispose(): void { this.host.remove(); }
}
