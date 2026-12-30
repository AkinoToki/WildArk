import type { PhaseId } from '../arts/types';
import type { ImpactEvent } from './ImpactEvent';

const key: Record<PhaseId, number> = { thermal: 480, cryo: 760, kinetic: 580, bio: 640 };
type Voice = 'sine' | 'triangle' | 'bandpass' | 'lowpass';

/** Offline-friendly Web Audio. All accents run on the audio clock even in tactical slow motion. */
export class SoundSynth {
  private ctx?: AudioContext;
  private bus!: DynamicsCompressorNode;
  private noise?: AudioBuffer;
  private readonly voices = new Set<AudioScheduledSourceNode>();
  private readonly lastContact = new Map<ImpactEvent['kind'], number>();
  private audible = true;
  public volume = 0.35;

  public get enabled(): boolean { return this.audible; }
  public set enabled(value: boolean) {
    this.audible = value;
    if (!value) this.reset();
  }

  /** Also cancel notes queued to play later, e.g. the echoes of a release. */
  public reset(): void {
    for (const voice of this.voices) voice.stop();
    this.voices.clear();
    this.lastContact.clear();
  }

  private ensureContext(): AudioContext | undefined {
    if (!this.enabled || this.volume <= 0 || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.bus = this.ctx.createDynamicsCompressor();
      this.bus.threshold.value = -10;
      this.bus.knee.value = 6;
      this.bus.ratio.value = 12;
      this.bus.attack.value = .002;
      this.bus.release.value = .11;
      const headroom = this.ctx.createGain();
      headroom.gain.value = .68;
      this.bus.connect(headroom).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Solenoid clack, then the switching surge as each relay closes.
   * Limit the distant repeats and share the normal mute/voice lifecycle. */
  public playRelay(hops:number, interval:number, release=false):void {
    const ctx=this.ensureContext();
    if(!ctx)return;
    const speed=release?.68:1;
    this.layer(ctx,'bandpass',4300*speed,610,.067,.31);
    this.layer(ctx,'triangle',493*speed,113,.078,.16,.018);
    if(release)return;
    for(let i=1;i<=Math.min(hops,6);i++) {
      const delay=i*interval;
      this.layer(ctx,'bandpass',2460,1460,.085,.17,delay);
      this.layer(ctx,'sine',123,99,.22,.19,delay,.015);
      this.layer(ctx,'sine',1154,1072,.16,.052,delay+.012);
    }
  }

  public playUiSwitch(phase?: PhaseId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const f = phase ? key[phase] : 620;
    this.layer(ctx, 'triangle', f, f * 1.25, .08, .24);
  }

  /** One short resolving interval at the actual high-arts threshold. */
  public playReady(phase: PhaseId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const f = key[phase];
    this.layer(ctx, 'sine', f * .75, f, .08, .16);
    this.layer(ctx, 'sine', f * 1.5, f * 1.5, .15, .13, .04);
  }

  /** A brief three-note answer from the old navigation lights. */
  public playPassage():void {
    const ctx=this.ensureContext();
    if(!ctx)return;
    for(const [i,f] of [293.66,440,659.25].entries()) {
      this.layer(ctx,'sine',f*.99,f,1.52,.14,.14+i*.25);
      this.layer(ctx,'sine',f*2,f*2,.51,.044,.16+i*.25);
    }
    this.layer(ctx,'sine',110,146.83,2.14,.12,.32);
  }

  public playWindup(kind: 'slug' | 'guard'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const f = kind === 'slug' ? 420 : 185;
    this.layer(ctx, 'triangle', f, f * 1.9, .18, .27);
    this.layer(ctx, 'sine', f * 2, f * 2.5, .16, .17, .08);
  }

  public playLungeLock() {
    const ctx=this.ensureContext();
    if (!ctx) return;
    this.layer(ctx,'bandpass',4700,1950,.055,.18);
    this.layer(ctx,'triangle',640,1170,.092,.18,.019);
  }

  public playCarapace(ice:boolean,face:boolean) {
    const ctx=this.ensureContext();
    if (!ctx) return;
    this.layer(ctx,'bandpass',ice ? 6300 : 2400,face ? 410 : 1600,face ? .11 : .07,face ? .48 : .19);
    if (!face) return;
    this.layer(ctx,'triangle',208,53,.14,.32);
    this.layer(ctx,'sine',ice ? 1340 : 570,ice ? 963 : 265,.16,.14,.022);
  }

  public playMelee(phase: PhaseId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const f = key[phase];
    this.layer(ctx, 'bandpass', f * 4, 330, .18, .52, 0, .025);
    this.layer(ctx, 'triangle', f * .54, 76, .13, .14, .012);
  }

  public playCast(phase: PhaseId, heavy: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const d = heavy ? .26 : .13;
    switch (phase) {
      case 'thermal':
        this.layer(ctx, 'bandpass', 1100, 3900, d, .39);
        this.layer(ctx, 'triangle', heavy ? 220 : 340, 85, d, .24);
        break;
      case 'cryo':
        this.layer(ctx, 'bandpass', 6600, 2400, d, .25);
        this.layer(ctx, 'sine', 1020, 1370, d, .16);
        this.layer(ctx, 'sine', 1940, 2050, d * 1.15, .085, .043);
        if (heavy) this.layer(ctx, 'sine', 2680, 2660, .28, .064, .09);
        break;
      case 'kinetic':
        this.layer(ctx, 'triangle', 174, 466, d, .23);
        this.layer(ctx, 'sine', 350, 930, d, .095, .014);
        break;
      case 'bio':
        this.layer(ctx, 'bandpass', 510, 3200, d * 1.5, .32, 0, .045);
        this.layer(ctx, 'sine', 315, 330, d, .21);
        this.layer(ctx, 'sine', 465, 495, d, .14, d * .38);
        if (heavy) this.layer(ctx, 'sine', 640, 660, .35, .11, .182, .022);
        break;
    }
  }

  /** World contacts are independent of the local swing or cast. Merge simultaneous debris. */
  public playImpact(e: ImpactEvent, distance: number): void {
    if (e.kind === 'cast' || e.kind === 'reflex' || e.kind === 'shatter') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const since = ctx.currentTime - (this.lastContact.get(e.kind) ?? -Infinity);
    if (since < .03) return;
    this.lastContact.set(e.kind, ctx.currentTime);
    const s = e.strength;
    const volume = (.38 + .62 * s) / (1 + (distance / 18) ** 2);
    const gain = volume * (since < .22 ? .74 : 1);
    switch (e.kind) {
      case 'hurt':
        this.layer(ctx, 'bandpass', 1450, 285, .13, .63 * gain);
        this.layer(ctx, 'sine', 185, 56, .18, .46 * gain);
        this.layer(ctx, 'triangle', 435, 222, .15, .17 * gain, .045);
        break;
      case 'charge': {
        // Rising resonator follows the stored power, including charge from chain reactions.
        const f = 290 * 2 ** (1.6 * s);
        this.layer(ctx, 'triangle', f * 1.2, f, .105, .27 * gain);
        this.layer(ctx, 'sine', f * 2, f * 2, .22, .12 * gain, .018);
        if (s >= .99) this.layer(ctx, 'sine', f * 1.5, f * 1.5, .48, .16 * gain, .081);
        break;
      }
      case 'release':
        this.layer(ctx, 'bandpass', 4600, 620, .38, .58 * gain);
        this.layer(ctx, 'sine', 248, 54, .46, .56 * gain);
        this.layer(ctx, 'triangle', 890, 220, .3, .14 * gain, .045);
        if (s >= .99) this.layer(ctx, 'lowpass', 690, 96, .74, .88 * gain, .104, .03);
        break;
      case 'reflect':
        this.layer(ctx, 'bandpass', 6700, 1300, .076, .57 * gain);
        this.layer(ctx, 'sine', 1250, 1200, .26, .24 * gain);
        this.layer(ctx, 'sine', 2330, 2320, .31, .12 * gain, .016);
        break;
      case 'explosion':
        this.playExplosion(gain);
        break;
      case 'returnHit':
      case 'melee':
      case 'land': {
        const landing = e.kind === 'land';
        const length = e.kind === 'melee' ? .14 : .36;
        this.layer(ctx, 'sine', landing ? 105 : 202, 48, length, .46 * gain);
        this.layer(ctx, 'lowpass', landing ? 1240 : 3600, 280, length * .7, .68 * gain);
        if (landing) this.layer(ctx, 'bandpass', 720, 340, .31, .32 * gain, .066, .03);
        break;
      }
    }
  }

  public playExplosion(gain = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Initial snap, descending pressure, then warm low debris and late grit.
    this.layer(ctx, 'lowpass', 5400, 680, .15, .82 * gain);
    this.layer(ctx, 'sine', 156, 36, .56, .62 * gain);
    this.layer(ctx, 'lowpass', 1080, 120, 1.28, 1.2 * gain, .036, .036);
    this.layer(ctx, 'bandpass', 3600, 870, .52, .22 * gain, .14, .022);
  }

  public playAstraPhase(phase: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Descend into the well, then invert the interval as the star ring opens.
    const notes = phase === 2 ? [1175, 880, 587, 440] : [440, 659, 880, 1319];
    notes.forEach((f, i) => {
      this.layer(ctx, 'sine', f, f * .998, .88, .13, i * .115, .012);
      this.layer(ctx, 'triangle', f * 2.01, f * 2, .28, .036, i * .115);
    });
  }

  public playStarBolt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.layer(ctx, 'bandpass', 4700, 930, .13, .13);
    this.layer(ctx, 'sine', 880, 1760, .105, .18);
    this.layer(ctx, 'triangle', 2637, 2618, .21, .042, .042);
  }

  public playSingularity(overload: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (overload) {
      this.layer(ctx, 'bandpass', 270, 4200, .105, .46);
      this.layer(ctx, 'sine', 172, 38, .64, .68, .225);
      this.layer(ctx, 'lowpass', 1800, 120, .85, .76, .228);
      this.layer(ctx, 'triangle', 1700, 1090, .52, .12, .247);
    } else {
      this.layer(ctx, 'sine', 108, 55, 1.4, .46, 0, .08);
      this.layer(ctx, 'sine', 113, 59, 1.3, .28, .01, .08);
      this.layer(ctx, 'triangle', 1320, 660, .48, .09);
    }
  }

  public playShatter(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.layer(ctx, 'bandpass', 7400, 890, .28, .42);
    this.layer(ctx, 'triangle', 1400, 620, .18, .19);
    this.layer(ctx, 'sine', 1950, 980, .22, .14, .023);
    this.layer(ctx, 'sine', 2430, 2350, .24, .08, .092);
  }

  /** An indoor record uses the shared master volume, mute and voice budget. */
  public playRecordNote(hz: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.layer(ctx, 'sine', hz * 1.003, hz, .38, .16, 0, .016);
    this.layer(ctx, 'triangle', hz * 2, hz * 2, .15, .022);
  }

  public playBounce(): void {
    const ctx = this.ensureContext();
    if (ctx) this.layer(ctx, 'sine', 210, 640, .16, .32);
  }

  public playTacticalReflex(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.layer(ctx, 'bandpass', 5900, 240, .45, .37, 0, .016);
    this.layer(ctx, 'sine', 960, 240, .42, .19);
    this.layer(ctx, 'sine', 165, 65, .52, .24, .085, .046);
  }

  /** Oscillator or swept noise, with a common attack and exponential release. */
  private layer(ctx: AudioContext, type: Voice, from: number, to: number,
    duration: number, peak: number, delay = 0, attack = .004): void {
    if (this.voices.size >= 32) return;
    const t = ctx.currentTime + delay;
    const amp = ctx.createGain();
    const end = t + duration;
    let voice: AudioScheduledSourceNode;
    let frequency: AudioParam;
    if (type === 'lowpass' || type === 'bandpass') {
      if (!this.noise) {
        this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.Q.value = type === 'lowpass' ? -2 : .75;
      src.connect(filter).connect(amp);
      voice = src;
      frequency = filter.frequency;
    } else {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.connect(amp);
      voice = osc;
      frequency = osc.frequency;
    }
    frequency.setValueAtTime(from, t);
    frequency.exponentialRampToValueAtTime(to, end);
    const level = peak * this.volume;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(level, t + attack);
    amp.gain.exponentialRampToValueAtTime(Math.max(.00001, level * .006), end);
    amp.gain.linearRampToValueAtTime(0, end + .004);
    amp.connect(this.bus);
    this.voices.add(voice);
    voice.onended = () => {
      this.voices.delete(voice);
      voice.disconnect();
      amp.disconnect();
    };
    voice.start(t);
    voice.stop(end + .005);
  }
}
