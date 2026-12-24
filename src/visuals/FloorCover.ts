import { InstancedMesh, type Group } from 'three';
import type { Tile } from '../recovery/sim/architecture';
import { span } from '../recovery/sim/stairLayout';
import { enclosed, studioSize, type StudioHouse } from '../recovery/sim/studio';

const cell = (value: number) => Math.floor(value / 6);
interface PlantBed {
  mesh: InstancedMesh;
  hidden: Map<number, number>;
  next: Set<number>;
}

/** Keep the original meadow and reaction field intact. Reproject only on construction / removal. */
export class FloorCover {
  private readonly beds = new Map<InstancedMesh, PlantBed>();
  private readonly pending: PlantBed[] = [];
  private readonly blocks = new Map<string, Map<PlantBed, number[]>>();
  private last: StudioHouse[] = [];
  private dirty = false;
  private tiles: Tile[] = [];

  constructor(...groups: Group[]) {
    for (const group of groups) this.include(group);
  }

  // The eastern district streams in separately. Its flower bed is a child
  // of the grass mesh, and both can arrive after a house has been loaded.
  include(group: Group) {
    group.traverse(bed => {
      if (bed instanceof InstancedMesh && bed.userData.groundPlant && !this.beds.has(bed)) {
        const entry = {mesh: bed, hidden: new Map<number, number>(), next: new Set<number>()};
        this.beds.set(bed, entry);
        this.pending.push(entry);
        this.dirty = true;
      }
    });
  }

  // Build this lazily. The title and an undeveloped sandbox should pay
  // nothing for indexing. Culling can set mesh.count to zero temporarily,
  // so read the static world-space roots from the whole backing buffer.
  private index(bed: PlantBed) {
    const data = bed.mesh.instanceMatrix.array;
    for (let i = 12; i < data.length; i += 16) {
      const key = cell(data[i]) + ',' + cell(data[i + 2]);
      let block = this.blocks.get(key);
      if (!block) this.blocks.set(key, block = new Map());
      let roots = block.get(bed);
      if (!roots) block.set(bed, roots = []);
      roots.push(i);
    }
  }

  sync(houses: readonly StudioHouse[] = [], tiles: readonly Tile[] = []) {
    if (
      !this.dirty &&
      tiles.length === this.tiles.length &&
      tiles.every((t, i) => t.at === this.tiles[i].at) &&
      houses.length === this.last.length &&
      houses.every((h, i) => h === this.last[i])
    )
      return;
    this.dirty = false;
    this.last = houses.slice();
    this.tiles = tiles.slice();
    const floors = houses
      .filter((s) => enclosed(s.design))
      .map((s) => ({
        at: s.at,
        size: studioSize(s.design, s.at.turn),
      }));
    for (const tile of tiles) floors.push({ at: tile.at, size: { x: span / 2, z: span / 2 } });
    if (floors.length) {
      for (const bed of this.pending) this.index(bed);
      this.pending.length = 0;
    }
    for (const {at, size} of floors) {
      // Wind-bent tips may cross the slab even when their roots lie outside it.
      const rx = size.x + .45, rz = size.z + .45;
      const endX = cell(at.x + rx), endZ = cell(at.z + rz);
      for (let x = cell(at.x - rx); x <= endX; x++) {
        for (let z = cell(at.z - rz); z <= endZ; z++) {
          const block = this.blocks.get(x + ',' + z);
          if (!block) continue;
          for (const [bed, roots] of block) {
            const data = bed.mesh.instanceMatrix.array;
            for (const i of roots)
              if (Math.abs(data[i] - at.x) <= rx && Math.abs(data[i + 2] - at.z) <= rz)
                bed.next.add(i + 1);
          }
        }
      }
    }
    // Preserve the original height across overlapping foundations. Do not
    // re-upload a complete instance buffer if this bed did not change.
    for (const {mesh, hidden, next} of this.beds.values()) {
      const data = mesh.instanceMatrix.array;
      let changed = false;
      for (const [i, y] of hidden) {
        if (next.has(i)) continue;
        data[i] = y;
        hidden.delete(i);
        changed = true;
      }
      for (const i of next) {
        if (hidden.has(i)) continue;
        hidden.set(i, data[i]);
        data[i] = -1000;
        changed = true;
      }
      next.clear();
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
