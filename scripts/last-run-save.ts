// Optional pre-R41 playtest fixture. Run with vite-node. No browser storage access.
import {remember} from '../src/story/LastRun';
import {mkdirSync,writeFileSync} from 'node:fs';
import {advanceRecovery,createRecoveryWorld} from '../src/recovery/sim/engine';
import {harvestTicks,newHomestead,place,tend,useStation} from '../src/recovery/sim/homestead';
import {windowPost} from '../src/recovery/sim/oldTown';
import {RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';

const s=createRecoveryWorld();
const h=s.homestead=newHomestead();
const at={x:64,y:0,z:28,turn:0};
if(place(h,'plot',at,{...at,x:61}))throw Error('plot');
for(let i=0;i<2;i++){
  tend(h,h.pieces[0],at);
  advanceRecovery(s,harvestTicks);
  tend(h,h.pieces[0],at);
}
if(h.cargo.grain!==4)throw Error('harvest');
useStation(h,1,windowPost);
useStation(h,1,windowPost);
const store=new RecoveryStore(null);
const json=store.exportJson(s);
const old=store.importJson(json).snapshot;
if(!old || !validateSnapshot(old).valid || old.overworld || old.lastRun ||
   !old.homestead?.stops[1].restored || old.homestead.cargo.grain)throw Error('invalid warm-window fixture');
mkdirSync('.review',{recursive:true});
writeFileSync('.review/WarmWindow-v1.json',json);

// Optional R41 continuation for quickly checking the new chapter. The pre-trip file stays intact.
remember(s,false,{kind:'park',detail:'box',guard:true});
remember(s,false,{kind:'finish',lamps:2});
const first=store.exportJson(s);
const restored=store.importJson(first).snapshot;
if(!restored||restored.lastRun?.stage!=='arrived'||restored.secondRun)throw Error('invalid R41 fixture');
writeFileSync('.review/FirstTrip-v1.json',first);

// The roster remains absent. Use the original world, ticket and kitchen transitions.
import {secondAction} from '../src/story/SecondRun';
secondAction(s,false,{type:'prepare',partner:'solo'});
secondAction(s,false,{type:'arrive',result:{partner:'solo',lamps:2,flank:true,link:null}});
secondAction(s,false,{type:'choose',ending:'wash'});
const second=store.exportJson(s);
if(store.importJson(second).snapshot?.secondRun?.stage!=='closed'||s.roster)throw Error('invalid R42 fixture');
writeFileSync('.review/SecondTrip-v1.json',second);
