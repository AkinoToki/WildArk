import { describe, expect, it } from 'vitest';
import {
  advanceRecovery,
  collectDrop,
  createRecoveryWorld,
  observeFracture,
  queueRecipe,
} from '../src/recovery/sim/engine';
import { RecoveryStore, validateSnapshot, type StorageBackend } from '../src/recovery/storage/store';

function memoryBackend(options?: { failSet?: boolean }): StorageBackend & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (options?.failSet) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('A10: versioned dual-slot recovery storage, fault fallback, and isolation', () => {
  it('writes alternating slots atomically and recovers cleanly when primary slot is corrupted', () => {
    const backend = memoryBackend();
    backend.setItem('wildark.records.v1', JSON.stringify({ beacons: ['lake'] }));
    const store = new RecoveryStore(backend, 'tab-A');

    const world = createRecoveryWorld({ seed: 101 });
    expect(store.save(world).ok).toBe(true); // writes slot1

    // Advance state and save again -> writes slot0
    const vein = world.veins[0];
    const drop = observeFracture(world, {
      receiptId: 'r1',
      veinId: vein.veinId,
      epoch: vein.epoch,
      fractured: true,
      silent: false,
      units: 4,
      position: vein.position,
      reason: 'cryo_kinetic',
    })!;
    collectDrop(world, drop.dropId);
    queueRecipe(world, 'fe', 1);
    advanceRecovery(world, 17);
    expect(store.save(world).ok).toBe(true);

    // Corrupt active slot
    const meta = JSON.parse(backend.getItem('wildark.recovery.v1.meta')!);
    backend.setItem(`wildark.recovery.v1.slot${meta.activeSlot}`, '{corrupted json');

    const reloaded = new RecoveryStore(backend, 'tab-B').load();
    expect(reloaded.status).toBe('recovered_backup');
    expect(reloaded.warning).toContain('回退');
    // Existing FieldRecords key untouched
    expect(backend.getItem('wildark.records.v1')).toBe(JSON.stringify({ beacons: ['lake'] }));
  });

  it('enters temporary mode when storage is disabled or quota fails without falsely reporting saved', () => {
    const noStorage = new RecoveryStore(null, 'tab-null');
    const loaded = noStorage.load();
    expect(loaded.status).toBe('temporary_storage');
    expect(noStorage.temporaryMode).toBe(true);
    expect(noStorage.save(loaded.snapshot)).toMatchObject({ ok: false, reason: 'storage_error' });

    const quotaBackend = memoryBackend({ failSet: true });
    const quotaStore = new RecoveryStore(quotaBackend, 'tab-q');
    const world = createRecoveryWorld();
    const res = quotaStore.save(world);
    expect(res.ok).toBe(false);
    expect(quotaStore.temporaryMode).toBe(true);
    expect(res.warning).toContain('临时');
  });

  it('detects multi-tab revision conflict and switches stale tab to read-only', () => {
    const backend = memoryBackend();
    const tab1 = new RecoveryStore(backend, 'tab-1');
    const tab2 = new RecoveryStore(backend, 'tab-2');

    const world = createRecoveryWorld();
    expect(tab1.save(world).ok).toBe(true);

    const w2 = tab2.load().snapshot;
    advanceRecovery(w2, 5);
    expect(tab2.save(w2).ok).toBe(true);

    // Tab 1 tries to save an older revision
    advanceRecovery(world, 2);
    const conflict = tab1.save(world);
    expect(conflict.ok).toBe(false);
    expect(conflict.reason).toBe('read_only_conflict');
    expect(tab1.readOnlyConflict).toBe(true);
  });

  it('refuses to overwrite a future schemaVersion snapshot', () => {
    const backend = memoryBackend();
    backend.setItem(
      'wildark.recovery.v1.meta',
      JSON.stringify({ activeSlot: 0, revision: 9, schemaVersion: 99, tabId: 'future' })
    );
    const store = new RecoveryStore(backend, 'tab-old');
    const loaded = store.load();
    expect(loaded.status).toBe('future_version');
    expect(store.futureVersionLocked).toBe(true);
    expect(store.save(loaded.snapshot)).toMatchObject({ ok: false, reason: 'future_version' });
  });

  it('exports and imports valid JSON, and rejects tampered checksums or rigid-body handles', () => {
    const backend = memoryBackend();
    const store = new RecoveryStore(backend, 'tab-io');
    const world = createRecoveryWorld({ seed: 55 });
    const exported = store.exportJson(world);

    const imported = store.importJson(exported, world);
    expect(imported.ok).toBe(true);
    expect(imported.snapshot?.header.seed).toBe(55);
    // Epoch incremented on import so old handles are invalidated
    expect(imported.snapshot?.veins[0].epoch).toBe(world.veins[0].epoch + 1);

    // Reject rigid-body handle leakage
    const poisoned = JSON.parse(exported);
    poisoned.snapshot.rigidBody = { handle: 123 };
    expect(validateSnapshot(poisoned.snapshot).valid).toBe(false);

    // Reject checksum mismatch
    const tampered = exported.replace('"seed": 55', '"seed": 56');
    expect(store.importJson(tampered).ok).toBe(false);
  });
});
