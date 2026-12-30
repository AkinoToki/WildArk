import {neighborsFed,type Market} from './market';
import type { Cargo, HomesteadState } from './homestead';
import { splitSupply, spendStored } from './lockerSupply';

export const requests={
  supper:{title:'夜班留饭',person:'禾穗',cost:'谷物 ×2',ticks:150,points:2},
  repair:{title:'修补暖窗检修台',person:'铆钉',cost:'铁锭 ×1 · 路基砖 ×1',ticks:200,points:3},
} as const;
export type Request=keyof typeof requests;
export interface Neighborhood {
  shifts?:number;
  market?:Market;
  breakfasts:number;
  sleeps:number;
  supper:number;
  repair:number;
  redeemed:number;
  rested:number;
  fed:number;
  ticket?:{kind:Request;start:number};
}
export function household():Neighborhood {
  return {breakfasts:0,sleeps:0,supper:0,repair:0,redeemed:0,rested:0,fed:0};
}
export const credit=(r:Neighborhood)=>Math.floor(neighborsFed(r.market)/3)+(r.shifts??0)+r.supper*requests.supper.points+r.repair*requests.repair.points-r.redeemed*2;
export const remaining=(r:Neighborhood,tick:number)=>r.ticket?Math.max(0,r.ticket.start+requests[r.ticket.kind].ticks-tick):0;
export function tickNeighborhood(n?:Neighborhood){
  if(!n)return;
  if(n.rested>0)n.rested--;
  if(n.fed>0)n.fed--;
}
export function grainInReach(h:HomesteadState){return h.cargo.grain+(h.locker?.grain??0);}
export function takeGrain(h:HomesteadState,n:1|2){
  const bill=splitSupply(h,'grain',n,h.cargo.grain);
  if(bill.missing)return false;
  spendStored(h,'grain',bill.stored);
  h.cargo.grain-=bill.carried;
  return true;
}
export function breakfast(h:HomesteadState){
  if(h.neighbors?.fed||!takeGrain(h,1))return false;
  const n=h.neighbors??=household();
  n.breakfasts++;n.fed=600;
  return true;
}
export function sleepThrough(h:HomesteadState,score:number) {
  const n=h.neighbors??=household();
  n.sleeps++;
  n.rested=Math.max(n.rested,score>=70?1200:900);
}
export function benefits(n?:Neighborhood) {
  const tags=[];
  if(n?.rested)tags.push('安睡 '+Math.ceil(n.rested/10)+'秒 · 疾跑 +10%');
  if(n?.fed)tags.push('暖食 '+Math.ceil(n.fed/10)+'秒 · 疾跑 +15%');
  return tags.join('　');
}

// The accepted delivery already left the house. Count it even before the receipt
// arrives, and replay it once only, independent of rebuilding or moving the house.
export function auditNeighborhood(h:HomesteadState, cargo:Cargo, tick:number){
  const n=h.neighbors;
  if(n===undefined)return true;
  const valid=(v:number,max=1e9)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
  if(!n||typeof n!=='object'||Array.isArray(n)||
    Object.keys(n).some(k=>k!=='market'&&k!=='ticket'&&k!=='shifts'&&!Object.hasOwn(household(),k))||
    (n.shifts!==undefined&&!valid(n.shifts))||![n.supper,n.repair,n.sleeps,n.breakfasts,n.redeemed].every(v=>valid(v))||
    !valid(n.rested,1200)||!valid(n.fed,600)||credit(n)<0||
    (n.rested&&!n.sleeps)||(n.fed&&!n.breakfasts&&!n.redeemed&&!n.market?.eaten))return false;
  const t=n.ticket;
  if(t!==undefined&&(!t||typeof t.kind!=='string'||!Object.hasOwn(requests,t.kind)||
      !valid(t.start,tick)||Object.keys(t).length!==2))return false;
  const meals=n.supper+Number(t?.kind==='supper'),jobs=n.repair+Number(t?.kind==='repair');
  if((meals||jobs)&&!h.stops[1].restored)return false;
  if(n.supper*requests.supper.ticks+n.repair*requests.repair.ticks>(t?.start??tick))return false;
  if(jobs>h.ledger.transfers.fe||jobs>h.ledger.transfers.roadBrick)return false;
  cargo.grain-=n.breakfasts+meals*2;
  cargo.metal-=jobs*2;
  cargo.brick-=jobs;
  return true;
}
