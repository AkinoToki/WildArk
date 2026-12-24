import { expect, it } from 'vitest';
import { BoxGeometry, MeshBasicMaterial, Group, InstancedMesh, Matrix4 } from 'three';
import { FloorCover } from '../src/visuals/FloorCover';
import { preset } from '../src/recovery/sim/studio';

it('clears ground plants only under rotated homes and restores their heights on demolition', () => {
  const group = new Group();
  const plants = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 3);
  plants.userData.groundPlant = true;
  for (const [i, x, z] of [
    [0, 20, 10],
    [1, 20, 13.2],
    [2, 23.2, 10],
  ])
    plants.setMatrixAt(i, new Matrix4().makeTranslation(x, i + 0.25, z));
  group.add(plants);
  const cover = new FloorCover(group);
  const cabin = { id: 1, design: preset(), items: [], at: { x: 20, y: 0, z: 10, turn: 1 } };
  const heights = () => [0, 1, 2].map((i) => plants.instanceMatrix.array[i * 16 + 13]);
  cover.sync([cabin]);
  expect(heights()).toEqual([-1000, -1000, 2.25]);
  const version = plants.instanceMatrix.version;
  cover.sync([cabin]);
  expect(plants.instanceMatrix.version).toBe(version);
  cover.sync([{ ...cabin, design: preset('fence') }]);
  expect(heights()).toEqual([0.25, 1.25, 2.25]);
  cover.sync([cabin]);
  cover.sync([], [{ id: 1, at: cabin.at, sides: [null, null, null, null], roof: null, ridge: 0 }]);
  expect(heights()).toEqual([-1000, 1.25, 2.25]);
  cover.sync();
  expect(heights()).toEqual([0.25, 1.25, 2.25]);
});

it('clears a saved home when nested street plants stream in later, even when culled', () => {
  const east = new Group(), cover = new FloorCover();
  const cabin = { id: 1, design: preset(), items: [], at: { x: 66.5, y: 0, z: 32.25, turn: 3 } };
  cover.sync([cabin]);
  const grass = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1);
  grass.userData.groundPlant = true;
  grass.setMatrixAt(0, new Matrix4().makeTranslation(66.5, 0.25, 32.25));
  const flowers = grass.clone();
  grass.add(flowers);
  east.add(grass);
  flowers.count = 0;
  cover.include(east);
  cover.sync([cabin]);
  for (const bed of [grass, flowers]) expect(bed.instanceMatrix.array[13]).toBe(-1000);
  cover.include(east);
  cover.sync();
  for (const bed of [grass, flowers]) expect(bed.instanceMatrix.array[13]).toBe(.25);
});

it('does not upload an unchanged bed when footprints overlap or a distant house changes', () => {
  const group = new Group();
  const plants = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 3);
  plants.userData.groundPlant = true;
  for (const [i, x] of [-6.1, -5.9, 7].entries())
    plants.setMatrixAt(i, new Matrix4().makeTranslation(x, i + .25, -6));
  group.add(plants);
  const cover = new FloorCover(group);
  const a = {id: 1, design: preset(), items: [], at: {x: -6, y: 0, z: -6, turn: 0}};
  const b = {...a, id: 2, at: {...a.at, x: -5}};
  const c = {...a, id: 3, at: {...a.at, x: 107}};
  const heights = () => [0,1,2].map(i=>plants.instanceMatrix.array[i*16+13]);
  cover.sync([a]);
  expect(heights()).toEqual([-1000, -1000, 2.25]);
  const version = plants.instanceMatrix.version;
  cover.sync([a,b,c]);
  cover.sync([b]);
  expect(plants.instanceMatrix.version).toBe(version);
  expect(heights()).toEqual([-1000, -1000, 2.25]);
  cover.sync([c]);
  expect(heights()).toEqual([.25, 1.25, 2.25]);
  expect(plants.instanceMatrix.version).toBe(version+1);
});
