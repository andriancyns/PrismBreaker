/**
 * Procedural Web Audio arcade synthesizer for Prism Breaker.
 * Zero external asset dependencies; gracefully no-ops when AudioContext is unavailable or muted.
 */

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

export class ArcadeAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (this.muted || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay: number = 0
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(duration: number, gainPeak: number, highpassHz: number = 600): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.4));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = highpassHz;
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playPaddleHit(hitNorm: number): void {
    const jitter = 0.96 + Math.random() * 0.08;
    const base = (210 + Math.abs(hitNorm) * 90) * jitter;
    this.tone(base, base * 1.45, 0.075, 'triangle', 0.14);
    this.tone(base * 0.5, base * 0.4, 0.06, 'sine', 0.1);
  }

  public playWallHit(): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.tone(175 * jitter, 130 * jitter, 0.045, 'sine', 0.07);
  }

  public playBrickHit(combo: number, armored: boolean): void {
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, combo - 1));
    const jitter = 0.97 + Math.random() * 0.06;
    const freq = PENTATONIC_HZ[idx] * jitter;
    if (armored) {
      this.tone(freq * 0.65, freq * 0.5, 0.085, 'square', 0.085);
      this.tone(freq * 1.25, freq * 0.9, 0.06, 'triangle', 0.07);
    } else {
      this.tone(freq, freq * 1.18, 0.095, 'triangle', 0.12);
      this.tone(freq * 2, freq * 1.8, 0.055, 'sine', 0.05);
    }
  }

  public playExplosion(): void {
    this.tone(140, 38, 0.28, 'sawtooth', 0.17);
    this.tone(88, 32, 0.32, 'triangle', 0.18);
    this.noiseBurst(0.24, 0.16, 420);
  }

  public playLaser(): void {
    const jitter = 0.95 + Math.random() * 0.1;
    this.tone(920 * jitter, 260 * jitter, 0.08, 'sawtooth', 0.075);
  }

  public playPowerUp(kind: string): void {
    const notes =
      kind === 'multiball'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'laser'
          ? [392.0, 587.33, 880.0]
          : [440.0, 554.37, 659.25];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.04, 0.11, 'triangle', 0.11, i * 0.045);
    });
  }

  public playBossTelegraph(): void {
    this.tone(240, 620, 0.42, 'sine', 0.085);
  }

  public playBossHit(phaseBreak: boolean): void {
    if (phaseBreak) {
      this.tone(180, 55, 0.36, 'sawtooth', 0.18);
      this.noiseBurst(0.3, 0.18, 650);
    } else {
      this.tone(220, 110, 0.11, 'square', 0.11);
      this.tone(440, 320, 0.07, 'triangle', 0.08);
    }
  }

  public playBossDefeat(): void {
    const chord = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    this.noiseBurst(0.45, 0.2, 500);
    chord.forEach((n, i) => {
      this.tone(n, n * 1.02, 0.35, 'triangle', 0.11, i * 0.06);
    });
  }

  public playShieldBounce(): void {
    this.tone(320, 740, 0.16, 'sine', 0.14);
    this.tone(480, 960, 0.12, 'triangle', 0.08, 0.03);
  }

  public playLifeLost(): void {
    this.tone(260, 110, 0.22, 'sawtooth', 0.14);
    this.tone(180, 72, 0.32, 'triangle', 0.15, 0.1);
  }

  public playStageClear(): void {
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.01, 0.18, 'triangle', 0.11, i * 0.075);
    });
  }

  public playGameOver(): void {
    const notes = [329.63, 293.66, 246.94, 196.0];
    notes.forEach((n, i) => {
      this.tone(n, n * 0.94, 0.26, 'sawtooth', 0.1, i * 0.12);
    });
  }
}
