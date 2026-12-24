import { panes, moveDoor } from '../src/recovery/sim/openings';
import { Group, Vector3, Raycaster } from 'three';
import { gallerySolids, addGallery } from '../src/recovery/world/UpperGallery';
import { expect, it } from 'vitest';
import {
  preset,
  validDesign,
  planIssue,
  projections,
  studioCost,
  furnishedError,
} from '../src/recovery/sim/studio';
import { independent, samplePlan, twinPlan } from '../src/recovery/view/StudioPlans';
import { atriums, deckDoors, upperContains } from '../src/recovery/sim/upperPlan';
import { roomsOn } from '../src/recovery/sim/roomStyles';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { routeError } from '../src/recovery/sim/roomRoutes';

const garden = () => twinPlan(preset());
it('connects both balconies and subtracts every void, keeping the original floor below', () => {
  const d = garden();
  expect(planIssue(d)).toBe('');
  expect(roomsOn(d, 1)[0].area).toBe(75.5);
  expect(roomsOn(d, 0)[0].area).toBe(80);
  for (const v of atriums(d)) {
    expect(upperContains(d, v.x, v.z)).toBe(false);
    expect(furnishedError(d, [], { kind: 'lamp', level: 1, x: v.x, z: v.z, turn: 0 })).toBeTruthy();
  }
  for (const { box, center } of deckDoors(d)) {
    expect(upperContains(d, center.x, center.z, 0.45)).toBe(true);
    expect(routeError(d, [], 1, box)).toBe('');
  }
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', design: d, items: [] }))?.design).toEqual(d);
  expect(studioCost(d).wood).toBe(studioCost({ ...d, balcony: undefined, sideDecks: undefined }).wood! + 2);
  expect(projections(d, { x: 0, y: 0, z: 0, turn: 1 }).map((a) => [a.at.x, a.at.z])).toEqual([
    [4.75, 0],
    [0, 5.75],
  ]);
});
it('does not accept colliding openings, out-of-range decks, unsupported spans or duplicates', () => {
  const d = garden();
  for (const patch of [
    { extraVoids: [d.atrium] },
    { extraVoids: [null] },
    { sideDecks: [...d.sideDecks!, ...d.sideDecks!] },
    { sideDecks: [{ side: 1, offset: 0, depth: 1.5 }] },
    { sideDecks: [{ side: 3, offset: -4, depth: 1.5 }] },
    { sideDecks: [{ side: 3, depth: 99, offset: 0 }] },
  ]) {
    expect(validDesign({ ...d, ...patch } as typeof d)).toBe(false);
  }
});

it.each([1, 2, 3] as const)('keeps the walkable end open and the outer edge solid on wing %i', (side) => {
  const d = independent({ ...preset(), width: 10, depth: 8 });
  d.stairMirror = side === 1;
  if (side === 2) d.stairForward = 1.25;
  d.sideDecks = [{ side, offset: 0, depth: 1.5 }];
  expect(planIssue(d)).toBe('');
  const [{ center, box }] = deckDoors(d);
  const frame = new Group();
  addGallery(frame, d, 3, true);
  frame.updateMatrixWorld(true);
  expect(
    new Raycaster(new Vector3(box.x, 5, box.z), new Vector3(0, -1, 0)).intersectObject(frame)[0].point.y,
  ).toBeCloseTo(3, 1);
  const rails = gallerySolids(d).filter((s) => s.y > 3);
  expect(rails).toHaveLength(3);
  expect(rails.some((s) => Math.abs(s.x - center.x) < s.w / 2 && Math.abs(s.z - center.z) < s.d / 2)).toBe(
    false,
  );
  expect(upperContains(d, center.x, center.z, 0.45)).toBe(true);
  expect(upperContains(d, box.x, box.z, 0.4)).toBe(true);
});

it('keeps custom glass, shifted entry and divider doors in shared blueprints and resets them with the walls', () => {
  const base = samplePlan({ ...preset(), width: 8, depth: 6 }, 'suite');
  const d = moveDoor(moveDoor(base, 0, { x: -1.5, z: 3 })!, 0, { x: -1, z: 0 })!;
  d.windowPlan = panes(d);
  expect(planIssue(d)).toBe('');
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', design: d, items: [] }))?.design).toEqual(d);
  expect(validDesign({ ...d, entryX: -4 })).toBe(false);
  expect(validDesign({ ...d, windowPlan: [null] } as unknown as typeof d)).toBe(false);
  expect(samplePlan(d, 'plain').windowPlan).toBeUndefined();
  expect(samplePlan(d, 'plain').entryX).toBeUndefined();
});

it('recomputes platform access after a wing is moved in the same draft', () => {
  const d = garden();
  const previous = { x: -5.7, z: -1.2 };
  expect(routeError(d, [], 1, previous)).toBe('');
  d.sideDecks![0].offset = 1.75;
  expect(routeError(d, [], 1, previous)).toBeTruthy();
  expect(routeError(d, [], 1, { x: -5.7, z: 2.5 })).toBe('');
});
