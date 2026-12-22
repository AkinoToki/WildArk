import type { DistributionState, RoutePlan } from './distributionTypes';

// A directed chain has no reason to keep anything at intermediate stops.
// Only repeat routes in the same strongly connected component share stock.
function reachable(start: string, edges: RoutePlan[], reverse: boolean) {
  const found = new Set([start]);
  for (const node of found) {
    for (const e of edges)
      if (node === (reverse ? e.to : e.from)) found.add(reverse ? e.from : e.to);
  }
  return found;
}

export function routeBalance(net: DistributionState, plan: RoutePlan, editing?: number) {
  if (!plan.repeat) return;
  const peers = net.routes.filter(
    (r) => r !== plan && r.id !== editing && r.enabled && r.repeat && r.item === plan.item,
  );
  if (!peers.some((r) => r.to === plan.from)) return;
  // Include every eligible leg. Switching warehouses must never turn off
  // protection on the returning edge while the aircraft is away.
  const edges = [plan, ...peers].flatMap((r) =>
    r.auto ? r.auto.sources.map((from) => ({ ...r, from })) : [r],
  );
  const back = reachable(plan.from, edges, true);
  if (!back.has(plan.to)) return;
  const destinations = reachable(plan.from, edges, false);
  const weights = new Map<string, number>();
  for (const e of edges) {
    if (destinations.has(e.from) && back.has(e.to))
      weights.set(e.to, Math.max(weights.get(e.to) ?? 0, e.target));
  }
  // Include already reserved deliveries (even paused ones), so the calculated
  // floors don't oscillate at takeoff or landing. Never reserve surplus stock.
  let total = 0, capacity = 0;
  for (const [id, weight] of weights) {
    total += net.stores[id]?.[plan.item] ?? 0;
    capacity += weight;
  }
  for (const r of net.routes) {
    if (r.item === plan.item && weights.has(r.to)) total += r.flight?.amount ?? 0;
  }
  total = Math.min(total, capacity);
  const shares = [...weights].map(([id, weight]) => ({
    id, units: Math.floor(total * weight / capacity), remainder: (total * weight) % capacity,
  }));
  // Largest remainder, with an order that survives save/load and UI edits.
  shares.sort((a, b) => b.remainder - a.remainder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const extras = total - shares.reduce((sum, row) => sum + row.units, 0);
  for (let i = 0; i < extras; i++) shares[i].units++;
  const share = (id: string) => shares.find((v) => v.id === id)!.units;
  return { keep: Math.max(plan.reserve, share(plan.from)), receiver: share(plan.to), count: weights.size };
}
