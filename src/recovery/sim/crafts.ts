import { splitSupply, spendStored } from './lockerSupply';
import type { Cargo, HomesteadState } from './homestead';
import type { Furnishing } from './studio';

export const projects = {
  bench: { cost: { wood: 1, seed: 1, metal: 0 }, use: '坐下休息 · 餐桌旁可用餐' },
  console: { cost: { wood: 1, seed: 0, metal: 1 }, use: '陈列桌面小物 · 可作书桌' },
  hutch: { cost: { wood: 2, seed: 0, metal: 1 }, use: '收纳物资 · 各住宅共享' },
};
export type Project = keyof typeof projects;
export const projectKeys = Object.keys(projects) as Project[];
export function isProject(key: string): key is Project {
  return Object.prototype.hasOwnProperty.call(projects, key);
}
export function requires(h: HomesteadState, key: Project) {
  const prior = projectKeys[projectKeys.indexOf(key) - 1];
  return prior && !h.crafted?.[prior] ? prior : undefined;
}
const inputs = ['wood', 'seed', 'metal'] as const;
export const craftLimit = 99;
export function craftBill(h: HomesteadState, key: Project) {
  const { cost } = projects[key];
  const carried: Partial<Cargo> = {},
    stored: Partial<Cargo> = {},
    missing: Partial<Cargo> = {};
  for (const k of inputs) {
    const part = splitSupply(h, k, cost[k], h.cargo[k]);
    if (part.carried) carried[k] = part.carried;
    if (part.stored) stored[k] = part.stored;
    if (part.missing) missing[k] = part.missing;
  }
  return { carried, stored, missing };
}
export function craft(h: HomesteadState, key: Project) {
  if (!isProject(key) || requires(h, key)) return false;
  const n = h.crafted?.[key] ?? 0;
  const bill = craftBill(h, key);
  if (n >= craftLimit || Object.keys(bill.missing).length) return false;
  for (const k of inputs) {
    h.cargo[k] -= bill.carried[k] ?? 0;
    spendStored(h, k, bill.stored[k] ?? 0);
  }
  (h.crafted ??= {})[key] = n + 1;
  return true;
}
// Stored homes own placed items. An open editor replaces its own room, not a second copy.
export function available(h: HomesteadState, key: Project, items: Furnishing[] = [], replace?: number) {
  let n = h.crafted?.[key] ?? 0;
  const count = (list: Furnishing[]) => {
    for (const f of list) if (f.kind === key) n--;
  };
  for (const home of h.studios ?? []) if (home.id !== replace) count(home.items);
  for (const room of h.kitLayouts ?? []) if (room.id !== replace) count(room.items);
  count(items);
  return n;
}
export function craftShortage(h: HomesteadState, items: Furnishing[], replace?: number) {
  return projectKeys.some((key) => available(h, key, items, replace) < 0)
    ? '手作家具不足，请在家具制作中补齐'
    : '';
}
export function auditCrafts(h: HomesteadState, cargo: Cargo) {
  const c = h.crafted;
  if (
    c !== undefined &&
    (!c || typeof c !== 'object' || Array.isArray(c) || Object.keys(c).some((k) => !isProject(k)))
  )
    return false;
  for (const key of projectKeys) {
    const n = c?.[key];
    if (n === undefined) continue;
    if (!Number.isSafeInteger(n) || n < 1 || n > craftLimit || requires(h, key)) return false;
    for (const k of inputs) cargo[k] -= projects[key].cost[k] * n;
  }
  return !craftShortage(h, []);
}
