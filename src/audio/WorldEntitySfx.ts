/** Procedural SFX for world entities: crane, bay chime, wildlife, boulders, barricade, winch, boost & cargo. */
export class WorldEntitySfx {
  private readonly ctx: AudioContext;
  private readonly bus: GainNode;
  private readonly onDuck?: (ms: number) => void;
  private boostPopArmed = false;
  private reelAccum = 0;

  constructor(ctx: AudioContext, sfxBus: GainNode, onDuck?: (ms: number) => void) {
    this.ctx = ctx;
    this.onDuck = onDuck;
    this.bus = ctx.createGain();
    this.bus.gain.value = 1.0;
    this.bus.connect(sfxBus);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    g.connect(this.bus);
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    o.connect(g); o.start(t); o.stop(t + dur + 0.02);
  }

  private noise(dur: number, cutoff: number, vol: number, type: BiquadFilterType = "lowpass", delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const buf = this.ctx.createBuffer(1, Math.max(1, Math.floor(this.ctx.sampleRate * dur)), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 1.5);
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(cutoff, t);
    const g = this.ctx.createGain(); g.gain.value = vol;
    s.connect(f).connect(g).connect(this.bus); s.start(t);
  }

  playBayAlignedChime(): void {
    this.onDuck?.(380);
    this.tone("sine", 587.3, 587.3, 0.16, 0.08, 0);
    this.tone("sine", 880.0, 880.0, 0.22, 0.08, 0.08);
  }

  playCraneBeep(): void {
    this.onDuck?.(520);
    this.tone("square", 980, 980, 0.09, 0.032, 0);
    this.tone("square", 980, 980, 0.09, 0.032, 0.18);
  }

  playHydraulicHum(dur = 0.7): void {
    this.tone("sawtooth", 145, 195, dur, 0.022, 0);
    this.noise(dur, 480, 0.028, "bandpass", 0);
  }

  playHookClank(): void {
    this.tone("triangle", 620, 260, 0.12, 0.085, 0);
    this.tone("square", 1120, 440, 0.06, 0.04, 0.015);
  }

  playCargoDropThud(): void {
    this.tone("sine", 132, 42, 0.22, 0.16, 0);
    this.noise(0.14, 340, 0.08, "lowpass", 0);
  }

  playRatchetClick(): void {
    for (let i = 0; i < 3; i++) {
      this.tone("square", 860 - i * 40, 420, 0.035, 0.04, i * 0.065);
    }
  }

  playBearGrowl(): void {
    this.onDuck?.(620);
    this.tone("sawtooth", 84, 58, 0.55, 0.095, 0);
    this.noise(0.52, 240, 0.075, "lowpass", 0);
  }

  playStagBugle(): void {
    this.onDuck?.(600);
    this.tone("sawtooth", 440, 920, 0.28, 0.045, 0);
    this.tone("triangle", 920, 620, 0.34, 0.04, 0.24);
    this.noise(0.28, 1200, 0.032, "bandpass", 0.06);
  }

  playBarricadeShatter(): void {
    this.onDuck?.(500);
    this.noise(0.36, 720, 0.16, "bandpass", 0);
    this.tone("triangle", 155, 38, 0.2, 0.15, 0);
    for (let i = 0; i < 4; i++) {
      this.tone("triangle", 320 + Math.random() * 240, 140, 0.07, 0.05, 0.08 + i * 0.065);
    }
  }

  playRockfall(): void {
    this.onDuck?.(750);
    this.noise(0.75, 160, 0.18, "lowpass", 0);
    this.tone("sine", 78, 36, 0.5, 0.12, 0.04);
    this.noise(0.45, 420, 0.08, "bandpass", 0.22);
  }

  playWinchClink(): void {
    this.tone("square", 520, 980, 0.08, 0.05, 0);
  }

  tickWinchReel(dt: number, active: boolean): void {
    if (!active) { this.reelAccum = 0; return; }
    this.reelAccum += dt;
    if (this.reelAccum >= 0.12) {
      this.reelAccum = 0;
      this.tone("square", 320, 210, 0.025, 0.024, 0);
    }
  }

  updateBoost(boosting: boolean): void {
    if (boosting && !this.boostPopArmed) {
      this.boostPopArmed = true;
      this.tone("sine", 240, 680, 0.26, 0.045, 0);
    } else if (!boosting && this.boostPopArmed) {
      this.boostPopArmed = false;
      this.noise(0.11, 520, 0.075, "bandpass", 0);
    }
  }

  playCargoWobbleCreak(): void {
    this.tone("sawtooth", 142, 104, 0.11, 0.032, 0);
  }

  playCargoSpill(): void {
    this.onDuck?.(400);
    this.tone("triangle", 150, 48, 0.24, 0.14, 0);
    this.noise(0.28, 640, 0.11, "bandpass", 0.02);
  }
}
