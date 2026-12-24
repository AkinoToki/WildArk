import type { Exchange } from './intertieLedger';
import type { StudioHouse } from './studio';
import type { HomesteadState } from './homestead';
import type { FactoryState } from './factory';
import { stepFactory } from './factoryOperations';
import { ensureFactoryStorage } from './factoryStock';
import { traceFactory } from './factoryNetwork';
import { connect } from './houseWiring';
import { isolated } from './pipeGuard';

export { balanced } from './intertieLedger';
export type { Link, Exchange, Industry } from './intertieLedger';
export const policies = ['断开', '接收', '送出', '互济'];
const zero = (): Exchange => ({ inJ: 0, outJ: 0, inMl: 0, outMl: 0 });
export function cycleLink(s: StudioHouse, k: 'power' | 'water' | 'industrial') {
  connect(s);
  const link = (s.rain!.link ??= { ...zero(), power: 0, water: 0, industrial: false });
  if (k === 'industrial') link.industrial = !link.industrial;
  else link[k] = (link[k] + 1) % 4;
  return k === 'industrial'
    ? '工业接口 · ' + (link.industrial ? '已接入' : '断开')
    : (k === 'power' ? '电力' : '雨水') + ' · ' + policies[link[k]];
}
function side(mode: number, n: number, max: number) {
  if (!mode) return 0;
  if (mode === 3) return n * 10 <= max * 3 ? 1 : n * 10 >= max * 7 ? 2 : 0;
  return mode;
}
// Independent transfer ports. A house never both sends and receives the
// same medium in a step. Rotate priority to avoid permanent index bias.
export function exchange(h: HomesteadState | undefined, f: FactoryState | undefined, tick: number) {
  const nodes = (h?.studios ?? []).filter((s) => s.rain?.link).sort((a, b) => a.id - b.id);
  const active = f?.unlocked && f.machines.length ? f : undefined;
  if (f?.intertie) f.intertie.boostW = f.intertie.feedW = 0;
  if (!nodes.length) {
    if (active) stepFactory(active);
    return;
  }
  nodes.push(...nodes.splice(0, tick % nodes.length));
  const ports = nodes.map((s) => {
    const r = s.rain!,
      p = r.plant!,
      l = r.link!;
    const power = r.board!.main && !p.trip ? side(l.power, p.charge, p.capacity) : 0;
    const water = isolated(s) ? 0 : side(l.water, r.tankMl, 6000);
    const keep = (Math.max(20, r.board!.dispatch?.reserve ?? 20) * p.capacity) / 100;
    return {
      r,
      p,
      l,
      send: power === 2 ? Math.max(0, Math.min(120, p.charge - keep)) : 0,
      need: power === 1 ? Math.min(120, p.capacity - p.charge) : 0,
      source: water === 2 && r.tankMl >= 1100,
      receiver: water === 1 && r.tankMl <= 5900,
    };
  });
  for (const dest of ports)
    for (const src of ports) {
      const j = Math.min(src.send, dest.need);
      if (j) {
        src.p.charge -= j;
        src.send -= j;
        src.l.outJ += j;
        dest.p.charge += j;
        dest.need -= j;
        dest.l.inJ += j;
      }
      if (dest.receiver && src.source) {
        src.source = dest.receiver = false;
        src.r.tankMl -= 100;
        src.l.outMl += 100;
        dest.r.tankMl += 100;
        dest.l.inMl += 100;
      }
    }
  const linked = ports.filter((a) => a.l.industrial);
  if (!active) return;
  if (!linked.length) {
    stepFactory(active);
    return;
  }
  ensureFactoryStorage(active);
  const g = (active.intertie ??= { inJ: 0, outJ: 0, inMl: 0, boostW: 0, feedW: 0 });
  const net = traceFactory(active);
  for (const src of linked) {
    if (!src.source) continue;
    const wash = active.machines.find(
      (m) =>
        m.kind === 'wash' &&
        m.enabled &&
        !m.linePaused &&
        !net.paused.has(m) &&
        !net.gaps.has(m) &&
        (m.waterMl ?? 0) < 1000,
    );
    if (!wash) break;
    src.r.tankMl -= 100;
    src.l.outMl += 100;
    g.inMl += 100;
    wash.waterMl = (wash.waterMl ?? 0) + 100;
  }
  // Pay only the deficit that funded actual machine operations. Unused
  // factory capacity can charge receivers, never in the same step as support.
  const offer = linked.reduce((n, a) => n + a.send, 0);
  stepFactory(active, offer * 10);
  g.boostW = Math.max(0, active.allocatedW - active.sourceW);
  let need = g.boostW / 10;
  for (const a of linked) {
    const j = Math.min(need, a.send);
    a.l.outJ += j;
    a.p.charge -= j;
    need -= j;
    g.inJ += j;
  }
  let spare = Math.max(0, active.sourceW - active.allocatedW) / 10;
  if (!active.machines.some((m) => m.enabled && !m.linePaused && !net.paused.has(m) && !net.gaps.has(m)))
    return;
  for (const a of linked) {
    const j = Math.min(spare, a.need, 30);
    a.p.charge += j;
    a.l.inJ += j;
    g.outJ += j;
    spare -= j;
    g.feedW += 10 * j;
  }
}
