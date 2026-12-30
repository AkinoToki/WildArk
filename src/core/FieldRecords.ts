import {archive} from './Playtest';
import { experiments } from './Experiments';

const key = 'wildark.records.v1';
const landmarks = ['lake', 'rift', 'tower'] as const;
const ids = new Set<string>(experiments.map(row => row[0]));
export const experimentCount = experiments.length;

export function formatBest(ms: number | null): string {
  if (ms === null) return '--:--.-';
  const tenths = Math.round(ms / 100);
  const pad = (n: number) => String(n).padStart(2, '0');
  return pad(Math.floor(tenths / 600)) + ':' + pad(Math.floor(tenths / 10) % 60) + '.' + tenths % 10;
}

/** Lifetime observations only. No world, actor or latch is restored from this data. */
export class FieldRecords {
  private readonly lit = new Set<typeof landmarks[number]>();
  private readonly finds = new Set<string>();
  private bestMs: number | null = null;
  // Only the personal best is saved. A result belongs to one physical opponent.
  private readonly seen = new WeakMap<object, {ms: number, previousMs: number | null} | null>();
  private current?: object;
  private seconds = 0;
  private cleared = false;
  private opponent?: object;

  constructor() {
    try {
      const saved = JSON.parse(archive().getItem(key) ?? 'null');
      if (!saved) return;
      if (Array.isArray(saved.beacons)) {
        for (const id of landmarks) if (saved.beacons.includes(id)) this.lit.add(id);
      }
      if (Array.isArray(saved.discovered)) {
        for (const id of ids) if (saved.discovered.includes(id)) this.finds.add(id);
      }
      this.cleared = saved.astraCleared === true;
      if (Number.isSafeInteger(saved.bestMs) && saved.bestMs > 0) this.bestMs = saved.bestMs;
    } catch {
      // Some file:// and private browsing contexts disallow storage access.
    }
  }

  get snapshot() {
    return { beacons: this.lit.size, discoveries: this.finds.size, bestMs: this.bestMs };
  }

  get discovered(): readonly string[] { return [...this.finds]; }

  private save() {
    try {
      archive().setItem(key, JSON.stringify({
        astraCleared: this.astraUnlocked,
        beacons: [...this.lit], discovered: this.discovered, bestMs: this.bestMs,
      }));
    } catch {
      // Keep the session usable if writes are blocked or the quota is full.
    }
  }

  unlock(id: string) {
    if (!ids.has(id) || this.finds.has(id)) return;
    this.finds.add(id);
    this.save();
  }

  beacons(lake: boolean, rift: boolean, tower: boolean) {
    const before = this.lit.size;
    if (lake) this.lit.add('lake');
    if (rift) this.lit.add('rift');
    if (tower) this.lit.add('tower');
    if (before !== this.lit.size) this.save();
  }

  // Time records require a continuous attempt. A genuine defeat still
  // unlocks the operator if the player crossed the perimeter mid-fight.
  get astraUnlocked() { return this.cleared || this.bestMs !== null; }

  observeAstra(unit: {state: {hp:number, destroyed:boolean}, removedSilently?:boolean} | undefined, alive:boolean) {
    const previous = this.opponent;
    this.opponent = unit && !unit.state.destroyed && unit.state.hp > 0 ? unit : undefined;
    if (this.astraUnlocked || !unit || previous !== unit || !alive ||
        unit.removedSilently || !unit.state.destroyed || unit.state.hp > 0) return false;
    this.cleared = true;
    this.save();
    return true;
  }

  finishFor(unit: object) { return this.seen.get(unit); }

  resetFight() {
    this.current = undefined;
    this.seconds = 0;
  }

  /** Pass unscaled play time only, excluding paused frames. Each fresh boss body
   * starts one attempt. Re-entering the arena cannot restart a clock on low HP. */
  fight(dtSeconds: number, unit: object | undefined, active: boolean, won: boolean, dead: boolean) {
    if (unit !== this.current) {
      this.resetFight();
      if (!unit || this.seen.has(unit)) return;
      this.seen.set(unit,null);
      if (!active || won) return;
      this.current = unit;
    }
    if (!unit) return;
    // Astra.engaged is already false on the frame that confirms the kill.
    if (dead || (!active && !won)) return this.resetFight();
    if (Number.isFinite(dtSeconds) && dtSeconds > 0) this.seconds += dtSeconds;
    if (!won) return;

    const ms = Math.round(this.seconds * 1000);
    this.resetFight();
    if (!Number.isSafeInteger(ms) || ms <= 0) return;
    this.seen.set(unit, {ms, previousMs: this.bestMs});
    const improved = this.bestMs === null || ms < this.bestMs;
    if (improved) {
      this.bestMs = ms;
      this.save();
    }
    return { ms, improved };
  }
}
