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

/** The camera always follows the CSS aspect ratio. A single drawing-buffer
 * scale also keeps the reflection and composition targets in step. */
export class RenderScale {
  private auto = false;
  private maximum = 1;
  private minimum = .75;
  private ratio = 1;
  private elapsed = 0;
  private frames = 0;
  private cap = 0;

  resize(mode: GraphicsSettings['resolution'], width: number, height: number, dpr: number, maxDimension: number): number {
    const w = Math.max(1, width), h = Math.max(1, height);
    const native = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
    const limit = Math.max(1, maxDimension) / Math.max(w, h);
    this.auto = mode === 'auto';
    this.elapsed = this.frames = 0;
    // WebGLRenderer floors both dimensions. Guard against a requested 720
    // lines becoming 719 through floating point division and multiplication.
    let wanted = native;
    if (this.auto) wanted = Math.min(native, 1.5, Math.sqrt(2_400_000 / (w*h)));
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
      this.elapsed = this.frames = 0;
    }
    if (!Number.isFinite(dt) || dt <= 0 || dt > .15) return;
    this.elapsed += dt;
    if (++this.frames < 90) return;
    // A deliberate 30 fps limit must not count as GPU pressure. Above 60,
    // keep the same 60 fps quality target even on high-refresh monitors.
    const budget = 1 / Math.min(60, cap || 60);
    const average = this.elapsed / this.frames;
    this.elapsed = this.frames = 0;
    const next = average > budget * 1.26 ? Math.max(this.minimum, this.ratio * .85)
      : average < budget * 1.05 ? Math.min(this.maximum, this.ratio + .05) : this.ratio;
    if (Math.abs(next - this.ratio) <= .01) return;
    this.ratio = next;
    return next;
  }
}
