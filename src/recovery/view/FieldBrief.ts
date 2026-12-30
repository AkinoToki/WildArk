import { surveyPoint } from './FieldAtlas';
import {vent,emberGoal} from '../sim/ember';
import {connected, relayBox, relayTitle, shaft, type Outing} from '../sim/expedition';
import {minePowered} from '../sim/mineCircuit';
import type {RecoverySnapshot, Vec3Like} from '../sim/types';

function note(s:RecoverySnapshot,id:Outing,title:string,detail:string,done:boolean){
  const tracked=s.expedition?.track===id;
  return '<div><b>'+title+'</b><span>'+detail+'</span>'+
    (done?'<strong>✓ 已复苏</strong>':'<button data-outing="'+id+'" aria-pressed="'+tracked+'">'+(tracked?'取消追踪':'追踪')+'</button>')+'</div>';
}
export function fieldBrief(s:RecoverySnapshot){
  return '<div class="wa-outings">'+note(s,'relay',relayTitle,
    (minePowered(s)?'04 井通电':'04 井待复位')+'　/　'+(s.expedition?.shore?'岸端已闭合':'可先去北岸合闸'),connected(s))+
    note(s,'ember','熔燃信标',emberGoal(s).tip,!!s.expedition?.beacon)+'</div>';
}
export function fieldMarks(s:RecoverySnapshot, world=false){
  function dot(id:Outing,p:Vec3Like,label:string,on:boolean){
    const { x, y } = world ? surveyPoint(p,id==='ember'?'highlands':p===shaft?'quarry04':'frostlake')
      : { x: (p.x+50)*3, y: (p.z+50)*3 };
    const color=on?'#91f3c9':s.expedition?.track===id?'#ffdf58':'#f4c292';
    return '<g data-outing="'+id+'" transform="translate('+x+' '+y+')" fill="'+color+'" style="cursor:pointer">'+
      '<circle r="7" stroke="#17303a" stroke-width="2"/><text y="-12" text-anchor="middle" font-size="11">'+label+'</text></g>';
  }
  return dot('ember',vent,'南风塔',!!s.expedition?.beacon)+dot('relay',relayBox,'北岸',!!s.expedition?.shore)+dot('relay',shaft,'04',minePowered(s));
}
