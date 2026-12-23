import { describe, it, expect } from 'vitest';
import { newHomestead } from '../src/recovery/sim/homestead';
import {
  arrange,
  buildStudio,
  study,
  preset,
  validLayout,
  furnishedError,
  type Furnishing,
} from '../src/recovery/sim/studio';
import { studioStairs, upperPanels, inStairwell } from '../src/recovery/sim/studioStairs';
import { RecoveryStore, createIrrigatedTrial, validateSnapshot } from '../src/recovery/storage/store';
import { parseDraft } from '../src/recovery/view/StudioDraft';

const d = { ...preset(), floors: 2 as const };
const chair: Furnishing = { kind: 'chair', x: 2, z: 0, turn: 0, level: 0 };
describe('工坊楼梯预留', () => {
  it('reserves a walkable turn, a continuous opening and two clear approaches at every size', () => {
    for (let width = 4; width <= 10; width++)
      for (let depth = 4; depth <= 8; depth++) {
        const spec = { ...d, width, depth };
        const { innerX, innerZ, cx, cz, mid, startZ, endX, rise } = studioStairs(spec);
        for (const slope of [mid / (startZ - innerZ), (rise - mid) / (innerX - endX)])
          expect(Math.cos(Math.atan(slope))).toBeGreaterThan(0.68);
        for (const [x, z] of [
          [cx, cz],
          [cx, 0],
          [0, cz],
        ]) {
          expect(inStairwell(spec, x, z)).toBe(true);
          expect(
            upperPanels(spec).some((p) => Math.abs(x - p.x) < p.w / 2 && Math.abs(z - p.z) < p.d / 2),
          ).toBe(false);
        }
        for (const level of [0, 1]) {
          const layout = arrange(spec, level);
          expect(validLayout(spec, layout)).toBe(true);
          if (level) expect(layout.some((i) => i.kind === 'bed')).toBe(true);
        }
      }
  });
  it('rejects solid furniture and rugs on either flight, both landings and the access route', () => {
    for (const level of [0, 1])
      for (const kind of ['rug', 'chair'] as const) {
        for (const [x, z] of [
          [1.75, 0],
          [0, -1.75],
        ])
          expect(furnishedError(d, [], { ...chair, kind, x, z, level })).toContain('楼梯');
      }
    expect(furnishedError(d, [], { ...chair, z: 1.75 })).toContain('楼梯');
    expect(furnishedError(d, [], { ...chair, x: -2.25, z: -1.75, level: 1 })).toContain('楼梯');
    expect(furnishedError(d, [], { ...chair, x: -1, z: 0 })).toBe('');
  });
  it('migrates checksummed old saves and old drafts once, preserving clear furniture, cargo and floor', () => {
    const state = createIrrigatedTrial();
    const h = (state.homestead = newHomestead());
    study(h, 'upper');
    expect(buildStudio(h, d, { x: 35, y: 0, z: 32, turn: 0 }, { x: 35, y: 0, z: 38 }, [])).toBe('');
    const store = new RecoveryStore(null),
      house = h.studios![0];
    const safe = { ...chair, x: -1 };
    house.items = [safe, chair, { ...chair, level: 1 }];
    expect(validateSnapshot(state).valid).toBe(false);
    delete house.stairs;
    expect(validateSnapshot(state).valid).toBe(true);
    const restored = store.importJson(store.exportJson(state)).snapshot!;
    const loaded = restored.homestead!.studios![0];
    expect(loaded.stairs).toBe(1);
    expect(loaded.items[0]).toEqual(safe);
    expect(loaded.items.map((i) => i.level)).toEqual([0, 0, 1]);
    expect(restored.homestead!.cargo).toEqual(h.cargo);
    expect(validLayout(d, loaded.items)).toBe(true);
    expect(
      parseDraft(JSON.stringify({ format: 'wildark.home.1', design: d, items: house.items }))?.items,
    ).toEqual(loaded.items);
    expect(store.importJson(store.exportJson(restored)).snapshot!.homestead!.studios![0]).toEqual(loaded);
  });
});

it('round-trips the demo and an upstairs furniture edit without moving the staircase or changing stock', async () => {
  const data = (await import('./fixtures/Duplex-demo.json')).default;
  const store = new RecoveryStore(null);
  const state = store.importJson(JSON.stringify(data)).snapshot!;
  const h = state.homestead!,
    house = h.studios![0];
  const item: Furnishing = { kind: 'plant', level: 1, x: -1, z: 0, turn: 0 };
  expect(furnishedError(house.design, house.items, item)).toBe('');
  house.items.push(item);
  const loaded = store.importJson(store.exportJson(state)).snapshot!;
  expect(loaded.homestead?.studios?.[0]).toEqual(house);
  expect(loaded.homestead?.cargo).toEqual(h.cargo);
  expect(studioStairs(loaded.homestead!.studios![0].design)).toEqual(studioStairs(d));
});
