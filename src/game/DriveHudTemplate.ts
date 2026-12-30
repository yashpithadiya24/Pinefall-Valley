const ICON_VOL_ON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/></svg>`;
export const ICON_VOL_OFF = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
export { ICON_VOL_ON };
const ICON_BOLT = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
const ICON_CAMP = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><path d="M5 20 12 5l7 15"/><path d="m10 20 2-5 2 5"/></svg>`;
const ICON_PAUSE = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="9" y1="6" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="18"/></svg>`;
const ICON_CAM = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
const ICON_LIST = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>`;
const ICON_WRENCH = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.6 5.6a2 2 0 1 0 2.8 2.8l5.6-5.6a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.8-2.8 2.6-2.6z"/></svg>`;

export const DRIVE_HUD_HTML = `
  <div class="floating-base-pills" id="basecamp-pills">
    <button class="pill-btn" id="btn-open-contracts" type="button">${ICON_LIST}<span>Contracts</span></button>
    <button class="pill-btn" id="btn-open-garage" type="button">${ICON_WRENCH}<span>Garage</span></button>
    <button class="pill-btn pill-rebuild" id="btn-open-rebuild" type="button"><span>🏗 Rebuild</span></button>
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
    <div class="combo-mult hidden" id="combo-mult">×1.0</div>
    <div class="wallet-mini">
      <span class="gold" id="w-coins">0 c</span>
      <span class="pine" id="w-timber">0 t</span>
    </div>
  </div>

  <div class="compass-pill hidden" id="compass-pill">
    <span class="compass-arrow" id="compass-arrow" aria-hidden="true">▲</span>
    <span class="compass-text" id="compass-text">RIVER STATION · 0 m</span>
  </div>

  <div class="top-right-wrap">
    <div class="icon-bar">
      <button class="icon-btn" id="btn-camera" type="button" title="Camera: Chase (C)" aria-label="Cycle Camera Mode">${ICON_CAM}</button>
      <button class="icon-btn" id="btn-mute" type="button" title="Mute (M)" aria-label="Toggle Mute">${ICON_VOL_ON}</button>
      <button class="icon-btn" id="btn-perf-lite" type="button" title="Graphics: High" aria-label="Toggle Graphics Quality">${ICON_BOLT}</button>
      <button class="icon-btn" id="btn-return-basecamp" type="button" title="Return to Basecamp" aria-label="Return to Basecamp">${ICON_CAMP}</button>
      <button class="icon-btn" id="btn-pause" type="button" title="Pause (Esc)" aria-label="Pause">${ICON_PAUSE}</button>
    </div>
    <div class="hud-panel fps-badge hidden" id="fps-badge">
      <span>FPS <strong id="d-fps">--</strong></span>
      <span>DC <strong id="d-calls">--</strong></span>
      <span>Tri <strong id="d-tris">--</strong></span>
    </div>
  </div>

  <div class="minimap-frame" id="minimap-slot"></div>

  <div class="hud-panel drive-bottom-center">
    <div class="speed-col">
      <div class="speed-gauge"><span class="speed-num" id="d-speed">0</span><span class="speed-unit">km/h</span></div>
      <div class="boost-track" title="Overdrive Boost (Shift)"><div class="boost-fill" id="boost-fill" style="width:100%"></div></div>
    </div>
    <div class="drive-divider"></div>
    <div class="drive-route-box"><span class="drive-route-label">Location</span><span class="drive-route-name" id="d-route">Basecamp</span></div>
    <div class="drive-divider"></div>
    <div class="drive-actions">
      <button class="btn btn-winch" id="btn-winch" type="button" title="Hold E to winch nearest tree or rock">Winch (E)</button>
      <button class="btn btn-horn" id="btn-horn" type="button">Horn</button>
      <button class="btn" id="btn-recover" type="button">Recover</button>
    </div>
  </div>

  <div class="overlay-backdrop hidden" id="pause-overlay">
    <div class="parchment-card compact-card modal-has-close">
      <button class="modal-close-x" id="btn-close-pause" type="button" aria-label="Close Pause">✕</button>
      <div class="modal-kicker">Pinefall Valley</div>
      <h2>Paused</h2>
      <p class="modal-sub">Take a breather on the trail.</p>
      <div class="choice-stack">
        <button class="btn choice-btn primary" id="btn-resume" type="button"><strong>Resume</strong><span>Continue driving</span></button>
        <button class="btn choice-btn" id="btn-pause-contracts" type="button"><strong>Contracts</strong><span>Pick a delivery route</span></button>
        <button class="btn choice-btn" id="btn-pause-garage" type="button"><strong>Garage</strong><span>Trucks, upgrades &amp; paint</span></button>
        <button class="btn choice-btn" id="btn-pause-viewer" type="button"><strong>Map Viewer</strong><span>Inspect the 3D valley</span></button>
        <button class="btn choice-btn" id="btn-reset-save" type="button"><strong>Reset Save</strong><span>Clear Coins, Timber, unlocks &amp; paint</span></button>
      </div>
      <button class="btn choice-btn" id="btn-engine-audio" type="button"><strong>Engine: Soft</strong><span>Cycle Soft / Low / Off purr</span></button>
      <label class="pause-fps-toggle"><input type="checkbox" id="chk-show-fps" /> Show FPS &amp; Draw Calls</label>
    </div>
  </div>

  <div class="mist-overlay hidden" id="mist-overlay"></div>
  <div class="combo-popup-layer" id="combo-popup-layer"></div>
  <div class="hazard-sign hidden" id="sign-banner"><span class="sign-icon" id="sign-icon">⚠</span><span id="sign-text">MUD</span></div>
  <div class="touch-layer" id="touch-layer"></div>
  <div class="loading-banner" id="d-loading">Initializing physics...</div>
`;
