import { it, expect } from 'vitest';
import { createHomeTrial, trialHome, stormStatus } from '../src/recovery/world/StormContract';
import { fieldSites, nearSites, tracePlan, layers } from '../src/recovery/world/FieldService';
import { stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { toggleWiring, wire } from '../src/recovery/sim/houseWiring';
import { fault } from '../src/recovery/sim/pipeGuard';
import { flowing } from '../src/recovery/sim/branchService';

it('keeps observation read-only; shows real spray until shutoff and resumes in the same repair phase',()=>{
  let state=createHomeTrial('storm');
  const field=()=>{
    const plan=tracePlan(trialHome(state)!,1,'cold');
    return nearSites(plan,fieldSites(state.homestead!,plan),{x:-1.5,z:-.4})[0];
  };
  const before=JSON.stringify(state);
  for(const layer of layers) for(const l of [0,1]) fieldSites(state.homestead!,tracePlan(trialHome(state)!,l,layer));
  expect(field().site.spray).toBe(true);
  expect(JSON.stringify(state)).toBe(before);
  for(let i=0;i<3;i++)stepRecovery(state);
  expect(field().site).toMatchObject({closed:true,spray:false,fault:1});
  expect(trialHome(state)!.rain!.guard!.lost).toBe(15);
  expect(field().action.run()).toContain('定位');
  state=createHomeTrial('storm',new RecoveryStore(null).exportJson(state));
  expect(field().action.title).toContain('更换密封');
  field().action.run();
  expect(field().action.run()).toContain('试压通过');
  expect(stormStatus(state).fixed).toBe(true);
  expect(verifyConservation(state).ok).toBe(true);
  expect(validateSnapshot(state).valid).toBe(true);
});
it('invalidates both floors after a valve operation and keeps hot and cold independent',()=>{
  const state=createHomeTrial('home'), h=state.homestead!, s=trialHome(state)!;
  const upstairs=()=>tracePlan(s,1,'cold');
  const valve=()=>fieldSites(h,tracePlan(s,0,'cold')).find(t=>t.id==='cold0:-2:1')!;
  expect(upstairs().nodes.every(n=>n.linked)).toBe(true);
  const old=upstairs();
  valve().actions[0].run();
  expect(upstairs()).not.toBe(old);
  expect(upstairs().nodes.some(n=>n.linked)).toBe(false);
  expect(flowing(s,'1:-3:1')).toBe(false);
  expect(tracePlan(s,1,'hot').nodes.every(n=>n.linked)).toBe(true);
  valve().actions[0].run();
  expect(flowing(s,'1:-3:1')).toBe(true);
  expect(validateSnapshot(state).valid).toBe(true);
});
it('traces a switch, outlet, panel and the separate drainage shutoff',()=>{
  const state=createHomeTrial('home'), h=state.homestead!, s=trialHome(state)!;
  toggleWiring(s,0);
  wire(s,'0:0:0','panel'); wire(s,'0:1:0','switch');wire(s,'0:2:0','socket');
  const power=()=>tracePlan(s,0,'power');
  expect(power().edges).toHaveLength(2);
  expect(power().nodes.filter(n=>n.linked)).toHaveLength(3);
  fieldSites(h,power()).find(t=>t.id.startsWith('switch'))!.actions[0].run();
  expect(power().nodes.filter(n=>n.linked)).toHaveLength(1);
  fieldSites(h,tracePlan(s,0,'drain'))[0].actions[0].run();
  expect(s.rain!.pipes!.tiles['0:-4:0']).toBe('closed');
  expect(validateSnapshot(state).valid).toBe(true);
});
it('blocks reach through furniture, walls, other floors and beyond arm length',()=>{
  const state=createHomeTrial('storm'),h=state.homestead!,s=trialHome(state)!;
  const get=(x:number,z:number)=>{
    const plan=tracePlan(s,1,'cold');
    return nearSites(plan,fieldSites(h,plan),{x,z});
  };
  expect(get(-1.5,-1.3)).toHaveLength(0);
  expect(get(-1.5,-.5)).toHaveLength(1);
  s.items.push({kind:'cabinet',x:-1.5,z:0,turn:0,level:1});
  expect(get(-1.5,-.5)).toHaveLength(0);
  s.items.pop();
  s.design={...s.design,dividers:[{level:1,a:{x:-3,z:0},b:{x:0,z:0},door:false}]};
  expect(get(-1.5,-.5)).toHaveLength(0);
  expect(fieldSites(h,tracePlan(s,0,'cold')).some(t=>t.fault)).toBe(false);
});
it('services the inlet without silently opening a manually closed valve',()=>{
  const state=createHomeTrial('home'), h=state.homestead!,s=trialHome(state)!;
  fault(s,1);
  const main=()=>fieldSites(h,tracePlan(s,0,'cold')).find(t=>t.id==='main')!;
  main().actions[0].run();
  expect(main().spray).toBe(false);
  main().actions[0].run();
  expect(main().closed).toBe(true);
  main().actions[0].run();
  expect(main().closed).toBe(false);
  expect(validateSnapshot(state).valid).toBe(true);
});
