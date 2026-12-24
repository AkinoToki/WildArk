import {expect,it} from 'vitest';
import {advanceRecovery,collectFactoryToBag,verifyConservation} from '../src/recovery/sim/engine';
import {deployStarterLine} from '../src/recovery/sim/factory';
import {newHomestead,place,stations,tend,harvestTicks,useStation,transferLocker} from '../src/recovery/sim/homestead';
import {createIrrigatedTrial,RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {breakfast,credit,remaining,sleepThrough} from '../src/recovery/sim/neighborhood';
import {collectReceipt,dispatchWork,redeemLunch,stationSupply} from '../src/recovery/sim/guestWork';
import {firstHome} from '../src/recovery/sim/firstHome';
import {buildStudio,dismantle} from '../src/recovery/sim/studio';
import type {RecoverySnapshot} from '../src/recovery/sim/types';
import previous from './fixtures/r35-store.json?raw';
import {packWindowGrain} from '../src/recovery/sim/oldTown';
import legacy from './fixtures/r33-lit.json?raw';

const store=new RecoveryStore(null);
const feet={x:14,y:0,z:32},at={...feet,turn:0,z:28};
function reload(s:RecoverySnapshot){
  expect(verifyConservation(s).errors).toEqual([]);
  expect(validateSnapshot(s)).toEqual({valid:true});
  return store.importJson(store.exportJson(s)).snapshot!;
}
function yard(){
  const s=createIrrigatedTrial(),h=newHomestead();
  s.homestead=h;
  const plot={x:63,y:0,z:28,turn:0};
  expect(place(h,'plot',plot,{...plot,x:61})).toBe('');
  for(let n=0;n<4;n++){
    tend(h,h.pieces[0],plot);advanceRecovery(s,harvestTicks,{raining:true});tend(h,h.pieces[0],plot);
  }
  useStation(h,1,stations[1]);useStation(h,1,stations[1]);
  const d=firstHome(false);
  expect(buildStudio(h,d.design,at,feet,d.items)).toBe('');
  return reload(s);
}
it('keeps legacy saves optional and cannot spend credit before earning it',()=>{
  const s=reload(store.importJson(legacy).snapshot!);
  expect(s.homestead!.neighbors).toBeUndefined();
  expect(redeemLunch(s,false)).toBe(false);
  expect(collectReceipt(s,false)).toBe(false);
});
it('breakfast spends only once, buffs tick down only in simulated time and survive saving',()=>{
  const s=yard(),h=s.homestead!;
  const before=h.cargo.grain;expect(breakfast(h)).toBe(true);
  expect(breakfast(h)).toBe(false);
  expect(h.cargo.grain).toBe(before-1);
  sleepThrough(h,72);
  const t=reload(s),n=t.homestead!.neighbors!;
  expect(n.rested).toBe(1200);expect(n.fed).toBe(600);
  advanceRecovery(t,600);
  expect(n.fed).toBe(0);expect(n.rested).toBe(600);
  advanceRecovery(t,600);
  expect(reload(t).homestead!.neighbors!.rested).toBe(0);
});
it('issues one receipt after 150 ticks and spends real grain from both inventories',()=>{
  const s=yard(),h=s.homestead!,room=h.studios![0];
  const initial=h.cargo.grain;
  for(let i=1;i<initial;i++)transferLocker(h,'grain',false,1);
  expect(dispatchWork(s,room,0,'supper',true)).toBe(false);
  expect(dispatchWork(s,room,1,'supper',false)).toBe(false);
  expect(dispatchWork(s,room,0,'supper',false)).toBe(true);
  expect(h.locker?.grain).toBe(initial-2);expect(h.cargo.grain).toBe(0);
  expect(dispatchWork(s,room,0,'supper',false)).toBe(false);
  advanceRecovery(s,149);
  expect(collectReceipt(s,false)).toBe(false);
  const b=reload(s),n=b.homestead!.neighbors!;
  expect(remaining(n,b.header.tick)).toBe(1);
  advanceRecovery(b,1);
  expect(collectReceipt(b,true)).toBe(false);
  expect(collectReceipt(b,false)).toBe(true);
  expect(collectReceipt(b,false)).toBe(false);
  expect(credit(n)).toBe(2);
  expect(redeemLunch(b,false)).toBe(true);
  expect(redeemLunch(b,false)).toBe(false);
  expect(credit(reload(b).homestead!.neighbors!)).toBe(0);
  n.redeemed++;expect(validateSnapshot(b).valid).toBe(false);
});
it('requires both finished industrial products, preserves station and factory ledgers after removal',()=>{
  const s=yard(),h=s.homestead!,home=h.studios![0];
  const start=structuredClone(s);
  expect(dispatchWork(s,home,0,'repair',false)).toBe(false);
  expect(s).toEqual(start);
  deployStarterLine(s.factory!,true);
  advanceRecovery(s,480);
  collectFactoryToBag(s);
  const supply=stationSupply(s),cargo=structuredClone(h.cargo);
  expect(dispatchWork(s,home,0,'repair',false)).toBe(true);
  expect(stationSupply(s)).toEqual({fe:supply.fe-1,brick:supply.brick-1});
  expect(h.cargo).toEqual(cargo);
  expect(reload(s).homestead!.ledger.transfers.roadBrick).toBe(1);
  dismantle(h,home.id,feet);
  advanceRecovery(s,200);
  expect(collectReceipt(s,false)).toBe(true);
  const copy=reload(s);
  expect(credit(copy.homestead!.neighbors!)).toBe(3);
  copy.homestead!.cargo.brick++;
  expect(verifyConservation(copy).ok).toBe(false);
  expect(validateSnapshot(copy).valid).toBe(false);
});
it('finishes the R35 route from a prior export and resumes ordinary R36 play',()=>{
  const s=reload(store.importJson(previous).snapshot!),h=s.homestead!;
  expect(h.stops[1].restored).toBe(false);
  expect(packWindowGrain(s,false)).toBe(4);
  useStation(h,1,stations[1]);useStation(h,1,stations[1]);
  expect(reload(s).homestead!.stops[1].restored).toBe(true);
  expect(s.ecology!.stock.grain).toBe(1);
  expect(h.neighbors).toBeUndefined();
});
it('rejects stale, damaged or fabricated workspaces without consuming any grain',()=>{
  const s=yard(),h=s.homestead!,home=h.studios![0];
  const before=structuredClone(s);
  expect(dispatchWork(s,{...home,id:99},0,'supper',false)).toBe(false);
  expect(s).toEqual(before);
  const saved=structuredClone(home);
  home.items=home.items.filter(f=>f.kind!=='table');
  expect(dispatchWork(s,saved,0,'supper',false)).toBe(false);
  expect(h.cargo).toEqual(before.homestead!.cargo);
});
it('rejects a future dispatch and an altered debit',()=>{
  const s=yard(),h=s.homestead!;
  expect(dispatchWork(s,h.studios![0],0,'supper',false)).toBe(true);
  const n=h.neighbors!;
  n.ticket!.start++;
  expect(validateSnapshot(s).valid).toBe(false);
  n.ticket!.start--;
  expect(reload(s).homestead!.neighbors!.ticket).toEqual(n.ticket);
  h.cargo.grain++;
  expect(verifyConservation(s).ok).toBe(false);
});
