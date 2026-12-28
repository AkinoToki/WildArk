import type {RecoverySnapshot,Vec3Like} from '../sim/types';
import {team,period,workTicks} from '../sim/district';
import {duty,residents,type Resident} from '../sim/roster';
import {phaseIndex} from '../sim/climate';
import {counter,bowls,walkTicks} from '../sim/market';

const rest={baker:105.5,rivet:106.5,helper:107.5,patrol:108.5};
const lane={baker:20.25,rivet:21.05,helper:21.85,patrol:22.65};
// Use the district clock, not render delta, so time away and reload agree.
// Leave the running track clear when a manual shift takes over.
export function streetWalk(s:RecoverySnapshot,who:Resident){
  const d=s.district;
  if(!d?.enabled||d.built!==3||s.roster?.stage==='booked')return;
  const crew=team(s,true);
  if(!crew)return;
  const role=duty(crew,who),phase=d.elapsed%period,back=phase>=workTicks;
  const part=!role?0:Math.max(0,Math.min(1,back?1-(phase-workTicks)/walkTicks:phase/walkTicks));
  const moving=part>0&&part<1;
  const x0=rest[who],z0=20.14;
  const x1=role==='east'?118.3:role==='inspect'?110.9:112.83;
  const z1=role==='east'?21.7:role==='inspect'?22.45:20.25;
  const t=part*part*(3-2*part);
  const z=z0+(z1-z0)*t+Math.sin(t*Math.PI)*(lane[who]-(z0+z1)/2);
  const ready=bowls(counter(s));
  const activity=moving?(back?'交班返程':'前往岗位'):!part?'轮休 · 候车长椅':
    role==='kitchen'?'早餐摊掌勺':role==='east'?'东巷接防':'试压巡检';
  const line=moving?'先让我把这一班接上。':!part?'今天终于可以把一碗粥从热吃到凉了。':
    role==='kitchen'?ready?'粥在台上。这里有勺子，去长椅吃也行。':'开火得有两份谷物，去看看暖窗仓的存粮吧。':
    role==='east'?'我盯着这边。收了班，我也去喝碗粥。':'轨边一切正常。今晚没人得在这儿守一整夜。';
  return {x:x0+(x1-x0)*t,y:0,z,working:!!role&&!back,walking:moving,
    heading:moving?(back?-1.57:1.57):0,activity,line,wet:(s.climate?.front.state.rain??0)>.45,
    evening:s.climate&&phaseIndex(s.climate)>0};
}
export const extra=['helper','patrol'] as const;
export function passing(s:RecoverySnapshot,p:Vec3Like){
  if(Math.abs(p.x-112)>10||Math.abs(p.z-21)>5||Math.abs(p.y)>1.4)return;
  for(const who of extra){
    const a=streetWalk(s,who);
    if(a&&Math.hypot(a.x-p.x,a.z-p.z)<1.9)return {...a,name:residents[who]};
  }
}
