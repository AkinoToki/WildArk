export type Cue = 'telegraph' | 'hitbox' | 'projectile' | 'singularity' | 'release' |
  'dodgeWindow' | 'turnLock' | 'vfx' | 'sfx' | 'recover';
type Event = readonly [cue: Cue, startFrame: number, endFrame?: number];
type Edge = { frame: number; cue: Cue; kind: 'start' | 'end' | 'pulse' };
type Notify = (cue: Cue, token: number) => void;
export interface TimelineHooks { onStart?: Notify; onEnd?: Notify; onPulse?: Notify }

/** Compile once. Frame numbers can be fractional to preserve authored subframe
 * contacts. Sweeping sorted boundaries also visits events skipped by rendering. */
export function track(duration: number, events: readonly Event[], fps = 30) {
  if (!(fps > 0 && duration > 0 && Number.isFinite(duration * fps))) throw new RangeError('Invalid time base');
  const edges: Edge[] = [];
  for (const [cue, start, end = -1] of events) {
    if (![start,end].every(Number.isFinite) || start < 0 || start > duration || end > duration || start === end)
      throw new RangeError('Invalid cue interval: ' + cue);
    if (end < start) edges.push({frame:start, cue, kind:'pulse'});
    else edges.push({frame:start, cue, kind:'start'}, {frame:end, cue, kind:'end'});
  }
  const order = {end:0, start:1, pulse:2};
  edges.sort((a,b) => a.frame-b.frame || order[a.kind]-order[b.kind]);
  return {duration, fps, edges} as const;
}

export class ActionTimeline {
  #serial = 0;
  private active = new Map<Cue,number>();
  private pulses = new Set<Cue>();
  private clip?: ReturnType<typeof track>;
  private cursor = 0;
  private frame = 0;
  constructor(private readonly hooks: TimelineHooks = {}) {}

  get playbackToken() { return this.#serial; }
  get playing() { return !!this.clip; }
  get seconds() { return this.frame / (this.clip?.fps ?? 1); }
  get progress() { return this.clip ? this.frame / this.clip.duration : 0; }
  has(cue: Cue) { return this.active.has(cue); }
  fired(cue: Cue) { return this.pulses.has(cue); }

  play(clip: ReturnType<typeof track>) {
    this.clearWindows();
    // onEnd may have started its own replacement while closing the old clip.
    if (this.playing) return this.#serial;
    const token = ++this.#serial;
    this.clip = clip;
    this.advance(0,token);
    return token;
  }

  advance(dt: number, token = this.#serial) {
    const clip = this.clip;
    if (!clip || token !== this.#serial || !Number.isFinite(dt) || dt < 0) return;
    this.pulses.clear();
    this.frame = Math.min(clip.duration, this.frame + dt * clip.fps);
    if (clip.duration - this.frame < 1e-8) this.frame = clip.duration;
    while (token === this.#serial && this.cursor < clip.edges.length) {
      const edge = clip.edges[this.cursor];
      if (edge.frame > this.frame + 1e-8) break;
      this.frame = Math.max(this.frame, edge.frame);
      this.cursor++;
      const {kind, cue} = edge;
      const count = this.active.get(cue) ?? 0;
      if (kind === 'pulse') {
        this.pulses.add(cue);
        this.hooks.onPulse?.(cue,token);
      } else if (kind === 'start') {
        this.active.set(cue,count + 1);
        if (!count) this.hooks.onStart?.(cue,token);
      } else if (count > 1) this.active.set(cue,count - 1);
      else {
        this.active.delete(cue);
        this.hooks.onEnd?.(cue,token);
      }
    }
  }

  /** Invalidate before callbacks. A stale completion cannot stop a replacement. */
  clearWindows(token = this.#serial) {
    if (token !== this.#serial || !this.clip) return;
    this.#serial++;
    this.clip = undefined;
    this.cursor = this.frame = 0;
    this.pulses.clear();
    const closing = this.hooks.onEnd && [...this.active.keys()];
    this.active.clear();
    if (closing) for (const cue of closing) this.hooks.onEnd!(cue,token);
  }
}
