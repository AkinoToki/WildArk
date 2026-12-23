import { destinations } from '../src/recovery/view/FieldAtlas';
import { describe, expect, it } from 'vitest';
import { newHomestead, place, tickHomestead } from '../src/recovery/sim/homestead';
import { editKit } from '../src/recovery/sim/architecture';
import {
  arrange,
  buildStudio,
  dismantle,
  enclosed,
  furnishedError,
  needPlan,
  preset,
  studioDoor,
  studioSize,
  study,
  templates,
  validDesign,
  validLayout,
  type StudioKind,
} from '../src/recovery/sim/studio';
import { createIrrigatedTrial, validateSnapshot, RecoveryStore } from '../src/recovery/storage/store';

const feet = { x: 35, y: 0, z: 38 },
  site = { x: 35, y: 0, z: 32, turn: 0 };
function session() {
  const state = createIrrigatedTrial();
  const h = (state.homestead = newHomestead());
  const store = new RecoveryStore(null);
  return { h, state, roundtrip: () => store.importJson(store.exportJson(state)) };
}
describe('建筑工坊', () => {
  it('reads R8 households without writing any new field', () => {
    const { roundtrip, h } = session();
    expect(roundtrip().snapshot?.homestead).toEqual(h);
    expect(h.studios).toBeUndefined();
  });
  it.each(Object.keys(templates) as StudioKind[])('places %s, reloads and refunds its exact kit', (kind) => {
    const { h, roundtrip } = session(),
      d = preset(kind);
    if (kind === 'lodge') study(h, 'lodge');
    const before = { ...h.cargo };
    expect(buildStudio(h, d, site, feet)).toBe('');
    const s = h.studios![0];
    expect(s.items.length > 0).toBe(enclosed(d));
    expect(roundtrip().snapshot?.homestead).toEqual(h);
    expect(dismantle(h, s.id, { ...feet, x: 90 })).toBe(false);
    expect(dismantle(h, s.id, feet)).toBe(true);
    expect(dismantle(h, s.id, feet)).toBe(false);
    expect(h.cargo).toEqual(before);
    expect(roundtrip().ok).toBe(true);
  });
  it('pins the rotated landing of a home, omitting open structures and removed buildings', () => {
    const { h } = session();
    const pin = () => destinations(h).find((p) => p.key.startsWith('studio:'));
    expect(buildStudio(h, preset(), { ...site, turn: 1 }, feet)).toBe('');
    expect(pin()).toMatchObject({ ...studioDoor(h.studios![0]), key: 'studio:1' });
    expect(dismantle(h, 1, feet)).toBe(true);
    expect(pin()).toBeUndefined();
    expect(buildStudio(h, preset('gallery'), site, feet)).toBe('');
    expect(pin()).toBeUndefined();
  });
  it('unlocks plans once, persists them and rejects a forged plan or duplicated resources', () => {
    const { h, roundtrip, state } = session(),
      d = preset('lodge');
    d.floors = 2;
    d.roof = 'shed';
    expect(buildStudio(h, d, site, feet)).toMatch(/解锁/);
    for (const key of ['lodge', 'upper', 'shed'] as const) {
      expect(needPlan(h, d)).toBe(key);
      expect(study(h, key)).toBe(true);
      expect(study(h, key)).toBe(false);
    }
    expect(h.cargo.seed).toBe(1);
    expect(buildStudio(h, d, site, feet)).toBe('');
    expect(h.studios![0].items.some((i) => i.level === 1)).toBe(true);
    expect(roundtrip().ok).toBe(true);
    h.cargo.seed++;
    expect(validateSnapshot(state).valid).toBe(false);
    h.plans!.pop();
    expect(validateSnapshot(state).valid).toBe(false);
  });
  it('checks both footprints regardless of build order, preserving the door landing', () => {
    const { h } = session(),
      d = preset();
    expect(buildStudio(h, d, site, feet)).toBe('');
    const door = studioDoor(h.studios![0]);
    const pos = { ...site, z: Math.round(door.z * 4) / 4 };
    expect(place(h, 'lantern', pos, feet)).toContain('门前');
    expect(editKit(h, { kind: 'base', at: site }, feet)).toContain('门前');
    expect(buildStudio(h, d, site, feet)).toContain('重叠');
    dismantle(h, 1, feet);
    expect(place(h, 'lantern', pos, feet)).toBe('');
    expect(buildStudio(h, d, site, feet)).toContain('重叠');
    expect(studioSize(d, 1)).toEqual({ x: 2.5, z: 3 });
  });
  it('does not charge or create a draft on terrain, range or budget errors', () => {
    const { h } = session();
    const d = preset();
    h.cargo.wood = 0;
    const orig = structuredClone(h);
    expect(buildStudio(h, d, site, feet)).toContain('还缺');
    expect(buildStudio(h, d, { ...site, x: 10 }, feet)).toBeTruthy();
    expect(buildStudio(h, d, { ...site, x: 53, z: -8 }, { ...feet, x: 53, z: -3 })).toContain('矿井');
    expect(h).toEqual(orig);
  });
  it('generates deterministic legal layouts across dimensions and floors', () => {
    for (let width = 4; width <= 10; width++)
      for (let depth = 4; depth <= 8; depth++)
        for (let seed = 0; seed < 6; seed++) {
          const d = { ...preset(), width, depth, seed, floors: 2 as const };
          const layout = [...arrange(d), ...arrange(d, 1)];
          expect(validLayout(d, layout)).toBe(true);
          expect(layout.length).toBeGreaterThan(4);
          expect(arrange(d)).toEqual(arrange({ ...d }));
        }
  });
  it('checks move, rotation, rug layering, door clearance and upper level independently', () => {
    const d = preset(),
      bed = { kind: 'bed' as const, x: 0, z: 0, level: 0, turn: 0 };
    expect(furnishedError(d, [bed], bed)).toContain('已有');
    expect(furnishedError(d, [bed], bed, 0)).toBe('');
    expect(furnishedError(d, [bed], { ...bed, kind: 'rug' })).toBe('');
    expect(furnishedError(d, [], { ...bed, x: 2.25, turn: 1 })).toContain('墙');
    expect(furnishedError(d, [], { ...bed, z: 1 })).toContain('入口');
    expect(furnishedError(d, [], { ...bed, level: 1 })).toBeTruthy();
    expect(furnishedError({ ...d, floors: 2 }, [bed], { ...bed, level: 1 })).toBe('');
  });
  it('rejects corrupted objects and edits even after fixed-step advancement', () => {
    const { h, state, roundtrip } = session();
    buildStudio(h, preset(), site, feet);
    for (let i = 0; i < 100; i++) tickHomestead(h);
    expect(roundtrip().ok).toBe(true);
    for (const v of [null, {}, 'a', 23, [null], [{ id: 1, at: site, design: null, items: [] }]]) {
      expect(validateSnapshot({ ...state, homestead: { ...h, studios: v } }).valid).toBe(false);
    }
    const s = h.studios![0];
    expect(validDesign({ ...s.design, width: 10000 })).toBe(false);
    s.items.push(s.items[0]);
    expect(roundtrip().ok).toBe(false);
  });
});

it('reserves the widest edited path and validates all five control points', () => {
  const d = {...preset('gallery'),path:[0,-2,0,1,0],smooth:true};
  expect(studioSize(d,0).z).toBe(3.3);
  expect(validDesign(d)).toBe(true);
  expect(validDesign({...d,path:[0,1]})).toBe(false);
  expect(validDesign({...d,path:[0,1,2.25,0,0]})).toBe(false);
  expect(validDesign({...d,kind:'atelier'})).toBe(false);
});
