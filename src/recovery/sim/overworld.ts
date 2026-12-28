import type { Solution } from '../../sandbox/LakeTrial';

/** Durable results only. Page, lamp and guard bits refer to authored map order.
 * No player transform, timers, combat stats, physics IDs or unlatched charges. */
export interface OverworldState {
  relays: (Solution | null)[];
  /** The last beacon lit is first in line for safe field recovery. */
  beacons: ('lake' | 'rift' | 'tower')[];
  wall: boolean;
  guards: number;
  braked: boolean;
  core: 'regular' | 'amplified' | null;
  pages: number;
  bloomed: boolean;
  whale: number;
}

const solutions: readonly (readonly unknown[])[] = [
  [null, '浮冰', '木箱'], [null, '藤蔓', '凝霜'], [null, '登顶', '冰块', '木箱'],
];
const mask = (value: number, max: number) => Number.isInteger(value) && value >= 0 && value <= max;

export function validOverworld(value: unknown): boolean {
  if (value === undefined) return true; // pre-R40.4
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const s = value as OverworldState;
  if (Object.keys(s).length !== 9 || !Array.isArray(s.relays) || s.relays.length !== 3 ||
      !solutions.every((allowed, i) => allowed.includes(s.relays[i])) ||
      !Array.isArray(s.beacons) || s.beacons.length > 3 || new Set(s.beacons).size !== s.beacons.length ||
      !s.beacons.every(id => id === 'lake' || id === 'rift' || id === 'tower') ||
      ![s.wall,s.braked,s.bloomed].every(x => typeof x === 'boolean') ||
      !mask(s.guards,3) || !mask(s.pages,15) || !mask(s.whale,7)) return false;
  if (s.beacons.includes('lake') && s.relays.includes(null)) return false;
  if (s.beacons.includes('rift') && (!s.wall || s.guards !== 3)) return false;
  if (s.beacons.includes('tower') && !s.braked) return false;
  return s.core === null || s.core === 'regular' ||
    (s.core === 'amplified' && s.beacons.length === 3);
}
