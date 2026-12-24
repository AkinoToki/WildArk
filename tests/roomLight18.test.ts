import { it, expect } from 'vitest';
import * as T from 'three';
import { preset, validLayout } from '../src/recovery/sim/studio';
import { sources, lightControls, tuneLight, type RoomContents } from '../src/recovery/sim/roomLight';
import { buildInterior } from '../src/recovery/world/StudioInterior';
import { addRoomLighting } from '../src/recovery/world/HomeFurniture';
import { parseDraft } from '../src/recovery/view/StudioDraft';
const room: RoomContents = {
  design: { ...preset(), hangings: [{ kind: 'sconce', level: 0, edge: 2, at: 30, height: 18 }] },
  items: [
    { kind: 'desk', x: -1, z: 0, turn: 1, level: 0, surface: [{ kind: 'lantern', turn: 0, u: 8, v: 0 }] },
    { kind: 'lamp', x: 1, z: -1, level: 0, turn: 0 },
  ],
};
it('configures a floor lamp, rotating tabletop lamp and wall light independently without mutating the source', () => {
  const desk = tuneLight(room, 0, 'desk0-0', { tone: 2, range: 3 });
  const wall = tuneLight(desk, 0, 'wall0', { power: 0 });
  const result = tuneLight(wall, 0, 'floor1', { power: 0 });
  expect(lightControls(result, 0).map((l) => l.on)).toEqual([true, false, false]);
  expect(sources(room, 0)).toHaveLength(3);
  expect(sources(result, 0)).toEqual([
    expect.objectContaining({ x: -1, z: -0.4, r: 3.8, rgb: [55, 148, 248] }),
  ]);
  expect(sources(result, 1)).toEqual([]);
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', ...result }))).toEqual(result);
  expect(validLayout(result.design, tuneLight(result, 0, 'floor1', { power: 5 }).items)).toBe(false);
});
it('lights the actual mesh on the near side of a partition, and releases the map on switch-off', () => {
  const scene: RoomContents = {
    design: { ...preset(), dividers: [{ level: 0, door: false, a: { x: -3, z: 0 }, b: { x: 3, z: 0 } }] },
    items: [{ ...room.items[0], z: -0.6 }],
  };
  function render(data: RoomContents) {
    const root = buildInterior(data.design, 0);
    addRoomLighting(root, data.design, data.items, 0);
    let texture: T.DataTexture | undefined;
    root.traverse((o) => {
      if (o instanceof T.Mesh && o.material.lightMap) texture = o.material.lightMap;
    });
    return texture;
  }
  const cool = tuneLight(scene, 0, 'desk0-0', { tone: 2, power: 3 });
  const tex = render(cool)!;
  const pix = tex.image.data as Uint8Array;
  const index = (z: number) => 4 * (tex.image.width * (30 + z * 12) + 24);
  expect(pix[index(-1) + 2]).toBeGreaterThan(240);
  expect(pix[index(-1)]).toBeLessThan(95);
  expect(pix[index(1) + 2]).toBe(0);
  expect(render(tuneLight(cool, 0, 'desk0-0', { power: 0 }))).toBeUndefined();
});
