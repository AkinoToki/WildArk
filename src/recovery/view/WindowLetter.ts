import { projectPoint, siteRegion, type RegionId } from '../../world/WorldRegistry';
import { commission, reply, windowName, grainCost, windowPost } from '../sim/oldTown';
import { flat, stations, type HomesteadState, type Structure, recipes } from '../sim/homestead';
import type { RecoverySnapshot, Vec3Like } from '../sim/types';

/** The card reads the real pack, never a second task counter. */
export function windowLetter(s:RecoverySnapshot, h:HomesteadState, feet:Vec3Like, region?:RegionId) {
  const post=h.stops[1], grain=h.cargo.grain, stock=s.ecology?.stock.grain??0;
  const active=h.windowRoute, distance=Math.round(flat(feet,projectPoint(windowPost,'whitecove',region))), ready=grain>=grainCost;
  const action=(id:string,caption:string,selected=false)=>
    `<button type="button" data-window="${id}" aria-pressed="${selected}">${caption}</button>`;
  const clue = post.restored ? '复苏回报　双份补给 · 新旧引路风灯自动装上麦穗灯罩'
    : ready ? '送往树庭以东的暖窗。F 取补给，冷却期间按 F 交粮。'
    : active==='store' ? s.rewards.firstIrrigation ? '07 检修台 → 林田厨房。播种、浇水后收割，可在这里调拨。' : '先给 07 首泵通水，或改种高畦。'
    : '建高畦，按 F 浇水收割。普通收成 2 份，五米内种花，充分授粉可收 4 份。';
  return `<section class="wa-town" data-lit="${post.restored}">
    <header><small>${post.restored?'旧城回信':active?'已接取':'街角来信'}</small><b>${windowName}</b>
    <span>${post.restored?'已点灯':'随身谷物 '+grain+' / '+grainCost}　·　${distance} m</span></header>
    <p>${post.restored?reply:commission}</p><div>${clue}</div>
    <footer>${post.restored? action('visit','重访暖窗')+action('lantern','建同款风灯') :
      (ready ? action('deliver','追踪交付') : action('garden','高畦种植',active==='garden')+
      action('store','林田调拨',active==='store')+
      (s.rewards.firstIrrigation && stock ? action('pack','装入 '+Math.min(grainCost-grain,stock)+' 份谷物'):'')+
      (active==='garden'?action('plot','选址种田'):''))+
      (active&&!ready?action('follow','追踪并出发'):'')}</footer></section>`;
}

export function supplyTip(h:HomesteadState, kind:Structure, feet:Vec3Like, region?:RegionId) {
  const cost:Partial<typeof h.cargo>=recipes[kind].cost;
  const key=(Object.keys(cost) as (keyof typeof h.cargo)[]).find(k=>h.cargo[k]<cost[k]!);
  if(!key)return '';
  const source=key==='metal'?stations[1]:key==='seed'||key==='wood'?stations[0]:undefined;
  return source ? `O 标记${source.name} · ${Math.round(flat(projectPoint(source,siteRegion(source),region),feet))} m · 可取${(source.yield as Partial<typeof h.cargo>)[key]}${key==='metal'?' 铁件，也可调拨工业成品':''}`
    : key==='brick'?'去 07 洗矿场领取路基砖，再调拨到行囊。':'';
}
