import {expect,it} from 'vitest';
import {createRecoveryWorld,advanceRecovery} from '../src/recovery/sim/engine';
import {newHomestead,useStation,harvestTicks,tend,place} from '../src/recovery/sim/homestead';
import {windowPost} from '../src/recovery/sim/oldTown';
import {validateSnapshot} from '../src/recovery/storage/store';
import {remember} from '../src/story/LastRun';
import {shift} from '../src/recovery/world/Neighbors';

const park={kind:'park',detail:'box',guard:true} as const;
function legacy(){
  const s=createRecoveryWorld();
  const h=s.homestead=newHomestead();
  const at={x:64,y:0,z:28,turn:0};
  place(h,'plot',at,{...at,x:61});
  for(let i=0;i<2;i++){
    tend(h,h.pieces[0],at);
    advanceRecovery(s,harvestTicks);
    tend(h,h.pieces[0],at);
  }
  useStation(h,1,windowPost);
  useStation(h,1,windowPost);
  expect(h.cargo.grain).toBe(0);
  expect(validateSnapshot(s).valid).toBe(true);
  return s;
}
it('uses an existing lamp without a second payment and never rewards a repeated arrival',()=>{
 const s=legacy();
 const before=JSON.stringify(s.homestead);
 expect(remember(s,true,park)).toBe(false);
 expect(remember(s,false,park)).toBe(true);
 expect(remember(s,false,park)).toBe(false);
 expect(validateSnapshot(s).valid).toBe(true);
 expect(remember(s,false,{kind:'finish',lamps:0})).toBe(true);
 expect(remember(s,false,{kind:'finish',lamps:1})).toBe(false);
 expect(s.lastRun?.stage).toBe('retreat');
 expect(remember(s,false,{...park,detail:'handle',guard:false})).toBe(true);
 expect(remember(s,false,{kind:'finish',lamps:2})).toBe(true);
 expect(remember(s,false,{kind:'finish',lamps:3})).toBe(false);
 expect(remember(s,false,park)).toBe(false);
 expect(s.lastRun).toEqual({stage:'arrived',detail:'handle',guard:false,lamps:2});
 expect(shift(s,'repair').line).toContain('手电');
 expect(JSON.stringify(s.homestead)).toBe(before);
 expect(validateSnapshot(JSON.parse(JSON.stringify(s))).valid).toBe(true);
});
it('accepts pre-story saves and rejects orphaned, impossible or transient tickets',()=>{
 const s=createRecoveryWorld();
 expect(validateSnapshot(s).valid).toBe(true);
 expect(remember(s,false,park)).toBe(false);
 expect(remember(s,false,{kind:'listen'})).toBe(true);
 expect(validateSnapshot(s).valid).toBe(true);
 const done={stage:'arrived',lamps:1,detail:'box',guard:true};
 expect(validateSnapshot({...s,lastRun:done}).valid).toBe(false);
 const old=legacy();
 for(const invalid of [null,{...done,lamps:0},{...done,lamps:4},{...done,lamps:1.5},{...done,stage:'active'},{...done,timer:22}]){
   expect(validateSnapshot({...old,lastRun:invalid}).valid).toBe(false);
 }
});
