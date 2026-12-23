import { expect, it } from 'vitest';
import * as T from 'three';
import { preset } from '../src/recovery/sim/studio';
import { studioStairs } from '../src/recovery/sim/studioStairs';
import { buildInterior } from '../src/recovery/world/StudioInterior';
import { buildWalkableExterior } from '../src/recovery/world/StudioExterior';

it.each([
  [4, 4],
  [6, 5],
  [10, 8],
])(
  'cuts the same L in the exterior slab and every interior plinth of the %i×%i upper floor',
  (width, depth) => {
    const d = { ...preset(), width, depth, floors: 2 as const };
    const { cx, cz, endX, startZ } = studioStairs(d);
    const shell = buildWalkableExterior(d);
    const room = buildInterior(d, 1, true);
    const floor = room.getObjectByName('floor')!;
    shell.updateMatrixWorld(true);
    room.updateMatrixWorld(true);
    const solid = (x: number, z: number, object: T.Object3D, y: number) =>
      new T.Raycaster(new T.Vector3(x, y + 0.4, z), new T.Vector3(0, -1, 0), 0, 1).intersectObject(
        object,
        true,
      ).length > 0;
    for (const [x, z, filled] of [
      [cx, 0, false],
      [0, cz, false],
      [cx, cz, false],
      [endX - 0.41, cz, true],
      [cx, startZ + 0.41, true],
      [0.07, 0.076, true],
    ] as const) {
      expect(solid(x, z, shell, 3)).toBe(filled);
      expect(solid(x, z, floor, 0)).toBe(filled);
    }
  },
);
