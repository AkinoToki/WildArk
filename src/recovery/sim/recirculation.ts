import { signal } from './homeRules';
import type { StudioHouse } from './studio';
import { ensureDelivery } from './hydraulics';
import { recordFlow, supplyLoop } from './homePower';
import { route } from './supplyPlan';

export type ReturnLoop = { mode: 0 | 1 | 2; todo: number; ml: number; pumpJ: number; heatJ: number };
export const returnModes = ['关闭', '预热一次', '自动保温'];
export function validReturn(s: StudioHouse) {
  const q = s.rain?.loop;
  return (
    q === undefined ||
    !!(
      q &&
      s.rain?.delivery &&
      [0, 1, 2].includes(q.mode) &&
      [q.todo, q.ml, q.pumpJ, q.heatJ].every((n) => Number.isSafeInteger(n) && n >= 0) &&
      q.todo <= 3 &&
      (q.mode || q.todo === 0) &&
      q.ml % 10 === 0 &&
      q.pumpJ === q.ml / 5 &&
      q.heatJ >= q.ml / 10 &&
      q.heatJ <= q.ml / 2
    )
  );
}
// A single closed header per floor circulates to the furthest connected
// branch. Both halves of the route must reach a common fixture.
export function loops(s: StudioHouse) {
  const lengths = [0, 0];
  for (const f of s.items) {
    if (f.kind !== 'sink' && f.kind !== 'shower') continue;
    const length = route(s, f, 'hot') + route(s, f, 'loop');
    if (Number.isFinite(length)) lengths[f.level] = Math.max(lengths[f.level], length);
  }
  return lengths;
}
export function cycleReturn(s: StudioHouse) {
  ensureDelivery(s);
  const loop = (s.rain!.loop ??= { mode: 0, todo: 0, ml: 0, pumpJ: 0, heatJ: 0 });
  loop.mode = ([1, 2, 0] as const)[loop.mode];
  loop.todo = loop.mode ? 3 : 0;
  return '循环回水 · ' + returnModes[loop.mode];
}
export function tickReturn(s: StudioHouse) {
  const r = s.rain!,
    q = r.loop,
    d = r.delivery;
  const automatic = signal(s, 'loop');
  if (!q || !(automatic ?? q.mode) || !d || (r.bath?.boiler?.hot ?? 0) < 10) return;
  const viaRule = automatic !== undefined;
  const job = viaRule ? { ...q, mode: 2, todo: r.rules!.returnMask } : q;
  const lengths = loops(s);
  if (!lengths.some(Boolean)) return;
  for (let i = 0; i < 2; i++) {
    const bit = 1 << i;
    if (!lengths[i] || d.warm[i] >= 590) job.todo &= ~bit;
    else if (job.mode === 2 && d.warm[i] <= 260) job.todo |= bit;
  }
  if (viaRule) r.rules!.returnMask = job.todo;
  if (!job.todo) {
    if (job.mode === 1) job.mode = 0;
    return;
  }
  const i = job.todo & 1 ? 0 : 1;
  // One 10 mL packet leaves and returns in this step. The inline element
  // replaces line losses; the hot tank and grey-water meter do not change.
  const heat = Math.min(5, Math.ceil(lengths[i] / (d.wrapped ? 36 : 12)));
  if (!supplyLoop(s, 20 + 10 * heat)) return;
  q.ml += 10;
  recordFlow(s,'loop',10);
  q.pumpJ += 2;
  q.heatJ += heat;
  d.warm[i] = Math.min(600, d.warm[i] + Math.max(10, 45 - Math.floor(lengths[i] / 2)));
  if (d.warm[i] === 600) job.todo &= ~(1 << i);
  if (viaRule) r.rules!.returnMask = job.todo;
  if (!job.todo && job.mode === 1) job.mode = 0;
}
