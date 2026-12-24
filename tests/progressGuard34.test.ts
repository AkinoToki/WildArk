import {afterEach, describe,expect,it, vi} from 'vitest';
import {ProgressGuard} from '../src/ui/ProgressGuard';
import {createHomeTrial,RainOrder} from '../src/recovery/world/StormContract';
import {RecoveryStore} from '../src/recovery/storage/store';
import {trialMark,writeCheckpoint,checkpointKey} from '../src/recovery/storage/trialCheckpoint';
import {advanceRecovery} from '../src/recovery/sim/engine';

afterEach(()=>vi.unstubAllGlobals());
describe('R34 trial and reset confirmations',()=>{
  it('asks only for a changed field and issues a single accepted reset',()=>{
    const events=new EventTarget();
    vi.stubGlobal('window',events);
    vi.stubGlobal('document',{querySelector:()=>null});
    const guard=new ProgressGuard();
    const ask=vi.spyOn(guard,'ask').mockImplementation(()=>{});
    guard.begin(false);
    expect(guard.consumeReset(true)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    events.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));
    expect(guard.consumeReset(true)).toBe(false);
    expect(ask).toHaveBeenCalledOnce();
    expect(guard.consumeReset(false)).toBe(false);
    ask.mock.calls[0][0].commit();
    expect(guard.consumeReset(false)).toBe(true);
    expect(guard.consumeReset(false)).toBe(false);
    expect(guard.consumeReset(true)).toBe(true);
  });
  it('ignores the idle simulation but detects pumping and manual edits',()=>{
    const trial=createHomeTrial('storm');
    const first=trialMark(trial,true);
    advanceRecovery(trial,4);
    expect(trialMark(trial,true)).toBe(first);
    new RainOrder(trial).restorePumps();
    expect(trialMark(trial,true)).not.toBe(first);
    const other=createHomeTrial('home');
    const before=trialMark(other,false);
    advanceRecovery(other,4);
    expect(trialMark(other,false)).toBe(before);
    other.header.revision++;
    expect(trialMark(other,false)).not.toBe(before);
  });
  it('can resume a checked checkpoint, rejects corrupt input, concurrent updates and storage quota',()=>{
    const rows=new Map<string,string>();
    const storage={
      getItem:(key:string)=>rows.get(key)??null,
      setItem:(key:string,data:string)=>rows.set(key,data),
      removeItem:(key:string)=>rows.delete(key),
    };
    const store=new RecoveryStore(null);
    const trial=createHomeTrial('storm');
    const raw=store.exportJson(trial);
    expect(writeCheckpoint(storage,undefined,raw)).toBeUndefined();
    expect(createHomeTrial('storm',storage.getItem(checkpointKey)!).header.tick).toBe(trial.header.tick);
    expect(writeCheckpoint(storage,raw,'broken')).toContain('失败');
    expect(writeCheckpoint(storage,undefined,raw)).toContain('另一个窗口');
    const full={...storage,setItem:()=>{throw Error('full')}};
    expect(writeCheckpoint(full,raw,raw)).toContain('失败');
    expect(rows.get(checkpointKey)).toBe(raw);
    expect(rows.size).toBe(1);
  });
});
