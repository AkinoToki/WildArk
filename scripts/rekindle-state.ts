// Prepare ordinary formal saves using only player-facing farm actions. No station edits.
import {mkdirSync,writeFileSync} from 'node:fs';
import {advanceRecovery,createRecoveryWorld} from '../src/recovery/sim/engine';
import {createIrrigatedTrial,RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {harvestTicks,newHomestead,place,tend} from '../src/recovery/sim/homestead';
import {applyEcologyAction} from '../src/recovery/sim/ecology';
import {setWindowPlan} from '../src/recovery/sim/oldTown';

mkdirSync('.review',{recursive:true});
for(const route of ['garden','store'] as const){
  const state=route==='garden'?createRecoveryWorld():createIrrigatedTrial();
  const h=newHomestead();
  state.homestead=h;
  setWindowPlan(h,route,false);
  if(route==='garden'){
    const at={x:64,y:0,z:28,turn:0};
    if(place(h,'plot',at,{...at,x:61})) throw Error('plot');
    for(let i=0;i<2;i++){
      tend(h,h.pieces[0],at);
      advanceRecovery(state,harvestTicks);
      tend(h,h.pieces[0],at);
    }
  }else{
    for(const crop of [['plant','water','water','compost'],['plant','water']] as const) {
      for(const action of crop) if(!applyEcologyAction(state,action).ok) throw Error(action);
      advanceRecovery(state,120);
      if(!applyEcologyAction(state,'harvest').ok) throw Error('harvest');
    }
  }
  if(!validateSnapshot(state).valid) throw Error('invalid fixture');
  writeFileSync('.review/'+route+'35.json',new RecoveryStore(null).exportJson(state));
}
