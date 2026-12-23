import { InstancedMesh, type Group } from 'three';
import { enclosed, studioSize, type StudioHouse } from '../recovery/sim/studio';

/** Keep the original meadow and reaction field intact. Reproject only on construction / removal. */
export class FloorCover {
  private readonly beds = new Map<InstancedMesh, Map<number, number>>();
  private last: StudioHouse[] = [];

  constructor(...groups: Group[]) {
    for (const group of groups) {
      for (const bed of group.children) {
        if (bed instanceof InstancedMesh && bed.userData.groundPlant) this.beds.set(bed, new Map());
      }
    }
  }

  sync(houses: readonly StudioHouse[] = []) {
    if (houses.length === this.last.length && houses.every((h, i) => h === this.last[i])) return;
    this.last = houses.slice();
    const floors = houses
      .filter((s) => enclosed(s.design))
      .map((s) => ({
        at: s.at,
        size: studioSize(s.design, s.at.turn),
      }));
    for (const [bed, hidden] of this.beds) {
      const data = bed.instanceMatrix.array;
      const restored = hidden.size;
      for (const [index, y] of hidden) data[index] = y;
      hidden.clear();
      // These beds use world-space instance transforms. Allow for the tips bending in wind.
      if (floors.length)
        for (let i = 12; i < data.length; i += 16) {
          for (const { at, size } of floors) {
            if (Math.abs(data[i] - at.x) > size.x + 0.45 || Math.abs(data[i + 2] - at.z) > size.z + 0.45)
              continue;
            hidden.set(i + 1, data[i + 1]);
            data[i + 1] = -1000;
            break;
          }
        }
      if (restored || hidden.size) bed.instanceMatrix.needsUpdate = true;
    }
  }
}
