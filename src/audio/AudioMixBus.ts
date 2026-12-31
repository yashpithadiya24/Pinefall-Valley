export type EngineAudioMode = "soft" | "low" | "off";
export const ENGINE_AUDIO_MODE_ORDER: readonly EngineAudioMode[] = ["soft", "low", "off"];
export const ENGINE_AUDIO_STORAGE_KEY = "pinefall_engine_audio_mode_v1";

export const AUDIO_BUS_GAINS = {
  ambience: 0.42,
  foley: 0.60,
  sfx: 0.70,
  engineMax: 0.18,
  engineIdle: 0.05,
} as const;

export const ENGINE_MODE_SCALE: Record<EngineAudioMode, number> = {
  soft: 1.0,
  low: 0.48,
  off: 0.0,
};

export const ENGINE_DUCK_FACTOR = 0.5; // -6 dB
export const ENGINE_DUCK_RECOVERY_MS = 250;

/** Pure -6 dB auto-duck multiplier with smooth 250 ms recovery tail. */
export function computeDuckMultiplier(remainingMs: number, recoveryMs = ENGINE_DUCK_RECOVERY_MS): number {
  if (remainingMs <= 0) return 1.0;
  if (remainingMs >= recoveryMs) return ENGINE_DUCK_FACTOR;
  const k = 1 - remainingMs / recoveryMs;
  return ENGINE_DUCK_FACTOR + (1 - ENGINE_DUCK_FACTOR) * k;
}

/** Pure clamped engine gain (0.05 idle, <= 0.18 max, scaled by user Soft/Low/Off mode). */
export function computeEngineTargetGain(
  speedKmh: number,
  throttle: number,
  mode: EngineAudioMode,
  boosting = false,
): number {
  if (mode === "off") return 0;
  const load = Math.abs(throttle);
  const coasting = load < 0.06 || speedKmh < 1.2 && load < 0.08;
  const speedFrac = Math.min(1, speedKmh / 30);
  const raw = coasting
    ? AUDIO_BUS_GAINS.engineIdle
    : AUDIO_BUS_GAINS.engineIdle + load * 0.075 + speedFrac * 0.035 + (boosting ? 0.025 : 0);
  const clamped = Math.min(AUDIO_BUS_GAINS.engineMax, Math.max(AUDIO_BUS_GAINS.engineIdle, raw));
  return clamped * ENGINE_MODE_SCALE[mode];
}

export function loadEngineAudioMode(): EngineAudioMode {
  try {
    const v = typeof window !== "undefined" ? window.localStorage.getItem(ENGINE_AUDIO_STORAGE_KEY) : null;
    if (v === "soft" || v === "low" || v === "off") return v;
  } catch { /* ignore */ }
  return "soft";
}

export function saveEngineAudioMode(mode: EngineAudioMode): void {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(ENGINE_AUDIO_STORAGE_KEY, mode);
  } catch { /* ignore */ }
}

/** 4-bus WebAudio mixer routed through a gentle DynamicsCompressorNode limiter with engine auto-ducking. */
export class AudioMixBus {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly limiter: DynamicsCompressorNode;
  readonly ambienceBus: GainNode;
  readonly foleyBus: GainNode;
  readonly sfxBus: GainNode;
  readonly engineBus: GainNode;
  private duckRemainingMs = 0;
  private engineMode: EngineAudioMode;
  private muted = false;
  private paused = false;

  constructor(ctx: AudioContext, initialMode: EngineAudioMode = loadEngineAudioMode()) {
    this.ctx = ctx;
    this.engineMode = initialMode;

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -14;
    this.limiter.knee.value = 12;
    this.limiter.ratio.value = 4;
    this.limiter.attack.value = 0.008;
    this.limiter.release.value = 0.16;

    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.limiter.connect(this.master).connect(ctx.destination);

    this.ambienceBus = ctx.createGain(); this.ambienceBus.gain.value = AUDIO_BUS_GAINS.ambience;
    this.foleyBus = ctx.createGain(); this.foleyBus.gain.value = AUDIO_BUS_GAINS.foley;
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = AUDIO_BUS_GAINS.sfx;
    this.engineBus = ctx.createGain(); this.engineBus.gain.value = AUDIO_BUS_GAINS.engineIdle * ENGINE_MODE_SCALE[initialMode];

    this.ambienceBus.connect(this.limiter);
    this.foleyBus.connect(this.limiter);
    this.sfxBus.connect(this.limiter);
    this.engineBus.connect(this.limiter);
  }

  getEngineMode(): EngineAudioMode { return this.engineMode; }

  setEngineMode(mode: EngineAudioMode): void {
    this.engineMode = mode;
    saveEngineAudioMode(mode);
  }

  cycleEngineMode(): EngineAudioMode {
    const idx = ENGINE_AUDIO_MODE_ORDER.indexOf(this.engineMode);
    const next = ENGINE_AUDIO_MODE_ORDER[(idx + 1) % ENGINE_AUDIO_MODE_ORDER.length];
    this.setEngineMode(next);
    return next;
  }

  setMuted(muted: boolean): void { this.muted = muted; this.syncMaster(); }
  setPaused(paused: boolean): void { this.paused = paused; this.syncMaster(); }

  private syncMaster(): void {
    this.master.gain.setTargetAtTime(this.muted || this.paused ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }

  /** Smoothly ducks engineBus by -6 dB (0.5x) and recovers over 250 ms. */
  duckEngine(durationMs = 380): void {
    const total = Math.max(120, durationMs) + ENGINE_DUCK_RECOVERY_MS;
    if (total > this.duckRemainingMs) this.duckRemainingMs = total;
  }

  getDuckMultiplier(): number {
    return computeDuckMultiplier(this.duckRemainingMs);
  }

  tick(dt: number, engineTargetGain: number): void {
    this.duckRemainingMs = Math.max(0, this.duckRemainingMs - dt * 1000);
    const duck = computeDuckMultiplier(this.duckRemainingMs);
    const finalEng = Math.min(AUDIO_BUS_GAINS.engineMax, Math.max(0, engineTargetGain * duck));
    this.engineBus.gain.setTargetAtTime(finalEng, this.ctx.currentTime, 0.07);
  }
}
