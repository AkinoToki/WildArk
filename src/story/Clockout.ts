import type { RecoverySnapshot } from '../recovery/sim/types';
import { liveKitRooms } from '../recovery/sim/kitRoom';
import { enclosed } from '../recovery/sim/studio';
import { amenity } from '../recovery/sim/guestWork';
import type { Route } from '../recovery/sim/roster';

export type Supper='bread'|'table'|'home';
export type Door='quiet'|'waited';
export type Tomorrow='seat'|'far';
export interface Clockout {
  supper:Supper;
  home:number|null;
  fallback:boolean;
  before:number;
  lamps:number;
  route:Route|null;
  door:Door|null;
  tomorrow:Tomorrow|null;
}
export function availableTables(s:RecoverySnapshot){
  const h=s.homestead;
  if(!h)return [];
  return [...h.studios??[],...liveKitRooms(h)].filter(p=>enclosed(p.design)&&
    (amenity(p,0,'supper')||amenity(p,1,'supper')));
}
export function invite(s:RecoverySnapshot,trial:boolean,supper:Supper,home:number|null=null){
  const r=s.roster;
  if(trial||!r?.reply||s.clockout||!['draft','closed'].includes(r.stage)||
    !['bread','table','home'].includes(supper)||
    (supper==='home'?!availableTables(s).some(p=>p.id===home):home!==null))return false;
  s.clockout={supper,home,before:r.trips,fallback:false,lamps:0,route:null,door:null,tomorrow:null};
  if(r.stage==='closed'){r.stage='draft';r.route=r.repaired?'steps':'bypass';}
  s.header.revision++;
  return true;
}
// Called inside the same transaction as the real crossing. Never award another coupon here.
export function markTicket(s:RecoverySnapshot,door:Door,route:Route,lamps:number){
  const c=s.clockout!;
  if(c.supper==='home'&&!availableTables(s).some(p=>p.id===c.home)){
    c.fallback=true;c.supper='table';c.home=null;
  }
  c.lamps=lamps;c.door=door;c.route=route;
}
export function rest(s:RecoverySnapshot,trial:boolean,choice:Tomorrow){
  const c=s.clockout;
  if(trial||!c?.door||c.tomorrow||(choice!=='seat'&&choice!=='far'))return false;
  c.tomorrow=choice;s.header.revision++;return true;
}
export function validClockout(s:RecoverySnapshot){
  const c=s.clockout,r=s.roster;
  if(c===undefined)return true;
  if(!c||!r?.reply||Object.keys(c).length!==8||!Number.isSafeInteger(c.before)||c.before<1||
    !['bread','table','home'].includes(c.supper)||typeof c.fallback!=='boolean'||c.fallback&&c.supper!=='table'||
    (c.supper==='home'?(!Number.isSafeInteger(c.home)||c.home!<=0):c.home!==null))return false;
  if(c.door===null)return !c.lamps&&c.lamps===0&&c.route===null&&c.tomorrow===null&&
    !c.fallback&&r.trips===c.before&&(r.stage==='draft'||r.stage==='booked');
  return (c.door==='waited'||c.door==='quiet')&&r.trips>c.before&&
    (c.tomorrow===null?r.stage==='closed'&&r.trips===c.before+1:c.tomorrow==='seat'||c.tomorrow==='far')&&
    (c.route==='steps'?r.repaired:c.route==='bypass'||c.route==='crate'&&r.kits>0)&&
    Number.isInteger(c.lamps)&&c.lamps>=1&&c.lamps<=3&&(r.trips!==c.before+1||r.lamps===c.lamps);
}
