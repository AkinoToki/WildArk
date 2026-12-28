import {expect} from 'vitest';
import {advanceRecovery,createRecoveryWorld} from '../src/recovery/sim/engine';
import {newHomestead,place,stations,tend,harvestTicks,useStation} from '../src/recovery/sim/homestead';
import {validateSnapshot} from '../src/recovery/storage/store';
import {changeRoster as order} from '../src/story/RosterActions';
export function yard(s=createRecoveryWorld(),crops=2){
 const h=s.homestead=newHomestead();
 const p={x:63,y:0,z:28,turn:0};
 place(h,'plot',p,{...p,x:61});
 for(let n=0;n<crops;n++){tend(h,h.pieces[0],p);advanceRecovery(s,harvestTicks,{raining:true});tend(h,h.pieces[0],p);}
 useStation(h,1,stations[1]);useStation(h,1,stations[1]);
 s.lastRun={stage:'arrived',lamps:2,guard:true,detail:'box'};
 s.secondRun={stage:'closed',ending:'ask',lamps:1,partner:'solo',link:null,flank:false};
 order(s,false,{type:'book'});advanceRecovery(s,80);order(s,false,{type:'finish',lamps:1});
 order(s,false,{type:'answer',reply:'gentle'});advanceRecovery(s,100);
 expect(validateSnapshot(s).valid).toBe(true);
 return s;
}
