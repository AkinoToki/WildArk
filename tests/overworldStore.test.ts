import { expect, it } from 'vitest';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import type { OverworldState } from '../src/recovery/sim/overworld';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';

const finished: OverworldState = {
  relays:['浮冰','凝霜','登顶'],beacons:['lake','rift','tower'],wall:true,guards:3,
  braked:true,core:'amplified',pages:9,bloomed:true,whale:6,
};

it('round-trips a v1 pre-overworld slot and new field progress in the same store', () => {
  const data = new Map<string,string>();
  const backend = {
    getItem: (k:string) => data.get(k) ?? null,
    setItem: (k:string,v:string) => { data.set(k,v); },
    removeItem: (k:string) => { data.delete(k); },
  };
  const store = new RecoveryStore(backend);
  const state = createRecoveryWorld();
  expect(store.save(state).ok).toBe(true);
  const legacy = store.exportJson(state);
  expect(store.load().snapshot.overworld).toBeUndefined();
  state.overworld = finished;
  state.header.revision++;
  expect(store.save(state).ok).toBe(true);
  const loaded = new RecoveryStore(backend).load().snapshot;
  expect(loaded.overworld).toEqual(finished);
  expect(loaded.header.schemaVersion).toBe(state.header.schemaVersion);
  expect(store.importJson(legacy,state).snapshot?.overworld).toBeUndefined();
  expect(store.load().snapshot.overworld).toBeUndefined();
});

it('rejects tampered field records without inferring progress from collectibles', () => {
  const state = createRecoveryWorld();
  for (const invalid of [
    null, {}, {...finished,relays:['登顶','凝霜','木箱']}, {...finished,relays:[null,'藤蔓','木箱']},
    {...finished,guards:2}, {...finished,wall:false}, {...finished,braked:false},
    {...finished,beacons:['lake','tower']}, {...finished,beacons:['rift','rift','tower']}, {...finished,pages:16}, {...finished,whale:1.5},
    {...finished,bloomed:1}, {...finished,position:{x:0,y:-900,z:0}},
  ]) expect(validateSnapshot({...state,overworld:invalid}).valid).toBe(false);
  expect(validateSnapshot({...state,overworld:{
    ...finished, beacons:['tower','rift'], relays:[null,'藤蔓','木箱'],core:'regular',
  }}).valid).toBe(true);
});
