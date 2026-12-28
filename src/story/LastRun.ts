import type { RecoverySnapshot } from '../recovery/sim/types';

export type Keepsake='box'|'handle';
export interface LastRun {
  stage:'radio'|'parked'|'retreat'|'arrived';
  detail:Keepsake|null;
  guard:boolean;
  lamps:number;
}
type State=Pick<RecoverySnapshot,'homestead'|'lastRun'|'header'>;
type Action={kind:'listen'}|{kind:'park';detail:Keepsake;guard:boolean}|{kind:'finish';lamps:number};

export function validLastRun(s:State){
  const r=s.lastRun;
  if(r===undefined)return true;
  if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==4||
    typeof r.guard!=='boolean'||!Number.isInteger(r.lamps))return false;
  if(r.stage==='radio')return r.detail===null && !r.guard && r.lamps===0;
  if(!s.homestead?.stops[1].restored || (r.detail!=='box'&&r.detail!=='handle'))return false;
  return r.stage==='arrived'?r.lamps>=1&&r.lamps<=3:(r.stage==='parked'||r.stage==='retreat')&&r.lamps===0;
}

// Save the chosen loadout at the post, never the transient encounter. Only the
// physics driver's final outcome may mint a ticket, once, with no inventory grant.
export function remember(s:State,trial:boolean,action:Action){
  const r=s.lastRun;
  if(trial||r?.stage==='arrived')return false;
  let next:LastRun;
  if(action.kind==='listen'){
    if(r)return false;
    next={stage:'radio',detail:null,guard:false,lamps:0};
  }else if(action.kind==='park'){
    if(!s.homestead?.stops[1].restored)return false;
    if(r?.stage==='parked' && r.detail===action.detail && r.guard===action.guard)return false;
    next={stage:'parked',detail:action.detail,guard:action.guard,lamps:0};
  }else{
    if(r?.stage!=='parked'||!Number.isInteger(action.lamps)||action.lamps<0||action.lamps>3)return false;
    next={...r,stage:action.lamps?'arrived':'retreat',lamps:action.lamps};
  }
  s.lastRun=next;
  s.header.revision++;
  return true;
}
