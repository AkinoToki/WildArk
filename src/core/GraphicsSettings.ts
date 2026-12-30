export type GraphicsSettings = {
  pixels: 'off' | 'fine' | 'bold' | 'table';
  resolution: 'auto' | '720' | '1080' | 'native';
  fps: 0 | 30 | 60 | 90 | 120;
  gi: boolean;
  high: boolean;
  clouds: boolean;
  motion: 0 | .5 | 1;
  fov: 60 | 72;
  steady: boolean;
  pointer: 'context' | 'auto' | 'free';
};

const storageKey = 'wildark.graphics.v1';

export function defaultGraphics(lowPower: boolean, reducedMotion: boolean): GraphicsSettings {
  return {
    pixels: 'table', resolution: 'auto', fps: 0, gi: false, high: !lowPower, clouds: true,
    motion: reducedMotion ? 0 : 1, fov: 60, steady: false, pointer: 'context',
  };
}

export function loadGraphics(defaults: GraphicsSettings): GraphicsSettings {
  const settings = { ...defaults };
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return settings;
    const read = <K extends keyof GraphicsSettings>(key: K, choices: GraphicsSettings[K][]) => {
      if (choices.includes(data[key])) settings[key] = data[key];
    };
    read('pixels', ['off', 'fine', 'bold', 'table']);
    read('resolution', ['auto', '720', '1080', 'native']);
    read('fps', [0, 30, 60, 90, 120]);
    read('motion', [0, .5, 1]);
    read('pointer', ['context', 'auto', 'free']);
    read('fov', [60, 72]);
    for (const key of ['gi', 'high', 'clouds', 'steady'] as const) read(key, [true, false]);
  } catch {
    // Local file origins can deny storage. Keep the session playable.
  }
  return settings;
}

export function saveGraphics(settings: GraphicsSettings): void {
  try { localStorage.setItem(storageKey, JSON.stringify(settings)); }
  catch { /* Quota or security restrictions only disable persistence. */ }
}

/** Rendering deadlines are in rAF milliseconds. Carry the fractional refresh
 * over to the next deadline (e.g. 60 fps on a 144 Hz display). */
export class FramePacer {
  private deadline = 0;
  private cap = 0;

  reset() { this.cap = 0; }

  accept(nowMs: number, cap: GraphicsSettings['fps']): boolean {
    if (!Number.isFinite(nowMs)) return false;
    if (!cap) {
      this.reset();
      return true;
    }
    const interval = 1000 / cap;
    // On a changed limit, a clock reset or a missed full interval, start
    // from now. Never render extra frames to repay time spent in another tab.
    if (cap !== this.cap || nowMs < this.deadline - interval - .5 || nowMs >= this.deadline + interval) {
      this.cap = cap;
      this.deadline = nowMs + interval;
      return true;
    }
    if (nowMs + .5 < this.deadline) return false;
    this.deadline += interval;
    return true;
  }
}

/** The camera follows the CSS aspect ratio. Only the drawing buffer and its
 * dependent passes use this scale. Never persist a transient Auto choice. */
export class RenderScale {
  private auto = false;
  private maximum = 1;
  private minimum = .75;
  private ratio = 1;
  private load = 1;
  private pressure = 0;
  private cap = 0;

  get maxDpr() { return this.maximum; }

  /** Forget frames from the previous workload, keeping the current resolution. */
  resetTiming() {
    this.load = 1;
    this.pressure = 0;
  }

  resize(mode: GraphicsSettings['resolution'], width: number, height: number, dpr: number, maxDimension: number): number {
    const w = Math.max(1, width), h = Math.max(1, height);
    const native = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
    const limit = Math.max(1, maxDimension) / Math.max(w, h);
    this.auto = mode === 'auto';
    this.resetTiming();
    // WebGLRenderer floors both dimensions. Guard against a requested 720
    // lines becoming 719 through floating point division and multiplication.
    let wanted = native;
    // The 2.4 MP budget is soft on large displays. Only a hard GPU limit
    // may force Auto below 0.75 (e.g. a window spanning several monitors).
    if (this.auto) wanted = Math.max(.75, Math.min(native, 1.5, Math.sqrt(2_400_000 / (w*h))));
    if (mode === '720' || mode === '1080') {
      wanted = Number(mode) / h;
      if (wanted*h < Number(mode)) wanted *= 1 + Number.EPSILON;
    }
    const onePixel = 1 / Math.min(w,h);
    this.ratio = this.maximum = Math.min(limit, Math.max(wanted, onePixel));
    this.minimum = Math.min(this.maximum, Math.max(.75, onePixel));
    return this.ratio;
  }

  /** Sample the real interval between rendered frames, in seconds. */
  sample(dt: number, cap: GraphicsSettings['fps']): number | undefined {
    if (!this.auto) return;
    if (this.cap !== cap) {
      this.cap = cap;
      this.resetTiming();
    }
    if (!Number.isFinite(dt) || dt <= 0 || dt > .5) return;
    // A deliberate 30 fps limit must not count as GPU pressure. Above 60,
    // keep the same 60 fps quality target even on high-refresh monitors.
    const budget = 1 / Math.min(60, cap || 60);
    // Exponentially weighted frame time, capped so one chunk upload or
    // shader compilation cannot send the drawing buffer down a tier.
    this.load += (Math.min(2, dt / budget) - this.load) / 12;
    // Require sustained pressure. Rate-limit buffer reallocations, restoring
    // resolution more slowly than we shed it on entering a dense region.
    const weight = Math.min(dt, .1);
    if (this.load > 1.2) this.pressure = Math.max(0, this.pressure) + weight;
    else if (this.load < 1.04) this.pressure = Math.min(0, this.pressure) - weight;
    else this.pressure = 0;
    if (this.pressure < .45 && this.pressure > -1.25) return;
    const next = this.pressure > 0 ? Math.max(this.minimum, this.ratio - .05)
      : Math.min(this.maximum, this.ratio + .025);
    this.resetTiming();
    if (Math.abs(next - this.ratio) < 1e-6) return;
    this.ratio = next;
    return next;
  }
}
