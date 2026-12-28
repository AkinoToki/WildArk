// Run after scripts/roster-save.ts. Branch both worlds from a real export.
// Compare 100 ms steps with larger batches across reopening and interruptions.
import {readFileSync} from 'node:fs';
import {deepStrictEqual,ok} from 'node:assert/strict';
import {RecoveryStore} from '../src/recovery/storage/store';
import {advanceRecovery,verifyConservation} from '../src/recovery/sim/engine';
import {civicAction} from '../src/recovery/sim/district';
import {sendDistrict} from '../src/recovery/sim/districtDispatch';
import {bench,counter,kitchenOrder,neighborsFed} from '../src/recovery/sim/market';
import {credit} from '../src/recovery/sim/neighborhood';
import type {RecoverySnapshot} from '../src/recovery/sim/types';

const store=new RecoveryStore(null);
const source=readFileSync('.review/Market-v1.json','utf8');
const restore=(text:string)=>{
  const s=store.importJson(text).snapshot;
  if(!s||!verifyConservation(s).ok)throw Error('broken ledger');
  return s;
};
const a=restore(source);
let b=restore(source);
const initial=credit(a.homestead!.neighbors!);
function both(action:(s:RecoverySnapshot)=>boolean){
  ok(action(a));ok(action(b));
}
let reloads=0;
function simulate(steps:number){
  advanceRecovery(a,steps);
  for(let i=0;i<steps;i++){
    advanceRecovery(b,1);
    if(i%29===0||i===steps-1){
      b=restore(store.exportJson(b));
      reloads++;
    }
  }
  deepStrictEqual(a.district,b.district);
  deepStrictEqual(a.homestead!.neighbors,b.homestead!.neighbors);
  deepStrictEqual(a.homestead!.distribution,b.homestead!.distribution);
  ok(verifyConservation(a).ok);
}
both(s=>civicAction(s,false,'start'));
both(s=>kitchenOrder(s,false,'three'));
for(let i=0;i<3;i++){
  both(s=>sendDistrict(s,false,'depot'));
  simulate(131);
  both(s=>civicAction(s,false,'pause'));
  simulate(41+i);
  both(s=>civicAction(s,false,'start'));
  simulate(469);
  both(s=>kitchenOrder(s,false,i===1?'eat':'share',bench));
}
simulate(600);
const final=counter(b)!;
deepStrictEqual([final.cooked,final.eaten,final.shared,neighborsFed(final)],[3,1,2,5]);
deepStrictEqual(credit(b.homestead!.neighbors!),initial+1);
deepStrictEqual(b.homestead!.distribution!.stores,{});
console.log('PASS',reloads,'reloads, identical district, meals and logistics',final);
