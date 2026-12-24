import * as T from 'three';
import { buildInterior } from '../src/recovery/world/StudioInterior';
import { describe, expect, it } from 'vitest';
import { editKit, type Part, type Tile } from '../src/recovery/sim/architecture';
import { advanceRecovery, collectFactoryToBag } from '../src/recovery/sim/engine';
import { deployTwinLines } from '../src/recovery/sim/factory';
import { transfer } from '../src/recovery/sim/fieldTrade';
import { newHomestead, stations, useStation } from '../src/recovery/sim/homestead';
import { furnishKitRoom, kitRooms } from '../src/recovery/sim/kitRoom';
import { roomDoor, roomContains } from '../src/recovery/sim/roomPlan';
import {
  arrange, buildStudio, furnishedError, studioDoor, validDesign, validLayout, type Furnishing,
} from '../src/recovery/sim/studio';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { parseDraft } from '../src/recovery/view/StudioDraft';

const axes = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const chair: Furnishing = { kind: 'chair', level: 0, x: -1.75, z: 1.75, turn: 0 };
const points = [[0, 0], [1, 0], [0, 1]];
function assembly(turn: number, coords = points) {
  const h = newHomestead();
  const [sin, cos] = axes[turn];
  h.tiles = coords.map(([x, z], i): Tile => {
    const sides: Tile['sides'] = [];
    axes.forEach(([dx, dz], index) => {
      const joined = coords.some(([u, v]) => u === x + dx && v === z + dz);
      sides[(turn + index) % 4] = joined ? null : 'wall';
    });
    if (i === 1) sides[turn] = 'door';
    return { id: i + 1, at: { x: 14 + 3.5 * (x * cos + z * sin), y: 0,
      z: 28 + 3.5 * (z * cos - x * sin), turn: 0 }, sides, roof: 'roof', ridge: 0 };
  });
  return h;
}

describe('Furnishing actual L-shaped kit interiors', () => {
  it.each([0, 1, 2, 3])('rotates a recessed entrance, elbow and walking limits together at turn %i', (turn) => {
    const h = assembly(turn);
    const [room] = kitRooms(h);
    const d = room.design;
    expect(d.kitPlan?.cut).toEqual({ x: 1.75, z: 1.75, width: 3.5, depth: 3.5 });
    expect(roomDoor(d)).toEqual({ x: 1.75, z: 0 });
    const [dx, dz] = axes[turn];
    const landing = studioDoor(room);
    expect(landing.x).toBeCloseTo(h.tiles![1].at.x + dx * 2.6);
    expect(landing.z).toBeCloseTo(h.tiles![1].at.z + dz * 2.6);
    expect(roomContains(d, 1.75, -.85, .35)).toBe(true);
    expect(roomContains(d, -1.75, 1.75, .35)).toBe(true);
    expect(roomContains(d, 1.75, 1.75)).toBe(false);
    expect(roomContains(d, -.25, 1, .35)).toBe(false);
    expect(roomContains(d, -.35, 1, .35)).toBe(true);
    h.tiles!.reverse();
    expect(kitRooms(h)[0]).toEqual(room);
  });

  it('keeps furniture and rugs inside both wings and out of every doorway', () => {
    const h = assembly(0);
    h.tiles![2].sides[3] = 'door';
    const d = kitRooms(h)[0].design;
    expect(furnishedError(d, [], { ...chair, kind: 'rug', x: -.5 })).toContain('墙边');
    expect(furnishedError(d, [], { ...chair, x: 1.75, z: -1 })).toContain('入口');
    expect(furnishedError(d, [], { ...chair, x: -2.5 })).toContain('入口');
    expect(furnishedError(d, [], { ...chair, x: -1 })).toBe('');
    for (let i = 0; i < 16; i++) {
      const layout = arrange(d, 0, i);
      expect(validLayout(d, layout)).toBe(true);
      expect(layout.length).toBeGreaterThan(2);
      expect(layout.some((f) => f.x > 0)).toBe(true);
      expect(layout.some((f) => f.z > 0)).toBe(true);
    }
  });

  it('recognizes a second storey and excludes open, T, U, zigzag and ring footprints', () => {
    const h = assembly(0);
    for (const t of h.tiles!) {
      t.upper = { sides: [...t.sides], roof: 'roof', ridge: 0 };
      t.roof = 'terrace';
    }
    expect(kitRooms(h).map((room) => room.id)).toEqual([1001, 1101]);
    h.tiles![0].upper!.sides[2] = null;
    expect(kitRooms(h).map((room) => room.id)).toEqual([1001]);
    for (const coords of [
      [...points, [0, -1]], [...points, [2, 0], [2, 1]],
      [...points, [1, -1]], [...points, [2, 0], [2, 1], [2, 2], [1, 2], [0, 2]],
    ]) expect(kitRooms(assembly(0, coords))).toEqual([]);
  });

  it('never treats a derived kit contour as a purchasable or portable house', () => {
    const [room] = kitRooms(assembly(0));
    expect(validDesign(room.design)).toBe(false);
    expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', ...room }))).toBeUndefined();
    const h = newHomestead();
    expect(buildStudio(h, room.design, { x: 14, z: 28, turn: 0, y: 0 }, { x: 14, z: 34, y: 0 })).toContain('无效');
    expect(h.studios).toBeUndefined();
  });

  it('builds via real kit actions, restores edited L rooms and rejects furniture saved in the notch', () => {
    const state = createIrrigatedTrial();
    const h = (state.homestead = newHomestead());
    deployTwinLines(state.factory!);
    useStation(h, 0, stations[0]);
    useStation(h, 2, stations[2]);
    advanceRecovery(state, 950);
    useStation(h, 0, stations[0]);
    collectFactoryToBag(state);
    transfer(state, 'roadBrick');
    const fit = (index: number, kind: Part, turn = 0, remove = false) => {
      const [x, z] = points[index];
      const at = { x: 14 + 3.5 * x, z: 28 + 3.5 * z, y: 0, turn };
      expect(editKit(h, { kind, at, remove }, { x: 14, z: 35.5, y: 0 })).toBe('');
    };
    points.forEach((_, index) => fit(index, 'base'));
    assembly(0).tiles!.forEach((tile, index) => {
      tile.sides.forEach((kind, side) => { if (kind) fit(index, kind, side); });
      fit(index, 'roof');
    });
    expect(furnishKitRoom(h, 1001, [chair])).toBe(true);
    const store = new RecoveryStore(null);
    const restored = store.importJson(store.exportJson(state)).snapshot!;
    expect(kitRooms(restored.homestead!)[0].items).toEqual([chair]);
    restored.homestead!.kitLayouts![0].items[0].x = 1.75;
    expect(validateSnapshot(restored).valid).toBe(false);
    fit(2, 'roof', 0, true);
    expect(h.kitLayouts).toBeUndefined();
    expect(validateSnapshot(state).valid).toBe(true);
  });
});

describe('L-shaped interior mesh', () => {
  it.each([0, 1, 2, 3])('keeps all six walls removable and leaves corner %i unbuilt', (door) => {
    const h = assembly(0);
    h.tiles![1].sides[0] = 'wall';
    h.tiles![door === 0 ? 2 : door === 1 ? 1 : 0].sides[door] = 'door';
    const d = kitRooms(h)[0].design;
    const model = buildInterior(d, 0);
    model.updateMatrixWorld(true);
    const walls = model.children.filter((o) => o.userData.wall != null);
    expect(walls).toHaveLength(6);
    const floor = model.getObjectByName('floor')!;
    const hits = (x: number, z: number) => new T.Raycaster(
      new T.Vector3(x, 5, z), new T.Vector3(0, -1, 0)
    ).intersectObject(floor).length > 0;
    for (const x of [-2.75, -1.75, -.5, .5, 1.75, 2.75]) {
      for (const z of [-2.75, -1.75, -.5, .5, 1.75, 2.75]) {
        expect(hits(x, z)).toBe(roomContains(d, x, z));
      }
    }
    const cut = d.kitPlan!.cut!;
    expect(walls.some((w) => w.position.x === 0 && w.position.z === cut.z)).toBe(true);
    expect(walls.some((w) => w.position.z === 0 && w.position.x === cut.x)).toBe(true);
    expect(hits(cut.x, cut.z)).toBe(false);
    expect(walls.reduce((n, w) => n + w.children.length, 0)).toBeLessThanOrEqual(12);
  });
});
