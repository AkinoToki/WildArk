import {afterEach,describe,expect,it,vi} from 'vitest';
import {launchHint} from '../src/ui/TitleDesk';
import {createRecoveryWorld} from '../src/recovery/sim/engine';
import {RecoveryStore} from '../src/recovery/storage/store';

function slots(){
  const rows = new Map<string,string>();
  return {
    getItem:(k:string)=>rows.get(k) ?? null,
    setItem:(k:string,v:string)=>rows.set(k,v),
    removeItem:(k:string)=>rows.delete(k)
  };
}
afterEach(()=>vi.restoreAllMocks());
describe('R34 title and local progress',()=>{
  it('points to the lamp and keeps yard controls discoverable',()=>{
    expect(launchHint('east',false)).toContain('交付 4 份谷物');
    expect(launchHint('east',true)).toContain('已点灯');
    expect(launchHint('recovery',false)).toContain('建家');
  });
  it('shows only committed progress, stores wall time outside the simulation and reads old saves',()=>{
    const storage=slots(), store=new RecoveryStore(storage);
    const {snapshot}=store.load();
    expect(store.hasProgress).toBe(false);
    vi.spyOn(Date,'now').mockReturnValue(1732123123456);
    expect(store.save(snapshot).ok).toBe(true);
    const fresh=new RecoveryStore(storage);
    const loaded=fresh.load();
    expect(loaded.snapshot.header).not.toHaveProperty('savedAt');
    expect(fresh.hasProgress).toBe(true);
    expect(fresh.savedAt).toBe(1732123123456);
    const key='wildark.recovery.v1.meta';
    const meta=JSON.parse(storage.getItem(key)!);
    delete meta.savedAt;
    storage.setItem(key,JSON.stringify(meta));
    const old=new RecoveryStore(storage);
    expect(old.load().status).toBe('loaded');
    expect(old.saveLabel).toContain('时间未知');
    expect(old.describe(true,true)).toContain('手动暂存');
    expect(old.describe(false,false)).toContain('07');
  });
  it('does not advertise fresh saves after quota failures or newer writes by a second tab',()=>{
    const storage=slots(), store=new RecoveryStore(storage,'tab-A');
    const world=createRecoveryWorld();
    const other = new RecoveryStore(storage,'tab-B');
    other.load();
    expect(store.save(world).ok).toBe(true);
    expect(other.save(world).ok).toBe(false);
    expect(other.describe(false,false)).toContain('无法自动保存');
    expect(other.hasProgress).toBe(false);
    const noSpace=new RecoveryStore(null);
    expect(noSpace.save(world).ok).toBe(false);
    expect(noSpace.savedAt).toBeUndefined();
  });
});
