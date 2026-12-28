import type {RecoverySnapshot} from '../recovery/sim/types';
import {markTicket,type Door} from './Clockout';
import {household} from '../recovery/sim/neighborhood';
import {issueKit} from '../recovery/sim/guestWork';
import {newRoster,conflict,freightLeft,readyIn,validCrew,routes,type Crew,type Route,type Reply} from '../recovery/sim/roster';

type Order={type:'plan';crew:Crew;route:Route}|{type:'ship'|'book'|'cancel'|'break'|'next'}|
  {type:'finish';lamps:number;door?:Door;route?:Route}|{type:'answer';reply:Reply};
export function changeRoster(s:RecoverySnapshot,trial:boolean,a:Order){
  const h=s.homestead,now=s.header.tick;
  if(trial||!h?.stops[1].restored||s.secondRun?.stage!=='closed')return false;
  const r=s.roster??newRoster();
  switch(a.type){
    case 'plan':
      if(r.stage!=='draft'||!validCrew(a.crew)||!Object.hasOwn(routes,a.route))return false;
      r.crew={...a.crew};r.route=a.route;break;
    case 'ship':
      if(r.stage!=='draft'||r.shipped!==null||r.route!=='crate'||!issueKit(s))return false;
      r.kits++;r.shipped=now;break;
    case 'book':
      if(r.stage!=='draft'||readyIn(r,now)||conflict(s,r.crew))return false;
      if(r.route==='crate'&&(r.shipped===null||freightLeft(r,now)))return false;
      if(r.route==='steps'&&!r.repaired){
        if(!issueKit(s))return false;
        r.kits++;r.repaired=true;
      }
      r.start=now;r.stage='booked';r.meal=!!h.neighbors?.fed;break;
    case 'cancel':
      if(r.stage!=='booked')return false;
      r.stage='draft';r.meal=false;r.start=0;break;
    case 'break':
      if(r.stage!=='booked'||r.route!=='crate'||r.shipped===null||readyIn(r,now))return false;
      r.shipped=null;r.broken++;r.route='bypass';break;
    case 'finish':
      if(r.stage!=='booked'||readyIn(r,now)||!Number.isInteger(a.lamps)||a.lamps<1||a.lamps>3)return false;
      if(s.clockout&&!s.clockout.door){
        if((a.door!=='waited'&&a.door!=='quiet')||!a.route||
          (a.route!==r.route&&!(a.route==='crate'&&r.broken&&r.route==='bypass')))return false;
        markTicket(s,a.door,a.route,a.lamps);
      }
      r.trips++;r.lamps=a.lamps;r.start=now;r.stage=r.reply?'closed':'bell';r.meal=false;
      (h.neighbors??=household()).shifts=r.trips;
      break;
    case 'answer':
      if(r.stage!=='bell'||(a.reply!=='strike'&&a.reply!=='gentle'))return false;
      r.reply=a.reply;r.stage='closed';break;
    case 'next':
      if(r.stage!=='closed'||(s.clockout&&!s.clockout.tomorrow))return false;
      r.stage='draft';r.route='bypass';break;
    default:return false;
  }
  h.neighbors??=household();
  s.roster=r;s.header.revision++;
  return true;
}
