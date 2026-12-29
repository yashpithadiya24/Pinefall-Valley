export const DRIVE_HUD_HTML = `
  <div class="hud-panel hud-top-left drive-top-left">
    <div class="hud-brand">
      <h1>Pinefall Valley</h1>
      <span id="drive-veh-cat">Compact</span>
    </div>
    <div class="hud-top-row">
      <button class="btn" id="btn-open-viewer">Map Viewer</button>
      <button class="btn" id="btn-perf-lite">Perf: High</button>
    </div>
    <div class="hud-top-row">
      <button class="btn" id="btn-mute">Mute (M)</button>
      <button class="btn" id="btn-pause">Pause (Esc)</button>
    </div>
    <button class="btn hidden" id="btn-open-basecamp">Basecamp</button>
    <div class="vehicle-pills" id="vehicle-pills"></div>
    <div class="veh-stats">
      <span class="k">Power</span><div class="stat-bar"><div class="stat-fill power" id="stat-power"></div></div>
      <span class="k">Grip</span><div class="stat-bar"><div class="stat-fill" id="stat-grip"></div></div>
      <span class="k">Cargo</span><div class="stat-bar"><div class="stat-fill cargo" id="stat-cargo"></div></div>
    </div>
    <div class="hud-hint drive-hint-desktop">WASD: Drive · Space: Brake · H: Horn · R: Recover · M: Mute · Esc: Pause</div>
  </div>

  <div class="hud-panel delivery-top-center hidden" id="delivery-bar">
    <div class="progress-col">
      <div class="progress-head">
        <strong id="prog-title">OUTBOUND ROUTE</strong>
        <span id="prog-timer">00:00</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" id="prog-fill" style="width:0%"></div>
        <div class="truck-marker" id="truck-marker" style="left:0%"></div>
      </div>
    </div>
    <div class="cargo-hud-box" id="cargo-box" title="Cargo Integrity"></div>
    <div class="wallet-mini">
      <span class="gold" id="w-coins">0 c</span>
      <span class="pine" id="w-timber">0 t</span>
    </div>
  </div>

  <div class="compass-pill hidden" id="compass-pill">
    <span class="compass-arrow" id="compass-arrow" aria-hidden="true">▲</span>
    <span class="compass-text" id="compass-text">RIVER STATION · 0 m</span>
  </div>

  <div class="hud-panel hud-top-right">
    <div class="perf-stat"><span class="label">FPS</span><span class="val" id="d-fps">--</span></div>
    <div class="perf-stat"><span class="label">Draw</span><span class="val" id="d-calls">--</span></div>
    <div class="perf-stat"><span class="label">Tris</span><span class="val" id="d-tris">--</span></div>
  </div>

  <div class="hud-panel drive-bottom-center">
    <div class="speed-gauge"><span class="speed-num" id="d-speed">0</span><span class="speed-unit">km/h</span></div>
    <div class="drive-divider"></div>
    <div class="drive-route-box"><span class="drive-route-label">Location</span><span class="drive-route-name" id="d-route">Basecamp</span></div>
    <div class="drive-divider"></div>
    <div class="drive-actions">
      <button class="btn btn-horn" id="btn-horn">Horn (H)</button>
      <button class="btn" id="btn-recover">Recover (R)</button>
    </div>
  </div>

  <div class="overlay-backdrop hidden" id="pause-overlay">
    <div class="parchment-card compact-card">
      <div class="modal-kicker">Pinefall Valley</div>
      <h2>Paused</h2>
      <p class="modal-sub">Take a breather on the trail.</p>
      <div class="choice-stack">
        <button class="btn choice-btn primary" id="btn-resume"><strong>Resume</strong><span>Continue your run</span></button>
        <button class="btn choice-btn" id="btn-pause-basecamp"><strong>Back to Basecamp</strong><span>Pick a new truck or route</span></button>
        <button class="btn choice-btn" id="btn-reset-save"><strong>Reset Save</strong><span>Clear saved Coins &amp; Timber</span></button>
      </div>
    </div>
  </div>

  <div class="mist-overlay hidden" id="mist-overlay"></div>
  <div class="trail-toast hidden" id="trail-toast"></div>
  <div class="wildlife-prompt hidden" id="wildlife-prompt"></div>
  <div class="drive-toast hidden" id="drive-toast"></div>
  <div class="touch-layer" id="touch-layer"></div>
  <div class="loading-banner" id="d-loading">Initializing physics...</div>
`;
