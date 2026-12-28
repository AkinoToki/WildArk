import { describe, expect, it } from 'vitest';
import { advance, departure, result, timetable } from '../src/escort/route';

describe('首班车 · 两路三波',()=>{
  it('preannounces the switch and the two-lane push, with a shield in the last wave',()=>{
    const run=departure(true);
    expect(timetable.slice(0,3).every(([,lane])=>lane==='bridge')).toBe(true);
    expect(timetable[3]).toEqual([53,'alley','slug']);
    expect(timetable[6]).toEqual([105,'bridge','guard']);
    advance(run,1,0); expect(run.warning).toBe('bridge');
    advance(run,44,0); expect(run.warning).toBe('alley'); expect(run.wave).toBe(2);
    advance(run,8,0); expect(run.warning).toBeNull();
    advance(run,44,0); expect(run.warning).toBe('both');
    advance(run,8,0); expect(run.wave).toBe(3); expect(run.warning).toBeNull();
  });

  it('waits for the player, forgives a brief excursion, and retreats after ten seconds away',()=>{
    const run=departure(false);
    advance(run,20,12);
    advance(run,9,26); expect(run.awayRemaining).toBe(1);
    expect(run.progress).toBe(0); expect(result(run,1)).toBeUndefined();
    advance(run,1,0); expect(run.awayRemaining).toBe(10);
    advance(run,10,26); expect(result(run,1)).toBe('left');
  });

  it('settles the final hit before arrival without a kill quota or a time bonus',()=>{
    const run=departure(false);
    advance(run,30,20);
    for(let i=0;i<9000;i++)advance(run,1/60,0);
    run.lamps=1;run.threats=2;
    expect(result(run,1)).toBe('success');
    expect(result(run,0)).toBe('down');
    run.lamps=0; expect(result(run,1)).toBe('loss');
    run.lamps=2; run.progress=.999; expect(result(run,1)).toBe('timeout');
  });
});
