import { it, expect } from 'vitest';
import { arrange, buildStudio, preset, type Furnishing, validDesign } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { routeError, filterAccessible } from '../src/recovery/sim/roomRoutes';
import { stairLimits } from '../src/recovery/sim/studioStairs';
const row: Furnishing[] = [-2, -0.5, 1, 2.25].map((x, i) => ({
  kind: i === 3 ? 'chair' : 'shelf',
  x,
  z: 0,
  level: 0,
  turn: 0,
}));
it('detects a row sealing the room and a trapped visitor, but allows a gap or a rug', () => {
  const d = preset();
  expect(routeError(d, row, 0)).toContain('无法到达');
  expect(routeError(d, row, 0, { x: 0, z: -1 })).toContain('角色');
  expect(
    routeError(
      d,
      row.filter((_, i) => i !== 1),
      0,
    ),
  ).toBe('');
  expect(
    routeError(
      d,
      row.map((f, i) => (i === 1 ? { ...f, kind: 'rug' } : f)),
      0,
    ),
  ).toBe('');
  expect(routeError(d, filterAccessible(d, row), 0)).toBe('');
});
it('keeps the door connected to the stair landing at both extremes of each size', () => {
  for (let width = 4; width <= 10; width++)
    for (let depth = 4; depth <= 8; depth++)
      for (const stairMirror of [true, false]) {
        const d = { ...preset(), width, depth, stairMirror, floors: 2 as const };
        for (const design of [
          d,
          { ...d, stairInset: stairLimits(d).inset },
          { ...d, stairForward: stairLimits(d).forward },
        ]) {
          expect(validDesign(design)).toBe(true);
          for (const level of [0, 1])
            expect(routeError(design, [], level), JSON.stringify([design, level])).toBe('');
        }
      }
});
it('does not charge for an impassable blueprint', () => {
  const h = newHomestead(),
    before = structuredClone(h);
  expect(buildStudio(h, preset(), { x: 35, y: 0, z: 32, turn: 0 }, { x: 35, y: 0, z: 38 }, row)).toContain(
    '无法到达',
  );
  expect(h).toEqual(before);
});

it('round-trips offset and mirrored stairs in public blueprints and rejects impossible shifts',async()=>{
 const {parseDraft,makeDraft}=await import('../src/recovery/view/StudioDraft');
 const design={...preset(),floors:2 as const,stairMirror:true,stairInset:.5,stairForward:.5};
 const raw={format:'wildark.home.1',...makeDraft(design)};
 expect(parseDraft(JSON.stringify(raw))?.design).toEqual(design);
 raw.design.stairInset=15;
 expect(parseDraft(JSON.stringify(raw))).toBeUndefined();
});
