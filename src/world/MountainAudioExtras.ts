/** Procedural echoing mountain air-horn, cliff edge gravel crumble & mirror-scrape cheer SFX. */
export class MountainAudioExtras {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private lastCrumbleMs = 0;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    } catch { /* headless */ }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  /** Dual-tone mountain air-horn with canyon slapback echo (louder when closer). */
  playMountainHorn(kind: "player" | "bus" | "van", distM = 0, isEcho = false): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + (isEcho ? 0.34 : 0);
    const atten = kind === "player" ? 1.0 : Math.max(0.18, Math.min(1.0, 1 - distM / 115));
    const freqs = kind === "bus" ? [232, 290] : kind === "van" ? [340, 428] : [305, 384];
    const dur = kind === "bus" ? 0.56 : 0.34;
    const taps = isEcho ? [0, 0.38] : [0, 0.34, 0.72];

    taps.forEach((delay, tapIdx) => {
      const vol = 0.14 * atten * Math.pow(0.42, tapIdx);
      const t0 = now + delay;
      const master = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = tapIdx === 0 ? 1850 : 950;
      master.gain.setValueAtTime(0.0001, t0);
      master.gain.linearRampToValueAtTime(vol, t0 + 0.035);
      master.gain.setValueAtTime(vol * 0.9, t0 + dur * 0.72);
      master.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      lp.connect(master);
      master.connect(ctx.destination);
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = kind === "bus" ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(f, t0);
        osc.connect(lp);
        osc.start(t0);
        osc.stop(t0 + dur + 0.04);
      }
    });
  }

  /** Loose gravel crumbling off the cliff lip. */
  playEdgeCrumble(): void {
    if (this.muted || !this.ctx || !this.noiseBuf) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCrumbleMs < 240) return;
    this.lastCrumbleMs = nowMs;

    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1150, t0);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.11, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + 0.30);
  }

  /** Fading doppler horn tumble when an NPC plunges off the sheer mountain cliff! */
  playCliffFallHorn(kind: "bus" | "van"): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const startFreq = kind === "bus" ? 260 : 380;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.16, t0 + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.6);
    g.connect(ctx.destination);
    for (const mult of [1.0, 1.24]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(startFreq * mult, t0);
      osc.frequency.exponentialRampToValueAtTime(startFreq * mult * 0.42, t0 + 1.5);
      osc.connect(g);
      osc.start(t0);
      osc.stop(t0 + 1.65);
    }
  }

  /** Crisp celebratory arpeggio chime on near-miss Mirror Scrape! */
  playMirrorScrapeCheer(): void {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const s = t0 + i * 0.045;
      osc.frequency.setValueAtTime(freq, s);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.linearRampToValueAtTime(0.12, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.24);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(s);
      osc.stop(s + 0.26);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.noiseBuf = null;
  }
}
