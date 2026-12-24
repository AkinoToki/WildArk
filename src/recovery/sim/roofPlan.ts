import type { Cargo, HomesteadState } from './homestead';
import type { StudioHouse, StudioDesign } from './studio';
import { connect, cellSize, maxCells, type Plant } from './houseWiring';
import { dimensions, chimney, tower, turbine } from './roofShape';
import { fitsOutline, rectangle, type Point } from './floorPlan';
import { splitSupply, spendStored } from './lockerSupply';
export type Machine = 'solar' | 'wind' | 'collector';
export type RoofUnit = { kind: Machine; age: number; turn: number; at?: Point };
export const price = {
  solar: { wood: 1, metal: 1 },
  wind: { wood: 2, metal: 1 },
  collector: { wood: 2, metal: 1 },
};
export const machineName = { solar: '光伏板', wind: '风机', collector: '太阳能热水器' };
export const serviceLife = 180000;
export const health = (u: RoofUnit) => 100 - Math.floor(u.age / (serviceLife / 100));
export const maxUnits = 12;
export const freshUnit = (kind: Machine): RoofUnit => ({ kind, age: 0, turn: 0 });
export function frame(d: StudioDesign, u: RoofUnit, at: Point) {
  const { peak, pitch, run } = dimensions(d),
    { x, z } = at;
  const solar = u.kind !== 'wind',
    yaw = (u.turn * Math.PI) / 2;
  const roll = solar ? (d.roof === 'gable' && x < 0 ? pitch : -pitch) : 0;
  const y = peak - (d.roof === 'shed' ? run + x : Math.abs(x)) * Math.tan(pitch) + (solar ? 0.245 : 0.07);
  const w = solar ? 1.7 : 1.82,
    depth = solar ? 1.33 : 0.98;
  const hx = (u.turn % 2 ? depth : w) / 2,
    hz = (u.turn % 2 ? w : depth) / 2;
  return { x, y, z, yaw, roll, hx, hz };
}
export function obstacles(d: StudioDesign) {
  if (d.outline) return [];
  return [d.kind === 'lodge' ? tower(d) : chimney(d), ...(d.kind === 'atelier' ? [turbine(d)] : [])];
}
export function roofIssue(d: StudioDesign, units: RoofUnit[], u: RoofUnit, at: Point) {
  const { x, z, hx, hz } = frame(d, u, at);
  if (
    !Number.isSafeInteger(x * 4) ||
    !Number.isSafeInteger(z * 4) ||
    !fitsOutline(d.upperOutline ?? d.outline ?? rectangle(d), x, z, hx + 0.06, hz + 0.06)
  )
    return '超出屋面';
  if (d.roof === 'gable' && Math.abs(x) < (u.kind !== 'wind' ? hx + 0.02 : 0.26)) return '避开屋脊';
  const overlaps = (p: Point, w: number, h: number) =>
    Math.abs(p.x - x) < w + hx + 0.07 && Math.abs(p.z - z) < h + hz + 0.07;
  if (obstacles(d).some((o) => overlaps(o, o.w / 2, o.d / 2))) return '与屋顶构件重叠';
  for (const v of units) {
    if (v === u || !v.at) continue;
    const box = frame(d, v, v.at);
    if (overlaps(v.at, box.hx, box.hz)) return '设备间距不足';
  }
  return '';
}
// Keep R26's two built-ins. Look for a legal location near the old mounts
// before falling back to packed storage for a small or irregular roof.
export function starters(d: StudioDesign) {
  const list = [freshUnit('solar'), freshUnit('wind')];
  for (const u of list) {
    const sign = u.kind !== 'wind' ? 1 : -1;
    const candidates: Point[] = [];
    for (let i = 1 - 2 * d.width; i < 2 * d.width; i++)
      for (let j = 1 - 2 * d.depth; j < 2 * d.depth; j++) candidates.push({ x: i / 4, z: j / 4 });
    const dist = (p: Point) => (p.x - sign * 0.24 * d.width) ** 2 + (p.z - 0.26 * d.depth) ** 2;
    candidates.sort((a, b) => dist(a) - dist(b));
    for (const turn of [0, 1]) {
      u.turn = turn;
      const site = candidates.find((p) => !roofIssue(d, list, u, p));
      if (site) {
        u.at = site;
        break;
      }
    }
  }
  return list;
}
export function unitsFor(s: StudioHouse) {
  const p = connect(s);
  return (p.units ??= starters(s.design));
}
export function place(s: StudioHouse, i: number, at?: Point, turn?: number) {
  const list = unitsFor(s),
    u = list[i];
  if (!u) return '请先选择设备';
  const next = { ...u, turn: turn ?? u.turn };
  if (!Number.isInteger(next.turn) || next.turn < 0 || next.turn > 3) return '朝向错误';
  if (at) {
    const issue = roofIssue(
      s.design,
      list.filter((_, k) => k !== i),
      next,
      at,
    );
    if (issue) return issue;
    next.at = { ...at };
  } else delete next.at;
  s.rain!.plant!.units = list.map((v, j) => (j === i ? next : v));
  return (at ? '已安装' : '已收起') + machineName[u.kind];
}
export function resizeRoof(h: HomesteadState, p: Plant | undefined, d?: StudioDesign) {
  if (!d && p?.cells) {
    h.cellStock = (h.cellStock ?? 0) + p.cells;
    delete p.cells;
  }
  if (!p?.units) return;
  if (!d) {
    if (p.units.length > 2)
      (h.roofStock ??= []).push(...p.units.slice(2).map(({ kind, age, turn }) => ({ kind, age, turn })));
    delete p.units;
    return;
  }
  const kept: RoofUnit[] = [];
  for (const unit of p.units) {
    const copy = { ...unit };
    if (copy.at && roofIssue(d, kept, copy, copy.at)) delete copy.at;
    kept.push(copy);
  }
  p.units = kept;
}
function pay(h: HomesteadState, cost: { wood: number; metal: number }) {
  const bill = (['wood', 'metal'] as const).map((k) => ({ k, ...splitSupply(h, k, cost[k], h.cargo[k]) }));
  if (bill.some((v) => v.missing)) return false;
  for (const v of bill) {
    h.cargo[v.k] -= v.carried;
    spendStored(h, v.k, v.stored);
  }
  return true;
}
export function craftRoof(h: HomesteadState, s: StudioHouse, k: Machine) {
  if (!h.studios?.includes(s)) return '住宅不可用';
  if ((s.rain?.plant?.units?.length ?? 0) >= maxUnits) return '本宅设备已满';
  const old = h.roofStock?.findIndex((v) => v.kind === k) ?? -1;
  let u: RoofUnit;
  if (old >= 0) {
    u = h.roofStock!.splice(old, 1)[0];
  } else {
    const bill = h.ledger.roof ?? { solar: 0, wind: 0 };
    if (bill.solar + bill.wind + (bill.collector ?? 0) >= 96) return '营地设备已达上限';
    if (!pay(h, price[k])) return '材料不足 · 检查随身与储物柜';
    bill[k] = (bill[k] ?? 0) + 1;
    h.ledger.roof = bill;
    u = freshUnit(k);
  }
  const list = unitsFor(s);
  s.rain!.plant!.units = [...list, u];
  return (old >= 0 ? '已取回' : '制作完成 · ') + machineName[k];
}
export function repairRoof(h: HomesteadState, s: StudioHouse, i: number) {
  const u = s.rain?.plant?.units?.[i];
  if (!u || !h.studios?.includes(s)) return '请选择设备';
  if (health(u) === 100) return '设备完好';
  if (!pay(h, { wood: 0, metal: 1 })) return '维修需要铁件 ×1';
  (h.ledger.repairs ??= { wood: 0, metal: 0 }).metal++;
  u.age = 0;
  return '维修完成 · 铁件 −1';
}
export function yieldJ(u: RoofUnit, base: number, rain: number) {
  if (!u.at || !base || u.age >= serviceLife) return 0;
  const result = Math.ceil((base * health(u)) / 100);
  u.age = Math.min(serviceLife, u.age + 1 + Number(rain > 0.5));
  return result;
}
function validUnit(u: RoofUnit) {
  return (
    !!u &&
    (u.kind === 'wind' || u.kind === 'solar' || u.kind === 'collector') &&
    Number.isInteger(u.age) &&
    u.age >= 0 &&
    u.age <= serviceLife &&
    Number.isInteger(u.turn) &&
    u.turn >= 0 &&
    u.turn <= 3
  );
}
export function validRoof(s: StudioHouse) {
  const list = s.rain?.plant?.units;
  return (
    list === undefined ||
    (Array.isArray(list) &&
      list.length >= 2 &&
      list.length <= maxUnits &&
      list.every(validUnit) &&
      list[0].kind === 'solar' &&
      list[1].kind === 'wind' &&
      list.every(
        (u) =>
          u.at === undefined ||
          (!!u.at &&
            typeof u.at.x === 'number' &&
            typeof u.at.z === 'number' &&
            !roofIssue(s.design, list, u, u.at)),
      ))
  );
}
export function auditRoof(h: HomesteadState, cargo: Cargo) {
  if (
    h.roofStock !== undefined &&
    (!Array.isArray(h.roofStock) ||
      h.roofStock.length > 96 ||
      h.roofStock.some((u) => !validUnit(u) || u.at !== undefined))
  )
    return false;
  const bill = h.ledger.roof;
  if (
    bill !== undefined &&
    (!bill ||
      ![bill.solar, bill.wind, bill.collector === undefined ? 0 : bill.collector].every(
        (k) => Number.isInteger(k) && k >= 0,
      ) ||
      bill.solar + bill.wind + (bill.collector ?? 0) > 96)
  )
    return false;
  const cells = h.ledger.cells ?? 0,
    stock = h.cellStock ?? 0;
  if (
    h.ledger.cells === null ||
    h.cellStock === null ||
    ![cells, stock].every((n) => Number.isInteger(n) && n >= 0 && n <= 96) ||
    stock + (h.studios ?? []).reduce((n, s) => n + (s.rain?.plant?.cells ?? 0), 0) !== cells
  )
    return false;
  cargo.wood -= cells;
  cargo.metal -= cells;
  const all = [...(h.roofStock ?? [])];
  for (const s of h.studios ?? []) {
    if (!validRoof(s)) return false;
    all.push(...(s.rain?.plant?.units?.slice(2) ?? []));
  }
  for (const kind of ['solar', 'wind', 'collector'] as const) {
    const n = all.filter((u) => u.kind === kind).length;
    if (n !== (bill?.[kind] ?? 0)) return false;
    cargo.wood -= price[kind].wood * n;
    cargo.metal -= price[kind].metal * n;
  }
  return true;
}

export function expandStorage(h: HomesteadState, s: StudioHouse) {
  if (!h.studios?.includes(s)) return '住宅不可用';
  if ((s.rain?.plant?.cells ?? 0) >= maxCells) return '储能已满级';
  if (h.cellStock) h.cellStock--;
  else {
    if ((h.ledger.cells ?? 0) >= 96) return '营地储能模块已达上限';
    if (!pay(h, { wood: 1, metal: 1 })) return '材料不足 · 木料 1 铁件 1';
    h.ledger.cells = (h.ledger.cells ?? 0) + 1;
  }
  const p = connect(s);
  p.cells = (p.cells ?? 0) + 1;
  p.capacity += cellSize;
  return '储能扩容至 ' + p.capacity + ' J';
}
