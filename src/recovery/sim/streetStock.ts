import type {RecoverySnapshot} from './types';
import type {Supply} from './homestead';
import {reserveFor,reservedInbound} from './autoSupply';

export const workTicks=200,period=300;
export const streetPort='post:street';
export function streetStock(s:RecoverySnapshot,item:Supply){
  const net=s.homestead?.distribution;
  const stock=net?.stores[streetPort]?.[item]??0;
  const protectedStock=net?reserveFor(net.routes,streetPort,item):0;
  const incoming=net?reservedInbound(net.routes,streetPort,item):0;
  return {stock,protectedStock,incoming,gap:Math.max(0,2+protectedStock-stock-incoming)};
}
// Never spend a reservation, or a delivery which has yet to land.
export function takePair(s:RecoverySnapshot,item:Supply){
  const {stock,protectedStock}=streetStock(s,item);
  if(stock-protectedStock<2)return false;
  const stores=s.homestead!.distribution!.stores,bin=stores[streetPort];
  if(stock===2)delete bin[item];else bin[item]=stock-2;
  if(!Object.keys(bin).length)delete stores[streetPort];
  return true;
}
