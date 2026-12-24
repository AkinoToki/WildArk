import {expect,it} from 'vitest';
import {advanceRecovery,createRecoveryWorld,verifyConservation} from '../src/recovery/sim/engine';
import {createIrrigatedTrial,RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {harvestTicks,newHomestead,place,tend,useStation} from '../src/recovery/sim/homestead';
import {applyEcologyAction} from '../src/recovery/sim/ecology';
import {packWindowGrain,setWindowPlan,windowGoal,windowPost} from '../src/recovery/sim/oldTown';
import type {RecoverySnapshot} from '../src/recovery/sim/types';

const point=(x:number)=>({x,y:0,z:28,turn:0});
const store=new RecoveryStore(null);
function reload(state:RecoverySnapshot){
  expect(verifyConservation(state).ok).toBe(true);
  expect(validateSnapshot(state)).toEqual({valid:true});
  return store.importJson(store.exportJson(state)).snapshot!;
}
function deliver(state:RecoverySnapshot) {
  const s=reload(state),h=s.homestead!;
  expect(windowGoal(s,point(62)).point).toBe(windowPost);
  const initial=h.cargo.grain;
  useStation(h,1,point(62));expect(h.stops[1].visits).toBe(0);
  useStation(h,1,windowPost);
  expect(h.cargo.grain).toBe(initial);
  useStation(h,1,windowPost);
  const after=reload(s),restored=after.homestead!;
  expect(windowGoal(after,point(62)).done).toBe(true);
  expect(restored.windowRoute).toBeUndefined();
  expect(restored.cargo.grain).toBe(initial-4);
  expect(setWindowPlan(restored,'garden',false)).toBe(false);
  expect(packWindowGrain(after,false)).toBe(0);
  useStation(restored,1,windowPost);
  expect(restored.cargo).toEqual(h.cargo);
  advanceRecovery(after,300);
  const before=restored.cargo.metal;
  useStation(restored,1,windowPost);
  expect(restored.cargo.metal-before).toBe(6);
  expect(reload(after).homestead!.stops[1].bonus).toBe(1);
}
it.each([false,true])('fresh field with pollination %s, late acceptance and real water',pollinated=>{
  const s=createRecoveryWorld(),h=s.homestead=newHomestead(),feet=point(61);
  expect(place(h,'plot',point(64),feet)).toBe('');
  if(pollinated)expect(place(h,'flowers',point(66),feet)).toBe('');
  for(let n=0;n<(pollinated?1:2);n++){
    tend(h,h.pieces[0],point(64));advanceRecovery(s,harvestTicks);
    expect(windowGoal(s,feet).tip).toContain('收割');
    tend(h,h.pieces[0],point(64));
  }
  if(!pollinated)expect(setWindowPlan(h,'garden',false)).toBe(true);
  expect(h.cargo.grain).toBe(4);
  deliver(s);
});
it('can change plan, move real grain out of an irrigated kitchen and resume before delivery',()=>{
  const s=createIrrigatedTrial(),h=s.homestead=newHomestead();
  setWindowPlan(h,'garden',false);setWindowPlan(h,'store',false);
  for(const k of ['plant','water','water','compost'] as const)expect(applyEcologyAction(s,k).ok).toBe(true);
  advanceRecovery(s,120);expect(applyEcologyAction(s,'harvest').ok).toBe(true);
  for(const k of ['plant','water'] as const)expect(applyEcologyAction(s,k).ok).toBe(true);
  advanceRecovery(s,120);expect(applyEcologyAction(s,'harvest').ok).toBe(true);
  const r=reload(s);
  expect(r.homestead?.windowRoute).toBe('store');
  expect(packWindowGrain(r,true)).toBe(0);
  expect(packWindowGrain(r,false)).toBe(4);
  expect(packWindowGrain(r,false)).toBe(0);
  expect(r.ecology!.stock.grain).toBe(1);
  expect(r.homestead?.ledger.transfers.grain).toBe(4);
  deliver(r);
});
it('cannot settle by accepting, a temporary world, forged station, missing grain or invalid route',()=>{
  const s=createRecoveryWorld(),h=s.homestead=newHomestead();
  expect(setWindowPlan(h,'garden',true)).toBe(false);
  expect(h.windowRoute).toBeUndefined();
  setWindowPlan(h,'store',false);
  expect(windowGoal(s,point(60)).tip).toContain('首泵');
  useStation(h,1,windowPost);useStation(h,1,windowPost);
  expect(windowGoal(reload(s),point(60)).done).toBe(false);
  Object.assign(h,{windowRoute:'bad'});
  expect(validateSnapshot(s).valid).toBe(false);
  delete h.windowRoute;
  h.stops[1].restored=true;
  expect(validateSnapshot(s).valid).toBe(false);
});
