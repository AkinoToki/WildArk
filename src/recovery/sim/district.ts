import type { RecoverySnapshot } from './types';
import type { Cargo } from './homestead';
import { conflict, type Crew } from './roster';
import {streetStock,takePair} from './streetStock';
import {cook,walkTicks} from './market';

export {streetPort} from './streetStock';
export const projects=[
  {name:'候车长椅',item:'wood',goods:'木料',result:'街坊在檐下歇脚'},
  {name:'东巷灯列',item:'metal',goods:'铁件',result:'夜班灯列常亮'},
  {name:'共用早餐摊',item:'grain',goods:'谷物',result:'清早有人在窗边等开炉'},
] as const;
import {workTicks,period} from './streetStock';
export {workTicks,period};
export interface District {
  enabled:boolean;
  since:number;
  elapsed:number;
  built:number;
  work:number;
  approved:boolean;
}
export function newDistrict(tick:number):District{
  return {enabled:false,since:tick,elapsed:0,built:0,work:0,approved:false};
}
// Each worker has a turn off. If a residential order already occupies a resident,
// rotate forward to the next feasible team without redirecting that order.
const rotations:Crew[]=[
  {kitchen:'helper',east:'patrol',inspect:'rivet'},
  {kitchen:'baker',east:'helper',inspect:'patrol'},
  {kitchen:'baker',east:'rivet',inspect:'helper'},
  {kitchen:'baker',east:'patrol',inspect:'rivet'}
];
export function team(s:RecoverySnapshot,returning=false){
  const d=s.district;
  if(!d?.enabled||(!returning&&d.elapsed%period>=workTicks)||s.roster?.stage==='booked')return;
  for(let i=0;i<rotations.length;i++){
    const c=rotations[(Math.floor(d.elapsed/period)+i)%rotations.length];
    if(!conflict(s,c))return c;
  }
}
export function civicAction(s:RecoverySnapshot,trial:boolean,action:'start'|'pause'|'approve'|'cancel'){
  if(trial||!s.clockout?.tomorrow)return false;
  const d=s.district??newDistrict(s.header.tick);
  if(action==='start'&&!d.enabled)d.enabled=true;
  else if(action==='pause'&&d.enabled)d.enabled=false;
  else if(action==='approve'&&!d.approved&&d.built<projects.length)d.approved=true;
  else if(action==='cancel'&&d.approved&&!d.work)d.approved=false;
  else return false;
  s.district=d;s.header.revision++;
  return true;
}
export function demand(s:RecoverySnapshot){
  return streetStock(s,projects[s.district?.built??0]?.item??'grain');
}
// After network unloading. Only a whole, approved bill can leave the public bin.
export function stepDistrict(s:RecoverySnapshot){
  const d=s.district;
  if(!d?.enabled||s.roster?.stage==='booked')return false;
  if(d.built===projects.length&&d.elapsed%period>=walkTicks&&team(s))cook(s);
  if(d.approved&&team(s)){
    const item=projects[d.built].item;
    if(!d.work){
      if(takePair(s,item))d.work=1;
    }else d.work++;
    if(d.work===workTicks){
      d.work=0;d.built++;d.approved=false;
    }
  }
  d.elapsed++;
  return true;
}
export function auditDistrict(s:RecoverySnapshot,cargo:Cargo){
  const d=s.district;
  if(d===undefined)return true;
  const integer=(n:number,max:number)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  if(!d||!s.clockout?.tomorrow||Object.keys(d).length!==6||
     typeof d.enabled!=='boolean'||typeof d.approved!=='boolean'||
     !integer(d.since,s.header.tick)||!integer(d.elapsed,s.header.tick-d.since)||
     !integer(d.built,projects.length)||!integer(d.work,workTicks-1)||
     (d.work>0&&!d.approved)||(d.built===projects.length&&d.approved)||
     d.built*workTicks+d.work>Math.floor(d.elapsed/period)*workTicks+Math.min(d.elapsed%period,workTicks))return false;
  for(let i=0;i<d.built+Number(d.work>0);i++)cargo[projects[i].item]-=2;
  return true;
}
