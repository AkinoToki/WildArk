import { ITEM_BY_ID, type InventoryState, type ItemId } from './types';

function assertSafeNonNegInt(n: number, label: string): void {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`Invalid integer quantity for ${label}: ${n}`);
  }
}

export function createInventory(maxSlots = 8, stackMax = 20): InventoryState {
  assertSafeNonNegInt(maxSlots, 'maxSlots');
  assertSafeNonNegInt(stackMax, 'stackMax');
  return {
    maxSlots,
    stackMax,
    slots: Array.from({ length: maxSlots }, () => null),
  };
}

export function itemStackLimit(inv: InventoryState, itemId: ItemId): number {
  const def = ITEM_BY_ID.get(itemId);
  const defMax = def ? def.stackMax : inv.stackMax;
  return Math.min(inv.stackMax, defMax);
}

export function countInInventory(inv: InventoryState, itemId: ItemId): number {
  let total = 0;
  for (const slot of inv.slots) {
    if (slot && slot.itemId === itemId) total += slot.qty;
  }
  return total;
}

export function inventoryTotals(inv: InventoryState): Partial<Record<ItemId, number>> {
  const out: Partial<Record<ItemId, number>> = {};
  for (const slot of inv.slots) {
    if (slot && slot.qty > 0) {
      out[slot.itemId] = (out[slot.itemId] ?? 0) + slot.qty;
    }
  }
  return out;
}

export function freeSpaceForItem(inv: InventoryState, itemId: ItemId): number {
  const limit = itemStackLimit(inv, itemId);
  if (limit <= 0) return 0;
  let room = 0;
  for (const slot of inv.slots) {
    if (!slot) {
      room += limit;
    } else if (slot.itemId === itemId && slot.qty < limit) {
      room += limit - slot.qty;
    }
  }
  return room;
}

export function canAddItems(
  inv: InventoryState,
  items: Partial<Record<ItemId, number>>
): boolean {
  const simulated = inv.slots.map((s) => (s ? { ...s } : null));
  for (const [rawId, rawQty] of Object.entries(items)) {
    const qty = rawQty ?? 0;
    if (qty === 0) continue;
    if (!Number.isSafeInteger(qty) || qty < 0) return false;
    const itemId = rawId as ItemId;
    if (!ITEM_BY_ID.has(itemId)) return false;
    const limit = itemStackLimit(inv, itemId);
    let left = qty;
    for (let i = 0; i < simulated.length && left > 0; i++) {
      const slot = simulated[i];
      if (slot && slot.itemId === itemId && slot.qty < limit) {
        const take = Math.min(left, limit - slot.qty);
        slot.qty += take;
        left -= take;
      }
    }
    for (let i = 0; i < simulated.length && left > 0; i++) {
      if (!simulated[i]) {
        const take = Math.min(left, limit);
        simulated[i] = { itemId, qty: take };
        left -= take;
      }
    }
    if (left > 0) return false;
  }
  return true;
}

/**
 * Adds up to `qty` of `itemId` into `inv`. Returns the exact integer amount added.
 * Never mutates on invalid inputs; never produces negative or overflow stacks.
 */
export function addItemPartial(
  inv: InventoryState,
  itemId: ItemId,
  qty: number
): number {
  if (!ITEM_BY_ID.has(itemId) || !Number.isSafeInteger(qty) || qty <= 0) return 0;
  const limit = itemStackLimit(inv, itemId);
  if (limit <= 0) return 0;

  let left = qty;
  for (let i = 0; i < inv.slots.length && left > 0; i++) {
    const slot = inv.slots[i];
    if (slot && slot.itemId === itemId && slot.qty < limit) {
      const take = Math.min(left, limit - slot.qty);
      slot.qty += take;
      left -= take;
    }
  }
  for (let i = 0; i < inv.slots.length && left > 0; i++) {
    if (!inv.slots[i]) {
      const take = Math.min(left, limit);
      inv.slots[i] = { itemId, qty: take };
      left -= take;
    }
  }
  return qty - left;
}

/**
 * Atomically adds all items in `bundle`. Returns false without mutating if any item cannot fit.
 */
export function addItemsAtomic(
  inv: InventoryState,
  bundle: Partial<Record<ItemId, number>>
): boolean {
  if (!canAddItems(inv, bundle)) return false;
  for (const [rawId, rawQty] of Object.entries(bundle)) {
    const qty = rawQty ?? 0;
    if (qty > 0) {
      addItemPartial(inv, rawId as ItemId, qty);
    }
  }
  return true;
}

export function hasItems(
  inv: InventoryState,
  bundle: Partial<Record<ItemId, number>>
): boolean {
  for (const [rawId, rawQty] of Object.entries(bundle)) {
    const qty = rawQty ?? 0;
    if (qty === 0) continue;
    if (!Number.isSafeInteger(qty) || qty < 0) return false;
    if (countInInventory(inv, rawId as ItemId) < qty) return false;
  }
  return true;
}

/**
 * Atomically removes all items in `bundle`. Returns false without mutating if insufficient.
 */
export function removeItemsAtomic(
  inv: InventoryState,
  bundle: Partial<Record<ItemId, number>>
): boolean {
  if (!hasItems(inv, bundle)) return false;
  for (const [rawId, rawQty] of Object.entries(bundle)) {
    let left = rawQty ?? 0;
    if (left <= 0) continue;
    const itemId = rawId as ItemId;
    // Consume from tail slots first so earlier stacks stay tidy
    for (let i = inv.slots.length - 1; i >= 0 && left > 0; i--) {
      const slot = inv.slots[i];
      if (!slot || slot.itemId !== itemId) continue;
      const take = Math.min(left, slot.qty);
      slot.qty -= take;
      left -= take;
      if (slot.qty === 0) inv.slots[i] = null;
    }
  }
  return true;
}
