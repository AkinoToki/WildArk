import {it,expect} from 'vitest';
import {advanceRecovery} from '../src/recovery/sim/engine';
import {yard} from './yard44';
import {RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {firstHome} from '../src/recovery/sim/firstHome';
import {buildStudio,dismantle} from '../src/recovery/sim/studio';
import {invite,rest,type Supper} from '../src/story/Clockout';
import {changeRoster as order} from '../src/story/RosterActions';
import {Handover,seam} from '../src/escort/Handover';
import {departure} from '../src/escort/route';
import {newRoster} from '../src/recovery/sim/roster';

const feet={x:14,y:0,z:32};
it.each(['bread','table','home'] as Supper[])('requires another paid-in-time trip before the fifth mark for %s',meal=>{
 const s=yard(),h=s.homestead!,store=new RecoveryStore(null);
 expect(invite(s,false,'home',1)).toBe(false);
 if(meal==='home'){
   const d=firstHome(false);
   expect(buildStudio(h,d.design,{...feet,z:28,turn:0},feet,d.items)).toBe('');
 }
 const home=meal==='home'?h.studios![0].id:null;
 const before=structuredClone(h.cargo);
 expect(invite(s,true,meal,home)).toBe(false);
 expect(invite(s,false,meal,home)).toBe(true);
 expect(invite(s,false,meal,home)).toBe(false);
 expect(rest(s,false,'far')).toBe(false);
 expect(order(s,false,{type:'book'})).toBe(true);
 advanceRecovery(s,80);
 expect(order(s,false,{type:'finish',lamps:2})).toBe(false);
 for(const door of ['quiet','waited'] as const){
   const t=store.importJson(store.exportJson(s)).snapshot!;
   expect(order(t,false,{type:'finish',lamps:3,door,route:'bypass'})).toBe(true);
   expect(order(t,false,{type:'next'})).toBe(false);
   for(const choice of ['seat','far'] as const){
     const u=store.importJson(store.exportJson(t)).snapshot!;
     expect(rest(u,false,choice)).toBe(true);
     expect(rest(u,false,choice)).toBe(false);
     expect(u.homestead!.cargo).toEqual(before);
     expect(u.homestead!.neighbors!.shifts).toBe(2);
     expect(u.clockout?.supper).toBe(meal);
     expect(validateSnapshot(u).valid).toBe(true);
     u.clockout!.before=2;
     expect(validateSnapshot(u).valid).toBe(false);
   }
 }
 if(home){
   dismantle(h,home,feet);
   order(s,false,{type:'finish',lamps:1,door:'quiet',route:'bypass'});
   expect(s.clockout?.fallback).toBe(true);
   expect(validateSnapshot(s).valid).toBe(true);
 }
});
it('holds the cart before the last white line and waits for the actual rear escort',()=>{
 const h=new Handover('solo',{crew:newRoster().crew,route:'steps',meal:false,last:true}),s=departure(false);
 const end={...seam,x:122};
 s.progress=.9;s.elapsed=58;
 h.advance(s,.05,end,end);
 expect(h.relieved&&h.atDoor).toBe(true);expect(s.progress).toBe(.9);
 h.door='quiet';s.progress=1;
 expect(h.result(s,1,end,end)).toBeUndefined();
 h.rivet.x=121.5;expect(h.result(s,1,end,end)).toBe('success');
 expect(h.result(s,0,end,end)).toBe('down');
});
