import { it, expect, vi } from 'vitest';
import * as T from 'three';
import { floorFilm, dampFinish } from '../src/recovery/world/FloorFilm';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { controls } from '../src/recovery/sim/homeWater';
import { newHomestead } from '../src/recovery/sim/homestead';
import { buildFurniture } from '../src/recovery/world/StudioInterior';
import { disposeYardParts } from '../src/recovery/world/YardFinish';
function sample() {
  const s: StudioHouse = {
    id: 1,
    at: { x: 25, z: 4, y: 0, turn: 1 },
    design: { ...preset(), width: 7, depth: 5 },
    items: [{ kind: 'bed', x: 1, z: 1, level: 0, turn: 1 }],
  };
  const r = controls(s);
  return { s, r };
}
it('renders a continuous wet area on its own floor then hides after drainage', () => {
  const { s, r } = sample(),
    room = new T.Group(),
    update = floorFilm(room, s, 0);
  const film = room.children[0] as T.Mesh;
  r.film = { '0:2:2': 40, '0:3:2': 40 };
  update();
  expect(film.visible).toBe(true);
  const geometry = film.geometry,
    positions = geometry.getAttribute('position'),
    colors = geometry.getAttribute('color');
  let count = 0;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      z = positions.getZ(i);
    if (Math.abs(z - 1) < 0.01 && x >= 1 && x <= 1.5) {
      expect(colors.getW(i)).toBeGreaterThan(0.1);
      count++;
    }
    if (Math.abs(z + 1) < 0.01) expect(colors.getW(i)).toBe(0);
  }
  expect(count).toBe(6);
  delete r.film;
  update();
  expect(film.visible).toBe(false);
  disposeYardParts(room);
});
it('restores the original vertex paint after cleaning without remounting the bed', () => {
  const { s, r } = sample(),
    room = new T.Group(),
    bed = buildFurniture('bed');
  bed.userData.furnitureIndex = 0;
  room.add(bed);
  const update = dampFinish(room, s);
  const model = bed.children.find(
    (o) => o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial,
  ) as T.Mesh;
  const colors = model.geometry.getAttribute('color');
  const before = Array.from(colors.array);
  r.care = { 0: { damp: 100, stain: true, wear: 50 } };
  update();
  expect(Array.from(colors.array)).not.toEqual(before);
  delete r.care;
  update();
  expect(Array.from(colors.array)).toEqual(before);
  disposeYardParts(room);
});
it('cycles maintenance separately from door and irrigation controls and bills once', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: true }) });
  try {
    const { s, r } = sample(),
      h = newHomestead();
    h.studios = [s];
    r.care = { 0: { damp: 0, stain: true, wear: 100 } };
    const panel = new RainPanel();
    panel.toggle(s);
    panel.update(h, s, 0, true, 1);
    expect(r.drain).toBe(true);
    expect(panel.update(h, s, 1, true)).toContain('清洁');
    expect(panel.node.innerHTML).toContain('维修');
    expect(panel.update(h, s, 0, true)).toContain('维修完成');
    expect(panel.node.innerHTML).toContain('完好');
    panel.update(h, s, 0, false, -1);
    expect(panel.node.innerHTML).toContain('主门');
    expect(r.modes).toEqual({});
    expect(h.ledger.repairs!.wood).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
