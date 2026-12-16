import type { PhaseId } from '../arts/types';

/**
 * Zero-asset procedural WebAudio synthesizer for crisp PRTS UI clicks
 * and tactile Originium Arts sound feedback.
 */
export class SoundSynth {
  private ctx: AudioContext | null = null;
  public enabled = true;
  public volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playUiSwitch(phase?: PhaseId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const freqMap: Record<PhaseId, number> = {
      thermal: 480,
      cryo: 760,
      kinetic: 580,
      bio: 640,
    };
    const freq = phase ? freqMap[phase] : 620;
    this.tone(ctx, 'triangle', freq, freq * 1.25, 0.08, 0.25);
  }

  public playMelee(phase: PhaseId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const base = phase === 'kinetic' ? 160 : phase === 'cryo' ? 420 : 260;
    this.tone(ctx, 'sawtooth', base, base * 0.45, 0.12, 0.22);
  }

  public playCast(phase: PhaseId, heavy: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const dur = heavy ? 0.26 : 0.12;
    if (phase === 'thermal') {
      this.tone(ctx, 'sawtooth', heavy ? 220 : 340, 80, dur, heavy ? 0.4 : 0.24);
    } else if (phase === 'cryo') {
      this.tone(ctx, 'sine', heavy ? 980 : 820, 1420, dur, 0.28);
    } else if (phase === 'kinetic') {
      this.tone(ctx, 'square', heavy ? 150 : 240, heavy ? 420 : 480, dur, 0.22);
    } else {
      this.tone(ctx, 'triangle', 320, 680, dur, 0.25);
    }
  }

  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tone(ctx, 'sawtooth', 140, 32, 0.45, 0.5);
    this.noiseBurst(ctx, 0.35, 0.35);
  }

  public playShatter(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tone(ctx, 'triangle', 1400, 620, 0.18, 0.35);
    this.tone(ctx, 'sine', 1950, 980, 0.22, 0.28);
  }

  public playBounce(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tone(ctx, 'sine', 210, 640, 0.16, 0.32);
  }

  public playTacticalReflex(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tone(ctx, 'sine', 960, 240, 0.4, 0.4);
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainPeak: number
  ): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak * this.volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(ctx: AudioContext, duration: number, gainPeak: number): void {
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    const gain = ctx.createGain();
    gain.gain.value = gainPeak * this.volume;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }
}
