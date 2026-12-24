import { describe, expect, it } from 'vitest';
import { artBays, decorIssue, dressFloor, type Decor } from '../src/recovery/sim/decor';
import { preset } from '../src/recovery/sim/studio';
import { decorControls } from '../src/recovery/view/DecorControls';
import { samplePlan } from '../src/recovery/view/StudioPlans';

describe('Soft furnishings', () => {
  it('isolates storeys and snapshots, resets just one storey, and ignores bad commands', () => {
    const d = { ...preset(), floors: 2 as const };
    const first = dressFloor(d, 0, 'curtain1');
    const next = dressFloor(dressFloor(first, 1, 'frame2'), 0, 'rug3');
    expect(first.decor).toEqual({ lower: { curtain: 1 } });
    expect(next.decor).toEqual({ upper: { frame: 2 }, lower: { curtain: 1, rug: 3 } });
    expect(decorIssue(next)).toBe('');
    const reset = dressFloor(next, 0, 'reset');
    expect(reset.decor).toEqual({ upper: { frame: 2 } });
    expect(dressFloor(reset, 1, 'frame0')).toEqual(d);
    expect(dressFloor(first, 1, 'art01')).toBe(first);
    expect(dressFloor(first, -1, 'frame1')).toBe(first);
    expect(decorControls(next, 0)).toContain('data-st="decor:curtain1" aria-pressed="true"');
    expect(decorControls(next, 1)).toContain('data-st="decor:curtain1" aria-pressed="false"');
  });

  it('rejects malformed save data and unknown properties', () => {
    const d = preset();
    for (const decor of [null, true, [], {lower:null}, { lower:{slot:96} }, {lower:{slot:-1}},
      { lower:{art:1.5} }, { upper:{rug:4} }, {upper:{curtain:'2'}}, {upper:{frame:[]}},
      { other:{} }, { upper:{extra:0} }])
      expect(decorIssue({ ...d, decor: decor as unknown as Decor })).not.toBe('');
    expect(decorIssue({ ...preset('gallery'), decor: {} })).not.toBe('');
  });

  it('cycles present bays and skips the main entrance and divider ends', () => {
    const first = dressFloor(samplePlan(preset(), 'suite'), 0, 'art1');
    const bays = artBays(first, 0);
    expect(bays.length).toBeGreaterThan(1);
    expect(bays.every(b => b.edge > 0)).toBe(true);
    expect(bays.find(b => b.x === 1 && b.z === -2.5)).toBeUndefined();
    const last = dressFloor(first, 0, 'prev');
    expect(last.decor?.lower?.slot).toBe(bays.length - 1);
    expect(dressFloor(last, 0, 'next').decor?.lower?.slot).toBe(0);
    expect(dressFloor(last, 0, 'art0').decor).toBeUndefined();
    expect(decorControls(last, 0)).toContain('data-st="decor:next"');
  });
});
