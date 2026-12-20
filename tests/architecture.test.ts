import { it, expect, describe } from 'vitest';
import {
  atTile,
  builtTiles,
  campPorts,
  editKit,
  kitError,
  snapBase,
  neighbor,
  type Part,
} from '../src/recovery/sim/architecture';
import { newHomestead, place, pack, bookJourney, tickHomestead, tend } from '../src/recovery/sim/homestead';
import { createIrrigatedTrial, validateSnapshot, RecoveryStore } from '../src/recovery/storage/store';
import { dispatchFreight, collectFreight } from '../src/recovery/sim/freight';
import { toggleGear } from '../src/recovery/sim/gear';
const start = { x: 60, y: 0, z: 32 },
  site = { x: 60, y: 0, z: 27, turn: 0 };
function session() {
  const state = createIrrigatedTrial(),
    h = (state.homestead = newHomestead());
  const build = (kind: Part, turn = 0, remove = false) =>
    editKit(h, { kind, at: { ...site, turn }, remove }, start);
  const store = new RecoveryStore(null);
  const save = () => store.importJson(store.exportJson(state));
  return { state, h, build, save };
}
describe('S5 field architecture', () => {
  it('charges once, rejects floating or duplicate parts, and returns the exact kit cost in reverse order', () => {
    const { h, build, save } = session();
    const amounts = { ...h.cargo };
    expect(build('roof')).not.toBe('');
    expect(build('window')).not.toBe('');
    expect(build('base')).toBe('');
    expect(build('base')).not.toBe('');
    expect(place(h, 'path', site, start)).toContain('地基');
    expect(build('door')).toBe('');
    expect(build('wall')).toBeTruthy();
    expect(build('roof')).toBeTruthy();
    expect(build('window', 2)).toBe('');
    expect(build('roof', 3)).toBe('');
    expect(build('terrace')).toBeTruthy();
    expect(build('window', 2, true)).toContain('支撑');
    expect(build('base', 0, true)).toBeTruthy();
    expect(campPorts(h)[0].at).toEqual({ ...site, y: 0.16 });
    expect(save().snapshot!.homestead).toEqual(h);
    expect(build('roof', 3, true)).toBe('');
    expect(build('window', 2, true)).toBe('');
    expect(build('door', 0, true)).toBe('');
    expect(build('base', 0, true)).toBe('');
    expect(h.cargo).toEqual(amounts);
    expect(builtTiles(h)).toHaveLength(0);
    expect(save().ok).toBe(true);
  });
  it('snaps a second cell to the deck and ensures neighbors only pay once for the common side', () => {
    const { state, h, build } = session();
    build('base');
    build('wall', 1);
    const at = snapBase(h, 63.95, 26.33, 0);
    expect(at).toEqual(neighbor(atTile(h, 60, 27)!, 1));
    expect(editKit(h, { kind: 'base', at }, start)).toBe('');
    expect(editKit(h, { kind: 'window', at: { ...at, turn: 3 } }, start)).toContain('已有');
    expect(validateSnapshot(state).valid).toBe(true);
    h.tiles![1].sides[3] = 'wall';
    h.cargo.wood--;
    expect(validateSnapshot(state).valid).toBe(false);
  });
  it('requires an outside exit for connected rooms even when each cell still has a free edge', () => {
    const { state, h, build, save } = session();
    expect(build('base')).toBe('');
    const other = { ...site, x: 63.5 };
    expect(editKit(h, { kind: 'base', at: other }, start)).toBe('');
    for (const turn of [0, 2, 3]) expect(build('wall', turn)).toBe('');
    for (const turn of [0, 2]) expect(editKit(h, { kind: 'wall', at: { ...other, turn } }, start)).toBe('');
    expect(build('wall', 1)).toContain('入口');
    expect(editKit(h, { kind: 'wall', at: { ...other, turn: 1 } }, start)).toContain('入口');
    expect(editKit(h, { kind: 'door', at: { ...other, turn: 1 } }, start)).toBe('');
    expect(save().ok).toBe(true);
    h.tiles![1].sides[1] = 'wall';
    expect(validateSnapshot(state).valid).toBe(false);
  });
  it('blocks sealing the fourth side and moving a freight origin until unloading is complete', () => {
    const { h, build, save } = session();
    build('base');
    build('wall', 2);
    build('window', 1);
    build('wall', 3);
    expect(build('wall')).toContain('入口');
    expect(build('door')).toBe('');
    expect(build('terrace')).toBe('');
    const order = dispatchFreight(h, site, 'camp:101', 'timber');
    expect(order.ok).toBe(true);
    expect(build('terrace', 0, true)).toContain('货运');
    for (let i = 0; i < 501; i++) tickHomestead(h);
    expect(save().ok).toBe(true);
    expect(build('door', 0, true)).toContain('货运');
    expect(collectFreight(h, site, order.id!).ok).toBe(true);
    expect(build('terrace', 0, true)).toBe('');
    expect(save().ok).toBe(true);
  });
  it('connects a new house and S4 lodging for point-to-point fast travel', () => {
    const { h, build, save } = session();
    expect(place(h, 'shelter', { ...site, x: 68 }, start)).toBe('');
    expect(place(h, 'plot', { ...site, x: 64 }, start)).toBe('');
    build('base');
    build('wall', 3);
    build('door', 0);
    expect(build('terrace', 2)).toBe('');
    for (let i = 0; i < 240; i++) tickHomestead(h, true);
    tend(h, h.pieces[1], { ...site, x: 64 });
    expect(bookJourney(h, 1, 101, { ...site, x: 68 })).toBe(true);
    expect(save().ok).toBe(true);
  });
  it('keeps the ground reach conditional on the active slot and rejects malformed saves', () => {
    const { h, state } = session();
    const op = { kind: 'base' as const, at: { ...site, x: 71 } };
    expect(kitError(h, op, start)).toBeTruthy();
    toggleGear(h, 'surveyor');
    expect(kitError(h, op, start)).toBe('');
    expect(editKit(h, op, start)).toBe('');
    expect(validateSnapshot(state).valid).toBe(true);
    const copy = structuredClone(state);
    copy.homestead!.tiles![0].at.x = 53;
    copy.homestead!.tiles![0].at.z = -8;
    expect(validateSnapshot(copy).valid).toBe(false);
    h.tiles![0].roof = 'roof';
    h.cargo.wood -= 2;
    expect(validateSnapshot(state).valid).toBe(false);
  });
});
