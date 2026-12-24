import {expect,it} from 'vitest';
import {connected,follow,latchShore,relayBox,relayGoal,validOuting} from '../src/recovery/sim/expedition';
import {resetMinePower} from '../src/recovery/sim/mineCircuit';
import {createRecoveryWorld,verifyConservation} from '../src/recovery/sim/engine';
import {RecoveryStore,validateSnapshot} from '../src/recovery/storage/store';
import {fieldBrief} from '../src/recovery/view/FieldBrief';
const store=new RecoveryStore(null);
function reload(s:ReturnType<typeof createRecoveryWorld>){
  expect(validateSnapshot(s)).toEqual({valid:true});
  return store.importJson(store.exportJson(s)).snapshot!;
}
it.each([false,true])('locks both ends once in either order, shore first %s',first=>{
  let s=createRecoveryWorld();
  expect(follow(s,'relay',false)).toBe(true);
  const firstRevision=s.header.revision;
  expect(follow(s,'relay',false)).toBe(false);
  expect(s.header.revision).toBe(firstRevision);
  if(first)expect(latchShore(s,relayBox,false,false)).toBe(true);
  else {s.brake04=s.drain04=true;expect(resetMinePower(s)).toBe(true);}
  s=reload(s);
  expect(s.expedition?.track).toBe('relay');
  expect(connected(s)).toBe(false);
  if(!first)expect(latchShore(s,relayBox,true,false)).toBe(true);
  else {s.brake04=s.drain04=true;expect(resetMinePower(s)).toBe(true);}
  s=reload(s);
  expect(connected(s)).toBe(true);
  expect(s.expedition?.shore).toBe(first?'pass':'clear');
  expect(fieldBrief(s)).toContain('已复苏');
  expect(relayGoal(s,relayBox).done).toBe(true);
  const before=structuredClone(s);
  expect(latchShore(s,relayBox,!first,false)).toBe(false);
  expect(resetMinePower(s)).toBe(false);
  expect(s).toEqual(before);
  expect(verifyConservation(s).ok).toBe(true);
});
it('rejects remote and trial changes and points underground at the actual selected gantry',()=>{
  const s=createRecoveryWorld(),fresh=structuredClone(s);
  expect(follow(s,'relay',true)).toBe(false);
  expect(latchShore(s,{...relayBox,y:8},true,false)).toBe(false);
  expect(latchShore(s,relayBox,true,true)).toBe(false);
  expect(s).toEqual(fresh);
  const next={x:100,y:-22,z:-9};
  expect(relayGoal(s,next,{point:next,tip:'C'}).point).toBe(next);
  expect(validOuting(undefined)).toBe(true);
  for(const expedition of [null,[],{shore:1},{track:'toString'},{done:true}]){
    expect(validateSnapshot({...s,expedition}).valid).toBe(false);
  }
});
