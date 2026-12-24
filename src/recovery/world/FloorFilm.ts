import * as T from 'three';
import type { StudioHouse } from '../sim/studio';
import { clearPath, filmRadius, type Film } from '../sim/floorWater';

// One continuous, translucent surface for the connected wet cells on this storey.
// Weight the edge of neighbouring pools together, with a fine glint on the rim.
export function floorFilm(room: T.Group, s: StudioHouse, level: number) {
  const w = s.design.width + 1,
    d = s.design.depth + 1,
    scale = 10,
    columns = w * scale + 1;
  const geo = new T.PlaneGeometry(w, d, w * scale, d * scale);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position'),
    field = new Float32Array(pos.count);
  const color = new T.BufferAttribute(new Float32Array(4 * pos.count), 4);
  geo.setAttribute('color', color);
  const mesh = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
  );
  mesh.name = '地面漫流';
  mesh.position.y = 0.041;
  mesh.renderOrder = 1;
  mesh.visible = false;
  mesh.raycast = () => {};
  room.add(mesh);
  let previous: Film | undefined;
  return () => {
    const film = s.rain?.film;
    if (previous === film) return;
    previous = film;
    mesh.visible = false;
    if (!film) return;
    field.fill(0);
    for (const [key, n] of Object.entries(film)) {
      const [l, i, j] = key.split(':').map(Number);
      if (l !== level) continue;
      const p = { x: i / 2, z: j / 2 },
        r = filmRadius(n) + 0.06;
      const col = (p.x + w / 2) * scale,
        row = (p.z + d / 2) * scale;
      for (let y = Math.max(0, row - 5); y <= Math.min(d * scale, row + 5); y++)
        for (let x = Math.max(0, col - 5); x <= Math.min(w * scale, col + 5); x++) {
          const idx = y * columns + x,
            q = { x: pos.getX(idx), z: pos.getZ(idx) };
          const v = 1 - ((p.x - q.x) ** 2 + (p.z - q.z) ** 2) / (r * r);
          if (v <= 0 || !clearPath(s.design, level, p, q)) continue;
          field[idx] += v * Math.min(1, 0.25 + n / 12);
          mesh.visible = true;
        }
    }
    for (let i = 0; i < field.length; i++) {
      const v = field[i];
      if (v < 0.08) {
        color.setW(i, 0);
        continue;
      }
      const gleam =
        Math.max(0, 1 - 4 * Math.abs(v - 0.26)) * (0.5 + 0.35 * Math.cos(pos.getX(i) * 5 + pos.getZ(i) * 3));
      color.setXYZW(
        i,
        0.025 + gleam * 0.48,
        0.23 + gleam * 0.55,
        0.35 + gleam * 0.53,
        Math.min(0.59, v * 1.9),
      );
    }
    color.needsUpdate = true;
  };
}

// Change the vertex paint near the floor, leaving time-of-day tint and lights intact.
export function dampFinish(room: T.Group, s: StudioHouse) {
  const updates: (() => void)[] = [];
  for (const root of room.children) {
    const i = root.userData.furnitureIndex;
    if (i === undefined) continue;
    root.traverse((o) => {
      if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshStandardMaterial)) return;
      const pos = o.geometry.getAttribute('position'),
        paint = o.geometry.getAttribute('color');
      if (!paint) return;
      let base: T.BufferAttribute | undefined,
        prev = 0;
      updates.push(() => {
        const c = s.rain?.care?.[i];
        const stage = c ? Math.ceil(c.damp / 10) + Number(c.stain) * 20 + Math.ceil(c.wear / 10) * 100 : 0;
        if (prev === stage) return;
        prev = stage;
        base ??= paint.clone() as T.BufferAttribute;
        const damp = (c?.damp ?? 0) / 100,
          stain = (c?.stain ? 0.22 : 0) + (c?.wear ?? 0) * 0.003;
        for (let k = 0; k < pos.count; k++) {
          const f = Math.max(0, 1 - Math.max(0, pos.getY(k) - 0.14) * 1.65);
          paint.setXYZ(
            k,
            base.getX(k) * (1 - f * (damp * 0.62 + stain * 0.45)),
            base.getY(k) * (1 - f * (damp * 0.32 + stain)),
            base.getZ(k) * (1 - f * stain * 1.4) + 0.07 * damp * f,
          );
        }
        paint.needsUpdate = true;
      });
    });
  }
  return () => {
    for (const update of updates) update();
  };
}
