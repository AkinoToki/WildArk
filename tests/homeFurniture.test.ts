import { describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import {
  applianceAction,
  applianceOn,
  addRoomLighting,
  HomeRecord,
  nearbyAppliance,
  paintAppliance,
  toggleAppliance,
} from '../src/recovery/world/HomeFurniture';
import { buildFurniture, buildInterior } from '../src/recovery/world/StudioInterior';
import { disposeYardParts } from '../src/recovery/world/YardFinish';
import { preset, validLayout, type Furnishing, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead, type HomesteadState } from '../src/recovery/sim/homestead';
import { furnishLiveKitRoom, liveKitRooms, validateKitRooms } from '../src/recovery/sim/kitRoom';
import { FieldCamps } from '../src/recovery/world/FieldCamps';

const lamp: Furnishing = { kind: 'lamp', level: 0, x: 0, z: -0.5, turn: 0 };
const radio: Furnishing = { ...lamp, kind: 'radio', x: 1 };
function home(items: Furnishing[]): StudioHouse {
  return { id: 1, design: preset(), items, at: { x: 0, y: 0, z: 0, turn: 0 } };
}

describe('Home appliances', () => {
  it('preserves old lit materials and persists independent switches without replacing other pieces', () => {
    const stove: Furnishing = { ...lamp, kind: 'stove', x: -1 };
    const items = [lamp, radio, stove];
    expect(items.map(applianceOn)).toEqual([true, false, true]);
    const next = toggleAppliance(toggleAppliance(items, lamp), radio);
    expect(next.map(applianceOn)).toEqual([false, true, true]);
    expect(validLayout(preset(), next)).toBe(true);
    expect(items.map(applianceOn)).toEqual([true, false, true]);
    expect(applianceAction(next[1])).toContain('停止');
    const model = buildFurniture('radio');
    paintAppliance(model, next[1]);
    expect(model.getObjectByName('record-pilot')).toBeTruthy();
    disposeYardParts(model);
  });

  it('checks reach against partition openings, storeys, rugs, solid furniture and concave cutouts', () => {
    const h = home([lamp]);
    const p = { x: 0, z: 0.6 };
    expect(nearbyAppliance(h, p, 0)).toBe(lamp);
    expect(nearbyAppliance(h, p, 1)).toBeUndefined();
    h.design.dividers = [{ a: { x: -3, z: 0 }, b: { x: 3, z: 0 }, level: 0, door: false }];
    expect(nearbyAppliance(h, p, 0)).toBeUndefined();
    h.design.dividers[0].door = true;
    expect(nearbyAppliance(h, p, 0)).toBe(lamp);
    h.items.push({ ...lamp, kind: 'rug', z: 0 });
    expect(nearbyAppliance(h, p, 0)).toBe(lamp);
    h.items[1].kind = 'shelf';
    expect(nearbyAppliance(h, p, 0)).toBeUndefined();
    h.items = [lamp];
    h.design.outline = [
      { x: -2, z: -2 },
      { x: 2, z: -2 },
      { x: 2, z: -0.1 },
      { x: -1, z: -0.1 },
      { x: -1, z: 0.1 },
      { x: 2, z: 0.1 },
      { x: 2, z: 2 },
      { x: -2, z: 2 },
    ];
    expect(nearbyAppliance(h, p, 0)).toBeUndefined();
  });

  it('bakes the lit storey only, stops spill at solid walls, and frees the shared map once', () => {
    const d = preset();
    d.dividers = [{ a: { x: -3, z: 0 }, b: { x: 3, z: 0 }, level: 0, door: false }];
    const room = buildInterior(d, 0);
    room.position.set(21, 3, -11);
    room.rotation.y = Math.PI / 2;
    addRoomLighting(room, d, [lamp], 0);
    let tex: T.DataTexture | undefined;
    room.traverse((o) => {
      expect(o).not.toBeInstanceOf(T.Light);
      if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial) {
        expect(o.geometry.getAttribute('uv1')).toBeTruthy();
        tex ??= o.material.lightMap as T.DataTexture;
        expect(o.material.lightMap).toBe(tex);
      }
    });
    const { width, height, data } = tex!.image;
    const red = (row: number) => (data as Uint8Array)[4 * (row * width + width / 2)];
    expect(red(height / 2 - 6)).toBeGreaterThan(150);
    expect(red(height / 2 + 6)).toBe(0);
    const release = vi.fn();
    tex!.addEventListener('dispose', release);
    disposeYardParts(room);
    expect(release).toHaveBeenCalledOnce();
    const upper = buildInterior(d, 1);
    addRoomLighting(upper, d, [lamp], 1);
    upper.traverse((o) => {
      if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial)
        expect(o.material.lightMap).toBeNull();
    });
    disposeYardParts(upper);
  });

  it('limits the shared record to one note per step and stops scheduling when the listener leaves', () => {
    const record = new HomeRecord(),
      sound = { playRecordNote: vi.fn() };
    const h = home([
      { ...radio, on: true },
      { ...radio, x: 2, on: true },
    ]);
    record.update(h, 0, 0.016, sound);
    record.update(h, 0, 0.02, sound);
    expect(sound.playRecordNote).toHaveBeenCalledTimes(1);
    record.update(h, 0, 7, sound);
    record.update(h, 1, 1, sound);
    record.update(undefined, 0, 1, sound);
    h.items = [];
    record.update(h, 0, 1, sound);
    expect(sound.playRecordNote).toHaveBeenCalledTimes(2);
  });
});

function interact(h: HomesteadState, position: { x: number; y: number; z: number }) {
  const cue = { children: [{ textContent: '' }, { textContent: '' }], toggleAttribute: vi.fn() };
  const changed = vi.fn();
  const fields: FieldCamps = Object.assign(Object.create(FieldCamps.prototype), {
    cue,
    changed,
    desk: { h, open: vi.fn() },
    status: {},
    pin: {},
    watch: { update: vi.fn() },
    controller: { state: {} },
    player: { position, sound: { playUiSwitch: vi.fn() } },
    scene: { liveKitHomes: liveKitRooms(h), homeFrame: vi.fn() },
  });
  fields.update(true, true, true, 0);
  return { title: cue.children[0].textContent, changed };
}

it('presses F on a rotated workshop lamp, preserving the entrance and stair actions', () => {
  const h = newHomestead();
  const s = home([lamp]);
  s.at.turn = 1;
  h.studios = [s];
  const used = interact(h, { x: 0.5, z: 0, y: 0.11 });
  expect(used.title).toContain('关闭阅读灯');
  expect(used.changed).toHaveBeenCalledOnce();
  expect(s.items[0].on).toBe(false);
  s.items = [{ ...lamp, x: 1.25, z: 1.5 }];
  expect(interact(h, { x: 1.5, z: -0.5, y: 0.11 }).title).toContain('出门');
  s.design.floors = 2;
  expect(interact(h, { x: 1.7, z: -2.15, y: 0.11 }).title).toContain('上楼');
});

it('records a switch in a kit room layout, without overriding the camp destination action', () => {
  const h = newHomestead();
  h.tiles = [
    {
      id: 1,
      at: { x: 14, y: 0, z: 28, turn: 0 },
      roof: 'roof',
      ridge: 0,
      sides: ['door', null, 'wall', 'wall'],
    },
    {
      id: 2,
      at: { x: 17.5, y: 0, z: 28, turn: 0 },
      roof: 'roof',
      ridge: 0,
      sides: ['wall', 'wall', 'wall', null],
    },
  ];
  const room = liveKitRooms(h)[0];
  const fixture = { ...lamp, x: 2.5, z: -1 };
  expect(furnishLiveKitRoom(h, room.id, [fixture])).toBe(true);
  const cargo = structuredClone(h.cargo);
  const result = interact(h, { x: 14, y: 0.16, z: 28 });
  expect(result.title).toContain('营地路网');
  expect(result.changed).not.toHaveBeenCalled();
  expect(interact(h, { x: 18.25, y: 0.16, z: 28 }).changed).toHaveBeenCalledOnce();
  expect(liveKitRooms(h)[0].items).toEqual([{ ...fixture, on: false }]);
  expect(validateKitRooms(h)).toBe(true);
  expect(h.cargo).toEqual(cargo);
});
