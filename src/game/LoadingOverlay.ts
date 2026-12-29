export class LoadingOverlay {
  private readonly el: HTMLDivElement;
  private readonly barEl: HTMLDivElement;
  private readonly statusEl: HTMLDivElement;
  private hidden = false;
  private removeTimer = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement("div");
    this.el.className = "boot-splash";
    this.el.innerHTML = `
      <div class="boot-splash-card">
        <div class="modal-kicker">Alpine Off-Road Cargo</div>
        <h1 class="boot-title">Pinefall Valley</h1>
        <p class="boot-sub">Warm Timber · Muddy Switchbacks · Living Trails</p>
        <div class="boot-progress-track">
          <div class="boot-progress-fill" id="boot-bar" style="width:12%"></div>
        </div>
        <div class="boot-status" id="boot-status">Loading Physics Engine…</div>
      </div>
    `;
    this.barEl = this.el.querySelector("#boot-bar")!;
    this.statusEl = this.el.querySelector("#boot-status")!;
    parent.appendChild(this.el);
  }

  setProgress(pct: number, statusText: string): void {
    if (this.hidden) return;
    const clamped = Math.max(8, Math.min(100, Math.round(pct)));
    this.barEl.style.width = `${clamped}%`;
    this.statusEl.textContent = statusText;
  }

  setError(msg: string): void {
    this.statusEl.textContent = msg;
    this.statusEl.classList.add("boot-error");
  }

  dismiss(): void {
    if (this.hidden) return;
    this.hidden = true;
    this.barEl.style.width = "100%";
    this.el.classList.add("fade-out");
    this.removeTimer = window.setTimeout(() => this.el.remove(), 460);
  }

  dispose(): void {
    window.clearTimeout(this.removeTimer);
    this.el.remove();
  }
}
