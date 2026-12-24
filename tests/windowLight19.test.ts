import { expect, it } from 'vitest';
import * as T from 'three';
import { preset, type StudioDesign, type Furnishing } from '../src/recovery/sim/studio';
import { studySky } from '../src/recovery/world/WindowLight';
import { buildInterior } from '../src/recovery/world/StudioInterior';
import { addRoomLighting } from '../src/recovery/world/HomeFurniture';
const room = { ...preset(), lighting: 0 as const };
const sun = { dir: { x: 0, y: 1, z: -1 }, day: 1, rain: 0 };
function light(design: StudioDesign = room, items: Furnishing[] = [], yaw = 0) {
  const root = buildInterior(design, 0);
  root.rotation.y = yaw;
  const update = addRoomLighting(root, design, items, 0, [], true)!;
  let tex!: T.DataTexture;
  root.traverse((o) => {
    if (o instanceof T.Mesh && o.material.lightMap) tex = o.material.lightMap;
  });
  const data = tex.image.data as Uint8Array;
  return {
    update,
    tex,
    read: () => data.slice(),
    red: () => data.reduce((s, n, i) => (i % 4 === 0 ? s + n : s), 0),
  };
}
it('projects only real open windows and respects house rotation, blinds and rain', () => {
  const l = light();
  l.update(sun);
  const day = l.red();
  expect(day).toBeGreaterThan(0);
  l.update({ ...sun, rain: 1 });
  expect(l.red()).toBeLessThan(day * 0.3);
  l.update(studySky[2]);
  expect(l.red()).toBeLessThan(day);
  const closed = light({ ...room, decor: { lower: { curtain: 3 } } });
  closed.update(sun);
  expect(closed.red()).toBe(0);
  const north = light(room, [], Math.PI);
  north.update(sun);
  expect(north.red()).toBe(0);
});
it('shadows move with the player, vanish without residue and idle frames do not upload', () => {
  const l = light(room, [{ kind: 'lamp', level: 0, x: 0, z: 0, turn: 0 }]);
  l.update(sun);
  const clean = l.read();
  const version = l.tex.version;
  l.update(sun);
  expect(l.tex.version).toBe(version);
  l.update(sun, { x: 0.6, z: 0 });
  const shaded = l.read();
  expect(shaded).not.toEqual(clean);
  l.update(sun, { x: -0.6, z: 0 });
  expect(l.read()).not.toEqual(shaded);
  l.update(sun);
  expect(l.read()).toEqual(clean);
});
it('stops sunlight at a partition and casts shadows behind furniture', () => {
  const l = light();
  l.update(sun);
  const split = light({
    ...room,
    dividers: [{ level: 0, a: { x: -3, z: -1.75 }, b: { x: 3, z: -1.75 }, door: false }],
  });
  split.update(sun);
  expect(split.red()).toBe(0);
  const furnished = light(room, [{ kind: 'shelf', level: 0, x: -1.5, z: -1.9, turn: 0 }]);
  furnished.update(sun);
  expect(furnished.red()).toBeLessThan(l.red());
});
