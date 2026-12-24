import {
  arrange,
  fitLegacyStairs,
  enclosed,
  needPlan,
  preset,
  validDesign,
  validLayout,
  type StudioDesign,
  type Furnishing,
} from '../sim/studio';
import type { HomesteadState } from '../sim/homestead';

export type Draft = { design: StudioDesign; items: Furnishing[] };
export function makeDraft(design: StudioDesign): Draft {
  return { design, items: Array.from({ length: design.floors }, (_, i) => arrange(design, i)).flat() };
}
export function parseDraft(raw: string): Draft | undefined {
  if (raw.length > 65536) return;
  try {
    const v = JSON.parse(raw);
    if (
      v?.format !== 'wildark.home.1' ||
      !validDesign(v.design) ||
      (!validLayout(v.design, v.items) &&
        (v.design.outline ||
          v.design.dividers ||
          v.design.stairMirror ||
          v.design.stairInset ||
          v.design.stairForward ||
          !validLayout(v.design, v.items, true)))
    )
      return;
    // Retain only public parameters. Never accept a location, price or research flag.
    const d: StudioDesign = { ...preset() };
    for (const key of Object.keys(d) as (keyof StudioDesign)[]) Object.assign(d, { [key]: v.design[key] });
    for (const key of [
      'lighting',
      'stairInset',
      'stairForward',
      'stairMirror',
      'wallStyle',
      'floorStyle',
    ] as const) {
      if (v.design[key] !== undefined) Object.assign(d, { [key]: v.design[key] });
    }
    const point = ({ x, z }: { x: number; z: number }) => ({ x, z });
    const source: StudioDesign = v.design;
    if (source.roomStyles)
      d.roomStyles = source.roomStyles.map(({ level, room, wallStyle, floorStyle, purpose }) => ({
        level,
        room,
        ...(purpose ? { purpose } : {}),
        ...(floorStyle === undefined ? {} : { floorStyle }),
        ...(wallStyle === undefined ? {} : { wallStyle }),
      }));
    if (source.hangings) d.hangings = structuredClone(source.hangings);
    if (source.decor) d.decor = structuredClone(source.decor);
    if (source.upperOutline) d.upperOutline = source.upperOutline.map(point);
    if (source.exits) d.exits = source.exits.map(({ edge, at }) => ({ edge, at }));
    if (source.entryWall) d.entryWall = { edge: source.entryWall.edge, at: source.entryWall.at };
    if (source.entryX !== undefined) d.entryX = source.entryX;
    if (source.windowPlan)
      d.windowPlan = source.windowPlan.map(({ level, edge, at, width }) => ({ level, edge, at, width }));
    if (source.balcony) d.balcony = source.balcony;
    if (source.sideDecks)
      d.sideDecks = source.sideDecks.map(({ side, depth, offset }) => ({ side, depth, offset }));
    if (source.extraVoids) d.extraVoids = source.extraVoids.map(({ x, z, w, d }) => ({ x, z, w, d }));
    if (source.atrium) {
      const { x, z, w, d: depth } = source.atrium;
      d.atrium = { x, z, w, d: depth };
    }
    if (source.outline) d.outline = source.outline.map(point);
    if (source.dividers)
      d.dividers = source.dividers.map(({ a, b, door, level, offset }) => ({
        ...(offset === undefined ? {} : { offset }),
        a: point(a),
        b: point(b),
        door,
        level,
      }));
    if (v.design.path) d.path = v.design.path;
    if (v.design.smooth !== undefined) d.smooth = v.design.smooth;
    return {
      design: d,
      items: fitLegacyStairs(d, v.items).map(
        ({ kind, x, z, turn, angle, level, on, bundle, surface, beam }: Furnishing) => ({
          ...(surface ? { surface: structuredClone(surface) } : {}),
          ...(beam ? { beam: structuredClone(beam) } : {}),
          ...(bundle === undefined ? {} : { bundle }),
          ...(angle === undefined ? {} : { angle }),
          ...(on === undefined ? {} : { on }),
          kind,
          x,
          z,
          turn,
          level,
        }),
      ),
    };
  } catch {
    return;
  }
}
export function alternatives(h: HomesteadState, d: StudioDesign) {
  return Array.from({ length: 6 }, (_, i) => {
    const seed = (d.seed + 7919 * i) % 1000000;
    const next = { ...d, seed };
    if (i === 0) return next;
    next.palette = ((d.palette + i) % 4) as StudioDesign['palette'];
    next.lamps = i % 3 !== 2;
    if (enclosed(d)) {
      next.awning = (i % 2 === 0) !== d.awning;
      next.windows = 1 + (seed % 3);
      next.roof = (['gable', 'flat', 'shed'] as const)[i % 3];
      if (needPlan(h, next) === 'shed') next.roof = 'gable';
      if (next.outline) next.roof = 'flat';
    } else {
      next.path = Array.from({ length: 5 }, (_, j) => Math.round(Math.sin(j * 1.5 + i) * 6) / 4);
      next.smooth = i % 2 === 0;
      next.spacing = 1 + (i % 3);
    }
    return next;
  });
}
export class DraftHistory {
  value: Draft = makeDraft(preset());
  private before: Draft[] = [];
  private after: Draft[] = [];
  get canUndo() {
    return !!this.before.length;
  }
  get canRedo() {
    return !!this.after.length;
  }
  reset(v: Draft) {
    this.value = structuredClone(v);
    this.before = [];
    this.after = [];
  }
  push(v: Draft) {
    this.before.push(this.value);
    if (this.before.length > 32) this.before.shift();
    this.value = v;
    this.after = [];
  }
  travel(redo: boolean) {
    const src = redo ? this.after : this.before,
      dest = redo ? this.before : this.after;
    if (!src.length) return false;
    dest.push(this.value);
    this.value = src.pop()!;
    return true;
  }
}
