import type {RecoverySnapshot} from './types';
import type {RoutePlan} from './distributionTypes';
import {distributionPorts,saveRoute,previewLoad,checkPlan,toggleRoute} from './distribution';
import {demand,projects,streetPort} from './district';
import {reserveFor} from './autoSupply';
import {routeDistance} from './airway';

// A single flight, not a second dispatcher. Refuse to overwrite an existing route.
export function districtSources(s:RecoverySnapshot){
  const d=s.district,p=projects[d?.built??0]??projects[2],{gap,protectedStock}=demand(s);
  if(!s.clockout?.tomorrow||!p||d?.work||!gap)return [];
  const ports=distributionPorts(s),to=ports.find(a=>a.id===streetPort)!;
  const routes=s.homestead?.distribution?.routes??[];
  if(!to||routes.some(r=>r.to===streetPort&&r.item===p.item&&r.enabled&&!r.flight&&!r.repeat))return [];
  return ports.flatMap(from=>{
    if(from===to||from.kind==='mill'||!from.stock[p.item])return [];
    const unit=from.kind==='output'&&p.item==='metal'?2:1;
    const reserve=reserveFor(routes,from.id,p.item);
    const plan:RoutePlan={from:from.id,to:streetPort,item:p.item,batch:2,
      reserve:Math.ceil(reserve/unit)*unit,target:2+protectedStock,via:[],repeat:false};
    // A player can explicitly relaunch an identical, completed single trip.
    // Never replace their custom path, reserves, automatic rules or pending orders.
    const reuse=d?.built===3?routes.find(r=>r.from===plan.from&&r.to===plan.to&&r.item===p.item&&
      !r.enabled&&!r.flight&&!r.auto&&!r.repeat&&!r.via.length&&r.delivered>0&&
      r.batch===plan.batch&&r.target===plan.target&&r.reserve===plan.reserve)?.id:undefined;
    const error=checkPlan(s,plan,reuse);
    const preview=previewLoad(s,plan,from,to);
    return [{plan,reuse,name:from.name,amount:preview.amount,error:error||preview.reason,distance:routeDistance(from.at,to.at,[])}];
  }).sort((a,b)=>b.amount-a.amount||a.distance-b.distance||a.name.localeCompare(b.name));
}
export function sendDistrict(s:RecoverySnapshot,trial:boolean,from:string){
  if(trial)return false;
  const choice=districtSources(s).find(c=>c.plan.from===from);
  if(!choice||choice.error||!choice.amount)return false;
  const result=choice.reuse?toggleRoute(s,choice.reuse):saveRoute(s,choice.plan);
  if(!result.ok)return false;
  s.header.revision++;return true;
}
