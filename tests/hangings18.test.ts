import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { hangingError, wallPoint, type Hanging } from '../src/recovery/sim/hangings';
import { preset, validDesign, type StudioDesign } from '../src/recovery/sim/studio';
import { buildInterior } from '../src/recovery/world/StudioInterior';
import { samplePlan, fitPlan } from '../src/recovery/view/StudioPlans';
import { parseDraft } from '../src/recovery/view/StudioDraft';
const dial: Hanging = { kind: 'dial', edge: 2, level: 0, at: 30, height: 18 };
const base: StudioDesign = { ...preset(), hangings: [dial] };
it('attaches a clock to its cutaway wall and retains the same wall after remodeling a rectangle', () => {
  expect(hangingError(base)).toBe('');
  expect(validDesign(base)).toBe(true);
  const room = buildInterior(base, 0);
  const clock = room.getObjectByName('hanging-dial')!;
  expect(clock.parent?.userData.wall).toBe(2);
  const pos = clock.getWorldPosition(new Vector3());
  expect(pos.z).toBeCloseTo(-2.48);
  expect(pos.y).toBeCloseTo(1.8);
  const draft = { design: base, items: [] };
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', ...draft }))).toEqual(draft);
  const next = fitPlan(
    {
      ...base,
      outline: [
        { x: 1.25, z: 2.5 },
        { x: -1.25, z: 2.5 },
        { x: -3, z: 2.5 },
        { x: -3, z: -2.5 },
        { x: 3, z: -2.5 },
        { x: 3, z: 2.5 },
      ],
    },
    draft,
  );
  expect(next.design.hangings?.[0].edge).toBe(3);
  const changed = fitPlan({ ...next.design, windowPlan: [{ edge: 3, level: 0, at: 3, width: 1 }] }, next);
  expect(changed.removed).toBe(1);
  expect(changed.design.hangings).toBeUndefined();
});
it('checks exterior openings, height bounds, duplicate placements and spoofed data', () => {
  for (const hangings of [
    [dial, dial],
    [{ ...dial, at: 16 }],
    [{ ...dial, height: 27 }],
    [{ ...dial, edge: 0 }],
    [null],
    [{ ...dial, kind: 'bad' }],
    [{ ...dial, level: 1 }],
    [{ ...dial, reverse: true }],
    null,
  ]) {
    expect(validDesign({ ...base, hangings } as StudioDesign)).toBe(false);
  }
});
it('uses both divider faces without hanging across an internal doorway', () => {
  const suite = samplePlan(preset(), 'suite');
  const h = { ...dial, edge: -1, at: 12, kind: 'sconce' as const };
  const reverse = { ...h, reverse: true };
  const d = { ...suite, hangings: [h, reverse] };
  expect(hangingError(d)).toBe('');
  expect(wallPoint(d, h).z).toBeGreaterThan(0);
  expect(wallPoint(d, reverse).z).toBeLessThan(0);
  expect(hangingError({ ...suite, hangings: [{ ...h, at: 30 }] })).toBeTruthy();
});
it('follows the inward normal of a diagonal wall', () => {
  const d = samplePlan(preset(), 'bay');
  d.windowPlan = [];
  const h = { ...dial, edge: 3, at: 7, kind: 'sconce' as const };
  d.hangings = [h];
  expect(hangingError(d)).toBe('');
  const obj = buildInterior(d, 0).getObjectByName('hanging-sconce')!;
  const p = obj.getWorldPosition(new Vector3()),
    q = wallPoint(d, h, 0.02);
  expect(p.x).toBeCloseTo(q.x);
  expect(p.z).toBeCloseTo(q.z);
  expect(obj.getWorldDirection(new Vector3()).z).toBeCloseTo(Math.SQRT1_2);
});
