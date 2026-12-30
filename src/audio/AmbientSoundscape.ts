import { computeAmbientMix } from "./AudioMath.ts";

/** Continuous procedural forest floor, alpine elevation wind, spatial river/waterfall & storm audio. */
export class AmbientSoundscape {
  private readonly ctx: AudioContext;
  private readonly bus: GainNode;
  private readonly forestGain: GainNode;
  private readonly alpineFilter: BiquadFilterNode;
  private readonly alpineGain: GainNode;
  private readonly riverGain: GainNode;
  private readonly wfGain: GainNode;
  private readonly rainGain: GainNode;
  private readonly sources: AudioBufferSourceNode[] = [];
  private birdTimer = 2.5;
  private woodpeckerTimer = 8.0;
  private thunderTimer = 11.0;

  constructor(ctx: AudioContext, master: GainNode, pinkBuf: AudioBuffer, whiteBuf: AudioBuffer) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 1.0;
    this.bus.connect(master);

    // Forest floor pine needle wind bed
    const fSrc = ctx.createBufferSource(); fSrc.buffer = pinkBuf; fSrc.loop = true;
    const fFilter = ctx.createBiquadFilter(); fFilter.type = "bandpass"; fFilter.frequency.value = 340; fFilter.Q.value = 0.6;
    this.forestGain = ctx.createGain(); this.forestGain.gain.value = 0.04;
    fSrc.connect(fFilter).connect(this.forestGain).connect(this.bus); fSrc.start();

    // High-elevation alpine wind whistle
    const aSrc = ctx.createBufferSource(); aSrc.buffer = pinkBuf; aSrc.loop = true;
    this.alpineFilter = ctx.createBiquadFilter(); this.alpineFilter.type = "bandpass"; this.alpineFilter.frequency.value = 620; this.alpineFilter.Q.value = 2.4;
    this.alpineGain = ctx.createGain(); this.alpineGain.gain.value = 0.015;
    aSrc.connect(this.alpineFilter).connect(this.alpineGain).connect(this.bus); aSrc.start();

    // Spatial rushing river
    const rSrc = ctx.createBufferSource(); rSrc.buffer = pinkBuf; rSrc.loop = true;
    const rFilter = ctx.createBiquadFilter(); rFilter.type = "lowpass"; rFilter.frequency.value = 540;
    this.riverGain = ctx.createGain(); this.riverGain.gain.value = 0;
    rSrc.connect(rFilter).connect(this.riverGain).connect(this.bus); rSrc.start();

    // Roaring waterfall mist
    const wSrc = ctx.createBufferSource(); wSrc.buffer = pinkBuf; wSrc.loop = true;
    const wFilter = ctx.createBiquadFilter(); wFilter.type = "bandpass"; wFilter.frequency.value = 410; wFilter.Q.value = 0.45;
    this.wfGain = ctx.createGain(); this.wfGain.gain.value = 0;
    wSrc.connect(wFilter).connect(this.wfGain).connect(this.bus); wSrc.start();

    // Dusk Rainstorm patter
    const rainSrc = ctx.createBufferSource(); rainSrc.buffer = whiteBuf; rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter(); rainFilter.type = "highpass"; rainFilter.frequency.value = 1450;
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.bus); rainSrc.start();

    this.sources.push(fSrc, aSrc, rSrc, wSrc, rainSrc);
  }

  update(dt: number, elevationY: number, riverDistM: number, waterfallDistM: number, stormActive: boolean): void {
    const mix = computeAmbientMix(elevationY, riverDistM, waterfallDistM, stormActive);
    const now = this.ctx.currentTime;
    this.forestGain.gain.setTargetAtTime(mix.forestGain, now, 0.25);
    this.alpineGain.gain.setTargetAtTime(mix.alpineGain, now, 0.3);
    this.alpineFilter.frequency.setTargetAtTime(mix.alpineFreqHz, now, 0.35);
    this.riverGain.gain.setTargetAtTime(mix.riverGain, now, 0.18);
    this.wfGain.gain.setTargetAtTime(mix.waterfallGain, now, 0.18);
    this.rainGain.gain.setTargetAtTime(mix.rainGain, now, 0.35);

    if (mix.birdChanceScale > 0.2) {
      this.birdTimer -= dt * mix.birdChanceScale;
      if (this.birdTimer <= 0) {
        this.birdTimer = 3.2 + Math.random() * 5.8;
        this.playBirdChirp();
      }
      this.woodpeckerTimer -= dt * mix.birdChanceScale;
      if (this.woodpeckerTimer <= 0) {
        this.woodpeckerTimer = 11.0 + Math.random() * 14.0;
        this.playWoodpecker();
      }
    }

    if (stormActive) {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = 12.0 + Math.random() * 15.0;
        this.playDistantThunder();
      }
    }
  }

  private playBirdChirp(): void {
    const now = this.ctx.currentTime;
    const base = 1900 + Math.random() * 1300;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.12;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.exponentialRampToValueAtTime(0.018, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.095);
      g.connect(this.bus);
      const o = this.ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * (1.28 + Math.random() * 0.18), t + 0.085);
      o.connect(g);
      o.start(t); o.stop(t + 0.1);
    }
  }

  private playWoodpecker(): void {
    const now = this.ctx.currentTime;
    const taps = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < taps; i++) {
      const t = now + i * 0.075;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.exponentialRampToValueAtTime(0.015, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.042);
      g.connect(this.bus);
      const o = this.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(760 + Math.random() * 90, t);
      o.frequency.exponentialRampToValueAtTime(340, t + 0.038);
      o.connect(g);
      o.start(t); o.stop(t + 0.045);
    }
  }

  private playDistantThunder(): void {
    const now = this.ctx.currentTime;
    const dur = 2.6;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const u = i / data.length;
      const env = Math.sin(Math.min(1, u * 4.5) * Math.PI * 0.5) * Math.pow(1 - u, 1.8);
      last = (last + 0.06 * (Math.random() * 2 - 1)) / 1.06;
      data[i] = last * env * 2.5;
    }
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 135;
    const g = this.ctx.createGain(); g.gain.value = 0.24;
    src.connect(lp).connect(g).connect(this.bus);
    src.start(now);
  }

  dispose(): void {
    for (const s of this.sources) { try { s.stop(); } catch { /* ignore */ } }
    this.sources.length = 0;
  }
}
