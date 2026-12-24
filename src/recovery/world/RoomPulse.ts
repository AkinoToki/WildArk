import { wellbeing } from '../sim/living';
import { roomNameAt } from '../sim/roomStyles';
import { zones } from '../sim/roomAir';
import { fixture } from '../sim/domestic';
import type { StudioHouse } from '../sim/studio';
import type { Point } from '../sim/floorPlan';
import type { RecoverySnapshot } from '../sim/types';
import type { HomeRest } from './HomeRest';

export function roomPulse(s:StudioHouse, level:number, i:number, p:Point, state:RecoverySnapshot, rest?:HomeRest) {
  const v=wellbeing(s,level,i), bath=s.rain?.bath;
  const title=(level+1)+'F　'+(roomNameAt(s.design,level,p)||'居室')+'　舒适度 '+v.score;
  const air=(v.air.temp/10).toFixed(1)+' °C　湿度 '+Math.round(v.air.rh/10)+'%';
  const tags=[];
  const n=state.homestead?.neighbors;
  if(n?.fed)tags.push('暖食 +15% · '+Math.ceil(n.fed/10)+'秒');
  else if(n?.rested)tags.push('安睡 +10% · '+Math.ceil(n.rested/10)+'秒');
  if (v.wet) tags.push('积水 '+v.wet+' mL');
  if (bath?.freshTicks) tags.push('清爽 '+Math.ceil(bath.freshTicks/10)+' 秒');
  if (state.ecology?.buffTicks) tags.push('饱足 '+Math.ceil(state.ecology.buffTicks/10)+' 秒');
  let progress=v.score, task=tags.join('　') || v.advice;
  if (rest) {
    const ticks=state.header.tick-rest.started;
    if(rest.mode==='sleep'||rest.mode==='meal') {
      const total=rest.mode==='sleep'?100:50;
      progress=Math.min(100,Math.max(0,100*ticks/total));
      task=(rest.mode==='sleep'?'安睡':'用餐')+'　'+(Math.max(0,total-ticks)/10).toFixed(1)+' 秒';
    } else task=rest.rate.sp?'每秒恢复　生命 +'+rest.rate.hp+'　技力 +'+rest.rate.sp:'坐下歇脚';
  } else {
    const job=s.rain?.delivery?.flow?.runs.find(j=>{
      const f=s.items[j.i];
      return f?.level===level && zones(s.design,level).index(f)===i;
    });
    if(job) {
      const [title,total]=fixture(s.items[job.i].kind)!;
      progress=Math.round(100*(total-job.left)/total);
      task=title+'　'+(total-job.left)+' / '+total+' mL　'+(job.rate?job.rate+' mL/s':'等待供水');
    }
  }
  return {title,air,task,progress,warning:!!(v.wet||v.score<55)};
}

// Sample at most once per simulation step, and only in the occupied room.
export class RoomPulse {
  readonly node=document.createElement('section');
  private home?:StudioHouse;
  private last='';
  constructor(){
    this.node.className='wa-indoor';
    this.node.innerHTML='<strong></strong><span></span><div><i></i></div><em></em>';
    this.node.hidden=true;
  }
  show(s:StudioHouse,l:number,p:Point,state:RecoverySnapshot,rest?:HomeRest) {
    this.node.hidden=false;
    const i=zones(s.design,l).index(p), key=[l,i,state.header.tick,state.header.revision,rest?.mode].join('/');
    if (this.home===s && this.last===key) return;
    this.last=key;
    this.home=s;
    const v=roomPulse(s,l,i,p,state,rest);
    this.node.toggleAttribute('data-warning',v.warning);
    const children=this.node.children;
    for(const [j,text] of [[0,v.title],[1,v.air],[3,v.task]] as const)
      if(children[j].textContent!==text) children[j].textContent=text;
    this.node.style.setProperty('--progress',v.progress+'%');
  }
}
