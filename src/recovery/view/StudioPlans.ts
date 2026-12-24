import { refitHangings } from '../sim/hangings';
import { remapStyles } from '../sim/roomStyles';
import { entryEdge, hitsDivider, type Point } from '../sim/floorPlan';
import {
  arrange,
  fitPlanStairs,
  planIssue,
  validDesign,
  validLayout,
  furnishedError,
  type Furnishing,
  type StudioDesign,
} from '../sim/studio';
import { filterAccessible, routeError } from '../sim/roomRoutes';
import { hasStairs, inStairwell } from '../sim/studioStairs';
import type { Draft } from './StudioDraft';

export function samplePlan(base: StudioDesign, kind: 'bay' | 'suite' | 'plain'): StudioDesign {
  const d = { ...base };
  delete d.dividers;
  delete d.outline;
  delete d.atrium;
  delete d.extraVoids;
  delete d.sideDecks;
  delete d.entryX;
  delete d.entryWall;
  delete d.exits;
  delete d.windowPlan;
  delete d.balcony;
  delete d.upperOutline;
  if (kind === 'plain') return d;
  const a = d.width / 2,
    b = d.depth / 2;
  d.roof = 'flat';
  const corners =
    kind === 'bay'
      ? [
          [-a, b],
          [-a, -b + 1],
          [-a + 1, -b],
          [a - 1, -b],
          [a, -b + 1],
          [a, b],
        ]
      : [
          [-a, b],
          [-a, -b + 1],
          [-a + 1, -b + 1],
          [-a + 1, -b],
          [a - 1, -b],
          [a, -b + 1],
          [a, b],
        ];
  d.outline = [...entryEdge(d), ...corners.map(([x, z]) => ({ x, z }))];
  if (kind === 'suite') {
    d.dividers = [{ a: { x: -a, z: 0 }, b: { x: a, z: 0 }, level: 0, door: true }];
    if (d.width >= 6 && d.depth >= 5)
      d.dividers.push({ a: { x: 1, z: 0 }, b: { x: 1, z: -b }, door: true, level: 0 });
  }
  return d;
}
export type Guest = Point & { level: number; covers?: (items: Furnishing[]) => boolean };
// Live remodels have a stationary visitor. Validate changes and history replays
// against that visitor, including their escape path, before modifying the save.
export function planObstruction(d: StudioDesign, items: Furnishing[], guest?: Guest) {
  if (!guest) return '';
  const { x, z, level } = guest;
  if (guest.covers?.(items)) return '家具会挡住角色，请先移开角色或关闭自动布置';
  if (hitsDivider(d, level, x, z, 0.42)) return '隔断会穿过角色，请先移开角色';
  if (hasStairs(d) && inStairwell(d, x, z)) return '';
  return routeError(d, items, level, guest);
}
export function fitPlan(d: StudioDesign, src: Draft, guest?: Guest, auto = false) {
  const issueBefore = planIssue(d);
  if (issueBefore) return { design: d, error: issueBefore, items: src.items, removed: 0 };
  d = refitHangings(src.design, remapStyles(src.design, d));
  const error = !validDesign(d) ? '请检查户型参数' : '';
  if (error) return { design: d, error, items: src.items, removed: 0 };
  let items: Furnishing[] = [];
  if (auto) for (let level = 0; level < d.floors; level++) items.push(...arrange(d, level));
  else {
    for (const f of src.items) if (!furnishedError(d, items, f)) items.push(f);
    items = filterAccessible(d, items);
    // Never leave the remnants of a saved set scattered after moving a wall.
    const displaced = src.items.filter((f) => f.bundle && !items.includes(f));
    if (displaced.length)
      items = items.filter((f) => !displaced.some((v) => v.bundle === f.bundle && v.level === f.level));
  }
  const issue = planObstruction(d, items, guest) || (!validLayout(d, items) ? '请调整房间与家具通路' : '');
  return {
    design: d,
    error: issue,
    items,
    removed:
      (auto ? 0 : src.items.length - items.length) +
      (src.design.hangings?.length ?? 0) -
      (d.hangings?.length ?? 0),
  };
}

// A sheltered front porch keeps the rear stair flight clear on small plots.
export function duplexPlan(base: StudioDesign) {
  const d = samplePlan({ ...base, floors: 2, roof: 'flat' }, 'plain');
  delete d.roomStyles;
  const x = d.width / 2,
    z = d.depth / 2;
  const cut = 0.75;
  d.outline = [
    ...entryEdge(d),
    { x: -x + cut, z },
    { x: -x + cut, z: z - 1 },
    { x: -x, z: z - 1 },
    { x: -x, z: -z },
    { x, z: -z },
    { x, z },
  ];
  if (x === 2) d.outline.splice(2, 1);
  return fitPlanStairs(d);
}

export function independent(base: StudioDesign) {
  const d = { ...base, floors: 2 as const, roof: 'flat' as const };
  const a = d.width / 2,
    b = d.depth / 2;
  d.outline ??= [...entryEdge(d), { x: -a, z: b }, { x: -a, z: -b }, { x: a, z: -b }, { x: a, z: b }];
  d.upperOutline ??= d.outline.map((p) => ({ ...p }));
  return { ...d, outline: d.outline, upperOutline: d.upperOutline };
}

export function roofGarden(base: StudioDesign, kind: 'terrace' | 'balcony' | 'atrium' | 'sky') {
  const sky = kind === 'sky';
  const d = independent(
    samplePlan(
      {
        ...base,
        width: sky ? Math.max(8, base.width) : Math.max(6, base.width),
        depth: sky ? Math.max(6, base.depth) : Math.max(5, base.depth),
      },
      'plain',
    ),
  );
  delete d.stairInset;
  delete d.stairForward;
  delete d.roomStyles;
  const side = d.stairMirror ? -1 : 1;
  if (sky || kind === 'terrace') {
    d.upperOutline = d.upperOutline.map((p) => ({ ...p, z: Math.min(p.z, d.depth / 2 - 1.25) }));
  }
  if (sky || kind === 'balcony') d.balcony = 1.5;
  if (sky || kind === 'atrium') {
    d.atrium = sky ? { x: -1.75 * side, z: 0.5, w: 2, d: 1.5 } : { x: -1.75 * side, z: 0.75, w: 1.5, d: 1.5 };
  }
  return d;
}

export function twinPlan(base: StudioDesign) {
  const d = independent(samplePlan({ ...base, width: 10, depth: 8 }, 'plain'));
  delete d.roomStyles;
  delete d.stairInset;
  delete d.stairForward;
  delete d.stairMirror;
  d.atrium = { x: -2, z: 0.5, w: 1.5, d: 1.5 };
  d.extraVoids = [{ x: 1.5, z: 0.5, w: 1.5, d: 1.5 }];
  d.balcony = 1.5;
  d.sideDecks = [{ side: 3, offset: 0, depth: 1.5 }];
  return d;
}
