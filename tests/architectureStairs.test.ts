import { describe, expect, it } from 'vitest';
import {
  campPorts,
  components,
  editKit,
  kitError,
  validateArchitecture,
  type KitAction,
  type Level,
  type Part,
} from '../src/recovery/sim/architecture';
import { newHomestead, place, type Location } from '../src/recovery/sim/homestead';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';

const origin = { x: 14, y: 0, z: 28, turn: 0 };
const builder = { x: 14, y: 0, z: 32 };
function op(kind: Part, turn: number, level: Level = 0, at = origin): KitAction {
  return { kind, at: { ...at, turn }, level };
}
function start() {
  const state = createIrrigatedTrial(),
    h = (state.homestead = newHomestead());
  const fit = (action: KitAction) => editKit(h, action, builder);
  const placeFloor = (at: Location = origin) => {
    for (const [kind, turn] of [
      ['base', 0],
      ['door', 0],
      ['wall', 2],
      ['terrace', 0],
    ] as const)
      expect(fit(op(kind, turn, 0, at))).toBe('');
  };
  const store = new RecoveryStore(null);
  const save = () => store.importJson(store.exportJson(state));
  return { h, fit, state, placeFloor, save };
}

describe('Two-storey kit accounting, circulation and save compatibility', () => {
  it('upgrades a saved S5 terrace, keeps the camp ID and refunds every component', () => {
    const { h, fit, placeFloor, save } = start();
    const stock = { ...h.cargo };
    placeFloor();
    const s5 = structuredClone(h);
    expect(save().snapshot!.homestead).toEqual(s5);
    expect(s5.tiles![0]).not.toHaveProperty('upper');
    const parts = [op('stairs', 2), op('door', 2, 1), op('wall', 0, 1), op('roof', 1, 1)];
    for (const part of parts) expect(fit(part)).toBe('');
    expect(h.cargo).toMatchObject({ wood: 0, brick: 1, metal: 1 });
    expect(components(h.tiles![0])).toHaveLength(8);
    expect(campPorts(h)).toEqual(campPorts(s5));
    expect(campPorts(h)).toEqual([{ id: 101, at: { ...origin, y: 0.16 }, name: '自建屋 1' }]);
    expect(save().snapshot!.homestead).toEqual(h);
    const before = structuredClone(h);
    expect(fit({ ...parts[0], remove: true })).toContain('楼梯');
    expect(fit({ ...parts[1], remove: true })).toContain('支撑');
    expect(fit({ ...op('terrace', 0), remove: true })).toContain('二层');
    expect(fit(op('window', 3, 1))).toContain('还缺');
    expect(h).toEqual(before);
    for (const part of parts.reverse()) expect(fit({ ...part, remove: true })).toBe('');
    expect(h).toEqual(s5);
    for (const { kind, turn } of components(h.tiles![0]).reverse())
      expect(fit({ ...op(kind, turn), remove: true })).toBe('');
    expect(h.cargo).toEqual(stock);
    expect(save().ok).toBe(true);
  });

  it('reserves both ends of the stair and denies unsafe construction or removal', () => {
    const { h, fit, placeFloor } = start();
    expect(fit(op('stairs', 2))).toBeTruthy();
    placeFloor();
    expect(kitError(h, op('stairs', 0), { ...builder, x: 17 })).toContain('门框');
    expect(fit(op('window', 1, 1))).toContain('楼梯');
    expect(fit(op('base', 0, 1))).toBeTruthy();
    expect(fit(op('stairs', 1, 1))).toBeTruthy();
    expect(fit({ ...op('wall', 1), level: 2 as Level })).toBeTruthy();
    const step = { ...origin, z: 24, y: 1.65 };
    expect(kitError(h, op('stairs', 2), step)).toContain('离开楼梯');
    expect(fit(op('stairs', 2))).toBe('');
    expect(fit(op('stairs', 1))).toBeTruthy();
    expect(fit(op('wall', 2, 1))).toContain('梯口');
    expect(fit(op('window', 2, 1))).toContain('梯口');
    expect(fit(op('roof', 0, 1))).toContain('门窗');
    expect(kitError(h, { ...op('stairs', 2), remove: true }, step)).toContain('离开楼梯');
    expect(kitError(h, { ...op('stairs', 2), remove: true }, { ...origin, y: 2.8 })).toContain('下楼');
    expect(kitError(h, op('wall', 3, 1), { ...origin, x: 12.4, y: 2.8 })).toContain('离开墙体');
    expect(place(h, 'lantern', { ...origin, z: 24 }, builder)).toContain('楼梯');
    expect(place(h, 'lantern', { ...origin, z: 20.5 }, origin)).toContain('楼梯');
    expect(fit(op('base', 0, 0, { ...origin, z: 24.5 }))).toContain('楼梯');
  });

  it('shares access across adjoining terraces and preserves a route on dismantling', () => {
    const { h, fit, placeFloor } = start();
    h.cargo.wood += 20;
    h.cargo.metal += 3;
    const east = { ...origin, x: origin.x + 3.5 };
    placeFloor();
    placeFloor(east);
    expect(fit(op('stairs', 1))).toContain('空地');
    expect(fit(op('stairs', 2))).toBe('');
    expect(fit(op('wall', 1, 1, east))).toBe('');
    expect(fit(op('window', 1, 1))).toContain('路线');
    expect(fit(op('door', 1, 1))).toBe('');
    expect(fit(op('door', 3, 1, east))).toContain('已有');
    expect(fit({ ...op('stairs', 2), remove: true })).toContain('路线');
    expect(fit(op('stairs', 2, 0, east))).toBe('');
    expect(fit({ ...op('stairs', 2), remove: true })).toBe('');
    expect(fit({ ...op('door', 1, 1), remove: true })).toBe('');
    expect(fit(op('wall', 1, 1))).toContain('路线');
    expect(validateArchitecture(h, { ...h.cargo })).toBe(true);
  });

  it('rejects malformed or unserved floors even if the forged stock balances', () => {
    const { h, fit, state, placeFloor } = start();
    placeFloor();
    expect(fit(op('stairs', 2))).toBe('');
    expect(fit(op('door', 2, 1))).toBe('');
    expect(fit(op('wall', 1, 1))).toBe('');
    expect(fit(op('terrace', 0, 1))).toBe('');
    expect(validateSnapshot(state).valid).toBe(true);
    const tile = h.tiles![0];
    for (const stairs of [0, 4, -1, 1.5]) {
      const other = structuredClone(h);
      other.tiles![0].stairs = stairs;
      expect(validateArchitecture(other, { ...h.cargo })).toBe(false);
    }
    for (const upper of [
      { ...tile.upper!, upper: tile.upper },
      { ...tile.upper!, sides: [null, null, 'wall', null] },
      { ...tile.upper!, sides: [null, 'wall', 'wall', null] },
      { ...tile.upper!, ridge: 7 },
      { ...tile.upper!, roof: 'base' },
    ]) {
      const altered = structuredClone(state);
      Object.assign(altered.homestead!.tiles![0], { upper });
      expect(validateSnapshot(altered).valid).toBe(false);
    }
    delete tile.stairs;
    h.cargo.wood += 2;
    h.cargo.metal++;
    expect(validateSnapshot(state).valid).toBe(false);
  });

  it('cannot add stairs over an existing facility, a protected area or the only outside edge', () => {
    const { h, fit, placeFloor } = start();
    expect(place(h, 'lantern', { ...origin, z: 24 }, builder)).toBe('');
    placeFloor();
    expect(fit(op('stairs', 2))).toContain('移开');
    const empty = newHomestead();
    for (const [kind, side] of [
      ['base', 0],
      ['wall', 0],
      ['wall', 1],
      ['wall', 3],
      ['terrace', 0],
    ] as const)
      expect(editKit(empty, op(kind, side), builder)).toBe('');
    expect(kitError(empty, op('stairs', 2), builder)).toContain('入口');
    const trial = newHomestead();
    for (const [kind, side] of [
      ['base', 0],
      ['door', 0],
      ['wall', 2],
      ['terrace', 0],
    ] as const)
      expect(editKit(trial, op(kind, side, 0, { ...origin, x: 60, z: 27 }), { x: 60, y: 0, z: 32 })).toBe('');
    expect(
      kitError(trial, op('stairs', 2, 0, { ...origin, x: 60, z: 27 }), { x: 60, y: 0, z: 32 }),
    ).toContain('需保留通道');
  });

  it('keeps the occupied freight room registered during an upstairs renovation', () => {
    const { h, fit, placeFloor } = start();
    placeFloor();
    h.distribution = { version: 1, stores: { 'camp:101': { wood: 1 } }, routes: [], nextId: 1, cursor: 0 };
    h.cargo.wood--;
    expect(fit({ ...op('door', 0), remove: true })).toContain('仓库');
    expect(fit({ ...op('terrace', 0), remove: true })).toContain('仓库');
    expect(fit(op('stairs', 2))).toBe('');
    expect(fit(op('door', 2, 1))).toBe('');
    expect(fit({ ...op('door', 2, 1), remove: true })).toBe('');
    expect(campPorts(h).map((p) => p.id)).toEqual([101]);
    expect(h.distribution.stores['camp:101']).toEqual({ wood: 1 });
  });

  it('keeps the approach of a second stair from colliding with the first', () => {
    const h = newHomestead(),
      feet = { ...builder, x: 20 };
    h.cargo.wood += 2;
    h.cargo.metal++;
    const east = { ...origin, x: 26.5 };
    for (const at of [origin, east]) {
      for (const [kind, turn] of [
        ['base', 0],
        ['door', 0],
        ['wall', 2],
        ['terrace', 0],
      ] as const)
        expect(editKit(h, op(kind, turn, 0, at), feet)).toBe('');
    }
    expect(editKit(h, op('stairs', 1), feet)).toBe('');
    expect(editKit(h, op('stairs', 3, 0, east), feet)).toContain('相交');
    expect(h.cargo.wood).toBe(2);
  });
});
