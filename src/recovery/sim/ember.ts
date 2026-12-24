import {meadowHeight, type MeadowReactions} from '../../physics/MeadowReactions';
import type {RecoverySnapshot,Vec3Like} from './types';
import {connected} from './expedition';

// The receivers sit in the actual flammable meadow, on opposite slopes.
// The latch records what the ground did. No cast, key press or visit sets it.
const at=(x:number,z:number)=>({x,y:meadowHeight(x,z),z});
export const vent=at(13.5,30.5);
export const hotPlate=at(9.5,30.5);
export const coldPlate=at(17.5,30.5);
export const emberTitle='熔燃信标 · 借一阵南风';
export function atVent(p:Vec3Like){
  return Math.hypot(p.x-vent.x,p.z-vent.z)<2.85 && Math.abs(p.y-vent.y)<2;
}
export function pollPlates(s:RecoverySnapshot,ground:MeadowReactions,trial:boolean){
  const e=s.expedition;
  if(trial||e?.beacon)return;
  const hot=!e?.hot&&ground.touchesFire(hotPlate);
  const cold=!e?.cold&&ground.hasFrost(coldPlate,1.6);
  if(!hot&&!cold)return;
  const now=s.expedition??={};
  if(hot)now.hot=true;
  if(cold)now.cold=true;
  s.header.revision++;
  return now.hot&&now.cold?'冷热双环已锁定 · 到中央风塔按 F':
    hot?'热环就绪 · 用凝霜冷却蓝环':'冷环就绪 · 点燃橙环里的草';
}
export function canAssist(s:RecoverySnapshot,admin:boolean){
  return admin&&connected(s)&&!!s.expedition?.hot;
}
export function raiseBeacon(s:RecoverySnapshot,p:Vec3Like,admin:boolean,trial:boolean){
  const e=s.expedition;
  if(trial||!atVent(p)||!e?.hot||e.beacon||(!e.cold&&!canAssist(s,admin)))return false;
  e.beacon=e.cold?'pair':'guide';
  s.header.revision++;
  return true;
}
export function emberGoal(s:RecoverySnapshot,admin=false){
  const a=s.expedition;
  if(a?.beacon)return {point:vent,tip:'风塔已复苏 · 原地起跳，再按 Space 借风滑翔',done:true};
  if(!a?.hot)return {point:hotPlate,tip:'点燃橙环内的草 · 焦土先用生息复绿',done:false};
  if(a.cold||canAssist(s,admin))return {point:vent,tip:a.cold?'双环已锁定 · F 启动中央风塔':'F 管理员引入 04 井冷却回路',done:false};
  return {point:coldPlate,tip:'用凝霜击中蓝环内的草'+(connected(s)?' · 或切管理员到塔下接线':''),done:false};
}
