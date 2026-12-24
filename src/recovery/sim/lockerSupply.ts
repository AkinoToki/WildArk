import type { HomesteadState, Supply } from './homestead';

// Only the shortage comes from storage. Callers check every ingredient before committing.
export function splitSupply(h: HomesteadState | undefined, key: Supply, needed: number, primary: number) {
  const carried = Math.min(primary, needed);
  const stored = Math.min(h?.locker?.[key] ?? 0, needed - carried);
  return { carried, stored, missing: needed - carried - stored };
}
export function spendStored(h: HomesteadState, key: Supply, n: number) {
  if (!n) return;
  const left = (h.locker?.[key] ?? 0) - n;
  if (left < 0 || !Number.isSafeInteger(n) || n < 0) throw Error('Invalid cabinet withdrawal');
  if (left) h.locker![key] = left;
  else delete h.locker![key];
  if (!Object.values(h.locker!).some(Boolean)) delete h.locker;
}
