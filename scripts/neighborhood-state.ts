// Formal R36 smoke saves made by the same farm, production and construction operations as gameplay.
import {mkdirSync,writeFileSync} from 'node:fs';
import {advanceRecovery,collectFactoryToBag,verifyConservation} from '../src/recovery/sim/engine';
import {deployStarterLine} from '../src/recovery/sim/factory';
import {newHomestead,place,stations,tend,harvestTicks,useStation} from '../src/recovery/sim/homestead';
import {createIrrigatedTrial,RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {firstHome} from '../src/recovery/sim/firstHome';
import {collectReceipt,dispatchWork} from '../src/recovery/sim/guestWork';
import {buildStudio,dismantle} from '../src/recovery/sim/studio';

const s=createIrrigatedTrial(),h=newHomestead();
s.homestead=h;
const store=new RecoveryStore(null);
mkdirSync('.review',{recursive:true});
function save(label:string){
  if(!verifyConservation(s).ok||!validateSnapshot(s).valid)throw Error('invalid save');
  writeFileSync('.review/'+label+'36.json',store.exportJson(s));
}
const plot={x:14,y:0,z:28,turn:0};
if(place(h,'plot',plot,{...plot,x:11}))throw Error('plot');
for(let i=0;i<4;i++){
  tend(h,h.pieces[0],plot);advanceRecovery(s,harvestTicks,{raining:true});tend(h,h.pieces[0],plot);
}
useStation(h,1,stations[1]);useStation(h,1,stations[1]);
deployStarterLine(s.factory!,true);
advanceRecovery(s,480);
console.log(collectFactoryToBag(s),h.cargo);
save('street');
const draft=firstHome(false);
const error=buildStudio(h,draft.design,{x:66.5,y:0,z:32.25,turn:3},{x:60,y:0,z:32},draft.items);
if(error)throw Error(error);
save('home');

// Return the starter lot to its original state so the walk from the east
// checkpoint is identical before and after completing both jobs.
const house=h.studios![0];
for(const k of ['supper','repair'] as const){
  if(!dispatchWork(s,house,0,k,false))throw Error('dispatch '+k);
  advanceRecovery(s,200);
  if(!collectReceipt(s,false))throw Error('collect '+k);
}
dismantle(h,house.id,{x:60,y:0,z:32});
if(h.studios?.length)throw Error('remove starter');
save('after');
