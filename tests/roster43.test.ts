import {expect,it} from 'vitest';
import {advanceRecovery,collectFactoryToBag,verifyConservation} from '../src/recovery/sim/engine';
import {deployStarterLine} from '../src/recovery/sim/factory';
import {newHomestead,place,stations,tend,harvestTicks,useStation} from '../src/recovery/sim/homestead';
import {createIrrigatedTrial,RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {credit} from '../src/recovery/sim/neighborhood';
import {collectReceipt,dispatchWork,redeemLunch,stationSupply} from '../src/recovery/sim/guestWork';
import {firstHome} from '../src/recovery/sim/firstHome';
import {buildStudio} from '../src/recovery/sim/studio';
import type {RecoverySnapshot} from '../src/recovery/sim/types';
import {changeRoster as order} from '../src/story/RosterActions';
import {newRoster,readyIn,freightLeft,exchangeCrew,validCrew,type Route} from '../src/recovery/sim/roster';

function reload(s:RecoverySnapshot){
  const store=new RecoveryStore(null);
  expect(verifyConservation(s).errors).toEqual([]);
  expect(validateSnapshot(s)).toEqual({valid:true});
  return store.importJson(store.exportJson(s)).snapshot!;
}
function yard(){
  const s=createIrrigatedTrial(),h=s.homestead=newHomestead();
  const plot={x:63,y:0,z:28,turn:0};
  expect(place(h,'plot',plot,{...plot,x:61})).toBe('');
  for(let n=0;n<4;n++){
    tend(h,h.pieces[0],plot);advanceRecovery(s,harvestTicks,{raining:true});tend(h,h.pieces[0],plot);
  }
  useStation(h,1,stations[1]);useStation(h,1,stations[1]);
  s.lastRun={stage:'arrived',lamps:2,guard:true,detail:'box'};
  s.secondRun={stage:'closed',ending:'ask',lamps:1,partner:'solo',link:null,flank:false};
  return reload(s);
}
function stock(){
  const s=yard();
  deployStarterLine(s.factory!,true);advanceRecovery(s,480);collectFactoryToBag(s);
  return reload(s);
}
const plan=(route:Route)=>({type:'plan',crew:newRoster().crew,route} as const);
it('keeps R42 optional and refuses stale, temporary or double-booked plans',()=>{
 const s=yard(),c=newRoster().crew;
 expect(s.roster).toBeUndefined();
 expect(order(s,true,plan('steps'))).toBe(false);
 expect(order(s,false,{...plan('steps'),crew:{...c,east:'rivet'}})).toBe(false);
 expect(exchangeCrew(c,'kitchen','rivet')).toBeUndefined();
 expect(validCrew(exchangeCrew(c,'inspect','patrol')!)).toBe(true);
 expect(order(s,false,plan('steps'))).toBe(true);
 const copy=structuredClone(s);
 expect(order(s,false,{type:'book'})).toBe(false);
 expect(s).toEqual(copy);
 expect(validateSnapshot({...s,secondRun:undefined}).valid).toBe(false);
});
it('builds steps once from actual output, including a cancel and retry',()=>{
 const s=stock(),before=stationSupply(s),cargo={...s.homestead!.cargo};
 order(s,false,plan('steps'));
 expect(order(s,false,{type:'book'})).toBe(true);
 expect(order(s,false,{type:'book'})).toBe(false);
 order(s,false,{type:'cancel'});order(s,false,{type:'book'});
 expect(stationSupply(s)).toEqual({fe:before.fe-1,brick:before.brick-1});
 expect(s.homestead!.cargo).toEqual(cargo);
 const copy=reload(s);copy.roster!.kits++;
 expect(verifyConservation(copy).ok).toBe(false);
});
it('keeps paid boxes in flight during detours, pauses and reloads, breaks one shield once',()=>{
 let s=stock();
 const before=stationSupply(s);
 order(s,false,plan('crate'));
 expect(order(s,false,{type:'ship'})).toBe(true);
 expect(order(s,false,{type:'ship'})).toBe(false);
 order(s,false,plan('bypass'));
 advanceRecovery(s,119);advanceRecovery(s,10,{paused:true});s=reload(s);
 expect(freightLeft(s.roster!,s.header.tick)).toBe(1);
 order(s,false,plan('crate'));
 expect(order(s,false,{type:'book'})).toBe(false);
 advanceRecovery(s,1);
 expect(order(s,false,{type:'book'})).toBe(true);
 advanceRecovery(s,80);
 expect(order(s,false,{type:'break'})).toBe(true);
 expect(order(s,false,{type:'break'})).toBe(false);
 expect(stationSupply(reload(s))).toEqual({fe:before.fe-1,brick:before.brick-1});
 expect(s.roster!.route).toBe('bypass');
});
it('protects residential orders, lets a substitute cover, and carries a paid hot meal into departure',()=>{
 const s=yard(),h=s.homestead!,d=firstHome(false);
 expect(buildStudio(h,d.design,{x:14,y:0,z:28,turn:0},{x:14,y:0,z:32},d.items)).toBe('');
 const home=h.studios![0];
 expect(dispatchWork(s,home,0,'supper',false)).toBe(true);
 expect(order(s,false,{type:'book'})).toBe(false);
 order(s,false,{...plan('bypass'),crew:{...newRoster().crew,kitchen:'helper'}});
 expect(order(s,false,{type:'book'})).toBe(true);
 advanceRecovery(s,150);expect(collectReceipt(s,false)).toBe(true);
 expect(redeemLunch(s,false)).toBe(true);
 order(s,false,{type:'cancel'});order(s,false,plan('bypass'));order(s,false,{type:'book'});
 expect(dispatchWork(s,home,0,'supper',false)).toBe(false);
 expect(reload(s).roster!.meal).toBe(true);
});
it.each(['strike','gentle'] as const)('locks each award and %s response across reload, rest and the next shift',reply=>{
 const s=yard(),before=stationSupply(s);
 expect(order(s,false,{type:'book'})).toBe(true);
 advanceRecovery(s,79);
 const done={type:'finish',lamps:2} as const;
 expect(order(s,false,done)).toBe(false);
 advanceRecovery(s,1);
 expect(order(s,false,done)).toBe(true);
 const copy=reload(s);
 expect(order(copy,false,done)).toBe(false);
 expect(order(copy,false,{type:'answer',reply})).toBe(true);
 expect(order(copy,false,{type:'answer',reply})).toBe(false);
 expect(order(copy,false,{type:'next'})).toBe(true);
 expect(order(copy,false,{type:'book'})).toBe(false);
 advanceRecovery(copy,100);order(copy,false,{type:'book'});
 expect(readyIn(copy.roster!,copy.header.tick)).toBe(80);
 advanceRecovery(copy,80);order(copy,false,done);
 expect(credit(reload(copy).homestead!.neighbors!)).toBe(2);
 expect(copy.roster!.reply).toBe(reply);
 expect(stationSupply(copy)).toEqual(before);
 copy.homestead!.neighbors!.shifts=100;
 expect(validateSnapshot(copy).valid).toBe(false);
});
