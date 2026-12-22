import type { SupplyBid } from './autoSupply';
import type { SupplyRoute } from './distributionTypes';
import type { Supply } from './homestead';

// Max-min allocation in whole loading units. Give spare units to earlier
// slots in the rotating departure queue. Recompute after each real debit.
function share(budget: number, mine: number, peers: number[]) {
  let left = peers.length + 1;
  for (const n of peers.sort((a, b) => a - b)) {
    if (n * left >= budget) break;
    budget -= n;
    left--;
  }
  return Math.min(mine, Math.ceil(budget / left));
}

export function coordinateSupply(
  item: Supply, bids: SupplyBid[], peers: SupplyBid[][], routes: SupplyRoute[],
) {
  const candidates = bids.filter((b) => b.amount > 0);
  const scored = candidates.map((bid) => {
    const id = bid.port.id;
    const unit = item === 'metal' && bid.port.kind === 'output' ? 2 : 1;
    const claims: number[] = [];
    let exclusive = 0;
    for (const options of peers) {
      const other = options.find((b) => b.port.id === id);
      if (!other) continue;
      if (options.length === 1) exclusive++;
      // A flexible order will re-evaluate after this debit, so it shouldn't
      // hold back stock that a less flexible order needs now.
      if (options.length <= candidates.length) {
        const alternative = Math.max(0, ...options.filter((b) => b !== other).map((b) => b.amount));
        if (alternative < other.amount) claims.push(Math.ceil((other.amount - alternative) / unit));
      }
    }
    const capacity = Math.floor(bid.available / unit);
    const amount = share(capacity, bid.amount / unit, claims) * unit;
    const busy = routes.filter((r) => r.flight && r.from === id).length;
    const pressure = bid.port.kind === 'output'
      ? (bid.port.stock.metal ?? 0) / 2 + (bid.port.stock.brick ?? 0) : 0;
    return { bid, amount, exclusive, busy, pressure, shared: claims.length };
  });
  // Preserve sole suppliers, drain overflowing production first, then spread
  // the loading work. Input order already breaks ties by distance and ID.
  return scored.sort((a, b) => a.exclusive - b.exclusive ||
    b.pressure - a.pressure || a.busy - b.busy || b.amount - a.amount)[0];
}
