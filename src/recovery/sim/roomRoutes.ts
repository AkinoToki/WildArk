import { upperContains, deckDoors, extensions } from './upperPlan';
import { applianceAction, nearbyAppliance } from './appliances';
import type { Furnishing, StudioDesign } from './studio';
import { footprint, gapSquared } from './furniturePose';
import { roomContains, roomDoor } from './roomPlan';
import { hasStairs, inStairwell, stairPath, studioStairs } from './studioStairs';
import { entrances, entryFrame, doorCenter, lineBox, wallParts, type Point } from './floorPlan';

// Four-neighbour flood of capsule centres. The player has radius .38 m.
// Leave a small tolerance for skin width and avoid diagonal corner cutting.
const step = 0.2,
  body = 0.405;
const axes = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
export function routeError(
  d: StudioDesign,
  items: Furnishing[],
  level: number,
  visitor?: Point,
  checkSwitches = false,
): string {
  const stair = hasStairs(d);
  const start = stair ? stairPath(d)[level ? 2 : 0] : undefined;
  const entry = roomDoor(d);
  const frames = entrances(d).map(entryFrame);
  const origins: Point[] = [];
  if (!level) origins.push(d.entryWall ? entryFrame(d).point(0, -0.85) : { x: entry.x, z: entry.z - 0.85 });
  if (!level) for (const gate of frames.slice(1)) origins.push(gate.point(0, -0.85));
  if (start) origins.push(start);
  const [front, right, back, left] = level ? extensions(d) : [0, 0, 0, 0];
  // Compute wall intersections once per flood, not once per 20 cm sample.
  const doors = level ? deckDoors(d) : [];
  const contains = (x: number, z: number) =>
    level ? upperContains(d, x, z, 0.49, 0.49, false, doors) : roomContains(d, x, z, 0.49);
  for (const { center, box } of doors) origins.push(center, box);
  if (!origins.length) return '';
  for (const bay of d.kitPlan?.bays ?? [])
    if (bay.kind === 'door') {
      const [nx, nz] = axes[bay.side];
      origins.push({ x: bay.x - 0.8 * nx, z: bay.z - 0.8 * nz });
    }
  origins.push(...(d.kitPlan?.arrivals ?? []));
  const walls = (d.dividers ?? []).filter((w) => w.level === level);
  const barriers = walls.flatMap(wallParts);
  for (const w of walls)
    if (w.door) {
      const p = doorCenter(w);
      const dx = w.b.x - w.a.x,
        dz = w.b.z - w.a.z,
        len = Math.hypot(dx, dz);
      for (const side of [-1, 0, 1])
        origins.push({ x: p.x + (side * 0.65 * dz) / len, z: p.z - (side * 0.65 * dx) / len });
    }
  const furniture = items.filter((i) => i.level === level && i.kind !== 'rug').map(footprint);
  const w = Math.ceil((d.width + 2 * Math.max(left, right)) / step) + 1,
    h = Math.ceil((d.depth + 2 * Math.max(front, back)) / step) + 1;
  const walk = new Uint8Array(w * h);
  const x0 = (-(w - 1) * step) / 2,
    z0 = (-(h - 1) * step) / 2;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = x0 + i * step,
        z = z0 + j * step;
      if (!contains(x, z) || (stair && inStairwell(d, x, z, 0.41))) continue;
      if (barriers.some(([a, b]) => lineBox(a, b, x, z, body + 0.06, body + 0.06))) continue;
      if (furniture.some((f) => gapSquared(f, x, z) < body ** 2)) continue;
      walk[i + j * w] = 1;
    }
  const nearest = (p: Point, limit: number) => {
    const cx = Math.round((p.x - x0) / step),
      cz = Math.round((p.z - z0) / step);
    let idx = -1,
      score = limit ** 2;
    for (let j = Math.max(0, cz - 3); j <= Math.min(h - 1, cz + 3); j++)
      for (let i = Math.max(0, cx - 3); i <= Math.min(w - 1, cx + 3); i++) {
        if (!walk[j * w + i]) continue;
        const cost = (x0 + i * step - p.x) ** 2 + (z0 + j * step - p.z) ** 2;
        if (cost <= score) {
          idx = j * w + i;
          score = cost;
        }
      }
    return idx;
  };
  const queue = new Int32Array(w * h);
  function flood(k: number, tag: number) {
    let head = 0,
      end = 1;
    queue[0] = k;
    walk[k] = tag;
    const add = (n: number) => {
      if (walk[n] === 1) {
        walk[n] = tag;
        queue[end++] = n;
      }
    };
    // The exterior rim of the raster is always solid.
    while (head < end) {
      const p = queue[head++];
      add(p - w);
      add(p + w);
      add(p - 1);
      add(p + 1);
    }
    return end;
  }
  const first = nearest(origins[0], 0.38);
  if (first < 0) return '请留出入口或楼梯落脚区';
  const count = flood(first, 2);
  if (origins.some((p) => walk[nearest(p, 0.34)] !== 2)) return '门口、房间和楼梯之间需要留出通路';
  if (visitor && !(stair && inStairwell(d, visitor.x, visitor.z)) && walk[nearest(visitor, 0.56)] !== 2)
    return '请为角色留出返回入口的通路';
  if (count < 8) return '入口周围没有足够的通行空间';
  // Automatic furnishing must leave a reachable F prompt for every appliance.
  // Reuse the entry flood before checking other islands. Existing saves and
  // manual layouts retain the option of operating switches from the desk.
  if (checkSwitches) {
    const pending = new Set(items.filter((f) => f.level === level && applianceAction(f)));
    const flight = stair ? studioStairs(d) : undefined;
    for (let i = 0; pending.size && i < count; i++) {
      const x = x0 + (queue[i] % w) * step,
        z = z0 + Math.floor(queue[i] / w) * step;
      if (!level) {
        if (
          frames.some((frame) => {
            const relative = d.kitPlan ? { x: x - entry.x, z: z - entry.z } : frame.local({ x, z });
            return Math.abs(relative.x) < 0.78 && relative.z >= -1.4;
          })
        )
          continue;
      }
      if (flight) {
        const across = x * flight.side;
        if (!level && across > 0.78 && across <= flight.outerX && z >= flight.startZ - 0.15) continue;
        if (level && across <= flight.endX + 0.15 && z >= flight.outerZ && z <= flight.innerZ + 0.25)
          continue;
      }
      const action = nearbyAppliance({ design: d, items }, { x, z }, level);
      if (action) pending.delete(action);
    }
    if (pending.size) return '请给家具开关留出操作位置';
  }
  for (let k = 0; k < walk.length; k++)
    if (walk[k] === 1 && flood(k, 3) >= (walls.length ? 10 : 20))
      return '有区域无法到达，请增加门洞或移动家具';
  return '';
}
export function filterAccessible(d: StudioDesign, items: Furnishing[]) {
  if (!Array.from({ length: d.floors }, (_, i) => routeError(d, items, i)).some(Boolean)) return items;
  const out: Furnishing[] = [];
  for (const f of items) {
    out.push(f);
    if (f.kind !== 'rug' && routeError(d, out, f.level)) out.pop();
  }
  return out;
}
