import {expect,it} from 'vitest';
import {yard} from './yard44';
import {advanceRecovery,verifyConservation} from '../src/recovery/sim/engine';
import {RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {invite,rest} from '../src/story/Clockout';
import {changeRoster as order} from '../src/story/RosterActions';
import {civicAction,demand,projects,streetPort} from '../src/recovery/sim/district';
import {districtSources,sendDistrict} from '../src/recovery/sim/districtDispatch';
import {credit} from '../src/recovery/sim/neighborhood';
import {distributionPorts,moveStock,saveRoute} from '../src/recovery/sim/distribution';
import {bowls,bench,counter,kitchenOrder,stall} from '../src/recovery/sim/market';

function street(){
 const s=yard(undefined,7);
 invite(s,false,'table');order(s,false,{type:'book'});advanceRecovery(s,80);
 order(s,false,{type:'finish',door:'quiet',route:'bypass',lamps:2});
 rest(s,false,'seat');
 civicAction(s,false,'start');
 expect(kitchenOrder(s,false,'one')).toBe(false);
 for(const {item} of projects){
   const depot=distributionPorts(s).find(p=>p.id==='depot')!;
   expect(moveStock(s,depot.at,'depot',item,item==='grain'?8:2,true).ok).toBe(true);
   civicAction(s,false,'approve');
   expect(sendDistrict(s,false,'depot')).toBe(true);
   advanceRecovery(s,600);
 }
 expect(s.district!.built).toBe(3);
 return s;
}
function reload(s:ReturnType<typeof street>){
 const st=new RecoveryStore(null);
 expect(verifyConservation(s).errors).toEqual([]);
 const t=st.importJson(st.exportJson(s)).snapshot!;
 expect(t.homestead?.neighbors).toEqual(s.homestead!.neighbors);
 return t;
}
it('reuses explicit one-shot grain runs, freezes the paid pot, resumes it once and signs the next escort with warm food',()=>{
 let s=reload(street());
 expect(counter(s)).toBeUndefined();
 expect(kitchenOrder(s,true,'one')).toBe(false);
 expect(kitchenOrder(s,false,'one')).toBe(true);
 expect(kitchenOrder(s,false,'three')).toBe(false);
 expect(districtSources(s).find(p=>p.plan.from==='depot')?.reuse).toBe(3);
 expect(sendDistrict(s,false,'depot')).toBe(true);
 advanceRecovery(s,1);s=reload(s);
 expect(demand(s).incoming).toBe(2);
 expect(counter(s)?.work).toBe(0);
 expect(sendDistrict(s,false,'depot')).toBe(false);
 const flight=s.homestead!.distribution!.routes[2].flight!;
 advanceRecovery(s,flight.duration+4);
 expect(counter(s)?.work).toBeGreaterThan(0);
 civicAction(s,false,'pause');const frozen=structuredClone(counter(s));
 advanceRecovery(s,400);s=reload(s);expect(counter(s)).toEqual(frozen);
 civicAction(s,false,'start');advanceRecovery(s,400);
 expect(bowls(counter(s))).toBe(1);
 expect(kitchenOrder(s,false,'eat',{...stall,y:4})).toBe(false);
 expect(kitchenOrder(s,false,'eat',{...stall,x:20})).toBe(false);
 expect(kitchenOrder(s,false,'eat',bench)).toBe(true);
 expect(kitchenOrder(s,false,'eat',bench)).toBe(false);
 expect(order(s,false,{type:'next'})).toBe(true);
 expect(order(s,false,{type:'book'})).toBe(true);
 expect(kitchenOrder(s,false,'one')).toBe(false);
 expect(reload(s).roster?.meal).toBe(true);
});
it('never cooks without authorization, caps held bowls, and grants the third serving credit only once',()=>{
 let s=street();
 const n=s.homestead!.neighbors!,before=credit(n);
 const depot=distributionPorts(s).find(p=>p.id==='depot')!;
 expect(moveStock(s,depot.at,'depot','grain',6,false).ok).toBe(true);
 const dst=distributionPorts(s).find(p=>p.id===streetPort)!;
 moveStock(s,dst.at,streetPort,'grain',6,true);
 advanceRecovery(s,600);
 expect(demand(s).stock).toBe(6);
 kitchenOrder(s,false,'three');
 advanceRecovery(s,40);expect(demand(s).stock).toBe(6);
 advanceRecovery(s,560);
 expect(bowls(counter(s))).toBe(2);
 expect(demand(s).stock).toBe(2);
 expect(kitchenOrder(s,false,'share')).toBe(true);
 expect(credit(n)).toBe(before+1);
 s=reload(s);
 advanceRecovery(s,300);
 expect(counter(s)?.cooked).toBe(3);
 expect(credit(s.homestead!.neighbors!)).toBe(before+1);
 expect(kitchenOrder(s,false,'eat',stall)).toBe(true);
 expect(kitchenOrder(s,false,'eat',stall)).toBe(false);
 expect(kitchenOrder(s,false,'share')).toBe(true);
 expect(kitchenOrder(s,false,'share')).toBe(false);
 reload(s);
 for(const patch of [{cooked:4},{eaten:2},{work:-1},{since:s.district!.elapsed},{queued:4}]){
   const bad=structuredClone(s);Object.assign(counter(bad)!,patch);
   expect(validateSnapshot(bad).valid).toBe(false);
 }
});
it('honors outgoing reserves, cancellation and player-customized supply routes',()=>{
 const s=street(),net=s.homestead!.distribution!;
 net.routes[2].reserve=2;
 expect(sendDistrict(s,false,'depot')).toBe(false);
 net.routes[2].reserve=0;
 sendDistrict(s,false,'depot');advanceRecovery(s,300);
 const dst=distributionPorts(s).find(p=>p.id===streetPort)!;
 expect(dst.stock.grain).toBe(2);
 expect(saveRoute(s,{from:streetPort,to:'depot',item:'grain',reserve:2,target:1,batch:1,via:[],repeat:true}).ok).toBe(true);
 kitchenOrder(s,false,'three');advanceRecovery(s,300);
 expect(demand(s).stock).toBe(2);
 expect(kitchenOrder(s,false,'cancel')).toBe(true);
 expect(counter(s)?.cooked).toBe(0);reload(s);
});
