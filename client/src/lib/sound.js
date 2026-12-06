// Procedural Web Audio API retro arcade sound synthesizer (zero external audio files)

class ArcadeSound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(val) {
    this.muted = Boolean(val);
  }

  tone(freq, duration, type = 'square', gainVal = 0.08, endFreq = null, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  noise(duration = 0.12, gainVal = 0.1, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  click() {
    this.tone(620, 0.045, 'square', 0.05, 880);
  }

  coin() {
    this.tone(987, 0.08, 'square', 0.07);
    this.tone(1318, 0.22, 'square', 0.07, null, 0.075);
  }

  goalComplete() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => this.tone(n, 0.11, 'square', 0.075, null, i * 0.075));
  }

  upgradeBuy() {
    const notes = [330, 440, 587, 880, 1174];
    notes.forEach((n, i) => this.tone(n, 0.09, 'sawtooth', 0.06, null, i * 0.055));
  }

  downgrade() {
    this.tone(360, 0.18, 'sawtooth', 0.09, 170, 0);
    this.tone(240, 0.22, 'sawtooth', 0.09, 95, 0.16);
    this.tone(150, 0.32, 'square', 0.09, 55, 0.34);
  }

  punch() {
    this.noise(0.07, 0.12);
    this.tone(220, 0.07, 'triangle', 0.1, 70);
  }

  kick() {
    this.noise(0.11, 0.15);
    this.tone(180, 0.11, 'sawtooth', 0.11, 45);
  }

  block() {
    this.tone(720, 0.06, 'square', 0.06, 420);
  }

  special() {
    this.tone(280, 0.18, 'sawtooth', 0.09, 980);
    this.tone(560, 0.22, 'square', 0.07, 190, 0.08);
    this.noise(0.14, 0.09, 0.05);
  }

  fightGong() {
    this.tone(110, 0.55, 'sawtooth', 0.12, 55);
    this.tone(220, 0.45, 'square', 0.08, 110, 0.02);
    this.noise(0.25, 0.1);
  }

  finishHim() {
    this.tone(185, 0.25, 'sawtooth', 0.1, 130);
    this.tone(130, 0.45, 'sawtooth', 0.11, 65, 0.22);
  }

  fatality() {
    this.noise(0.45, 0.18);
    this.tone(120, 0.65, 'sawtooth', 0.14, 32);
    this.tone(620, 0.15, 'square', 0.08, 120, 0.1);
    this.tone(88, 0.5, 'square', 0.12, 42, 0.28);
  }

  victory() {
    const fanfare = [523, 659, 784, 659, 1046];
    const times = [0, 0.11, 0.22, 0.34, 0.45];
    fanfare.forEach((f, i) => this.tone(f, i === 4 ? 0.35 : 0.1, 'square', 0.08, null, times[i]));
  }
}

export const sfx = new ArcadeSound();
