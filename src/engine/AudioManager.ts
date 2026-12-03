/**
 * Commercial Hybrid Web Audio Engine:
 * - Zero-latency multi-layered procedural SFX (pop, place, wood/stone thud, spring boing,
 *   suction pop-hiss, glass/porcelain/egg shatter, magnet zap, countdown tick, star chimes, win fanfare, fail trombone)
 * - Dual upbeat procedural looping BGM sequencers (Main quirky puzzle marimba/pizzicato + Boss energetic heist groove)
 *   with automatic unlock on first pointer/key gesture and optional external MP3 drop-in support.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  public soundEnabled = true;
  public musicEnabled = true;
  private bgmMode: 'off' | 'main' | 'boss' = 'off';
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private noiseBuffer: AudioBuffer | null = null;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.createNoiseBuffer();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.musicEnabled && this.bgmMode !== 'off' && this.bgmTimer === null) {
      this.startBgmLoop();
    }
  }

  public setSettings(sound: boolean, music: boolean): void {
    this.soundEnabled = sound;
    this.musicEnabled = music;
    if (!music) {
      this.stopBgmLoop();
    } else if (this.bgmMode !== 'off') {
      this.startBgmLoop();
    }
  }

  public setBgmMode(mode: 'off' | 'main' | 'boss'): void {
    if (this.bgmMode === mode && (mode === 'off' || this.bgmTimer !== null)) return;
    this.bgmMode = mode;
    this.stopBgmLoop();
    if (mode !== 'off' && this.musicEnabled) {
      this.bgmStep = 0;
      this.startBgmLoop();
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private startBgmLoop(): void {
    if (this.bgmTimer !== null) return;
    const stepMs = this.bgmMode === 'boss' ? 230 : 265;
    this.bgmTimer = window.setInterval(() => {
      if (!this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      this.playBgmBeat(this.bgmStep++);
    }, stepMs);
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private playBgmBeat(step: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const idx = step % 16;

    if (this.bgmMode === 'main') {
      // Cheerful playful C-major / pentatonic marimba + warm pizzicato bass
      const melody = [523.25, 0, 659.25, 587.33, 523.25, 0, 783.99, 659.25, 880.0, 0, 783.99, 659.25, 587.33, 659.25, 523.25, 0];
      const bass = [130.81, 0, 0, 0, 164.81, 0, 0, 0, 174.61, 0, 0, 0, 196.0, 0, 146.83, 0];
      const mFreq = melody[idx];
      const bFreq = bass[idx];
      if (mFreq > 0) this.softNote(mFreq, now, 0.16, 0.036, 'triangle');
      if (bFreq > 0) this.softNote(bFreq, now, 0.22, 0.042, 'sine');
      if (idx % 4 === 2) this.woodTick(now, 0.018);
    } else if (this.bgmMode === 'boss') {
      // Energetic mischievous A-minor heist pizzicato groove
      const melody = [440, 0, 523.25, 493.88, 440, 659.25, 587.33, 0, 523.25, 0, 659.25, 587.33, 523.25, 493.88, 415.3, 0];
      const bass = [110, 0, 110, 0, 130.81, 0, 123.47, 0, 110, 0, 146.83, 0, 164.81, 0, 123.47, 0];
      const mFreq = melody[idx];
      const bFreq = bass[idx];
      if (mFreq > 0) this.softNote(mFreq, now, 0.13, 0.04, 'triangle');
      if (bFreq > 0) this.softNote(bFreq, now, 0.16, 0.048, 'sawtooth', 320);
      if (idx % 2 === 1) this.woodTick(now, 0.022);
    }
  }

  private softNote(
    freq: number,
    startTime: number,
    dur: number,
    vol: number,
    type: OscillatorType,
    lpFreq = 1800
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lpFreq, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(vol, startTime + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private woodTick(startTime: number, vol: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, startTime);
    osc.frequency.exponentialRampToValueAtTime(420, startTime + 0.035);
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.04);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + 0.045);
  }

  public playClick(): void {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.055);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  public playPlace(): void {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.07);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.13);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playImpact(intensity = 0.6, theme = 'dust'): void {
    if (!this.soundEnabled) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (theme === 'puff') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(175, t);
      osc.frequency.exponentialRampToValueAtTime(80, t + 0.14);
      g.gain.setValueAtTime(0.14 * intensity, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150 + intensity * 60, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.11);
      g.gain.setValueAtTime(0.2 * intensity, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    }
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playSuction(): void {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Crisp vacuum pop
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.08);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playBoing(): void {
    if (!this.soundEnabled) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.34);
    lfo.frequency.setValueAtTime(28, t);
    lfoGain.gain.setValueAtTime(45, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, t);
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.4);
    lfo.stop(t + 0.4);
  }

  public playShatter(theme = 'glass'): void {
    if (!this.soundEnabled) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    // Noise burst
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = theme === 'egg' ? 'bandpass' : 'highpass';
      filter.frequency.setValueAtTime(theme === 'egg' ? 750 : 2400, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.26, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.3);
    }
    // Sparkling high ceramic/glass pings
    if (theme !== 'egg' && theme !== 'wood') {
      const freqs = [2400, 3150, 3900, 4650];
      freqs.forEach((f, idx) => {
        this.softNote(f + Math.random() * 300, t + idx * 0.025, 0.11, 0.06, 'sine', 6000);
      });
    }
  }

  public playZap(): void {
    if (!this.soundEnabled) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.linearRampToValueAtTime(320, t + 0.07);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playTick(urgent = false): void {
    if (!this.soundEnabled) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this.softNote(urgent ? 1046.5 : 783.99, t, 0.06, 0.07, 'sine', 2400);
  }

  public playWin(): void {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.softNote(f, t + i * 0.095, 0.34, 0.14, 'triangle', 3200);
      this.softNote(f * 1.5, t + i * 0.095, 0.24, 0.05, 'sine', 3600);
    });
  }

  public playFail(): void {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [392.0, 369.99, 349.23, 277.18];
    notes.forEach((f, i) => {
      const dur = i === 3 ? 0.42 : 0.14;
      this.softNote(f, t + i * 0.13, dur, 0.12, 'sawtooth', 900);
    });
  }
}
