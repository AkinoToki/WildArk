import { describe, expect, it } from 'vitest';
import {
  commitCourtyard,
  courtyard,
  courtyardCost,
  courtyardNames,
  onPlot,
  type CourtyardKind,
} from '../src/recovery/sim/courtyard';
import { newHomestead, type Location } from '../src/recovery/sim/homestead';
import {
  dismantle,
  enclosed,
  studioDoor,
  studioSize,
  validDesign,
  validLayout,
} from '../src/recovery/sim/studio';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';

const centre = { x: 35, z: 32, y: 0, turn: 0 };
const visitor = { ...centre, z: centre.z + 2 };
const project = (p: ReturnType<typeof courtyard>, at: Location = centre) =>
  p.parts.map(({ at: { x, z, turn } }) => onPlot(at, x, z, turn));

describe('Courtyard generation and settlement', () => {
  it.each(Object.keys(courtyardNames) as CourtyardKind[])(
    '%s retains quarter-grid access in all orientations',
    (kind) => {
      for (const seed of [0, 1, 2, 2418, 999999]) {
        const plan = courtyard(kind, seed, 2);
        expect(courtyard(kind, seed, 2)).toEqual(plan);
        expect(plan.parts[0].design.palette).toBe(2);
        for (const { design, at } of plan.parts) {
          expect(validDesign(design)).toBe(true);
          const half = studioSize(design, at.turn);
          expect(Math.abs(at.x) + half.x).toBeLessThanOrEqual(plan.width / 2);
          expect(Math.abs(at.z) + half.z).toBeLessThanOrEqual(plan.depth / 2);
        }
        for (const turn of [0, 1, 2, 3]) {
          const h = newHomestead();
          h.cargo.wood = 40;
          h.cargo.metal = 20;
          const anchor = { ...centre, turn };
          const feet = onPlot(anchor, 0, 2);
          expect(commitCourtyard(h, plan, project(plan, anchor), feet)).toBe('');
          expect(h.studios).toHaveLength(plan.parts.length);
          expect(h.studios!.filter((s) => enclosed(s.design))).toHaveLength(kind === 'compound' ? 2 : 1);
          expect(h.studios!.every((s) => validLayout(s.design, s.items))).toBe(true);
          const entry = studioDoor(h.studios![0]);
          const front = plan.parts[0];
          expect(entry).toMatchObject({
            x: expect.closeTo(centre.x + [0, 1, 0, -1][turn] * (front.at.z + front.design.depth / 2 + 0.85)),
            z: expect.closeTo(centre.z + [1, 0, -1, 0][turn] * (front.at.z + front.design.depth / 2 + 0.85)),
          });
        }
      }
    },
  );

  it.each(['garden', 'veranda'] as const)(
    'funds %s with the starter kit, reloads and disassembles it exactly once',
    (kind) => {
      const plan = courtyard(kind);
      const state = createIrrigatedTrial();
      const h = (state.homestead = newHomestead());
      const store = new RecoveryStore(null);
      const before = { ...h.cargo };
      expect(courtyardCost(plan)).toEqual({
        wood: kind === 'garden' ? 9 : 10,
        metal: kind === 'garden' ? 1 : 2,
        brick: 1,
      });
      expect(commitCourtyard(h, plan, project(plan), visitor)).toBe('');
      expect(h.cargo.wood).toBe(kind === 'garden' ? 1 : 0);
      const restored = store.importJson(store.exportJson(state));
      expect(restored.snapshot?.homestead).toEqual(h);
      const homes = h.studios!.slice();
      plan.parts[2].design.path?.fill(0);
      expect(h).toEqual(restored.snapshot?.homestead);
      for (const { id } of homes) {
        expect(dismantle(h, id, visitor)).toBe(true);
        expect(dismantle(h, id, visitor)).toBe(false);
        expect(validateSnapshot(state).valid).toBe(true);
      }
      expect(h.cargo).toEqual(before);
    },
  );

  it('saves the paired dwellings and their independent furnishings with station yields', () => {
    const state = createIrrigatedTrial();
    const h = (state.homestead = newHomestead());
    h.stops[0].visits = 3;
    h.stops[1].visits = 1;
    Object.assign(h.cargo, { wood: 19, seed: 18, metal: 6, ore: 4 });
    expect(validateSnapshot(state).valid).toBe(true);
    const plan = courtyard('compound');
    expect(courtyardCost(plan)).toEqual({ wood: 19, metal: 4, brick: 2 });
    expect(commitCourtyard(h, plan, project(plan), visitor)).toBe('');
    h.studios![0].items.length = 0;
    const store = new RecoveryStore(null);
    const restored = store.importJson(store.exportJson(state)).snapshot?.homestead;
    expect(restored).toEqual(JSON.parse(JSON.stringify(h)));
    expect(restored!.studios![1].items.length).toBeGreaterThan(0);
    expect(restored!.cargo).toMatchObject({ wood: 0, metal: 2, brick: 0 });
  });

  it('rejects a blocked last component or missing supplies without charging a single part', () => {
    const h = newHomestead();
    const plan = courtyard('garden'),
      sites = project(plan);
    sites[2] = { ...sites[0] };
    const before = structuredClone(h);
    expect(commitCourtyard(h, plan, sites, visitor)).toContain('重叠');
    const bigger = courtyard('compound');
    expect(commitCourtyard(h, bigger, project(bigger), visitor)).toContain('还缺');
    expect(commitCourtyard(h, plan, sites.slice(0, 2), visitor)).toBeTruthy();
    expect(h).toEqual(before);
  });
});
