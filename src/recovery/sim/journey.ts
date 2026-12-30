import type {RecoverySnapshot} from './types';
import {bowls,canServe,counter} from './market';
import {grainCost} from './oldTown';

// Only a preference. Existing expedition and food plans keep their own ledgers.
export const fieldPins = ['free','auto','east','passage','recovery','garden','lake','golf','tower','slope','combat','sky'] as const;
export type FieldPin = typeof fieldPins[number];

export function mayCall(mode:string, pin:string, s:RecoverySnapshot) {
  return (mode==='journey'||mode==='continue') && (pin==='auto'||pin==='lake') &&
    !s.expedition?.track && !s.homestead?.windowRoute && !s.homestead?.stops[1].restored && !s.lastRun;
}
export function nextStep(s:RecoverySnapshot) {
  const h=s.homestead, track=s.expedition?.track;
  if(track)return track==='relay'?'继续冰岸回电':'继续南风塔外勤';
  if(s.fieldPin && s.fieldPin!=='auto'){
    return ({free:'自由探索 · J 选择路线',east:'前往东线旧城',passage:'继续候鲸航线',recovery:'去 07 修复首泵',
      garden:'去林田备行粮',lake:'前往寒湖中继',golf:'去裂谷点亮信标',tower:'前往观测风车',slope:'去冰道挑战',
      combat:'去祭坛挑战奇点',sky:'飞向浮空残骸'})[s.fieldPin];
  }
  if(!s.fieldPin && h?.windowRoute){
    if(h.cargo.grain>=grainCost)return '谷物已齐 · 去暖窗交粮';
    if(h.windowRoute==='store')return s.rewards.firstIrrigation?'林田备粮 · O 调拨':'先去 07 修复首泵';
    return h.pieces.some(p=>p.kind==='plot'&&p.at)?'照料高畦 · 凑齐四份谷物':'找平地 · I 预览高畦';
  }
  if(canServe(s))return bowls(counter(s))&&!h?.neighbors?.fed?'早餐已好 · 去长椅用餐':'早餐摊已开 · 去摊前分餐';
  if(s.roster?.stage==='booked')return '已排班 · 去候车牌发车';
  if(s.clockout?.tomorrow)return '街区复苏 '+(s.district?.built??0)+'/3 · 去候车牌看进度';
  if(s.clockout)return s.clockout.door?'回车 · 回答禾穗':'去候车牌送最后一班';
  if(s.secondRun?.stage==='closed')return '去候车牌 · 查看轮班';
  if(s.secondRun?.stage==='kitchen')return '回车 · 读后厨的信';
  if(s.lastRun?.stage==='arrived')return '首趟已到 · 回车查看次班';
  if(h?.stops[1].restored)return '暖窗已亮 · 去西侧候车牌';
  if(s.lastRun)return '已接听 · 回车选择备粮路线';
  if(s.overworld?.beacons.includes('lake'))return '栈桥已通 · 回车收听禾穗';
  if(s.overworld?.relays.some(Boolean))return '继续寒湖 · 激活湖心信标';
  return '从 07 检修院出发 · J 选路线';
}
