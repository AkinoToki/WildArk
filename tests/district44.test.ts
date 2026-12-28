import {expect,it} from 'vitest';
import {yard} from './yard44';
import {advanceRecovery,verifyConservation} from '../src/recovery/sim/engine';
import {deployStarterLine} from '../src/recovery/sim/factory';
import {createIrrigatedTrial,RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {invite,rest} from '../src/story/Clockout';
import {changeRoster as order} from '../src/story/RosterActions';
import {civicAction,demand,projects,team,streetPort} from '../src/recovery/sim/district';
import {districtSources,sendDistrict} from '../src/recovery/sim/districtDispatch';
import {validCrew} from '../src/recovery/sim/roster';
import {distributionPorts,moveStock,saveRoute} from '../src/recovery/sim/distribution';

function city(){
 const s=yard(createIrrigatedTrial(),4);
 expect(civicAction(s,false,'start')).toBe(false);
 invite(s,false,'table');order(s,false,{type:'book'});advanceRecovery(s,80);
 order(s,false,{type:'finish',door:'quiet',route:'bypass',lamps:2});
 rest(s,false,'seat');
 expect(civicAction(s,true,'start')).toBe(false);
 expect(civicAction(s,false,'start')).toBe(true);
 return s;
}
type City=ReturnType<typeof city>;
function put(s:City,id:string,item:'metal'|'wood'|'grain',qty=2){
 const port=distributionPorts(s).find(p=>p.id===id)!;
 expect(moveStock(s,port.at,id,item,qty,true).ok,item).toBe(true);
}
function reload(s:City){
 expect(verifyConservation(s).errors).toEqual([]);
 expect(validateSnapshot(s).valid).toBe(true);
 const store=new RecoveryStore(null);
 const t=store.importJson(store.exportJson(s)).snapshot!;
 expect(t.district).toEqual(s.district);
 return t;
}
it('delivers all three bills in flight, commits once on arrival, and replays deterministically',()=>{
 let s=city();
 for(const [i,p] of projects.entries()){
   put(s,'depot',p.item);
   expect(civicAction(s,false,'approve')).toBe(true);
   expect(sendDistrict(s,true,'depot')).toBe(false);
   expect(sendDistrict(s,false,'depot')).toBe(true);
   expect(sendDistrict(s,false,'depot')).toBe(false);
   advanceRecovery(s,1);
   expect(demand(s).incoming).toBe(2);
   expect(s.district?.work).toBe(0);
   const copy=reload(s);
   advanceRecovery(copy,600);
   s=reload(s);
   advanceRecovery(s,160);
   expect(s.district?.work).toBeGreaterThan(0);
   expect(civicAction(s,false,'cancel')).toBe(false);
   s=reload(s);
   advanceRecovery(s,440);
   expect(s.district).toEqual(copy.district);
   expect(s.district?.built).toBe(i+1);
   expect(s.homestead!.distribution!.stores).toEqual({});
   expect(s.homestead!.neighbors!.shifts).toBe(2);
   s=reload(s);
 }
 expect(civicAction(s,false,'approve')).toBe(false);
 s.district!.built=2;expect(validateSnapshot(s).valid).toBe(false);
});
it('does not take reserves or unapproved stock, pauses on request, rejects phantom progress',()=>{
 const s=city();
 put(s,streetPort,'wood');
 expect(saveRoute(s,{from:streetPort,to:'depot',item:'wood',batch:1,target:1,reserve:2,via:[],repeat:true}).ok).toBe(true);
 civicAction(s,false,'approve');advanceRecovery(s,60);
 expect(s.district?.work).toBe(0);
 expect(civicAction(s,false,'cancel')).toBe(true);
 put(s,streetPort,'wood');
 put(s,'depot','wood',1);
 advanceRecovery(s,40);
 expect(demand(s).stock).toBe(4);
 civicAction(s,false,'approve');advanceRecovery(s,1);
 expect(demand(s).stock).toBe(2);
 civicAction(s,false,'pause');
 advanceRecovery(s,600);expect(s.district?.work).toBe(1);
 reload(s);
 s.district!.elapsed=0;expect(validateSnapshot(s).valid).toBe(false);
});
it('rotates real staff and yields to both residential work and manual crossings',()=>{
 const s=city(),first=team(s)!;
 expect(validCrew(first)).toBe(true);
 advanceRecovery(s,200);expect(team(s)).toBeUndefined();
 advanceRecovery(s,100);expect(team(s)).not.toEqual(first);
 for(const kind of ['supper','repair'] as const){
   s.homestead!.neighbors!.ticket={kind,start:s.header.tick};
   expect(Object.values(team(s)!)).not.toContain(kind==='supper'?'baker':'rivet');
 }
 delete s.homestead!.neighbors!.ticket;
 order(s,false,{type:'next'});order(s,false,{type:'book'});
 expect(team(s)).toBeUndefined();
 advanceRecovery(s,100);expect(s.district?.elapsed).toBe(300);
 order(s,false,{type:'cancel'});
 expect(validCrew(team(s)!)).toBe(true);reload(s);
});
it('ships real output by whole ingot and balances factory and district on reload',()=>{
 const s=city();put(s,streetPort,'wood');
 civicAction(s,false,'approve');
 deployStarterLine(s.factory!,true);
 advanceRecovery(s,480);
 const src=districtSources(s).find(c=>c.plan.from.startsWith('out:')&&c.amount===2)!;
 expect(src).toBeDefined();
 expect(sendDistrict(s,false,src.plan.from)).toBe(true);
 civicAction(s,false,'approve');advanceRecovery(s,1);
 expect(demand(s).incoming).toBe(2);
 reload(s);advanceRecovery(s,600);
 expect(s.district?.built).toBe(2);reload(s);
});
