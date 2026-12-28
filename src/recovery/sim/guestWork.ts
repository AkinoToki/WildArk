import type { RecoverySnapshot } from './types';
import type { StudioHouse } from './studio';
import { credit, grainInReach, household, remaining, requests, takeGrain, type Request } from './neighborhood';
import { countInInventory } from './inventory';
import { liveKitRooms } from './kitRoom';
import { enclosed } from './studio';
import { assigned } from './roster';
import { transfer } from './fieldTrade';

export function stationSupply(s:RecoverySnapshot){
  return {fe:countInInventory(s.bag,'fe'),brick:countInInventory(s.bag,'roadBrick')};
}
export function issueKit(s:RecoverySnapshot){
  const h=s.homestead,supply=stationSupply(s);
  if(!h||!s.rewards.firstIrrigation||!supply.fe||!supply.brick)return false;
  transfer(s,'fe');transfer(s,'roadBrick');
  h.cargo.metal-=2;h.cargo.brick--;
  return true;
}
export function amenity(home:StudioHouse,level:number,kind:Request){
  const kinds=new Set(home.items.filter((f,i)=>f.level===level && home.rain?.care?.[i]?.wear!==100).map(f=>f.kind));
  return kind==='supper' ? kinds.has('table')&&(kinds.has('chair')||kinds.has('bench'))
    : (kinds.has('desk')||kinds.has('table')||kinds.has('console'))&&(kinds.has('cabinet')||kinds.has('hutch'));
}
export function blockedWork(s:RecoverySnapshot,home:StudioHouse|undefined,level:number,kind:Request){
  const h=s.homestead;
  if(!h?.stops[1].restored)return '先给旧城留一盏灯';
  if(assigned(s,kind))return '正在值班，换岗后再派单';
  if(h.neighbors?.ticket)return '先签收上一笔回执';
  if(!home||!enclosed(home.design))return '回到住宅再备货';
  if(!amenity(home,level,kind))return kind==='supper'?'本层需餐桌和椅子或长凳':'本层需工作桌或餐桌，另配柜子';
  if(kind==='supper')return grainInReach(h)<2?'随身与柜内谷物不足':'';
  const supply=stationSupply(s);
  return !s.rewards.firstIrrigation?'先让 07 首泵通水':!supply.fe||!supply.brick?'在 07 洗矿压砖后领取成品':'';
}

// The field interaction supplies the occupied, live room. The 07 bag is the
// industrial stock boundary. Never substitute starter bricks or mint an ingot.
export function dispatchWork(s:RecoverySnapshot,home:StudioHouse,level:number,kind:Request,trial:boolean){
  const h=s.homestead;
  if(trial||!h||!Object.hasOwn(requests,kind))return false;
  const room=h.studios?.find(p=>p.id===home.id)??liveKitRooms(h).find(p=>p.id===home.id);
  if(!room||blockedWork(s,room,level,kind))return false;
  if(kind==='supper'){
    if(!takeGrain(h,2))return false;
  }else{
    // Both inputs have been preflighted and no asynchronous step occurs here.
    if(!issueKit(s))return false;
  }
  (h.neighbors??=household()).ticket={kind,start:s.header.tick};
  return true;
}
export function collectReceipt(s:RecoverySnapshot,trial:boolean){
  const n=s.homestead?.neighbors;
  if(trial||!s.homestead?.stops[1].restored||!n?.ticket||remaining(n,s.header.tick))return false;
  n[n.ticket.kind]++;
  delete n.ticket;
  return true;
}
export function redeemLunch(s:RecoverySnapshot,trial:boolean) {
  const n=s.homestead?.neighbors;
  if(trial||!s.homestead?.stops[1].restored||!n||credit(n)<2||n.fed)return false;
  n.redeemed++;n.fed=600;
  return true;
}
