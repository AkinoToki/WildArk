import { describe, expect, it } from 'vitest';
import { advanceRecovery, createRecoveryWorld } from '../src/recovery/sim/engine';
import { newHomestead, place } from '../src/recovery/sim/homestead';
import { fnv1a32 } from '../src/recovery/sim/seed';
import { RecoveryStore } from '../src/recovery/storage/store';

const prefix = 'wildark.recovery.v1.';
const meta = prefix+'meta', one = prefix+'slot1', zero = prefix+'slot0';
function setup() {
  const data=new Map<string,string>();
  const mem={
    reject:'',
    getItem:(k:string)=>data.get(k) ?? null,
    setItem(k:string,v:string){ if(k===this.reject) throw Error('quota'); data.set(k,v); },
    removeItem:(k:string)=>data.delete(k)
  };
  const store=new RecoveryStore(mem,'first'), s=createRecoveryWorld({seed:42});
  s.homestead=newHomestead();
  expect(store.save(s).ok).toBe(true);
  return {mem,data,store,s};
}

describe('R5 · recovery integrity',()=>{
  it.each([null,'{bad','{}'])('keeps the new warehouse if the directory is damaged (%s)',raw=>{
    const {mem,data,store,s}=setup();
    advanceRecovery(s,10);store.save(s);
    expect(place(s.homestead!,'warehouse',{x:60,y:0,z:27,turn:0},{x:66,y:0,z:27})).toBe('');
    advanceRecovery(s,10);store.save(s);
    if(raw===null)data.delete(meta);else data.set(meta,raw);
    const next=new RecoveryStore(mem,'next'),res=next.load();
    expect(res.status).toBe('recovered_backup');
    expect(res.snapshot.homestead!.pieces).toHaveLength(1);
    expect(next.save(res.snapshot).ok).toBe(true);
    expect(JSON.parse(data.get(meta)!).activeSlot).toBe(0);
    expect(new RecoveryStore(mem).load().snapshot.homestead!.pieces).toHaveLength(1);
  });
  it('allows a new world after total corruption, but protects the winning writer',()=>{
    const {mem,data}=setup();
    data.set(one,'broken');
    const a=new RecoveryStore(mem,'a'), b=new RecoveryStore(mem,'b');
    const r=a.load(), other=b.load();
    expect(r.status).toBe('corrupt_reset');
    expect(a.save(r.snapshot).ok).toBe(true);
    expect(b.save(other.snapshot).reason).toBe('read_only_conflict');
    expect(new RecoveryStore(mem).load().status).toBe('loaded');
  });
  it('never overwrites an unknown future slot when the pointer is missing',()=>{
    const {mem,data,s}=setup();
    data.delete(meta);
    s.header.schemaVersion++;
    data.set(zero,JSON.stringify({snapshot:s,checksum:fnv1a32(JSON.stringify(s))}));
    const reader=new RecoveryStore(mem);
    expect(reader.load().status).toBe('future_version');
    expect(reader.save(createRecoveryWorld()).reason).toBe('future_version');
    expect(reader.importJson(reader.exportJson(createRecoveryWorld())).ok).toBe(false);
  });
  it('honours the committed slot if the pointer write failed, including on reload',()=>{
    const {mem,store,s}=setup();
    mem.reject=meta;
    const result=store.importJson(store.exportJson(createRecoveryWorld({seed:99})),s);
    expect(result.ok).toBe(false);
    expect(result.snapshot).toBeUndefined();
    expect(new RecoveryStore(mem).load().snapshot.header.seed).toBe(42);
  });
  it('rolls back an uncommitted first import when there is no pointer to protect it',()=>{
    const {mem,data}=setup();
    data.clear();
    const reader=new RecoveryStore(mem), empty=reader.load().snapshot;
    mem.reject=meta;
    expect(reader.importJson(reader.exportJson(createRecoveryWorld({seed:99})),empty).ok).toBe(false);
    expect(new RecoveryStore(mem).load().status).toBe('fresh');
  });
  it('rejects imports when the backup or candidate cannot be saved and keeps the old state',()=>{
    for(const key of [prefix+'import_backup',zero]){
      const {mem,store,s}=setup();
      mem.reject=key;
      expect(store.importJson(store.exportJson(createRecoveryWorld({seed:99})),s).ok).toBe(false);
      expect(new RecoveryStore(mem).load().snapshot.header.seed).toBe(42);
      expect(s.header.seed).toBe(42);
    }
  });
  it('makes the before-import backup retrievable and protects it from stale tabs',()=>{
    const {mem,store,s}=setup();
    const stale=new RecoveryStore(mem,'stale');
    stale.load();
    const next=store.exportJson(createRecoveryWorld({seed:99}));
    expect(store.importJson(next,s)).toMatchObject({ok:true,persisted:true});
    const original=store.importBackup();
    expect(JSON.parse(original!).snapshot.header.seed).toBe(42);
    expect(stale.importJson(next,createRecoveryWorld()).ok).toBe(false);
    expect(stale.importBackup()).toBe(original);
    expect(new RecoveryStore(mem).load().snapshot.header.seed).toBe(99);
  });
  it('distinguishes an explicit in-memory preview from a durable import',()=>{
    const preview=new RecoveryStore(null);
    expect(preview.importJson(preview.exportJson(createRecoveryWorld()))).toMatchObject({ok:true,persisted:false});
  });
});
