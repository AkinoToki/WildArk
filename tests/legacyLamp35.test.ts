import { expect,it } from 'vitest';
import { advanceRecovery,verifyConservation } from '../src/recovery/sim/engine';
import { RecoveryStore,validateSnapshot } from '../src/recovery/storage/store';
import { useStation } from '../src/recovery/sim/homestead';
import { packWindowGrain,setWindowPlan,windowGoal,windowPost } from '../src/recovery/sim/oldTown';
import { windowLetter } from '../src/recovery/view/WindowLetter';
// Exported with e2d410d using two normal harvests and a street repair.
import deployed from './fixtures/r33-lit.json?raw';

it('accepts the shipped R33 station without recharging and preserves it across days and reloads',()=>{
  const store=new RecoveryStore(null);
  const s=store.importJson(deployed).snapshot!,h=s.homestead!;
  const before={...h.cargo};
  expect(h.windowRoute).toBeUndefined();
  expect(windowGoal(s,windowPost).done).toBe(true);
  expect(setWindowPlan(h,'garden',false)).toBe(false);
  expect(packWindowGrain(s,false)).toBe(0);
  useStation(h,1,windowPost);
  expect(h.cargo).toEqual(before);
  advanceRecovery(s,7200);
  const saved=store.importJson(store.exportJson(s)).snapshot!;
  const home=saved.homestead!;
  expect(windowLetter(saved,home,windowPost)).toContain('旧城回信');
  expect(home.cargo).toEqual(before);
  useStation(home,1,windowPost);
  useStation(home,1,windowPost);
  expect(home.cargo.metal-before.metal).toBe(6);
  expect(home.cargo.grain).toBe(before.grain);
  expect(home.stops[1].bonus).toBe(1);
  expect(validateSnapshot(saved).valid).toBe(true);
  expect(verifyConservation(saved).ok).toBe(true);
},30000);
