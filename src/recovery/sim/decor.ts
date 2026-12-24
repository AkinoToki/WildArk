import { panes } from './openings';
import type { StudioDesign } from './studio';

type Choice = 0 | 1 | 2 | 3;
const categories = ['frame', 'curtain', 'art', 'rug'] as const;
export type FloorDecor = Partial<Record<typeof categories[number], Choice>> & { slot?: number };
export type Decor = { lower?: FloorDecor; upper?: FloorDecor };

export function floorDecor(d: StudioDesign, level: number) {
  return level ? d.decor?.upper : d.decor?.lower;
}

export function decorIssue(d: StudioDesign): string {
  if (d.decor === undefined) return '';
  const record = (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (d.kitPlan || d.kind === 'gallery' || d.kind === 'fence') return '仅工坊住宅可设置软装';
  if (!record(d.decor)) return '软装数据无效';
  for (const [floor, options] of Object.entries(d.decor)) {
    if ((floor !== 'lower' && floor !== 'upper') || !record(options)) return '软装楼层无效';
    for (const [key, value] of Object.entries(options)) {
      // A floor can have 32 runs and up to three windows per run. Dormant
      // selections survive resizing or switching temporarily to a single floor.
      const max = key === 'slot' ? 95 : categories.some((k) => k === key) ? 3 : -1;
      if (!Number.isInteger(value) || value < 0 || value > max) return '软装款式或画位无效';
    }
  }
  return '';
}

/** A framed panel hangs in the inner window recess, leaving the façade intact.
 * Match the rectangular and free-plan bay spacing, skip the front doorway
 * and avoid hanging through a partition end. The rear bay is easiest to see
 * from the initial cutaway camera, so offer it first. */
export function artBays(d: StudioDesign, level: number) {
  const outline = level ? d.upperOutline ?? d.outline : d.outline;
  const runs = outline ?? [
    { x: d.width / 2, z: d.depth / 2 },
    { x: -d.width / 2, z: d.depth / 2 },
    { x: -d.width / 2, z: -d.depth / 2 },
    { x: d.width / 2, z: -d.depth / 2 },
  ];
  const bays: { edge: number; index: number; z: number; x: number }[] = [];
  const custom = outline ? panes(d).filter(p => p.level === level) : undefined;
  for (let edge = outline ? 0 : 1; edge < runs.length; edge++) {
    const a = runs[edge], b = runs[(edge + 1) % runs.length];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (!length || (!outline && edge === 3)) continue;
    const count = Math.min(d.windows, Math.max(1, Math.floor((length + .25) / 1.75)));
    const pitch = (length + .25) / count;
    const windows = custom?.filter(p => p.edge === edge) ?? Array.from({length: count}, (_, i) => ({
      at: length / 2 + pitch * (i + .5 - count / 2), width: Math.min(2.1, pitch - .64),
    }));
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    for (const [index, pane] of windows.entries()) {
      const offset = pane.at - length / 2;
      const half = pane.width / 2 + .12;
      const x = (a.x + b.x) / 2 + dx * offset, z = (a.z + b.z) / 2 + dz * offset;
      if (d.dividers?.some(w => w.level === level && [w.a, w.b].some(p =>
        Math.abs((p.x - x) * dz - (p.z - z) * dx) < .12 &&
        Math.abs((p.x - x) * dx + (p.z - z) * dz) < half))) continue;
      bays.push({ edge: outline ? edge : edge === 1 ? 3 : 2, index, x, z });
    }
  }
  return bays.sort((a, b) => a.z - b.z || Math.abs(a.x) - Math.abs(b.x));
}

export function dressFloor(d: StudioDesign, level: number, arg: string): StudioDesign {
  if ((level !== 0 && level !== 1) || level >= d.floors || d.kitPlan || d.kind === 'gallery' || d.kind === 'fence')
    return d;
  const key = level ? 'upper' : 'lower';
  const decor = { ...d.decor }, options = { ...decor[key] };
  if (arg === 'next' || arg === 'prev') {
    const count = artBays(d, level).length;
    if (!count || !options.art) return d;
    options.slot = ((options.slot ?? 0) + count + (arg === 'next' ? 1 : -1)) % count;
  } else if (arg !== 'reset') {
    const field = categories.find(k => arg.startsWith(k));
    if (!field || !/^[0-3]$/.test(arg.slice(field.length))) return d;
    const value = Number(arg.slice(field.length)) as Choice;
    if (value) options[field] = value;
    else delete options[field];
    if (!options.art) delete options.slot;
  }
  if (arg === 'reset' || !Object.keys(options).length) delete decor[key];
  else decor[key] = options;
  const next = { ...d };
  if (Object.keys(decor).length) next.decor = decor;
  else delete next.decor;
  return next;
}
