import type { HomesteadState } from '../sim/homestead';
import { describe, shortages } from '../sim/homestead';
import { validDesign, validLayout, needPlan, plans, studioCost, furniture, enclosed } from '../sim/studio';
import { hasStairs } from '../sim/studioStairs';
import { rectangle, type Point } from '../sim/floorPlan';
import { roomsOn, zoneAt } from '../sim/roomStyles';
import { furnitureDegrees, setFurnitureDegrees } from '../sim/furniturePose';
import { available, projectKeys } from '../sim/crafts';
import { routeError } from '../sim/roomRoutes';
import { parseDraft, type Draft } from './StudioDraft';

// A portable home never carries a player's utilities, storage, site or research.
// Reuse the old reader's whitelist for exporting a built house as well as for
// reading untrusted text. Lamp settings are design data, switch states are not.
export function readBlueprint(raw: string): Draft | undefined {
  const draft = parseDraft(raw);
  if (!draft) return;
  for (const item of draft.items) delete item.on;
  if (enclosed(draft.design))
    for (let floor = 0; floor < draft.design.floors; floor++)
      if (routeError(draft.design, draft.items, floor)) return;
  return draft;
}

export function writeBlueprint({ design, items }: Draft) {
  const format = 'wildark.home.1';
  const clean = readBlueprint(JSON.stringify({ format, design, items }));
  return clean ? JSON.stringify({ format, ...clean }) : '';
}

export function blueprintTerms(h: HomesteadState, { design, items }: Draft) {
  const cost = studioCost(design);
  const research = needPlan(h, design);
  const gap = shortages(h.cargo, cost);
  const missing = projectKeys.flatMap(key => {
    const count = -available(h, key, items);
    return count > 0 ? [furniture[key].name + ' ×' + count] : [];
  });
  return {
    materials: describe(cost),
    notices: [
      ...(research ? ['先解锁' + plans[research].name + ' · 种子 ×' + plans[research].seeds] : []),
      ...(gap ? ['缺 ' + gap] : []),
      ...(missing.length ? ['需制作 ' + missing.join('、')] : []),
    ],
  };
}

export const schemes = [
  { name: '雾松', palette: 0, wallStyle: 0, floorStyle: 0, lighting: 1, frame: 3, curtain: 1, rug: 0 },
  { name: '晚麦', palette: 3, wallStyle: 1, floorStyle: 1, lighting: 0, frame: 1, curtain: 2, rug: 3 },
] as const;
export type Finish = -1 | 0 | 1;

function reflect(p: Point) { p.x = -p.x || 0; }
function reverseLoop(p: Point[]) {
  // Keep the two front reference points in slots 0 and 1. Reversing the
  // remaining wall order preserves the original winding and outward normals.
  p.forEach(reflect);
  p.splice(0, p.length, p[1], p[0], ...p.slice(2).reverse());
}

function mirror({ design: d, items }: Draft) {
  if (!enclosed(d)) {
    if (d.path) d.path.reverse();
    return;
  }
  function anchor(p: { edge: number; at: number }, level = 0, unit = 1) {
    const poly = (level ? d.upperOutline : undefined) ?? d.outline ?? rectangle(d);
    const a = poly[p.edge], b = poly[(p.edge + 1) % poly.length];
    const length = Math.hypot(a.x - b.x, a.z - b.z);
    p.edge = (poly.length - p.edge) % poly.length;
    p.at = length * unit - p.at;
  }
  const oldRooms = Array.from({ length: d.floors }, (_, level) => roomsOn(d, level));
  if (d.entryX !== undefined) d.entryX = -d.entryX || 0;
  if (d.entryWall) anchor(d.entryWall);
  for (const door of d.exits ?? []) {
    if (door.edge === 0) door.at = -door.at || 0;
    else anchor(door);
  }
  for (const pane of d.windowPlan ?? []) anchor(pane, pane.level);
  for (const h of d.hangings ?? []) {
    if (h.edge < 0) {
      // Divider endpoints keep their order, so only the mounting side changes.
      if (h.reverse) delete h.reverse;
      else h.reverse = true;
    } else {
      anchor(h, h.level, 10);
      h.at = Math.round(h.at);
    }
  }
  for (const wall of d.dividers ?? []) { reflect(wall.a); reflect(wall.b); }
  if (d.outline) reverseLoop(d.outline);
  if (d.upperOutline) reverseLoop(d.upperOutline);
  for (const wing of d.sideDecks ?? []) {
    if (wing.side === 2) wing.offset = -wing.offset || 0;
    else wing.side = wing.side === 1 ? 3 : 1;
  }
  if (d.atrium) reflect(d.atrium);
  d.extraVoids?.forEach(reflect);
  if (hasStairs(d)) {
    if (d.stairMirror) delete d.stairMirror;
    else d.stairMirror = true;
  }
  const newRooms = Array.from({ length: d.floors }, (_, level) => roomsOn(d, level));
  for (const style of d.roomStyles ?? []) {
    const { x, z } = oldRooms[style.level][style.room].center;
    style.room = zoneAt(newRooms[style.level], -x, z);
  }
  for (const f of items) {
    reflect(f);
    setFurnitureDegrees(f, -furnitureDegrees(f));
    for (const o of f.surface ?? []) {
      o.u = -o.u || 0;
      o.turn = (4 - o.turn) % 4;
    }
  }
}

// Always branch from the pristine source. Switching styles never compounds
// rotations, grid rounding or history entries.
export function blueprintVariant(source: Draft, mirrored: boolean, finish: Finish): Draft | undefined {
  const draft = structuredClone(source);
  if (mirrored) mirror(draft);
  const d = draft.design;
  if (finish !== -1) {
    const { palette, wallStyle, floorStyle, lighting, frame, curtain, rug } = schemes[finish];
    d.palette = palette;
    if (enclosed(d)) {
      Object.assign(d, { wallStyle, floorStyle, lighting });
      for (const r of d.roomStyles ?? []) Object.assign(r, { wallStyle, floorStyle });
      d.decor ??= {};
      for (const floor of ['lower', 'upper'] as const) {
        if (floor === 'upper' && d.floors === 1) continue;
        d.decor[floor] = { ...d.decor[floor], frame, curtain, rug };
      }
    }
  }
  if (!validDesign(d) || !validLayout(d, draft.items)) return;
  if (enclosed(d))
    for (let i = 0; i < d.floors; i++) if (routeError(d, draft.items, i)) return;
  return draft;
}
