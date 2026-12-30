import { assetDisplayName, VALLEY_CAMERA_PRESETS } from "./CameraPresets.ts";
import type { AssetInspectionInfo } from "./TurntableGallery.ts";

export interface HudCallbacks {
  onModeChange(mode: "valley" | "gallery"): void;
  onPreset(presetId: string): void;
  onAssetSelect(assetPath: string): void;
  onSpinToggle(spin: boolean): void;
  onBloomToggle(enabled: boolean): void;
  onOpenDrive?(): void;
}

export interface PerfMetrics {
  fps: number;
  drawCalls: number;
  triangles: number;
  loadedModels: number;
}

export class ViewerHud {
  private readonly modeValleyBtn: HTMLButtonElement;
  private readonly modeGalleryBtn: HTMLButtonElement;
  private readonly presetPanel: HTMLDivElement;
  private readonly presetButtons = new Map<string, HTMLButtonElement>();
  private readonly galleryPanel: HTMLDivElement;
  private readonly assetSelect: HTMLSelectElement;
  private readonly metaBox: HTMLDivElement;
  private readonly spinBtn: HTMLButtonElement;
  private readonly fpsEl: HTMLSpanElement;
  private readonly callsEl: HTMLSpanElement;
  private readonly trisEl: HTMLSpanElement;
  private readonly modelsEl: HTMLSpanElement;
  private readonly loadingEl: HTMLDivElement;
  private readonly bloomBtn: HTMLButtonElement;
  private spin = true;
  private bloom = false;

  constructor(root: HTMLElement, assetList: string[], cb: HudCallbacks) {
    root.innerHTML = `
      <div class="hud-panel hud-top-left">
        <div class="hud-brand">
          <h1>Pinefall Valley</h1>
          <span>Phase 1 Viewer</span>
        </div>
        ${cb.onOpenDrive ? `<button class="btn active" id="btn-drive-mode">Drive Mode</button>` : ""}
        <div class="mode-toggle">
          <button class="btn active" id="btn-valley">Pinefall Valley</button>
          <button class="btn" id="btn-gallery">Asset Gallery</button>
        </div>
        <div id="preset-panel">
          <div class="preset-grid" id="preset-grid"></div>
        </div>
        <button class="btn" id="btn-bloom">Glow / Bloom: Off</button>
        <div class="hud-hint">Drag: Orbit · Scroll: Zoom · Right-drag: Pan · Keys 1–8</div>
      </div>

      <div class="hud-panel hud-top-right">
        <div class="perf-stat"><span class="label">FPS</span><span class="val" id="perf-fps">--</span></div>
        <div class="perf-stat"><span class="label">Draw Calls</span><span class="val" id="perf-calls">--</span></div>
        <div class="perf-stat"><span class="label">Triangles</span><span class="val" id="perf-tris">--</span></div>
        <div class="perf-stat"><span class="label">Models</span><span class="val" id="perf-models">0</span></div>
      </div>

      <div class="hud-panel hud-bottom-left hidden" id="gallery-panel">
        <div class="gallery-controls">
          <select id="asset-select"></select>
          <div style="display:flex; gap:6px;">
            <button class="btn active" id="btn-spin" style="flex:1;">Spin: On</button>
          </div>
          <div id="asset-meta" class="meta-grid"></div>
        </div>
      </div>

      <div class="loading-banner" id="loading-banner">Initializing WebGL...</div>
    `;

    this.modeValleyBtn = root.querySelector("#btn-valley")!;
    this.modeGalleryBtn = root.querySelector("#btn-gallery")!;
    this.presetPanel = root.querySelector("#preset-panel")!;
    this.galleryPanel = root.querySelector("#gallery-panel")!;
    this.assetSelect = root.querySelector("#asset-select")!;
    this.metaBox = root.querySelector("#asset-meta")!;
    this.spinBtn = root.querySelector("#btn-spin")!;
    this.fpsEl = root.querySelector("#perf-fps")!;
    this.callsEl = root.querySelector("#perf-calls")!;
    this.trisEl = root.querySelector("#perf-tris")!;
    this.modelsEl = root.querySelector("#perf-models")!;
    this.loadingEl = root.querySelector("#loading-banner")!;
    this.bloomBtn = root.querySelector("#btn-bloom")!;

    const presetGrid = root.querySelector("#preset-grid")!;
    for (const p of VALLEY_CAMERA_PRESETS) {
      const btn = document.createElement("button");
      btn.className = "btn preset-btn" + (p.id === "overview" ? " active" : "");
      btn.innerHTML = `<kbd>${p.hotkey}</kbd><span>${p.label}</span>`;
      btn.addEventListener("click", () => {
        this.setActivePreset(p.id);
        cb.onPreset(p.id);
      });
      presetGrid.appendChild(btn);
      this.presetButtons.set(p.id, btn);
    }

    for (const assetPath of assetList) {
      const opt = document.createElement("option");
      opt.value = assetPath;
      opt.textContent = assetDisplayName(assetPath);
      this.assetSelect.appendChild(opt);
    }

    this.modeValleyBtn.addEventListener("click", () => {
      this.setMode("valley");
      cb.onModeChange("valley");
    });
    this.modeGalleryBtn.addEventListener("click", () => {
      this.setMode("gallery");
      cb.onModeChange("gallery");
    });
    this.assetSelect.addEventListener("change", () => cb.onAssetSelect(this.assetSelect.value));
    this.spinBtn.addEventListener("click", () => {
      this.spin = !this.spin;
      this.spinBtn.classList.toggle("active", this.spin);
      this.spinBtn.textContent = this.spin ? "Spin: On" : "Spin: Off";
      cb.onSpinToggle(this.spin);
    });
    this.bloomBtn.addEventListener("click", () => {
      this.bloom = !this.bloom;
      this.bloomBtn.classList.toggle("active", this.bloom);
      this.bloomBtn.textContent = this.bloom ? "Glow / Bloom: On" : "Glow / Bloom: Off";
      cb.onBloomToggle(this.bloom);
    });
    root.querySelector("#btn-drive-mode")?.addEventListener("click", () => cb.onOpenDrive?.());
  }

  setMode(mode: "valley" | "gallery"): void {
    const isValley = mode === "valley";
    this.modeValleyBtn.classList.toggle("active", isValley);
    this.modeGalleryBtn.classList.toggle("active", !isValley);
    this.presetPanel.classList.toggle("hidden", !isValley);
    this.galleryPanel.classList.toggle("hidden", isValley);
  }

  setActivePreset(id: string): void {
    for (const [k, btn] of this.presetButtons) {
      btn.classList.toggle("active", k === id);
    }
  }

  setLoading(msg: string | null): void {
    if (!msg) {
      this.loadingEl.classList.add("hidden");
    } else {
      this.loadingEl.textContent = msg;
      this.loadingEl.classList.remove("hidden");
    }
  }

  updatePerf(m: PerfMetrics): void {
    this.fpsEl.textContent = String(Math.round(m.fps));
    this.fpsEl.className = "val " + (m.fps >= 50 ? "good" : "warn");
    this.callsEl.textContent = String(m.drawCalls);
    this.callsEl.className = "val " + (m.drawCalls < 60 ? "good" : "warn");
    this.trisEl.textContent = m.triangles >= 1000 ? `${(m.triangles / 1000).toFixed(1)}k` : String(m.triangles);
    this.modelsEl.textContent = String(m.loadedModels);
  }

  showAssetInfo(info: AssetInspectionInfo): void {
    const chips =
      info.specialNodes.length > 0
        ? info.specialNodes.map((n) => `<span class="node-chip">${n}</span>`).join("")
        : `<span class="hud-hint">None</span>`;
    this.metaBox.innerHTML = `
      <span class="k">Asset</span><span class="v">${info.name}</span>
      <span class="k">Size (W×H×L)</span><span class="v">${info.sizeX} × ${info.sizeY} × ${info.sizeZ} m</span>
      <span class="k">Triangles</span><span class="v">${info.triangles.toLocaleString()}</span>
      <span class="k">Meshes</span><span class="v">${info.meshes}</span>
      <span class="k">Special</span><div class="node-chips">${chips}</div>
    `;
  }
}
