import { minePowered, mineCount } from './mineCircuit';
import type { RecoverySnapshot, Vec3Like } from './types';

export type Outing='relay'|'ember';
export interface Expedition {
  track?: Outing;
  hot?:true;
  cold?:true;
  beacon?:'pair'|'guide';
  shore?: 'clear'|'pass';
}
export const relayBox={x:-37,y:.15,z:-17.82};
export const relayTitle='冰岸回电';
export const shaft={x:53,y:0,z:-4};

export function validOuting(x:unknown):boolean {
  if(x===undefined)return true;
  if(!x||typeof x!=='object'||Array.isArray(x))return false;
  const a=x as Expedition;
  return Object.keys(a).every(k=>['track','shore','hot','cold','beacon'].includes(k))
    && (a.track===undefined||a.track==='relay'||a.track==='ember')
    && (a.hot===undefined||a.hot===true)
    && (a.cold===undefined||a.cold===true)
    && (a.beacon===undefined||a.hot===true&&(a.beacon==='pair'?a.cold===true:a.beacon==='guide'&&!a.cold))
    && (a.shore===undefined||a.shore==='clear'||a.shore==='pass');
}

export function follow(s:RecoverySnapshot,job:Outing|undefined,trial:boolean){
  if(trial||job===s.expedition?.track||job==='relay'&&connected(s)||job==='ember'&&s.expedition?.beacon)return false;
  const e=s.expedition??={};
  if(job)e.track=job;
  else delete e.track;
  s.header.revision++;
  return true;
}
export function connected(s:RecoverySnapshot){
  return !!s.expedition?.shore && minePowered(s);
}
export function nearBox(p:Vec3Like) {
  return Math.hypot(p.x-relayBox.x,p.z-relayBox.z)<3.1 && Math.abs(p.y-relayBox.y)<2;
}
// Both sequences are intentional. Only the real H switch can energise the cable.
// An intact contact stays closed through death, a round trip or a reload.
export function latchShore(s:RecoverySnapshot,p:Vec3Like,cleared:boolean,trial:boolean) {
  if(trial||s.expedition?.shore||!nearBox(p))return false;
  (s.expedition??={}).shore=cleared?'clear':'pass';
  s.header.revision++;
  return true;
}
export function relayGoal(s:RecoverySnapshot,p:Vec3Like,deep?:{point:Vec3Like;tip:string}){
  const goal=(point:Vec3Like,tip:string,done=false)=>({point,tip,done});
  if(connected(s))return goal(relayBox,'双端已通电 · 北岸航灯已亮',true);
  if(p.x>60&&p.y< -3&&deep)
    return goal(deep.point,(minePowered(s)?'回地表 · ':'井下 · ')+deep.tip);
  if(s.expedition?.shore || !minePowered(s)&&p.x>37&&p.z<15){
    if(p.y< -5&&p.z< -28)return goal({x:61,y:-7.2,z:-35},'走白晶洞东廊 · 进井按 5 看联锁');
    if(p.y< -1||Math.hypot(p.x-53,p.z+4)<5)
      return goal({x:53,y:-7.2,z:-35},'沿北坡下到白晶洞，向东进井');
    return goal(shaft,'去 07 北坡下井 · 任意两站后到 H 复位（'+Math.min(2,mineCount(s))+'/2）');
  }
  const near=nearBox(p);
  return goal(relayBox,near?'F 合上北岸转接箱':p.x< -11&&p.z<0?
    '可迎战、冻湖贴岸或从北坡绕过盾卫':'寒湖北岸有一段断线 · 可先合闸，再下 04 井');
}
