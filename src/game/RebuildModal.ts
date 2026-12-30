import type { ProjectId } from "../core/EventBus.ts";
import type { WalletBalance } from "./DeliveryLoop.ts";
import { closeModalEl, openModalEl } from "./ModalAnim.ts";
import { uiAudio } from "./UiAudio.ts";
import { PROJECT_ORDER, VALLEY_PROJECTS, type ValleyProjectsStore } from "./ValleyProjectsStore.ts";

export interface RebuildModalCallbacks {
  onBuildProject(id: ProjectId): void;
  onClose(): void;
}

export class RebuildModal {
  private readonly host: HTMLDivElement;
  private readonly store: ValleyProjectsStore;
  private readonly cb: RebuildModalCallbacks;
  private wallet: WalletBalance = { coins: 0, timber: 0 };
  private open = false;

  constructor(parent: HTMLElement, store: ValleyProjectsStore, cb: RebuildModalCallbacks) {
    this.store = store;
    this.cb = cb;
    this.host = document.createElement("div");
    this.host.className = "overlay-backdrop hidden";
    parent.appendChild(this.host);
  }

  show(wallet: WalletBalance): void {
    this.wallet = wallet;
    this.render();
    if (!this.open) uiAudio.playPanelOpen();
    this.open = true;
    openModalEl(this.host);
  }

  refresh(wallet: WalletBalance): void {
    this.wallet = wallet;
    if (this.open) this.render();
  }

  hide(silent = false): void {
    if (!this.open) return;
    if (!silent) uiAudio.playPanelClose();
    this.open = false;
    closeModalEl(this.host);
  }

  isOpen(): boolean { return this.open; }

  private render(): void {
    const cards = PROJECT_ORDER.map((id) => {
      const p = VALLEY_PROJECTS[id];
      const status = this.store.getStatus(id, this.wallet.coins);
      const cls = status === "BUILT" ? "built" : status === "BUILD" ? "ready" : "locked";
      const btnText = status === "BUILT" ? "BUILT" : `BUILD · ${p.costCoins} c`;
      return `
        <div class="rebuild-card ${cls}">
          <div class="rebuild-head">
            <strong>${p.label}</strong>
            <span class="rebuild-status ${cls}">${status}</span>
          </div>
          <div class="rebuild-impact">${p.impactLabel}</div>
          <div class="rebuild-desc">${p.summary}</div>
          <div class="rebuild-foot">
            <span class="contract-reward">${p.costCoins} Coins</span>
            <button class="btn ${status === "BUILD" ? "play-cta" : ""} rebuild-btn" data-project="${id}" ${status === "BUILD" ? "" : "disabled"} type="button">${btnText}</button>
          </div>
        </div>
      `;
    }).join("");

    this.host.innerHTML = `
      <div class="parchment-card rebuild-modal modal-has-close">
        <button class="modal-close-x" id="btn-close-rebuild" type="button" aria-label="Close Rebuild">✕</button>
        <div class="basecamp-header">
          <div>
            <div class="modal-kicker">Permanent Valley Restoration</div>
            <h2>Rebuild Pinefall Valley</h2>
          </div>
          <div class="wallet-pill">
            <span class="gold">${this.wallet.coins} Coins</span>
            <span class="sep">·</span>
            <span class="pine">${this.wallet.timber} Timber</span>
          </div>
        </div>
        <div class="rebuild-list">${cards}</div>
      </div>
    `;

    this.host.querySelector("#btn-close-rebuild")?.addEventListener("click", () => {
      this.hide();
      this.cb.onClose();
    });
    this.host.querySelectorAll<HTMLElement>("[data-project]").forEach((el) => {
      el.addEventListener("click", () => this.cb.onBuildProject(el.dataset.project as ProjectId));
    });
  }
}

