import {it,expect} from 'vitest';
import {createRecoveryWorld} from '../src/recovery/sim/engine';
import {place,newHomestead,harvestTicks} from '../src/recovery/sim/homestead';
import {windowGoal,windowPost} from '../src/recovery/sim/oldTown';
import {mayCall,nextStep} from '../src/recovery/sim/journey';
import {RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
function fresh(){
  const s=createRecoveryWorld();s.homestead=newHomestead();return s;
}
const at=(x:number)=>({x,y:0,z:28,turn:0});
it('rings only for an uncommitted journey',()=>{
  const s=fresh();
  expect(mayCall('journey','auto',s)).toBe(true);
  expect(mayCall('continue','lake',s)).toBe(true);
  for(const mode of ['sandbox','chapter'])expect(mayCall(mode,'auto',s)).toBe(false);
  for(const pin of ['free','window','tower','garden'])expect(mayCall('continue',pin,s)).toBe(false);
  s.homestead!.windowRoute='garden';expect(mayCall('journey','auto',s)).toBe(false);
  delete s.homestead!.windowRoute;
  s.lastRun={stage:'radio',detail:null,guard:false,lamps:0};
  expect(mayCall('journey','auto',s)).toBe(false);
});
it('finds a site locally, prioritizes ripe over dry over growing and switches to delivery',()=>{
  const s=fresh(),h=s.homestead!,feet=at(61);
  h.windowRoute='garden';
  expect(windowGoal(s,feet)).toMatchObject({local:true,point:feet});
  expect(nextStep(s)).toContain('预览高畦');
  for(const x of [64,66.5])expect(place(h,'plot',at(x),feet)).toBe('');
  h.pieces[0].waterMl=100;
  expect(windowGoal(s,feet).point.x).toBe(66.5);
  expect(windowGoal(s,feet,undefined,true).point.x).toBe(64);
  h.pieces[0].growth=harvestTicks;
  expect(windowGoal(s,feet).point.x).toBe(64);
  h.cargo.grain=4;
  expect(windowGoal(s,feet).point).toBe(windowPost);
});
it('uses pump guidance and round trips an explicit pin without losing the garden plan',()=>{
  const s=fresh(),h=s.homestead!,store=new RecoveryStore(null);
  h.windowRoute='store';s.fieldPin='tower';
  expect(windowGoal(s,at(60),{point:at(42),tip:'下井'}).point.x).toBe(42);
  const copy=store.importJson(store.exportJson(s)).snapshot!;
  expect(nextStep(copy)).toContain('风车');
  expect(copy.homestead).toEqual(h);
  expect(validateSnapshot({...s,fieldPin:'junk'}).valid).toBe(false);
});
