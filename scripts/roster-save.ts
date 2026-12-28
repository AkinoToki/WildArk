// Optional QA checkpoints for the R42 workshop, R43 roster and R44 post-story district.
import {mkdirSync,writeFileSync} from 'node:fs';
import {advanceRecovery,collectFactoryToBag,verifyConservation} from '../src/recovery/sim/engine';
import {deployStarterLine} from '../src/recovery/sim/factory';
import {newHomestead,place,stations,tend,harvestTicks,useStation} from '../src/recovery/sim/homestead';
import {createIrrigatedTrial,RecoveryStore} from '../src/recovery/storage/store';
import {collectReceipt,dispatchWork,stationSupply} from '../src/recovery/sim/guestWork';
import {firstHome} from '../src/recovery/sim/firstHome';
import {buildStudio} from '../src/recovery/sim/studio';
import {remember} from '../src/story/LastRun';
import {secondAction} from '../src/story/SecondRun';

const s=createIrrigatedTrial(),h=s.homestead=newHomestead();
const plot={x:63,y:0,z:28,turn:0};
if(place(h,'plot',plot,{...plot,x:61}))throw Error('plot');
for(let n=0;n<4;n++){
  tend(h,h.pieces[0],plot);advanceRecovery(s,harvestTicks,{raining:true});tend(h,h.pieces[0],plot);
}
useStation(h,1,stations[1]);useStation(h,1,stations[1]);
const d=firstHome(false);
if(buildStudio(h,d.design,{x:14,y:0,z:28,turn:0},{x:14,y:0,z:32},d.items))throw Error('house');
if(!dispatchWork(s,h.studios![0],0,'supper',false))throw Error('supper');
deployStarterLine(s.factory!,true);
advanceRecovery(s,480);collectFactoryToBag(s);
if(!collectReceipt(s,false))throw Error('receipt');
remember(s,false,{kind:'park',detail:'handle',guard:true});
remember(s,false,{kind:'finish',lamps:1});
secondAction(s,false,{type:'prepare',partner:'solo'});
secondAction(s,false,{type:'arrive',result:{partner:'solo',lamps:3,flank:false,link:'rescue'}});
secondAction(s,false,{type:'choose',ending:'ask'});
const store=new RecoveryStore(null),json=store.exportJson(s),stock=stationSupply(s);
if(!stock.fe||!stock.brick||!verifyConservation(s).ok||store.importJson(json).snapshot?.secondRun?.stage!=='closed')throw Error('invalid supply checkpoint');
console.log('R42 stock',stock);
mkdirSync('.review',{recursive:true});
writeFileSync('.review/Workshop-v1.json',json);

// Optional start after R43. Keep the kitchen, housing and factory untouched.
// Deposit exactly the project bills into the existing depot, never into the destination.
import {changeRoster} from '../src/story/RosterActions';
import {moveStock,distributionPorts} from '../src/recovery/sim/distribution';
import {transfer} from '../src/recovery/sim/fieldTrade';
changeRoster(s,false,{type:'book'});
advanceRecovery(s,800);
changeRoster(s,false,{type:'finish',lamps:2});
changeRoster(s,false,{type:'answer',reply:'strike'});
advanceRecovery(s,100);
const depot=distributionPorts(s).find(p=>p.id==='depot')!;
transfer(s,'fe');
for(const item of ['wood','metal','grain'] as const){
  if(!moveStock(s,depot.at,depot.id,item,2,true).ok)throw Error(item);
}
const ready=store.exportJson(s);
if(!store.importJson(ready).snapshot?.roster?.reply||s.clockout)throw Error('invalid R43 fixture');
writeFileSync('.review/Clockout-v1.json',ready);

// Explicitly spoiler-marked post-story fixture. No changes to game defaults.
import {invite,rest} from '../src/story/Clockout';
if(!invite(s,false,'table')||!changeRoster(s,false,{type:'book'}))throw Error('last trip');
advanceRecovery(s,800);
if(!changeRoster(s,false,{type:'finish',route:'bypass',door:'waited',lamps:2})||
   !rest(s,false,'seat'))throw Error('fifth mark');
advanceRecovery(s,100);
const after=store.exportJson(s);
const saved=store.importJson(after).snapshot;
if(saved?.clockout?.tomorrow!=='seat'||saved.district!==undefined||!verifyConservation(saved).ok)
  throw Error('district fixture');
writeFileSync('.review/District-v1.json',after);

// R45: completed district. The closed stall has no authorizations or free food.
// Grow and deposit enough for three pots through the original farm and depot.
import {civicAction} from '../src/recovery/sim/district';
import {sendDistrict} from '../src/recovery/sim/districtDispatch';
import {counter} from '../src/recovery/sim/market';
civicAction(s,false,'start');
for(let i=0;i<3;i++){
  if(!civicAction(s,false,'approve')||!sendDistrict(s,false,'depot'))throw Error('project '+i);
  advanceRecovery(s,600);
}
civicAction(s,false,'pause');
for(let crop=0;crop<5&&h.cargo.grain<6;crop++){
  tend(h,h.pieces[0],plot);
  advanceRecovery(s,harvestTicks,{raining:true});
  tend(h,h.pieces[0],plot);
}
if(!moveStock(s,depot.at,depot.id,'grain',6,true).ok)throw Error('stock grain');
const opening=store.exportJson(s);
const market=store.importJson(opening).snapshot;
if(market?.district?.built!==3||counter(market)||!verifyConservation(market).ok)
  throw Error('market fixture');
writeFileSync('.review/Market-v1.json',opening);
