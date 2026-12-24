import { exchanges, retireLink, type Link } from './intertieLedger';
import { tickSections, validSections, type Service } from './branchService';
import { logEnergy, validHistory, type Period } from './energyHistory';
import { signal, tickRules, validRules, type Rules } from './homeRules';
import { agePipes, tickGuard, validGuard, isolated, type Guard } from './pipeGuard';
import { tickReturn, validReturn, type ReturnLoop } from './recirculation';
import { tickDraws, validFlow } from './flow';
import { tickDelivery, validDelivery, type Delivery } from './hydraulics';
import { resizeRoof, validRoof } from './roofPlan';
import { trimSupply, validSupply, type SupplyPlan } from './supplyPlan';
import { validBath, tickBath, type Bath } from './domestic';
import { remapWires, validWiring, type Wiring, type Plant } from './houseWiring';
import { syncAreas } from './roomAir';
import { recordFlow, beginPower, finishPower, validBoard, type Board, type SupplyBus } from './homePower';
import { trimPipes, validPipes, type PipePlan } from './pipePlan';
import { freshAir, tickAir, validAir, type Air } from './indoorClimate';
import { plumbing, validBranches, type Branch } from './plumbing';
import { ageFurniture, validCare, type Care, type Stowed } from './furnitureCare';
import { basin, readCell, spill, tickFloor, remapFilm, filmVolume, type Film } from './floorWater';
import type { StudioDesign, StudioHouse } from './studio';
import type { HomesteadState } from './homestead';
import { entrances, entryFrame, outlineArea, type Point } from './floorPlan';
import { artBays, floorDecor } from './decor';
import { panes, paneEnds } from './openings';
import { walls, blocked } from './appliances';
import { upperContains } from './upperPlan';
import { roomContains } from './roomPlan';

export type HomeWater = {
  modes: Record<string, 'open' | 'closed'>;
  pools: Record<string, number>;
  film?: Film;
  drain?: boolean;
  air?: Air[];
  areas?: Air[][];
  branches?: Branch[];
  outlets?: string[];
  pipes?: PipePlan;
  board?: Board;
  plant?: Plant;
  bath?: Bath;
  supply?: SupplyPlan;
  delivery?: Delivery;
  loop?: ReturnLoop;
  guard?: Guard;
  service?: Service;
  link?: Link;
  rules?: Rules;
  history?: Period[];
  wiring?: Wiring;
  care?: Care;
  stowed?: Stowed[];
  gutter: boolean;
  auto: boolean;
  tankMl: number;
};
export type RainBudget = { input: number; overflow: number; dried: number; drained: number; watered: number };
export type Shower = { rain: number; wind: number; phase?: 0 | 1 | 2; mist?: number; wet?: number };
export type Aperture = Point & {
  key: string;
  nx: number;
  nz: number;
  level: number;
  width: number;
  door: boolean;
};
export const tankLimit = 6000,
  poolLimit = 450,
  pipeLength = 10;
export function controls(s: StudioHouse): HomeWater {
  return (s.rain ??= { modes: {}, pools: {}, gutter: false, auto: false, tankMl: 0 });
}
export function account(h: HomesteadState): RainBudget {
  return (h.ledger.rain ??= { input: 0, overflow: 0, dried: 0, drained: 0, watered: 0 });
}
const cache = new WeakMap<StudioDesign, { list: Aperture[]; edges: ReturnType<typeof walls>[] }>();
// Match the playable internal bays, excluding painted panels and sealed blinds.
export function apertures(d: StudioDesign) {
  const found = cache.get(d);
  if (found) return found.list;
  const list: Aperture[] = entrances(d).map((site, i) => {
    const { x, z, s, c } = entryFrame(site);
    return { key: 'd' + i, x, z, nx: -s, nz: -c, door: true, width: 1.5, level: 0 };
  });
  let serial = 0;
  for (let level = 0; level < d.floors; level++) {
    const decor = floorDecor(d, level);
    if (decor?.curtain === 3) continue;
    const bays = artBays(d, level),
      art = decor?.art ? bays[(decor.slot ?? 0) % bays.length] : undefined;
    function add(edge: number, index: number, x: number, z: number, nx: number, nz: number, width: number) {
      if (edge === art?.edge && index === art.index) return;
      list.push({ x, z, nx, nz, width, level, door: false, key: 'w' + serial++ });
    }
    if (d.outline) {
      const count: number[] = [];
      for (const p of panes(d)) {
        if (p.level !== level) continue;
        const [a, b] = paneEnds(d, p),
          dx = b.x - a.x,
          dz = b.z - a.z,
          len = Math.hypot(dx, dz);
        count[p.edge] ??= 0;
        add(p.edge, count[p.edge]++, (a.x + b.x) / 2, (a.z + b.z) / 2, -dz / len, dx / len, p.width);
      }
    } else {
      if (level) add(0, 0, 0, d.depth / 2, 0, -1, 2.15);
      for (const side of [2, 3]) {
        const w = (side === 2 ? d.width : d.depth) + 0.25,
          n = Math.max(1, Math.min(d.windows, Math.floor(w / 1.75))),
          pitch = w / n;
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) * pitch - w / 2;
          add(
            side,
            i,
            side === 2 ? u : -d.width / 2,
            side === 2 ? -d.depth / 2 : -u,
            side === 2 ? 0 : 1,
            side === 2 ? 1 : 0,
            Math.min(2.15, pitch - 0.56),
          );
        }
      }
    }
  }
  cache.set(d, { list, edges: Array.from({ length: d.floors }, (_, i) => walls(d, i)) });
  return list;
}
// Automatic door travel is transient. Never restore an interrupted crossing from a save.
const moving = new WeakMap<StudioHouse, Set<string>>();
export function gateTravel(s: StudioHouse, i: number, open: boolean) {
  let gates = moving.get(s);
  if (!gates) moving.set(s, (gates = new Set()));
  if (open) gates.add('d' + i);
  else gates.delete('d' + i);
}
export function opened(s: StudioHouse, a: Aperture) {
  return s.rain?.modes[a.key] === 'open' || !!moving.get(s)?.has(a.key);
}
export function windAt(s: StudioHouse, a: Aperture) {
  const angle = (s.at.turn * Math.PI) / 2,
    c = Math.cos(angle),
    t = Math.sin(angle);
  const vx = 0.8 * c + 0.6 * t,
    vz = 0.8 * t - 0.6 * c;
  return { vx, vz, facing: vx * a.nx + vz * a.nz };
}
export function stream(s: StudioHouse, a: Aperture, wind: number) {
  const { vx, vz, facing } = windAt(s, a);
  if (facing < 0.1 || wind < 0.02) return;
  const d = s.design,
    edges = cache.get(d)?.edges[a.level] ?? walls(d, a.level);
  const start = { x: a.x + 0.16 * a.nx, z: a.z + 0.16 * a.nz };
  let end = start;
  for (let t = 0.1; t <= 0.65 + 2.1 * wind; t += 0.1) {
    const p = { x: start.x + vx * t, z: start.z + vz * t };
    if (!(a.level ? upperContains : roomContains)(d, p.x, p.z, 0.1) || blocked(edges, start, p)) break;
    end = p;
  }
  if (end === start) return;
  return { start, end, rate: Math.max(1, Math.round(6 * wind * facing * a.width)) };
}
export function exposed(s: StudioHouse, p: Point, level: number, sky: Shower) {
  if (sky.rain <= 0.01 || (!s.rain && !moving.get(s)?.size)) return false;
  return apertures(s.design).some((a) => {
    if (a.level !== level || !opened(s, a)) return false;
    const jet = stream(s, a, sky.wind);
    if (!jet) return false;
    const { start, end } = jet,
      x = p.x - start.x,
      z = p.z - start.z,
      dx = end.x - start.x,
      dz = end.z - start.z;
    const t = (x * dx + z * dz) / (dx * dx + dz * dz);
    return (
      t >= -0.1 &&
      t <= 1.1 &&
      Math.hypot(x - t * dx, z - t * dz) < Math.min(0.55, a.width * 0.4) &&
      !blocked(cache.get(s.design)!.edges[level], start, p)
    );
  });
}
export function tickRunoff(h: HomesteadState, sky: Shower, bus?: SupplyBus) {
  for (const s of h.studios ?? []) {
    if (s.design.kind === 'gallery' || s.design.kind === 'fence' || s.design.kitPlan) continue;
    controls(s);
    const washed = s.rain?.bath?.washed ?? 0,
      lostMl = s.rain?.guard?.lost ?? 0;
    tickRules(s);
    beginPower(s, bus, sky);
    const wetPipe = s.rain?.guard ? tickGuard(s, account(h)) | tickSections(s, account(h)) : 0;
    const smart = !!s.rain?.board?.dispatch?.mode;
    if (!smart) tickAir(s, sky);
    const d = s.design;
    const area = d.outline ? outlineArea(d.outline) : d.width * d.depth;
    let available = Math.round(area * sky.rain);
    const jets = new Set<string>();
    let feeding = wetPipe;
    if (available > 0)
      for (const a of apertures(d)) {
        if (!opened(s, a)) continue;
        const jet = stream(s, a, sky.wind);
        if (!jet) continue;
        const input = Math.min(available, Math.round(jet.rate * sky.rain));
        if (!input) continue;
        available -= input;
        const pools = controls(s).pools,
          b = account(h);
        const sum = (pools[a.key] ?? 0) + input;
        pools[a.key] = Math.min(poolLimit, sum);
        jets.add(a.key);
        const extra = sum - pools[a.key];
        if (extra) {
          const lost = spill(s, a.level, basin(s, a.key) ?? jet.end, extra);
          b.overflow += lost;
          if (lost < extra) feeding |= 1 << a.level;
        }
        b.input += input;
        h.ledger.collectedMl += input;
      }
    const r = s.rain;
    if (!r) continue;
    if (r.gutter && available > 0) {
      const amount = Math.min(tankLimit - r.tankMl, available),
        b = account(h);
      r.tankMl += amount;
      b.input += available;
      h.ledger.collectedMl += available;
      b.overflow += available - amount;
    }
    for (const key of Object.keys(r.pools)) {
      if (jets.has(key)) continue;
      if (!--r.pools[key]) delete r.pools[key];
      account(h).dried++;
    }
    if (r.film || Object.keys(r.pools).length) feeding |= plumbing(s, account(h));
    if (r.film || ((signal(s, 'drain') ?? r.drain) && Object.keys(r.pools).length))
      tickFloor(s, account(h), feeding);
    tickDelivery(s);
    if (!isolated(s)) {
      tickDraws(h, s);
      tickBath(s, sky);
      tickReturn(s);
    } else if (r.bath?.freshTicks) r.bath.freshTicks--;
    if (smart) tickAir(s, sky);
    agePipes(s);
    finishPower(s);
    logEnergy(s, washed, lostMl);
    ageFurniture(s);
  }
}
type Site = Point & { y: number };
export function pipeReach(s: StudioHouse, p: Site) {
  return Math.abs(s.at.y - p.y) <= 1.4 && Math.hypot(p.x - s.at.x, p.z - s.at.z) <= pipeLength;
}
export function irrigate(h: HomesteadState, p: Site, need: number) {
  const distance = (s: StudioHouse) => Math.hypot(p.x - s.at.x, p.z - s.at.z);
  let total = 0;
  for (const s of (h.studios ?? [])
    .filter((s) => (signal(s, 'irrigate') ?? s.rain?.auto) && pipeReach(s, p))
    .sort((a, b) => distance(a) - distance(b) || a.id - b.id)) {
    const r = s.rain!,
      amount = 5 * Math.floor(Math.min(need - total, r.tankMl) / 5);
    if (!amount) continue;
    r.tankMl -= amount;
    account(h).watered += amount;
    recordFlow(s,'irrigate',amount);
    total += amount;
    if (total === need) break;
  }
  return total;
}
// Match physical positions after a remodel, since window enumeration may change.
export function remapWater(h: HomesteadState, s: StudioHouse, next?: StudioDesign) {
  const r = s.rain;
  if (!r) return;
  if (!next) retireLink(h, s);
  const modes: HomeWater['modes'] = {},
    pools: HomeWater['pools'] = {};
  const targets = next ? apertures(next) : [];
  for (const a of apertures(s.design)) {
    const dest = targets.find(
      (b) => b.level === a.level && b.door === a.door && Math.hypot(a.x - b.x, a.z - b.z) < 0.001,
    );
    if (dest) {
      if (r.modes[a.key]) modes[dest.key] = r.modes[a.key];
      if (r.pools[a.key]) pools[dest.key] = r.pools[a.key];
    } else if (r.pools[a.key]) account(h).drained += r.pools[a.key];
  }
  if (r.delivery?.flow) r.delivery.flow.runs = [];
  if (next) syncAreas(s, next);
  if (r.air && next) r.air = Array.from({ length: next.floors }, (_, i) => r.air![i] ?? freshAir());
  if (r.branches && next) r.branches = Array.from({ length: next.floors }, (_, i) => r.branches![i] ?? 'off');
  if (next) remapWires(r, next);
  resizeRoof(h, r.plant, next);
  if (next) trimSupply(r, next);
  if (next && r.service)
    for (const k of Object.keys(r.service.sites)) if (!readCell(next, k)) delete r.service.sites[k];
  if (next) trimPipes(r, next);
  if (r.outlets && next) r.outlets = r.outlets.filter((key) => readCell(next, key));
  const removed = remapFilm(r, next);
  if (removed) account(h).drained += removed;
  r.modes = modes;
  r.pools = pools;
  if (!next && r.bath) {
    account(h).drained += r.bath.clean + r.bath.grey + (r.bath.boiler?.hot ?? 0);
    delete r.bath;
  }
  if (!next && r.tankMl) {
    account(h).drained += r.tankMl;
    r.tankMl = 0;
  }
}
function ml(n: number) {
  return Number.isSafeInteger(n) && n >= 0;
}
function object(v: unknown) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
export function validRunoff(h: HomesteadState, stored: number) {
  let held = 0,
    sealed = 0;
  for (const s of h.studios ?? []) {
    const r = s.rain;
    if (r === undefined) continue;
    if (
      s.design.kind === 'gallery' ||
      s.design.kind === 'fence' ||
      !object(r) ||
      !object(r.pools) ||
      !object(r.modes) ||
      !ml(r.tankMl) ||
      r.tankMl > tankLimit ||
      typeof r.auto !== 'boolean' ||
      typeof r.gutter !== 'boolean'
    )
      return false;
    const keys = new Set(apertures(s.design).map((a) => a.key));
    if (Object.entries(r.modes).some(([k, v]) => !keys.has(k) || (v !== 'open' && v !== 'closed')))
      return false;
    if (
      !validCare(s) ||
      !validSupply(s) ||
      !validDelivery(s) ||
      !validFlow(s) ||
      !validReturn(s) ||
      !validGuard(s) ||
      !validSections(s) ||
      !validBath(s) ||
      !validWiring(s) ||
      !validRoof(s) ||
      !validBoard(s) ||
      !validPipes(s) ||
      !validBranches(s) ||
      !validRules(s) ||
      !validHistory(s) ||
      !validAir(s)
    )
      return false;
    sealed +=
      Object.values(r.care ?? {}).filter((c) => c.seal !== undefined).length +
      (r.stowed ?? []).filter((x) => x.condition.seal !== undefined).length;
    if (r.drain !== undefined && typeof r.drain !== 'boolean') return false;
    held +=
      (r.bath?.boiler?.hot ?? 0) +
      (r.bath?.clean ?? 0) +
      (r.bath?.grey ?? 0) +
      r.tankMl +
      filmVolume(s.design, r.film);
    for (const [k, n] of Object.entries(r.pools)) {
      if (!keys.has(k) || !ml(n) || !n || n > poolLimit) return false;
      held += n;
    }
  }
  if (sealed > (h.ledger.seals ?? 0)) return false;
  const totals = exchanges(h);
  if (!totals || totals.outMl < totals.inMl) return false;
  held += totals.outMl - totals.inMl;
  const b = h.ledger.rain;
  if (b === undefined) return held === 0 && stored === h.ledger.collectedMl;
  return (
    object(b) &&
    [b.input, b.overflow, b.watered, b.drained, b.dried].every(ml) &&
    b.watered % 5 === 0 &&
    b.watered <= h.ledger.consumedMl &&
    b.input <= h.ledger.collectedMl &&
    Number.isSafeInteger(stored + held + b.dried + b.drained + b.overflow) &&
    stored + held + b.dried + b.drained + b.overflow === h.ledger.collectedMl &&
    held + b.dried + b.drained + b.overflow + b.watered === b.input
  );
}
