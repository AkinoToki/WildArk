import { afterEach, describe, expect, it, vi } from 'vitest';
import { FieldRecords, experimentCount, formatBest } from '../src/core/FieldRecords';
import { readCodex } from '../src/ui/DiscoveryCodex';

function storage(initial?: string) {
  const items = new Map<string,string>();
  const getItem = vi.fn((key: string) => items.get(key) ?? initial ?? null);
  const setItem = vi.fn((key: string, value: string) => { items.set(key,value); });
  vi.stubGlobal('localStorage', { getItem, setItem });
  return { getItem, setItem };
}

afterEach(() => vi.unstubAllGlobals());

describe('PRTS field records', () => {
  it('stores exactly the experiments from confirmed entries, once per ID', () => {
    const { setItem } = storage();
    const records = new FieldRecords();
    const { rows } = readCodex(new Set());
    expect(experimentCount).toBe(rows.length);
    for (const id of ['sky_core','highland_restored','lake_beacon']) records.unlock(id);
    expect(setItem).not.toHaveBeenCalled();
    for (const row of rows) {
      records.unlock(row.id);
      records.unlock(row.id);
    }
    expect(setItem).toHaveBeenCalledTimes(rows.length);
    const reload = new FieldRecords();
    expect(reload.snapshot.discoveries).toBe(rows.length);
    expect(readCodex(new Set(reload.discovered)).count).toBe(rows.length);
  });

  it('unions different beacon IDs across resets without storing physics progress', () => {
    const { setItem } = storage();
    const records = new FieldRecords();
    records.beacons(false,false,false);
    records.beacons(false,true,false);
    records.beacons(false,false,false);
    records.beacons(false,true,false);
    expect(setItem).toHaveBeenCalledTimes(1);
    const reload = new FieldRecords();
    reload.beacons(true,false,true);
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(reload.snapshot).toEqual({beacons:3,discoveries:0,bestMs:null});
    expect(reload.discovered).toEqual([]);
  });

  it('counts active time through the final hit and persists only an improved personal best', () => {
    const { setItem } = storage();
    const records = new FieldRecords();
    records.fight(15,undefined,false,false,false); // loading
    const run = (seconds: number) => {
      const boss = {};
      records.fight(seconds,boss,true,false,false);
      records.fight(0,boss,true,false,false);
      const result = records.fight(.325,boss,false,true,false); // already disengaged
      expect(records.fight(.016,boss,false,true,false)).toBeUndefined();
      return result;
    };
    expect(run(102)).toEqual({ ms: 102325, improved: true });
    expect(records.snapshot.bestMs).toBe(102325);
    expect(run(104)).toEqual({ ms: 104325, improved: false });
    run(102);
    expect(setItem).toHaveBeenCalledTimes(1);
    run(63);
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(new FieldRecords().snapshot.bestMs).toBe(63325);
  });

  it('rejects retries on the same body after a death, reset, or leaving the arena', () => {
    const { setItem } = storage();
    const records = new FieldRecords();
    for (const cause of ['death','tie','reset','exit','removed']) {
      const boss = {};
      records.fight(15,boss,true,false,false);
      if (cause === 'reset') records.resetFight();
      else records.fight(1,cause === 'removed' ? undefined : boss,cause !== 'exit',
        cause === 'tie',cause === 'death' || cause === 'tie');
      records.fight(.1,boss,true,false,false);
      records.fight(.1,boss,true,true,false);
    }
    expect(setItem).not.toHaveBeenCalled();
    const fresh = {};
    records.fight(2,fresh,true,false,false);
    records.fight(.65,fresh,true,true,false);
    expect(records.snapshot.bestMs).toBe(2650);
  });

  it('does not reward a destroyed newcomer or invalid time samples', () => {
    const { setItem } = storage();
    const records = new FieldRecords();
    records.fight(1,{},true,true,false);
    const boss = {};
    for (const dt of [NaN,Infinity,-2,0]) records.fight(dt,boss,true,false,false);
    records.fight(0,boss,true,true,false);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('drops corrupt records, unknown IDs, duplicates and invalid times', () => {
    storage('{');
    expect(new FieldRecords().snapshot).toEqual({beacons:0,discoveries:0,bestMs:null});
    storage(JSON.stringify({
      beacons:['rift','rift',null,'foo'],discovered:['steam_lift','steam_lift','sky_core'],bestMs:-12,
    }));
    expect(new FieldRecords().snapshot).toEqual({beacons:1,discoveries:1,bestMs:null});
    storage(JSON.stringify({beacons:3,discovered:12,bestMs:'12000'}));
    expect(new FieldRecords().snapshot).toEqual({beacons:0,discoveries:0,bestMs:null});
  });

  it('continues in memory when private browsing denies reads and writes', () => {
    const { getItem, setItem } = storage();
    const deny = () => { throw new Error('blocked'); };
    getItem.mockImplementation(deny);
    setItem.mockImplementation(deny);
    const records = new FieldRecords();
    records.beacons(true,false,false);
    records.unlock('astra_overload');
    expect(records.snapshot).toEqual({beacons:1,discoveries:1,bestMs:null});
  });

  it('rounds display times to a tenth, including minute rollover', () => {
    expect(formatBest(null)).toBe('--:--.-');
    expect(formatBest(102300)).toBe('01:42.3');
    expect(formatBest(59995)).toBe('01:00.0');
    expect(formatBest(6000100)).toBe('100:00.1');
  });
});
