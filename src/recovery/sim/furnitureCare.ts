import { areas, zones } from './roomAir';
import { controls } from './homeWater';
import { drying } from './indoorClimate';
import { furniture, itemLimit, type Furnishing, type StudioHouse } from './studio';
import type { HomesteadState } from './homestead';
import { footprint, gapSquared } from './furniturePose';
import { clearPath, wetSpots, type WetSpot } from './floorWater';
import { splitSupply, spendStored } from './lockerSupply';

export type Condition = { damp: number; stain: boolean; wear: number; seal?: number };
export type Stowed = { kind: Furnishing['kind']; condition: Condition };
export type Care = Record<number, Condition>;
export type RepairBill = { wood: number; metal: number };
export function validCare(s: StudioHouse) {
  const care = s.rain?.care,
    packed = s.rain?.stowed;
  const percent = (n: number) => Number.isInteger(n) && n >= 0 && n <= 100;
  const valid = (c: Condition) =>
    !!c &&
    percent(c.damp) &&
    percent(c.wear) &&
    typeof c.stain === 'boolean' &&
    (c.seal === undefined || (Number.isInteger(c.seal) && c.seal >= 0 && c.seal < 4));
  if (packed !== undefined) {
    if (!Array.isArray(packed) || packed.length > itemLimit * 2 * Object.keys(furniture).length) return false;
    const counts = new Map<string, number>();
    for (const x of [...s.items, ...packed]) {
      if (!x || typeof x.kind !== 'string' || !Object.hasOwn(furniture, x.kind)) return false;
      const n = (counts.get(x.kind) ?? 0) + 1;
      if (n > itemLimit * 2) return false;
      counts.set(x.kind, n);
    }
    if (!packed.every((p) => valid(p.condition))) return false;
  }
  if (care === undefined) return true;
  if (!care || typeof care !== 'object' || Array.isArray(care)) return false;
  return Object.entries(care).every(
    ([key, c]) => String(+key) === key && Number.isInteger(+key) && !!s.items[+key] && valid(c),
  );
}
// Layout history and portable blueprints never carry a copy of live wear.
// Match untouched pieces first, then moved group members of the same kind.
export function remapCare(s: StudioHouse, next: Furnishing[]) {
  const r = s.rain;
  if (!r || (!r.care && !r.stowed)) return;
  const out: Care = {},
    matched = new Set<number>(),
    used = new Set<number>();
  for (const exact of [true, false]) {
    s.items.forEach((f, i) => {
      if (matched.has(i)) return;
      const fits = (n: Furnishing, j: number) =>
        !used.has(j) && f.kind === n.kind && (!exact || (f.level === n.level && f.x === n.x && f.z === n.z));
      const j = next[i] && fits(next[i], i) ? i : next.findIndex(fits);
      if (j < 0) return;
      used.add(j);
      matched.add(i);
      if (r.care?.[i]) out[j] = r.care[i];
    });
  }
  // Store per-house maintenance state only. No additional craft or resource credit.
  const packed = r.stowed ?? [];
  s.items.forEach((f, i) => {
    if (!matched.has(i) && r.care?.[i]) packed.push({ kind: f.kind, condition: r.care[i] });
  });
  next.forEach((f, j) => {
    if (used.has(j)) return;
    const k = packed.findIndex((p) => p.kind === f.kind);
    if (k >= 0) out[j] = packed.splice(k, 1)[0].condition;
  });
  if (packed.length) r.stowed = packed;
  else delete r.stowed;
  if (Object.keys(out).length) r.care = out;
  else delete r.care;
}
export function soaking(s: StudioHouse, f: Furnishing, spots: WetSpot[] = wetSpots(s)) {
  const box = footprint(f);
  return spots.some(
    (p) =>
      p.level === f.level && gapSquared(box, p.x, p.z) < p.radius ** 2 && clearPath(s.design, p.level, p, f),
  );
}
// Dampness is an exposure meter, not a second reservoir of water.
export function ageFurniture(s: StudioHouse) {
  const r = s.rain;
  if (!r) return;
  if (r.stowed) {
    for (let i = r.stowed.length - 1; i >= 0; i--) {
      const c = r.stowed[i].condition;
      if (c.damp) c.damp--;
      if (!c.damp && !c.stain && !c.wear && c.seal === undefined) r.stowed.splice(i, 1);
    }
    if (!r.stowed.length) delete r.stowed;
  }
  if (!s.items.length) return;
  const spots = wetSpots(s);
  if (!spots.length && !r.care) return;
  const rates = Array.from({ length: s.design.floors }, (_, l) => areas(s, l).map((_, i) => drying(s, l, i)));
  s.items.forEach((f, i) => {
    const c = r.care?.[i];
    if (soaking(s, f, spots)) {
      const v = c ?? ((r.care ??= {})[i] = { damp: 0, stain: false, wear: 0 });
      if (v.seal !== undefined) {
        v.seal = (v.seal + 1) % 4;
        if (v.seal) return;
      }
      if (v.damp === 100) v.wear = Math.min(100, v.wear + 1);
      else v.damp++;
      if (v.damp >= 25) v.stain = true;
    } else if (c) {
      c.damp = Math.max(0, c.damp - (rates[f.level][zones(s.design, f.level).index(f)] ?? 1));
      if (!c.damp && !c.stain && !c.wear && c.seal === undefined) delete r.care![i];
    }
  });
  if (r.care && !Object.keys(r.care).length) delete r.care;
}
export function spare(f: Furnishing) {
  return ['heater','sink','wc','shower','stove','lamp','radio'].includes(f.kind) ? 'metal' : 'wood';
}
export function service(h: HomesteadState, s: StudioHouse, i: number) {
  const r = s.rain,
    c = r?.care?.[i],
    f = s.items[i];
  if (!h.studios?.includes(s) || !f || !r || !c) return '家具状态良好';
  if (soaking(s, f)) return '仍在积水中 · 请先排水';
  if (c.damp || c.stain) {
    c.damp = 0;
    c.stain = false;
    if (!c.wear && c.seal === undefined) delete r.care![i];
    return c.wear ? '已擦干清洁 · 再按 F 维修' : '已擦干清洁';
  }
  if (!c.wear) return '无需维修';
  const key = spare(f),
    label = key === 'metal' ? '铁件' : '木料';
  const bill = splitSupply(h, key, 1, h.cargo[key]);
  if (bill.missing) return '维修缺少' + label + ' ×1';
  h.cargo[key] -= bill.carried;
  spendStored(h, key, bill.stored);
  (h.ledger.repairs ??= { wood: 0, metal: 0 })[key]++;
  if (c.seal === undefined) delete r.care![i];
  else c.wear = 0;
  return '维修完成 · ' + (bill.stored ? '储物柜' : '随身') + label + ' −1';
}

// The presence of seal marks a permanent treatment. Its value is the saved
// quarter-rate exposure remainder, so saving or moving never resets it.
export function sealFurniture(h: HomesteadState, s: StudioHouse, i: number) {
  const f = s.items[i],
    c = s.rain?.care?.[i];
  if (!h.studios?.includes(s) || !f) return '请选择住宅家具';
  if (c?.seal !== undefined) return '已完成防潮改造';
  if (c?.damp || c?.stain || c?.wear || soaking(s, f)) return '请先排水、清洁并维修';
  const bill = (['wood', 'metal'] as const).map((key) => ({ key, ...splitSupply(h, key, 1, h.cargo[key]) }));
  if (bill.some((b) => b.missing)) return '防潮改造需要木料与铁件各 1';
  for (const b of bill) {
    h.cargo[b.key] -= b.carried;
    spendStored(h, b.key, b.stored);
  }
  h.ledger.seals = (h.ledger.seals ?? 0) + 1;
  (controls(s).care ??= {})[i] = { damp: 0, wear: 0, stain: false, seal: 0 };
  return '防潮完成 · 木料 −1 铁件 −1';
}
