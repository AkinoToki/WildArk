import {expect,it} from 'vitest';
import {createRecoveryWorld,advanceRecovery as advance} from '../src/recovery/sim/engine';
import {RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {newHomestead,harvestTicks,tend,place,useStation} from '../src/recovery/sim/homestead';
import {windowPost} from '../src/recovery/sim/oldTown';
import {remember} from '../src/story/LastRun';
import {secondAction} from '../src/story/SecondRun';

function first(){
 const s=createRecoveryWorld(),h=s.homestead=newHomestead();
 const at={x:64,y:0,z:28,turn:0};
 place(h,'plot',at,{...at,x:61});
 for(let i=0;i<2;i++){tend(h,h.pieces[0],at);advance(s,harvestTicks);tend(h,h.pieces[0],at);}
 useStation(h,1,windowPost);useStation(h,1,windowPost);
 remember(s,false,{kind:'park',detail:'box',guard:true});
 remember(s,false,{kind:'finish',lamps:2});
 expect(validateSnapshot(s).valid).toBe(true);
 return s;
}
it.each(['wash','ask'] as const)('preserves the first ticket and cargo through %s and v1 reloads',ending=>{
 const s=first(), original=JSON.stringify([s.lastRun,s.homestead]);
 const prepare={type:'prepare',partner:'solo'} as const;
 const arrive={type:'arrive',result:{partner:'solo',lamps:1,link:'rescue',flank:true}} as const;
 expect(secondAction(s,true,prepare)).toBe(false);
 expect(secondAction(s,false,arrive)).toBe(false);
 expect(secondAction(s,false,prepare)).toBe(true);
 expect(secondAction(s,false,prepare)).toBe(false);
 expect(secondAction(s,false,arrive)).toBe(true);
 expect(secondAction(s,false,arrive)).toBe(false);
 const store=new RecoveryStore(null);
 const copy=store.importJson(store.exportJson(s)).snapshot!;
 expect(secondAction(copy,false,{type:'choose',ending})).toBe(true);
 expect(secondAction(copy,false,{type:'choose',ending:'ask'})).toBe(false);
 expect(secondAction(copy,false,prepare)).toBe(false);
 expect(validateSnapshot(copy).valid).toBe(true);
 expect(JSON.stringify([copy.lastRun,copy.homestead])).toBe(original);
});
it('rejects unverifiable or inconsistent second-trip records and accepts R41',()=>{
 const s=first();
 const valid={stage:'closed',partner:'guide',lamps:3,link:null,flank:false,ending:'wash'};
 expect(validateSnapshot({...s,secondRun:valid}).valid).toBe(true);
 expect(validateSnapshot({...s,lastRun:undefined,secondRun:valid}).valid).toBe(false);
 for(const value of [null,{}, {...valid,lamps:0},{...valid,link:'bad'},{...valid,dp:9},{...valid,ending:null},{...valid,stage:'kitchen'},{stage:'ready',partner:'fake'}])
   expect(validateSnapshot({...s,secondRun:value}).valid).toBe(false);
});
