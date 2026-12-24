import { expect, it } from 'vitest';
import * as T from 'three';
import { RoomSight } from '../src/recovery/world/RoomSight';
import { buildFurniture, buildInterior } from '../src/recovery/world/StudioInterior';
import { preset } from '../src/recovery/sim/studio';
import { roofGarden } from '../src/recovery/view/StudioPlans';
import { inHome } from '../src/recovery/world/HomePassage';

it.each([new T.OrthographicCamera(-5, 5, 5, -5), new T.PerspectiveCamera()])(
  'clears a furnished partition and restores its paint after orbit',
  (camera) => {
    const d = roofGarden(preset(), 'sky');
    d.dividers = [{ level: 0, door: false, a: { x: -4, z: 1 }, b: { x: 1, z: 1 } }];
    const room = buildInterior(d, 0, true);
    const shelf = buildFurniture('shelf');
    shelf.position.set(-1, 0, 0.5);
    room.add(shelf);
    room.updateMatrixWorld(true);
    const wall = room.getObjectByName('divider-0') as T.Mesh<T.BufferGeometry, T.Material>;
    const sight = new RoomSight(),
      feet = new T.Vector3(-1, 0, 0);
    wall.material.opacity = 0.68;
    wall.material.transparent = true;
    camera.position.set(-1, 6, 5);
    camera.lookAt(-1, 1, 0);
    camera.updateMatrixWorld();
    sight.reveal(camera, feet, [room]);
    expect(wall.material.opacity).toBeLessThan(0.2);
    expect(wall.material.depthWrite).toBe(false);
    expect((shelf.children[0] as T.Mesh<T.BufferGeometry, T.Material>).material.opacity).toBeLessThan(0.2);
    sight.restore();
    camera.position.z = -5;
    camera.lookAt(-1, 1, 0);
    camera.updateMatrixWorld();
    sight.reveal(camera, feet, [room]);
    expect(wall.material.opacity).toBe(0.68);
    expect(wall.material.transparent).toBe(true);
    expect(wall.material.depthWrite).toBe(true);
    expect((shelf.children[0] as T.Mesh<T.BufferGeometry, T.Material>).material.opacity).toBe(1);
  },
);
it('keeps the home camera over the projecting deck but releases it beneath and beyond it', () => {
  const home = {
    id: 1,
    at: { x: 0, y: 0, z: 0, turn: 0 },
    design: roofGarden(preset(), 'balcony'),
    items: [],
  };
  expect(inHome(home, { x: 0, y: 3, z: 3.4 })).toBe(true);
  expect(inHome(home, { x: 0, y: 0, z: 3.4 })).toBe(false);
  expect(inHome(home, { x: 0, y: 3, z: 4.3 })).toBe(false);
});
