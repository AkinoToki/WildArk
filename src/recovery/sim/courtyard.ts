import { shortages, supplies, type Cargo, type HomesteadState, type Location } from './homestead';
import {
  buildStudio,
  preset,
  studioCost,
  studioLimit,
  studioSize,
  type StudioDesign,
  type StudioKind,
} from './studio';
import type { Vec3Like } from './types';

export const courtyardNames = {
  garden: '松篱小院',
  veranda: '听雨廊庭',
  compound: '双舍工坊',
} as const;
export type CourtyardKind = keyof typeof courtyardNames;
type Part = { design: StudioDesign; at: Location };
export interface Courtyard {
  kind: CourtyardKind;
  seed: number;
  palette: StudioDesign['palette'];
  width: number;
  depth: number;
  parts: Part[];
}

/** Local +Z is the street. Keep a clear walk from the gate to part zero.
 * Mirroring moves the workshop and portico, but keeps their doors facing inward.
 * Meter dimensions include the swept paths, snapped outwards for the site guide. */
export function courtyard(kind: CourtyardKind, seed = 2418, palette: StudioDesign['palette'] = 0): Courtyard {
  const parts: Part[] = [];
  const side = seed % 2 ? -1 : 1;
  const add = (type: StudioKind, width: number, x: number, z: number, turn = 0) => {
    const design = preset(type, (seed + parts.length * 7919) % 1000000);
    Object.assign(design, { width, palette, bend: 0 });
    parts.push({ design, at: { x, z, turn, y: 0 } });
    return design;
  };
  const large = kind === 'compound';
  const house = add('cabin', large ? 6 : kind === 'garden' ? 5 : 4, 0, large ? -3.5 : -2.25);
  house.depth = large ? 5 : 4;
  house.windows = 1 + (seed % 2);
  house.roof = seed % 5 === 2 ? 'flat' : 'gable';
  house.awning = seed % 3 !== 1;
  if (large) {
    // A second fully independent room, with a roofed gallery opposite it.
    const workshop = add('atelier', 4, side * 4.5, 1.5, side === 1 ? 3 : 1);
    workshop.depth = 4;
    workshop.palette = ((palette + 1) % 4) as StudioDesign['palette'];
    add('gallery', 5, -side * 4.5, 2.25, 1);
    for (const sign of [-1, 1]) {
      const fence = add('fence', 4, sign * 3.5, 5.75);
      fence.smooth = true;
      fence.path = [0, -0.25, -0.25, -0.25, 0];
    }
  } else {
    for (const sign of [-1, 1]) {
      if (kind === 'veranda' && sign === side) {
        add('gallery', 4, sign * 2.25, 2.25, 1);
      } else {
        const fence = add('fence', 4, sign * 1.5, 2.25, 1);
        fence.smooth = true;
        fence.path = [-sign * 0.25, 0, sign * 0.25, 0, seed % 3 ? 0 : sign * 0.25];
      }
    }
  }
  let width = 0,
    depth = 0;
  for (const { design, at } of parts) {
    const half = studioSize(design, at.turn);
    width = Math.max(width, Math.ceil(4 * (Math.abs(at.x) + half.x)) / 2);
    depth = Math.max(depth, Math.ceil(4 * (Math.abs(at.z) + half.z)) / 2);
  }
  return { kind, seed, palette, width, depth, parts };
}

export function courtyardCost(plan: Courtyard): Partial<Cargo> {
  const total: Partial<Cargo> = {};
  for (const p of plan.parts) {
    const part = studioCost(p.design);
    for (const k of supplies) if (part[k]) total[k] = (total[k] ?? 0) + part[k]!;
  }
  return total;
}

/** Exact quarter turns avoid tiny errors that break the 25 cm save grid. */
export function onPlot(at: Location, x: number, z: number, turn = 0): Location {
  const t = at.turn;
  return {
    x: at.x + [x, z, -x, -z][t],
    z: at.z + [z, -x, -z, x][t],
    y: at.y,
    turn: (t + turn) % 4,
  };
}

/** Run each original recipe on a private ledger. No new currency, save schema
 * or refund path: the finished structures are ordinary, individually editable homes. */
export function commitCourtyard(h: HomesteadState, plan: Courtyard, locations: Location[], feet: Vec3Like) {
  if (!plan.parts.length || locations.length !== plan.parts.length) return '请重新踏勘院落';
  if ((h.studios?.length ?? 0) + locations.length > studioLimit) return '剩余建筑名额不足';
  const lack = shortages(h.cargo, courtyardCost(plan));
  if (lack) return '还缺' + lack;
  const work = { ...h, cargo: { ...h.cargo }, studios: [...(h.studios ?? [])] };
  for (const [i, part] of plan.parts.entries()) {
    const error = buildStudio(work, structuredClone(part.design), locations[i], feet);
    if (error) return error;
  }
  Object.assign(h.cargo, work.cargo);
  h.studios = work.studios;
  return '';
}
