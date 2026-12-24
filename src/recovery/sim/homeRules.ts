import type { StudioHouse } from './studio';
import { connect } from './houseWiring';
import { boiler } from './domestic';
import { ensureDelivery } from './hydraulics';
import { areas } from './roomAir';
import { floorTotal } from './floorWater';

export const outputs = {
  drain: '排水泵',
  filter: '净水机',
  heat: '热水器',
  vent: '全屋通风',
  irrigate: '自动灌溉',
  loop: '循环保温',
  cool: '全屋制冷',
};
export type Output = keyof typeof outputs;
export const devices = Object.keys(outputs) as Output[];
// All rules sample the same pre-actuation state. The dead band avoids short cycling.
export const sensors = [
  { name: '地面积水', unit: 'mL', values: [10, 30, 80, 200], band: 10, low: false },
  { name: '净水余量', unit: 'mL', values: [400, 800, 1200, 1600], band: 300, low: true },
  { name: '热罐余量', unit: 'mL', values: [200, 400, 600, 800], band: 200, low: true },
  { name: '最高湿度', unit: '%', values: [60, 65, 70, 80], band: 5, low: false },
  { name: '最高室温', unit: '°C', values: [24, 26, 28, 30], band: 2, low: false },
  { name: '屋檐水罐', unit: 'mL', values: [500, 1500, 3000, 5000], band: 300, low: false },
  { name: '储能比例', unit: '%', values: [25, 40, 60, 80], band: 10, low: false },
  { name: '每分钟', unit: '秒', values: [5, 10, 20, 30], band: 0, low: true },
  { name: '储能不足', unit: '%', values: [10, 20, 30, 40], band: 5, low: true },
];
export const gates = ['直连', '与 AND', '或 OR', '异或 XOR', 'A 且非 B', '非 A'];
export const delays = [0, 5, 20, 50, 100];
export type Circuit = {
  sensor: number;
  threshold: number;
  gate: number;
  delay: number;
  wait: number;
  a: boolean;
  b: boolean;
};
export const blankCircuit = (): Circuit => ({
  sensor: 6,
  threshold: 0,
  gate: 0,
  delay: 0,
  wait: 0,
  a: false,
  b: false,
});
export type Rule = {
  circuit?: Circuit;
  sensor: number;
  threshold: number;
  output: Output;
  enabled: boolean;
  active: boolean;
  starts: number;
};
export type Rules = { clock: number; slots: Rule[]; returnMask: number };
export function defaults(): Rule[] {
  return (['drain', 'filter', 'heat', 'vent', 'loop'] as const).map((output, i) => ({
    sensor: i === 4 ? 7 : i,
    threshold: i === 0 ? 0 : 1,
    output,
    enabled: false,
    active: false,
    starts: 0,
  }));
}
const index = (n: number, count: number) => Number.isSafeInteger(n) && n >= 0 && n < count;
export function validRules(s: StudioHouse) {
  const r = s.rain!,
    rules = r.rules;
  if (rules === undefined) return true;
  if (
    !rules ||
    !r.plant ||
    !index(rules.clock, 600) ||
    !index(rules.returnMask, 4) ||
    !Array.isArray(rules.slots) ||
    rules.slots.length !== 5
  )
    return false;
  const busy = new Set<Output>();
  for (const a of rules.slots) {
    if (
      !a ||
      !index(a.sensor, sensors.length) ||
      !index(a.threshold, 4) ||
      !devices.includes(a.output) ||
      typeof a.enabled !== 'boolean' ||
      typeof a.active !== 'boolean' ||
      !index(a.starts, Number.MAX_SAFE_INTEGER) ||
      (a.active && (!a.enabled || !a.starts))
    )
      return false;
    const c = a.circuit;
    if (
      c !== undefined &&
      (!c ||
        !index(c.sensor, sensors.length) ||
        !index(c.threshold, 4) ||
        !index(c.gate, gates.length) ||
        !index(c.delay, delays.length) ||
        !index(c.wait, delays[c.delay] + 1) ||
        typeof c.a !== 'boolean' ||
        typeof c.b !== 'boolean' ||
        (!a.enabled && (c.wait || c.a || c.b)) ||
        (a.active && c.wait !== delays[c.delay]))
    )
      return false;
    if (!a.enabled) continue;
    if (
      busy.has(a.output) ||
      (['filter', 'heat'].includes(a.output) && !r.bath?.boiler) ||
      (a.output === 'loop' && !r.loop)
    )
      return false;
    busy.add(a.output);
  }
  return true;
}
export function editRule(s: StudioHouse, i: number, field: 'sensor' | 'threshold' | 'output' | 'enabled') {
  if (!index(i, 5)) return '无效规则';
  connect(s);
  const rules = (s.rain!.rules ??= { clock: 0, slots: defaults(), returnMask: 0 });
  const a = rules.slots[i];
  if (field === 'enabled') {
    if (!a.enabled && rules.slots.some((b) => b.enabled && b.output === a.output))
      return '该设备已有规则 · 请先停用';
    a.enabled = !a.enabled;
    if (a.enabled) {
      if (a.output === 'filter' || a.output === 'heat') boiler(s);
      if (a.output === 'loop') {
        ensureDelivery(s);
        s.rain!.loop ??= { mode: 0, todo: 0, ml: 0, pumpJ: 0, heatJ: 0 };
        rules.returnMask = 0;
      }
    }
  } else {
    if (a.enabled) return '请先暂停规则再编辑';
    if (field === 'sensor') a.sensor = (a.sensor + 1) % sensors.length;
    if (field === 'threshold') a.threshold = (a.threshold + 1) % 4;
    if (field === 'output') a.output = devices[(devices.indexOf(a.output) + 1) % devices.length];
    a.starts = 0;
  }
  if (a.circuit) Object.assign(a.circuit, { a: false, b: false, wait: 0 });
  a.active = false;
  return outputs[a.output] + (a.enabled ? ' · 已接管' : ' · 手动控制');
}
export function signal(s: StudioHouse, output: Output) {
  return s.rain?.rules?.slots.find((a) => a.enabled && a.output === output)?.active;
}
export function readSensor(s: StudioHouse, k: number) {
  if (!s.rain) return k === 3 ? 52 : k === 4 ? 21 : 0;
  const r = s.rain!,
    p = r.plant;
  if (k === 0) return floorTotal(r);
  if (k === 1) return r.bath?.clean ?? 0;
  if (k === 2) return r.bath?.boiler?.hot ?? 0;
  if (k === 5) return r.tankMl;
  if (k === 7) return Math.floor((r.rules?.clock ?? 0) / 10);
  if (k === 6 || k === 8) return p ? Math.floor((100 * p.charge) / p.capacity) : 0;
  let highest = 0;
  for (let l = 0; l < s.design.floors; l++)
    for (const a of areas(s, l)) highest = Math.max(highest, k === 3 ? a.rh : a.temp);
  return highest / 10;
}
export function editCircuit(s: StudioHouse, i: number, field: 'sensor' | 'threshold' | 'gate' | 'delay') {
  if (!index(i, 5)) return '无效规则';
  if (!s.rain?.rules) {
    connect(s);
    s.rain!.rules = { clock: 0, slots: defaults(), returnMask: 0 };
  }
  const a = s.rain!.rules!.slots[i];
  if (a.enabled) return '请先暂停规则再编辑';
  const c = (a.circuit ??= blankCircuit());
  const size = { sensor: sensors.length, threshold: 4, gate: gates.length, delay: delays.length };
  c[field] = (c[field] + 1) % size[field];
  a.starts = 0;
  return '逻辑已保存 · ' + gates[c.gate] + ' · ' + delays[c.delay] / 10 + ' 秒';
}
export function logic(gate: number, a: boolean, b: boolean) {
  return [a, a && b, a || b, a !== b, a && !b, !a][gate];
}
function sample(s: StudioHouse, input: { sensor: number; threshold: number }, last: boolean, output: Output) {
  const { sensor, threshold } = input,
    def = sensors[sensor],
    n = def.values[threshold],
    v = readSensor(s, sensor);
  const g = s.rain?.guard;
  if (sensor === 0 && output === 'drain' && last && g?.fault === 1 && !g.closed && g.delay < 3) return true;
  if (sensor === 7) return v < n;
  return def.low ? (last ? v < n + def.band : v <= n) : last ? v > n - def.band : v >= n;
}
export function tickRules(s: StudioHouse) {
  const rules = s.rain?.rules;
  if (!rules) return;
  for (const a of rules.slots) {
    if (!a.enabled) continue;
    const c = a.circuit;
    let on = sample(s, a, c?.a ?? a.active, a.output);
    if (c) {
      c.a = on;
      c.b = sample(s, c, c.b, a.output);
      const passed = logic(c.gate, c.a, c.b),
        delay = delays[c.delay];
      c.wait = passed ? Math.min(delay, c.wait + 1) : 0;
      on = passed && c.wait === delay;
    }
    if (on && !a.active) {
      a.starts++;
      if (a.output === 'loop') rules.returnMask = 3;
    }
    a.active = on;
  }
  rules.clock = (rules.clock + 1) % 600;
}
