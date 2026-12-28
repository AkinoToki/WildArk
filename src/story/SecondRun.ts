import type {RecoverySnapshot} from '../recovery/sim/types';
import type {Link,Partner} from '../escort/Handover';

export type Ending='ask'|'wash';
export type Crossing={partner:Partner;lamps:number;link:Link|null;flank:boolean};
export type SecondRun={stage:'ready';partner:Partner}|(Crossing & {stage:'kitchen';ending:null}|Crossing & {stage:'closed';ending:Ending});
type State=Pick<RecoverySnapshot,'lastRun'|'secondRun'|'header'>;
function partner(value:unknown){return value==='solo'||value==='guide'||value==='astra';}
export function validSecondRun(s:State){
  const r=s.secondRun;
  if(r===undefined)return true;
  if(!r||typeof r!=='object'||Array.isArray(r)||s.lastRun?.stage!=='arrived'||!partner(r.partner))return false;
  if(r.stage==='ready')return Object.keys(r).length===2;
  return Object.keys(r).length===6 && Number.isInteger(r.lamps)&&r.lamps>=1&&r.lamps<=3&&
    typeof r.flank==='boolean' && (r.link===null||r.link==='counter'||r.link==='rescue') &&
    (r.stage==='kitchen'?r.ending===null:r.stage==='closed'&&(r.ending==='ask'||r.ending==='wash'));
}
type Action={type:'prepare';partner:Partner}|{type:'arrive';result:Crossing}|{type:'choose';ending:Ending};
export function secondAction(s:State,trial:boolean,action:Action){
  const r=s.secondRun;
  if(trial||s.lastRun?.stage!=='arrived'||r?.stage==='closed')return false;
  let next:SecondRun;
  if(action.type==='prepare'){
    if(r?.stage==='kitchen'||r?.partner===action.partner)return false;
    next={stage:'ready',partner:action.partner};
  }else if(action.type==='arrive'){
    if(r?.stage!=='ready'||r.partner!==action.result.partner)return false;
    next={...action.result,stage:'kitchen',ending:null};
  }else{
    if(r?.stage!=='kitchen')return false;
    next={...r,stage:'closed',ending:action.ending};
  }
  if(!validSecondRun({...s,secondRun:next}))return false;
  s.secondRun=next;
  s.header.revision++;
  return true;
}
