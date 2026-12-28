import type {RecoverySnapshot,Vec3Like} from './types';
import type {Cargo} from './homestead';
import {takePair,workTicks,period} from './streetStock';

export const stall={x:113.5,y:0,z:19.34};
export const bench={x:106,y:0,z:19.25};
export const cookTicks=80,walkTicks=40;
export interface Market {
  since:number; // district ticks when the first order was placed
  queued:number; // only unpaid orders
  work:number; // nonzero iff the current pot has been paid for
  cooked:number;
  eaten:number;
  shared:number;
}
export const counter=(s:RecoverySnapshot)=>s.homestead?.neighbors?.market;
export const bowls=(m?:Market)=>m?m.cooked-m.eaten-m.shared:0;
export const neighborsFed=(m?:Market)=>m?m.cooked+m.shared:0;
export function mealPlace(p:Vec3Like){
  if(!(Math.abs(p.y)<1.6))return;
  return [stall,bench].find(a=>Math.hypot(a.x-p.x,a.z-p.z)<=2.4);
}
export function canServe(s:RecoverySnapshot){
  return s.district?.built===3&&s.roster?.stage!=='booked'&&!!s.clockout?.tomorrow;
}
export function kitchenOrder(s:RecoverySnapshot,trial:boolean,action:'one'|'three'|'cancel'|'eat'|'share',feet?:Vec3Like){
  const n=s.homestead?.neighbors;
  if(trial||!canServe(s)||!n)return false;
  const m=n.market??{since:s.district!.elapsed,queued:0,work:0,cooked:0,eaten:0,shared:0};
  if(action==='one'||action==='three'){
    if(m.queued||m.work)return false;
    m.queued=action==='one'?1:3;
  }else if(action==='cancel'&&m.queued)m.queued=0;
  else if(action==='eat'&&bowls(m)>0&&feet&&mealPlace(feet)&&!n.fed){
    m.eaten++;n.fed=600;
  }else if(action==='share'&&bowls(m)>0)m.shared++;
  else return false;
  n.market=m;s.header.revision++;
  return true;
}
// A pot serves one resident automatically and leaves one bowl on the pass.
// At most two bowls can wait for the player. Full shelves stop before debit.
export function cook(s:RecoverySnapshot){
  const m=counter(s);
  if(!m)return;
  if(!m.work){
    if(!m.queued||bowls(m)>=2||!takePair(s,'grain'))return;
    m.queued--;
  }
  if(++m.work===cookTicks){m.work=0;m.cooked++;}
}
function cookingTime(t:number){
  return Math.floor(t/period)*(workTicks-walkTicks)+Math.max(0,Math.min(t%period,workTicks)-walkTicks);
}
export function auditMarket(s:RecoverySnapshot,cargo:Cargo){
  const m=counter(s);
  if(m===undefined)return true;
  const d=s.district;
  if(!d||d.built!==3||!m||Object.keys(m).length!==6||
    ![m.since,m.work,m.cooked,m.eaten,m.shared,m.queued].every(v=>Number.isSafeInteger(v)&&v>=0)||
    m.since<2*period+workTicks||m.since>d.elapsed||m.work>=cookTicks||m.queued+Number(!!m.work)>3||
    bowls(m)<0||bowls(m)+Number(!!m.work)>2||
    m.cooked*cookTicks+m.work>cookingTime(d.elapsed)-cookingTime(m.since))return false;
  cargo.grain-=2*(m.cooked+Number(!!m.work));
  return true;
}
