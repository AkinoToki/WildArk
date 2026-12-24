import * as T from 'three';
import type { StudioDesign } from '../sim/studio';
import { lineBox, type Point } from '../sim/floorPlan';
import { roomsOn, zoneAt } from '../sim/roomStyles';
import { themes } from './StudioInterior';
import { floorBoardsByStyle } from './PlanModel';

interface Vertex extends Point {
  pos: T.Vector3;
  normal: T.Vector3;
  color: T.Color;
}
function split(poly: Vertex[], a: Point, b: Point) {
  const dist = poly.map((p) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x));
  if (Math.min(...dist) >= -1e-6 || Math.max(...dist) <= 1e-6) return [poly];
  const pos: Vertex[] = [],
    neg: Vertex[] = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    const p = poly[i],
      q = poly[j],
      u = dist[i],
      v = dist[j];
    if (u >= 0) pos.push(p);
    if (u <= 0) neg.push(p);
    if (u * v >= 0) continue;
    const t = u / (u - v);
    const edge = {
      x: p.x + (q.x - p.x) * t,
      z: p.z + (q.z - p.z) * t,
      pos: p.pos.clone().lerp(q.pos, t),
      normal: p.normal.clone().lerp(q.normal, t).normalize(),
      color: p.color.clone().lerp(q.color, t),
    };
    pos.push(edge);
    neg.push(edge);
  }
  return [pos, neg];
}

// Cut only painted triangles at the partition lines. This keeps the existing
// boards, shadows, trim, cutaway wall nodes and stair aperture in one batch.
export function finishRooms(root: T.Group, d: StudioDesign, level: number) {
  const styles = d.roomStyles?.filter((s) => s.level === level && (s.wallStyle!==undefined || s.floorStyle!==undefined));
  if (!styles?.length) return;
  const zones = roomsOn(d, level);
  const walls = d.dividers?.filter((w) => w.level === level) ?? [];
  const base = themes[d.wallStyle ?? d.palette];
  const stains = floorBoardsByStyle.map((stain) => new T.Color(stain[0]));
  const baseFloor = stains[d.floorStyle ?? level];
  const keys = ['wall', 'trim', 'cloth', 'lining'] as const;
  const paints = keys.map((k) => new T.Color(base[k]));
  const tint = styles.map((s) => ({
    room: s.room,
    floor: s.floorStyle === undefined ? undefined : stains[s.floorStyle],
    wall: s.wallStyle === undefined ? undefined : keys.map((k) => new T.Color(themes[s.wallStyle!][k])),
  }));
  root.updateMatrixWorld(true);
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh) || !mesh.material.isMeshStandardMaterial) return;
    const floor = mesh.name === 'floor';
    const outer = mesh.parent?.userData.wall !== undefined;
    if (!floor && !outer && !mesh.name.startsWith('divider-')) return;
    if (!tint.some((s) => (floor ? s.floor : s.wall))) return;
    const geo: T.BufferGeometry = mesh.geometry;
    const { position, normal, color } = geo.attributes;
    const pos: number[] = [],
      norm: number[] = [],
      cols: number[] = [];
    const read = (i: number): Vertex => {
      const v = new T.Vector3().fromBufferAttribute(position, i);
      // The inner wall panel may be recessed slightly behind the footprint.
      const p = outer ? new T.Vector3(v.x, v.y, 0.025).applyMatrix4(mesh.parent!.matrixWorld) : v;
      return {
        pos: v,
        x: p.x,
        z: p.z,
        normal: new T.Vector3().fromBufferAttribute(normal, i),
        color: new T.Color().fromBufferAttribute(color, i),
      };
    };
    for (let i = 0; i < geo.index!.count; i += 3) {
      const tri = [0, 1, 2].map((k) => read(geo.index!.getX(i + k)));
      let key = -1;
      if (!floor) {
        const c = tri[0].color.clone().multiplyScalar(1 / (0.89 + 0.11 * tri[0].normal.y));
        key = paints.findIndex(
          (p) => Math.abs(c.r - p.r) + Math.abs(c.g - p.g) + Math.abs(c.b - p.b) < 0.0001,
        );
      }
      const decorate = floor ? tri.every((v) => v.pos.y > -0.004 && v.normal.y > 0.9) : key >= 0;
      let pieces = [tri];
      if (decorate && walls.length) {
        const xs = tri.map((v) => v.x),
          zs = tri.map((v) => v.z);
        const x = Math.min(...xs),
          z = Math.min(...zs),
          w = (Math.max(...xs) - x) / 2,
          h = (Math.max(...zs) - z) / 2;
        for (const { a, b } of walls)
          if (lineBox(a, b, x + w, z + h, w + 0.1, h + 0.1)) pieces = pieces.flatMap((p) => split(p, a, b));
      }
      for (const poly of pieces) {
        const id = decorate
          ? zoneAt(
              zones,
              poly.reduce((s, v) => s + v.x, 0) / poly.length,
              poly.reduce((s, v) => s + v.z, 0) / poly.length,
            )
          : -1;
        const style = tint.find((s) => s.room === id);
        const target = floor ? style?.floor : style?.wall?.[key];
        const src = floor ? baseFloor : paints[key];
        for (let j = 2; j < poly.length; j++)
          for (const v of [poly[0], poly[j - 1], poly[j]]) {
            pos.push(v.pos.x, v.pos.y, v.pos.z);
            norm.push(v.normal.x, v.normal.y, v.normal.z);
            const c = v.color;
            if (target)
              cols.push((c.r * target.r) / src.r, (c.g * target.g) / src.g, (c.b * target.b) / src.b);
            else cols.push(c.r, c.g, c.b);
          }
      }
    }
    mesh.geometry = new T.BufferGeometry()
      .setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      .setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
      .setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    geo.dispose();
  });
}
