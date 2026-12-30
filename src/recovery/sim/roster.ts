import type { RecoverySnapshot } from './types';
import type { Cargo } from './homestead';
import type { Request } from './neighborhood';

export const jobs=['kitchen','east','inspect'] as const;
export type Job=typeof jobs[number];
export const residents={baker:'禾穗',rivet:'铆钉',patrol:'巡防员',helper:'街坊志愿者'};
export type Resident=keyof typeof residents;
export const routes={steps:'加铺西侧踏板',crate:'东巷挡板',bypass:'步行分流'};
export type Route=keyof typeof routes;
export type Crew=Record<Job,Resident>;
export type Reply='strike'|'gentle';
export interface Roster {
  crew:Crew;
  stage:'draft'|'booked'|'bell'|'closed';
  route:Route;
  start:number;
  // Number of paid kits. At most one can be outstanding, including in transit.
  kits:number;
  repaired:boolean;
  broken:number;
  shipped:number|null;
  trips:number;
  lamps:number;
  reply:Reply|null;
  meal:boolean;
}
export const newRoster=():Roster=>({
  crew:{kitchen:'baker',east:'patrol',inspect:'rivet'},stage:'draft',route:'bypass',
  start:0,kits:0,repaired:false,broken:0,shipped:null,trips:0,lamps:0,reply:null,meal:false
});
export const jobsFor:Record<Job,readonly Resident[]>={
  kitchen:['baker','helper'],east:['patrol','helper','rivet'],inspect:['rivet','patrol','helper']
};
export const worker=(k:Request)=>k==='supper'?'baker':'rivet';
export function duty(crew:Crew,p:Resident){return jobs.find(k=>crew[k]===p);}
export function assigned(s:RecoverySnapshot,k:Request){
  return s.roster?.stage==='booked'?duty(s.roster.crew,worker(k)):undefined;
}
export function validCrew(c:Crew){
  return !!c&&Object.keys(c).length===3&&jobs.every(j=>jobsFor[j].includes(c[j]))&&
    new Set(jobs.map(j=>c[j])).size===3;
}
export function exchangeCrew(c:Crew,j:Job,p:Resident){
  const old=duty(c,p);
  const next={...c,[j]:p};
  if(old)next[old]=c[j];
  return validCrew(next)?next:undefined;
}
export const shipmentTicks=120;
export function freightLeft(r:Roster,tick:number){
  return r.shipped===null?0:Math.max(0,r.shipped+shipmentTicks-tick);
}
export function readyIn(r:Roster,tick:number){
  const duration=r.stage==='booked'?(r.crew.kitchen==='baker'?80:120):r.trips&&r.start?100:0;
  return Math.max(0,r.start+duration-tick);
}
export function conflict(s:RecoverySnapshot,c:Crew){
  const t=s.homestead?.neighbors?.ticket;
  return t&&duty(c,worker(t.kind))?worker(t.kind):undefined;
}
export function auditRoster(s:RecoverySnapshot,cargo:Cargo){
  const r=s.roster,n=s.homestead?.neighbors;
  if(r===undefined)return !n?.shifts;
  const tick=s.header.tick;
  const count=(x:number,max=1e9)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
  if(!r||!n||!s.homestead?.stops[1].restored||s.secondRun?.stage!=='closed'||
    Object.keys(r).length!==Object.keys(newRoster()).length||!validCrew(r.crew)||
    !['draft','booked','bell','closed'].includes(r.stage)||!Object.hasOwn(routes,r.route)||typeof r.route!=='string'||
    !count(r.start,tick)||!count(r.trips)||!count(r.lamps,3)||!count(r.kits)||!count(r.broken)||
    typeof r.meal!=='boolean'||typeof r.repaired!=='boolean'||(r.shipped!==null&&!count(r.shipped,tick))||
    (r.reply!==null&&r.reply!=='strike'&&r.reply!=='gentle')||
    (n.shifts??0)!==r.trips||!!r.lamps!==!!r.trips||
    (r.trips===0?(!!r.reply||r.stage==='closed'||r.stage==='bell'):r.stage==='bell'?(r.trips!==1||!!r.reply):!r.reply)||
    (r.stage==='booked'&&conflict(s,r.crew))||(r.meal&&(r.stage!=='booked'||(!n.breakfasts&&!n.redeemed&&!n.market?.eaten)))||
    (r.stage==='booked'&&r.route==='steps'&&!r.repaired)||
    (r.stage==='booked'&&r.route==='crate'&&(r.shipped===null||freightLeft(r,r.start)>0))||
    r.kits!==Number(r.repaired)+r.broken+Number(r.shipped!==null))return false;
  const total=r.kits+n.repair+Number(n.ticket?.kind==='repair');
  const transfers=s.homestead.ledger.transfers;
  if(total>transfers.fe||total>transfers.roadBrick||r.trips*80+Math.max(0,r.trips-1)*100>tick)return false;
  cargo.metal-=r.kits*2;
  cargo.brick-=r.kits;
  return true;
}
