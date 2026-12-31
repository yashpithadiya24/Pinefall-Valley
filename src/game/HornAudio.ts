function withAudio(fn: (ctx: AudioContext, now: number) => void, closeMs = 420): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    fn(ctx, ctx.currentTime);
    window.setTimeout(() => void ctx.close(), closeMs);
  } catch {
    // Audio optional in headless or restricted contexts.
  }
}

export function playToyHorn(): void {
  withAudio((ctx, now) => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    gain.connect(ctx.destination);
    for (const freq of [330, 415]) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  }, 360);
}

export function playCargoThud(): void {
  withAudio((ctx, now) => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.15);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.17);
  }, 260);
}

export function playBridgeCreak(): void {
  withAudio((ctx, now) => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.linearRampToValueAtTime(68, now + 0.18);
    osc.frequency.linearRampToValueAtTime(84, now + 0.36);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.39);
  }, 480);
}

export function playMudSquelch(): void {
  withAudio((ctx, now) => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.065, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.22);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.26);
  }, 360);
}

export function playRockfallRumble(): void {
  withAudio((ctx, now) => {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.55), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(160, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
  }, 660);
}

export function playEcoChime(): void {
  withAudio((ctx, now) => {
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.07, now + i * 0.07 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.22);
      gain.connect(ctx.destination);
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      osc.connect(gain);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.24);
    });
  }, 520);
}

export function playBarricadeCrash(): void {
  withAudio((ctx, now) => {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.34), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 1.8);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filter = ctx.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.setValueAtTime(620, now); filter.Q.setValueAtTime(0.9, now);
    const gain = ctx.createGain(); gain.gain.setValueAtTime(0.18, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.33);
    src.connect(filter).connect(gain).connect(ctx.destination); src.start(now);
    const thud = ctx.createOscillator(); const tGain = ctx.createGain();
    thud.type = "triangle"; thud.frequency.setValueAtTime(160, now); thud.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    tGain.gain.setValueAtTime(0.16, now); tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    thud.connect(tGain).connect(ctx.destination); thud.start(now); thud.stop(now + 0.18);
  }, 420);
}
