// Procedural Web Audio API retro arcade sound synthesizer
// + Non-invasive 90s Mortal Kombat Synthwave Battle BGM
// + Subtle crisp Arcade Announcer Voice (zero external audio files, zero cost!)

const MUSIC_MUTE_KEY = 'kombat_goals_music_muted';

const ANNOUNCER_LINES = {
  round1: 'Round One',
  round2: 'Round Two',
  final: 'Final Round',
  fight: 'Fight!',
  finish_him: 'Finish Him!',
  fatality: 'Fatality!',
  ko: 'Knockout!',
  flawless: 'Flawless Victory!',
  breaker: 'Breaker!',
  impressive: 'Impressive!',
  superb: 'Superb!',
  get_over_here: 'Get over here!',
  toasty: 'Toasty!',
};

// Classic 90s Mortal Kombat Techno-Arcade riff (driving A-minor / Phrygian pulse!)
const BGM_BASS_NOTES = [
  110, 110, 130.81, 110, 146.83, 110, 164.81, 146.83,
  130.81, 130.81, 164.81, 130.81, 98.0, 98.0, 123.47, 110,
];
const BGM_LEAD_NOTES = [
  440, 0, 523.25, 440, 587.33, 440, 659.25, 587.33,
  523.25, 0, 659.25, 523.25, 392.0, 440, 493.88, 0,
];

class ArcadeSound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicMuted = false;
    try {
      this.musicMuted = localStorage.getItem(MUSIC_MUTE_KEY) === '1';
    } catch {}
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmActive = false;
    this.lastAnnounceAt = 0;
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
    if (this.muted) {
      this.stopBattleBgm(false);
      this.cancelSpeech();
    } else if (this.bgmActive && !this.musicMuted) {
      this._scheduleBgmLoop();
    }
  }

  isMusicMuted() {
    return this.musicMuted;
  }

  setMusicMuted(val) {
    this.musicMuted = Boolean(val);
    try {
      localStorage.setItem(MUSIC_MUTE_KEY, this.musicMuted ? '1' : '0');
    } catch {}
    if (this.musicMuted) {
      this._clearBgmTimer();
    } else if (this.bgmActive && !this.muted) {
      this._scheduleBgmLoop();
    }
  }

  cancelSpeech() {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {}
  }

  // Non-invasive low-volume arcade announcer voice (never spams or overlaps!)
  announce(cue) {
    if (this.muted) return;
    const text = ANNOUNCER_LINES[cue];
    if (!text) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const now = Date.now();
    // Critical cues always play; throttle rapid consecutive calls gently
    const critical = cue === 'fight' || cue === 'finish_him' || cue === 'fatality';
    if (!critical && now - this.lastAnnounceAt < 500) return;
    this.lastAnnounceAt = now;

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.pitch = cue === 'fatality' || cue === 'finish_him' ? 0.58 : 0.72;
      utter.rate = cue === 'fight' ? 1.05 : 0.92;
      utter.volume = 0.48; // intentionally gentle & non-invasive!

      const voices = window.speechSynthesis.getVoices?.() || [];
      const enVoice =
        voices.find((v) => /^en[-_](US|GB)/i.test(v.lang) && /male|daniel|david|alex|google/i.test(v.name)) ||
        voices.find((v) => /^en/i.test(v.lang));
      if (enVoice) utter.voice = enVoice;

      window.speechSynthesis.speak(utter);
    } catch {}
  }

  _clearBgmTimer() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  _playBgmStep() {
    if (this.muted || this.musicMuted) return;
    const ctx = this.ensure();
    if (!ctx || ctx.state !== 'running') return;

    const step = this.bgmStep % 16;
    this.bgmStep += 1;
    const now = ctx.currentTime;

    // Warm low-pass filtered bass pulse (super subtle, non-invasive gain ~0.032)
    const bassFreq = BGM_BASS_NOTES[step];
    if (bassFreq) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassFreq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    // Subtle synthwave arpeggio accent (gain ~0.016)
    const leadFreq = BGM_LEAD_NOTES[step];
    if (leadFreq) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(leadFreq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1200, now);
      gain.gain.setValueAtTime(0.016, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    // Soft rhythmic kick thump on beats 0, 4, 8, 12
    if (step % 4 === 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(105, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
      gain.gain.setValueAtTime(0.042, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    }
  }

  _scheduleBgmLoop() {
    this._clearBgmTimer();
    // 132 BPM 8th-note groove (~227ms per step)
    this.bgmTimer = setInterval(() => this._playBgmStep(), 227);
  }

  startBattleBgm() {
    this.bgmActive = true;
    this.bgmStep = 0;
    if (this.muted || this.musicMuted) return;
    this.ensure();
    this._scheduleBgmLoop();
  }

  stopBattleBgm(markInactive = true) {
    if (markInactive) this.bgmActive = false;
    this._clearBgmTimer();
    if (markInactive) this.cancelSpeech();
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
    this.noise(0.07, 0.11);
    this.tone(220, 0.07, 'triangle', 0.09, 70);
  }

  kick() {
    this.noise(0.11, 0.14);
    this.tone(180, 0.11, 'sawtooth', 0.1, 45);
  }

  uppercut() {
    this.noise(0.14, 0.15);
    this.tone(170, 0.18, 'sawtooth', 0.11, 560);
    this.tone(320, 0.12, 'square', 0.07, 780, 0.05);
  }

  sweep() {
    this.noise(0.11, 0.12);
    this.tone(290, 0.13, 'triangle', 0.09, 65);
  }

  dash() {
    this.noise(0.06, 0.06);
    this.tone(540, 0.06, 'sine', 0.045, 220);
  }

  roundhouse() {
    this.noise(0.13, 0.14);
    this.tone(260, 0.16, 'sawtooth', 0.11, 52);
    this.tone(420, 0.1, 'triangle', 0.07, 180, 0.03);
  }

  slam() {
    this.noise(0.22, 0.17);
    this.tone(115, 0.24, 'sawtooth', 0.13, 34);
    this.tone(72, 0.28, 'sine', 0.14, 28, 0.04);
  }

  breaker() {
    this.noise(0.18, 0.16);
    this.tone(240, 0.22, 'sawtooth', 0.12, 920);
    this.tone(880, 0.18, 'square', 0.08, 220, 0.06);
  }

  iceShatter() {
    this.noise(0.12, 0.12);
    [1320, 1760, 2093, 2637].forEach((f, idx) => {
      this.tone(f, 0.08, 'triangle', 0.075, f * 0.72, idx * 0.025);
    });
  }

  teleport() {
    this.tone(180, 0.14, 'sine', 0.08, 1240);
    this.tone(1100, 0.12, 'triangle', 0.06, 220, 0.08);
  }

  toasty() {
    this.tone(784, 0.07, 'square', 0.08, 1046);
    this.tone(1318, 0.16, 'square', 0.09, 1568, 0.07);
    this.announce('toasty');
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
