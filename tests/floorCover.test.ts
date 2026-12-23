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
