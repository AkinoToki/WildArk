import { newHomestead } from '../src/recovery/sim/homestead';
import { expect, it, describe } from 'vitest';
import {
  validDesign,
  planIssue,
  validLayout,
  preset,
  studioCost,
  studioSize,
  projection,
  studioConflict,
  furnishedError,
} from '../src/recovery/sim/studio';
import { roomsOn } from '../src/recovery/sim/roomStyles';
import { upperContains, deckBox } from '../src/recovery/sim/upperPlan';
import { roofGarden } from '../src/recovery/view/StudioPlans';
import { makeDraft, parseDraft } from '../src/recovery/view/StudioDraft';
import { routeError } from '../src/recovery/sim/roomRoutes';

describe('independent upper plans', () => {
  it.each(['terrace', 'balcony', 'atrium', 'sky'] as const)(
    'preserves %s in a furnished blueprint in both orientations',
    (kind) => {
      for (const stairMirror of [false, true]) {
        const d = roofGarden({ ...preset(), stairMirror }, kind);
        expect(planIssue(d)).toBe('');
        const draft = makeDraft(d);
        expect(validLayout(d, draft.items)).toBe(true);
        expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', ...draft }))).toEqual(draft);
        const deck = deckBox(d);
        if (deck) expect(routeError(d, draft.items, 1, deck)).toBe('');
      }
    },
  );
  it('checks the lobby, terrace threshold and outer edge, including the rotated plot', () => {
    const d = roofGarden(preset(), 'balcony');
    expect(studioSize(d, 1).x).toBe(2.5);
    const at = { x: 0, z: 0, y: 0, turn: 1 };
    expect(projection(d, at)?.at.x).toBe(3.25);
    expect(studioCost(d).wood).toBe(studioCost({ ...d, balcony: undefined }).wood! + 1);
    expect(upperContains(d, 0, 2.5, 0.4)).toBe(true);
    expect(upperContains(d, 1, 2.5, 0.4)).toBe(false);
    expect(upperContains(d, 0, 3.7, 0.4)).toBe(false);
    const f = { kind: 'plant' as const, turn: 0, x: 0, z: 3, level: 1 };
    expect(furnishedError(d, [], f)).toBeTruthy();
    expect(furnishedError(d, [], { ...f, x: -1.5 })).toBe('');
    expect(furnishedError(d, [], { ...f, x: -1.5, level: 0 })).toBeTruthy();
  });
  it('removes the void from room finishes and upstairs furniture, keeping living room usable', () => {
    const d = roofGarden(preset(), 'sky'),
      v = d.atrium!;
    expect(roomsOn(d, 1)[0].area).toBe(8 * 4.75 - 3);
    expect(roomsOn(d, 0)[0].area).toBe(48);
    const f = { kind: 'sofa' as const, x: v.x, z: v.z, turn: 0, level: 0 };
    expect(furnishedError(d, [], f)).toBe('');
    expect(furnishedError(d, [], { ...f, level: 1 })).toBeTruthy();
    expect(
      validDesign({ ...d, dividers: [{ level: 1, door: false, a: { x: -2, z: 0 }, b: { x: 0, z: 0 } }] }),
    ).toBe(false);
  });
  it('rejects malformed, detached or obstructed floor plates and forged cuts', () => {
    const d = roofGarden(preset(), 'sky');
    for (const patch of [
      { floors: 1 },
      { balcony: 3 },
      { atrium: { ...d.atrium, x: 3.25, z: -2 } },
      { atrium: { ...d.atrium, w: 0 } },
      { upperOutline: null },
      { upperOutline: d.upperOutline.slice(0, 3) },
      { upperOutline: undefined },
      { upperOutline: [{ x: 1.25, z: 3 }, ...d.upperOutline.slice(1)] },
    ])
      expect(validDesign({ ...d, ...patch } as typeof d)).toBe(false);
  });
});
it.each([0, 1, 2, 3])('reserves only the projecting side of a rotated plot %i', (turn) => {
  const h = newHomestead(),
    design = roofGarden(preset(), 'balcony');
  const at = { x: 4, z: 8, turn, y: 0 };
  h.studios = [{ id: 1, at, design, items: [] }];
  const front = projection(design, at)!.at;
  const back = { x: 2 * at.x - front.x, z: 2 * at.z - front.z };
  expect(studioConflict(h, front, { x: 0.3, z: 0.3 })).toBe(true);
  expect(studioConflict(h, back, { x: 0.3, z: 0.3 })).toBe(false);
});
