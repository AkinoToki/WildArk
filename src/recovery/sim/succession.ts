import plan from '../../../data/recovery/homestead.json';
import rules from '../../../data/recovery/succession.json';
import { hasGear } from './gear';
import { lakeIrrigates } from './lakeChannel';
import type { HomesteadState, Location, Piece } from './homestead';
import type { Vec3Like } from './types';

/** An enduring patch of ground. It has no piece ID and is never packed into inventory. */
export interface SuccessionSite {
  at: Location;
  growth: number;
  wetTicks: number;
}

export interface SuccessionState {
  version: 1;
  sites: SuccessionSite[];
}

export interface SuccessionInfo {
  at: Location;
  stage: 0 | 1 | 2 | 3;
  label: string;
  progress: number;
  hint: string;
  status: string;
  pollinates: boolean;
  declining: boolean;
}

export const successionRules = rules;
const maxSites = 2 * plan.limit;
const maxGrowth = rules.caps[2];

function near(a: Vec3Like, b: Vec3Like, radius: number) {
  return Math.abs(a.y - b.y) <= 1.4 && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= radius ** 2;
}

export function successionStage(growth: number): SuccessionInfo['stage'] {
  if (growth >= rules.meadow) return 3;
  if (growth >= rules.flowers) return 2;
  return growth >= rules.grass ? 1 : 0;
}

export function successionPollinates(h: HomesteadState, at: Location): boolean {
  return (
    h.succession?.sites.some((s) => s.growth >= rules.flowers && near(s.at, at, rules.pollinationRadius)) ?? false
  );
}

type Source = Piece & { at: Location };

function supportsHabitat(p: Piece) {
  return p.kind === 'plot' || p.kind === 'maple' || p.kind === 'flowers' || p.kind === 'cistern';
}

function planted(p: Piece): p is Source {
  return !!p.at && supportsHabitat(p);
}

// Each active source anchors only its nearest patch. A new building can restart
// an old habitat in place. Moving it across the map leaves the old roots behind.
function neighborhoods(h: HomesteadState, raining: boolean) {
  const sources = h.pieces.filter(planted);
  const sites = h.succession?.sites.slice() ?? [];
  const rooted = new Set<SuccessionSite>();
  for (const { at } of sources) {
    let best: SuccessionSite | undefined;
    let distance = Infinity;
    for (const site of sites) {
      if (!near(site.at, at, rules.rootRadius)) continue;
      const d = (at.x - site.at.x) ** 2 + (at.z - site.at.z) ** 2;
      if (d < distance) {
        distance = d;
        best = site;
      }
    }
    if (!best) {
      best = { at: { ...at }, growth: 0, wetTicks: 0 };
      sites.push(best);
    }
    rooted.add(best);
  }

  return sites.map((site) => {
    const active = rooted.has(site);
    let watered = raining || lakeIrrigates(h, site.at);
    let plot = false,
      maple = false,
      flowers = false;
    if (active) {
      for (const p of sources) {
        if (!near(site.at, p.at, rules.supportRadius)) continue;
        // A cistern condenses even when a neighboring plot uses its entire
        // supply this step. Succession observes moisture, never draws or grants water.
        if (p.kind === 'cistern' || (p.kind === 'plot' && p.waterMl > 0)) watered = true;
        if (p.kind === 'plot') plot = true;
        if (p.kind === 'maple') maple = true;
        if (p.kind === 'flowers') flowers = true;
      }
    }
    const diversity = Number(plot) + Number(maple) + Number(flowers);
    const cap = rules.caps[Math.min(2, diversity)];
    return { site, active, watered, cap, diversity };
  });
}

/** One 100 ms step. Integer half-steps allow a 1.5× botany bonus without rounding. */
export function tickSuccession(h: HomesteadState, raining: boolean): boolean {
  const patches = neighborhoods(h, raining);
  if (!patches.length) return false;
  const gain = hasGear(h, 'botany') ? rules.botanyGain : rules.gain;
  const living: SuccessionSite[] = [];
  const fading: SuccessionSite[] = [];
  let changed = patches.length !== h.succession?.sites.length;
  for (const { site, active, watered, cap } of patches) {
    const { growth, wetTicks } = site;
    site.wetTicks = active && watered ? rules.retentionTicks : Math.max(0, wetTicks - 1);
    if (!active) {
      site.growth = Math.max(0, growth - rules.abandonedLoss);
      if (site.growth) fading.push(site);
    } else {
      if (!watered && !wetTicks) site.growth = Math.max(0, growth - rules.dryLoss);
      else if (growth > cap) site.growth = Math.max(cap, growth - rules.dryLoss);
      else site.growth = Math.min(cap, growth + gain);
      living.push(site);
    }
    if (site.growth !== growth || site.wetTicks !== wetTicks) changed = true;
  }

  // Packing/placing repeatedly cannot grow a save indefinitely. Keep active
  // sites first, then the healthiest abandoned ones if the limit is reached.
  if (living.length + fading.length > maxSites) fading.sort((a, b) => b.growth - a.growth);
  const sites = living.concat(fading.slice(0, maxSites - living.length));
  if (sites.length !== h.succession?.sites.length) changed = true;
  if (changed) {
    if (sites.length) h.succession = { version: 1, sites };
    else delete h.succession;
  }
  return changed;
}

function describePatch(
  { site, active, watered, diversity, cap }: ReturnType<typeof neighborhoods>[number],
  gain: number,
): SuccessionInfo {
  const { at, growth, wetTicks } = site;
  const stage = successionStage(growth);
  const dry = !watered && !wetTicks;
  const declining = growth > 0 && (!active || dry || growth > cap);
  const radius = rules.supportRadius;
  let status: string, hint: string;
  if (!active) {
    status = '失去养护 · 正在退化';
    hint = `在原址 ${rules.rootRadius} 米内重新种植或放置集水桶`;
  } else if (dry) {
    status = growth ? '缺水 · 正在退化' : '等待水分';
    hint = `在 ${radius} 米内建集水桶、给田浇水或等雨`;
  } else {
    const next = [rules.grass, rules.flowers, rules.meadow][stage];
    if (growth > cap) status = '植被减少 · 正在退化';
    else if (stage === 3) status = '草甸稳定 · 蜂群常驻';
    else if (next > cap) status = '等待新植被';
    else {
      const seconds = Math.ceil((next - growth) / gain / 10);
      status = `约 ${seconds} 秒后长成${rules.labels[stage + 1]}`;
    }
    if (!watered && wetTicks < rules.retentionTicks)
      hint = `土壤还能保湿 ${Math.ceil(wetTicks / 10)} 秒，请及时补水`;
    else if (!diversity) hint = `${radius} 米内种田、种枫树或铺花带，吸引野蜂`;
    else if (diversity === 1) hint = `${radius} 米内搭配两种植被，农田、糖枫和花带任选`;
    else if (stage < 2) hint = '保持湿润，野花开放后会引来授粉蜂';
    else hint = `野蜂为 ${rules.pollinationRadius} 米内的农田授粉`;
  }
  return {
    at,
    stage,
    label: rules.labels[stage],
    progress: Math.min(1, growth / rules.meadow),
    status,
    hint,
    declining,
    pollinates: stage >= 2,
  };
}

/** Read-only projection includes placements made while the construction menu is paused. */
export function successionSites(h: HomesteadState): SuccessionInfo[] {
  const gain = hasGear(h, 'botany') ? rules.botanyGain : rules.gain;
  return neighborhoods(h, false)
    .filter(({ active, site }) => active || site.growth > 0)
    .map((patch) => describePatch(patch, gain));
}

export function nearestSuccession(
  h: HomesteadState,
  at: Vec3Like,
  maxDistance = Infinity,
): SuccessionInfo | undefined {
  let best: SuccessionInfo | undefined;
  let distance = maxDistance;
  for (const info of successionSites(h)) {
    const d = Math.hypot(info.at.x - at.x, info.at.y - at.y, info.at.z - at.z);
    if (d <= distance) {
      best = info;
      distance = d;
    }
  }
  return best;
}

function count(n: number, max: number) {
  return Number.isSafeInteger(n) && n >= 0 && n <= max;
}

export function validateSuccession(h: HomesteadState): boolean {
  const state = h.succession;
  if (state === undefined) return true;
  if (
    !state ||
    state.version !== rules.version ||
    !Array.isArray(state.sites) ||
    state.sites.length > maxSites ||
    (state.sites.length > 0 && !h.pieces.some(supportsHabitat))
  )
    return false;
  const seen: Location[] = [];
  for (const site of state.sites) {
    if (!site || !count(site.growth, maxGrowth) || !count(site.wetTicks, rules.retentionTicks)) return false;
    const at = site.at;
    if (
      !at ||
      !count(at.turn, 3) ||
      !Number.isFinite(at.y) ||
      at.y < -0.05 ||
      at.y > 38 ||
      !Number.isFinite(at.x) ||
      !Number.isFinite(at.z) ||
      !Number.isInteger(at.x * 4) ||
      !Number.isInteger(at.z * 4) ||
      at.x < -48 ||
      at.x > 192 ||
      Math.abs(at.z) > 48 ||
      seen.some((other) => near(other, at, rules.rootRadius))
    )
      return false;
    seen.push(at);
  }
  return true;
}
