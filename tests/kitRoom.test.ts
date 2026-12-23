import { describe, expect, it } from 'vitest';
import { campPorts, editKit, type Level, type Part, type Tile } from '../src/recovery/sim/architecture';
import { newHomestead, stations, useStation } from '../src/recovery/sim/homestead';
import { furnishKitRoom, kitRooms } from '../src/recovery/sim/kitRoom';
import { validLayout, type Furnishing } from '../src/recovery/sim/studio';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';

const chair: Furnishing = { kind: 'chair', level: 0, x: 0, z: 0, turn: 1 };
function session() {
  const state = createIrrigatedTrial();
  const h = (state.homestead = newHomestead());
  useStation(h, 0, stations[0]);
  useStation(h, 2, stations[2]);
  const feet = { x: 14, y: 0, z: 32 };
  const fit = (kind: Part, turn = 0, level: Level = 0, x = 14, remove = false) => {
    expect(editKit(h, { kind, level, at: { x, y: 0, z: 28, turn }, remove }, feet)).toBe('');
  };
  function shell() {
    fit('base');
    fit('door');
    fit('window', 1);
    fit('wall', 2);
    fit('wall', 3);
  }
  const store = new RecoveryStore(null);
  const reload = () => store.importJson(store.exportJson(state)).snapshot?.homestead;
  return { h, state, fit, shell, reload };
}

describe('Furnishing legacy kit rooms without changing camp travel', () => {
  it('only offers a room when every wall and the roof are installed, preserving existing saves on inspection', () => {
    const { h, fit, reload } = session();
    fit('base');
    fit('door');
    fit('wall', 2);
    fit('wall', 3);
    expect(kitRooms(h)).toEqual([]);
    fit('roof');
    const ports = campPorts(h);
    expect(ports).toHaveLength(1);
    expect(kitRooms(h)).toEqual([]);
    fit('window', 1);
    const before = structuredClone(h);
    const [room] = kitRooms(h);
    expect(room).toMatchObject({
      id: 1001,
      design: { width: 4, depth: 4, floors: 1 },
      at: { y: 0.16, turn: 0 },
    });
    expect(room.items.length).toBeGreaterThan(1);
    expect(validLayout(room.design, room.items)).toBe(true);
    expect(kitRooms(reload()!)).toEqual([room]);
    expect(h).toEqual(before);
    expect(campPorts(h)).toEqual(ports);
  });

  it('preserves empty rooms, keeps floors separate, and never charges or credits cargo for furniture', () => {
    const { h, fit, shell, reload } = session();
    shell();
    fit('terrace');
    expect(furnishKitRoom(h, 1001, [])).toBe(true);
    fit('stairs', 2);
    fit('door', 2, 1);
    for (const side of [0, 1, 3]) fit('wall', side, 1);
    fit('roof', 0, 1);
    const cargo = { ...h.cargo };
    const items = [{ ...chair }];
    expect(furnishKitRoom(h, 1101, items)).toBe(true);
    items[0].x = 2;
    const [lower, upper] = kitRooms(reload()!);
    expect(lower.items).toEqual([]);
    expect(upper.at).toMatchObject({ y: 2.8, turn: 2 });
    expect(upper.items).toEqual([chair]);
    upper.items.length = 0;
    expect(kitRooms(h)[1].items).toEqual([chair]);
    expect(h.cargo).toEqual(cargo);
    fit('wall', 0, 1, 14, true);
    expect(kitRooms(h)).toEqual([lower]);
    expect(h.kitLayouts?.map((l) => l.id)).toEqual([1001]);
    expect(reload()).toEqual(h);
    fit('wall', 0, 1);
    expect(kitRooms(h)[1].items).not.toEqual([chair]);
  });

  it('joins roofed neighbours at open edges and splits at a single shared door without reusing stale furniture', () => {
    const { h, fit, reload } = session();
    for (const x of [14, 17.5]) {
      fit('base', 0, 0, x);
      fit(x === 14 ? 'door' : 'wall', 0, 0, x);
      fit('wall', 2, 0, x);
      fit('wall', x === 14 ? 3 : 1, 0, x);
      fit('roof', 0, 0, x);
    }
    expect(kitRooms(h)).toMatchObject([{ id: 1001, design: { width: 7, depth: 4 }, at: { x: 15.75 } }]);
    expect(furnishKitRoom(h, 1001, [chair])).toBe(true);
    fit('door', 1);
    expect(h.kitLayouts).toBeUndefined();
    expect(kitRooms(h).map((r) => [r.id, r.at.turn])).toEqual([
      [1001, 0],
      [1002, 3],
    ]);
    expect(furnishKitRoom(h, 1001, [chair])).toBe(true);
    expect(furnishKitRoom(h, 1002, [])).toBe(true);
    expect(reload()).toEqual(h);
    fit('door', 1, 0, 14, true);
    expect(h.kitLayouts).toBeUndefined();
    expect(kitRooms(h)).toHaveLength(1);
    expect(reload()).toEqual(h);
  });

  it('preserves clamped rectangles and rotates a new L footprint to the main door', () => {
    const { h } = session();
    function room(id: number, x: number, z: number, sides: Tile['sides']): Tile {
      return { id, at: { x, y: 0, z, turn: 0 }, sides, roof: 'roof', ridge: 0 };
    }
    h.tiles = [
      room(3, 21, 28, ['wall', 'door', 'wall', null]),
      room(1, 14, 28, ['wall', null, 'wall', 'wall']),
      room(2, 17.5, 28, ['wall', null, 'wall', null]),
    ];
    expect(kitRooms(h)).toMatchObject([{ id: 1001, at: { turn: 1 }, design: { depth: 8, width: 4 } }]);
    h.tiles[0].sides[0] = null;
    h.tiles.push(room(4, 21, 31.5, ['wall', 'wall', null, 'wall']));
    expect(kitRooms(h)).toMatchObject([{ id: 1001, at: { turn: 1 },
      design: { depth: 10.5, width: 7, kitPlan: { cut: { x: -1.75, z: -1.75, width: 3.5, depth: 7 } } } }]);
  });

  it('rejects bad room identities, forged envelopes, duplicates and blocked doorways', () => {
    const { h, shell, fit, state } = session();
    shell();
    fit('roof');
    expect(furnishKitRoom(h, 1002, [chair])).toBe(false);
    expect(furnishKitRoom(h, 1001, [{ ...chair, z: 1.5 }])).toBe(false);
    expect(furnishKitRoom(h, 1001, [chair, chair])).toBe(false);
    expect(h.kitLayouts).toBeUndefined();
    expect(furnishKitRoom(h, 1001, [chair])).toBe(true);
    const [saved] = h.kitLayouts!;
    for (const kitLayouts of [
      null,
      {},
      [null],
      [saved, saved],
      [{ ...saved, footprint: 'x' }],
      [{ ...saved, id: 1101 }],
      [{ ...saved, items: [null] }],
      [{ ...saved, items: [{ ...chair, level: 1 }] }],
    ]) {
      expect(validateSnapshot({ ...state, homestead: { ...h, kitLayouts } }).valid).toBe(false);
    }
  });
});
