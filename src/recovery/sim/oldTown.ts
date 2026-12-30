import { fedByLake, flat, harvestTicks, stations, type HomesteadState } from './homestead';
import { transfer } from './fieldTrade';
import type { RecoverySnapshot, Vec3Like } from './types';

export const windowName = '给旧城留一盏灯';
export const windowPost = stations[1];
export const grainCost = windowPost.need.grain!;
export type WindowPlan = 'garden' | 'store';
export const reply = '昨夜我把麦穗压进灯罩，窗上又有了一片金色的田。最后一班车已经停了很久，桥上却还有人循着这盏灯回家。给你也留了一只。';
export const commission = '树庭以东的面包房想再开一次炉。带四份谷物来吧，我会把沿街的灯一盏盏点亮。';
export const lampReward = '旧城暖窗已复苏 · 双份补给与麦穗灯罩已解锁 · O 读回信';
const yard={x:53.48,y:0,z:1.32};

export function setWindowPlan(h:HomesteadState, plan:WindowPlan, trial:boolean) {
  if (trial || h.stops[1].restored || h.windowRoute===plan) return false;
  h.windowRoute=plan;
  return true;
}

// Only use the existing transfer ledger. Never mint resources for a quest.
export function packWindowGrain(state:RecoverySnapshot, trial:boolean) {
  const h=state.homestead;
  if (trial || !h || h.stops[1].restored || !state.rewards.firstIrrigation) return 0;
  const before=h.cargo.grain;
  for(let i=before; i<grainCost && state.ecology?.stock.grain; i++) transfer(state,'grain');
  return h.cargo.grain-before;
}

export function windowGoal(state:RecoverySnapshot, feet:Vec3Like,
  pump?:{point:Vec3Like;tip:string}, rain=false) {
  const h=state.homestead!, post=h.stops[1], have=h.cargo.grain;
  const point=windowPost;
  if(post.restored) return {point,done:true,tip:'沿街灯火恢复 · O 重读回信'};
  if(have>=grainCost) return {point,done:false,tip:post.cooldown
    ? '靠近旧城暖窗，按 F 交付 4 份谷物'
    : '旧城暖窗 · F 取补给，再按 F 交粮点灯'};
  const prefix='谷物 '+have+'/'+grainCost+' · ';
  if(h.windowRoute==='store') {
    if(!state.rewards.firstIrrigation) return {point:pump?.point??yard,done:false,tip:prefix+'首泵 · '+(pump?.tip??'到 07 下井，或 O 改种高畦')};
    const stored=state.ecology?.stock.grain??0;
    return {point:yard,done:false,tip:prefix+(stored?'O 从林田调拨 · 库存 '+stored:'F 开检修台，在林田厨房播种浇水')};
  }
  const thirsty=(p:typeof h.pieces[number])=>!p.waterMl&&!rain&&!fedByLake(h,p);
  let best=Infinity, plot;
  for(const piece of h.pieces) {
    if(piece.kind!=='plot'||!piece.at) continue;
    const score=flat(feet,piece.at)+(piece.growth===harvestTicks?0:thirsty(piece)?1000:2000);
    if (score<best) {best=score;plot=piece;}
  }
  return {point:plot?.at??feet,local:!plot,done:false,tip:prefix+(!plot
    ? '找平地 · I 预览高畦 · O 改调拨'
    : plot.growth===harvestTicks?'F 收割成熟的高畦'
    : thirsty(plot) ? (h.flaskMl?'F 浇水 · 五米内种花增收':'水壶已空 · 到集水桶装水')
    : '生长 '+Math.floor(plot.growth/harvestTicks*100)+'% · 生息可催长')};
}
