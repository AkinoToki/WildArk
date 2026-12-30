import { projectPoint, siteRegion, type RegionId } from '../../world/WorldRegistry';
import {streetMap} from '../../ui/StreetMap';
import { benefits,credit,household,remaining,requests,type Request } from '../sim/neighborhood';
import { firstHome,buildingBill } from '../sim/firstHome';
import { blockedWork,stationSupply } from '../sim/guestWork';
import { enclosed, templates, type StudioHouse } from '../sim/studio';
import { homeLevel,inHome,localFeet } from '../world/HomePassage';
import { shift } from '../world/Neighbors';
import { zones } from '../sim/roomAir';
import { wellbeing } from '../sim/living';
import { flat } from '../sim/homestead';
import type { RecoverySnapshot,Vec3Like } from '../sim/types';

export function occupiedRoom(s:RecoverySnapshot,feet:Vec3Like,kit:readonly StudioHouse[],region?: RegionId){
  const all=[...(s.homestead?.studios??[]),...kit].filter(p=>enclosed(p.design));
  const home=all.find(p=>(!region || region===siteRegion(p.at) || kit.includes(p)) && inHome(p,feet));
  return {all,home,level:home?homeLevel(home,feet):0};
}
function key(cmd:string,title:string,disabled=false,hot=false) {
  return `<button type="button" data-book="${cmd}" ${disabled?'disabled':''} class="${hot?'highlight':''}">${title}</button>`;
}
export function householdBar(s:RecoverySnapshot){
  const h=s.homestead!,n=h.neighbors;
  const left=n&&remaining(n,s.header.tick);
  const label=n?.ticket?(left?'配送中 · '+Math.ceil(left/10)+' 秒':'回执已送到'):
    h.stops[1].restored?'旧城邻里委托':'从一间带床的小屋开始';
  return `<div class="wa-book-strip"><b>住宅与邻里</b><span>${benefits(n)||label}</span>${key('open','查看家事簿　↗',false,true)}</div>`;
}
export function houseBook(s:RecoverySnapshot,feet:Vec3Like,kit:readonly StudioHouse[],talk?:Request,confirm?:Request,region?:RegionId){
  const h=s.homestead!,n=h.neighbors??household(),lit=h.stops[1].restored;
  const {home,level,all}=occupiedRoom(s,feet,kit,region);
  const supply=stationSupply(s);
  const stats=home?wellbeing(home,level,zones(home.design,level).index(localFeet(home,feet))):undefined;
  const bill=(small:boolean)=>buildingBill(h,firstHome(small).design,feet)
    .map(c=>c.gap?'<em>'+c.name+' 缺 '+c.gap+' · '+c.source+'</em>':c.name+' ×'+c.need).join('　');
  const receipt=n.ticket,wait=remaining(n,s.header.tick);
  const tasks=(['supper','repair'] as const).map(k=>{
    const r=requests[k],worker=shift(s,k),lack=blockedWork(s,home,level,k);
    const have=k==='supper'?'随身 '+h.cargo.grain+' · 柜内 '+(h.locker?.grain??0):
      '07 背包 · 铁锭 '+supply.fe+' / 路基砖 '+supply.brick;
    return `<article data-client="${k}" class="${talk===k?'speaking':''}">
      <div class="wa-job-top"><b>${r.person}</b>　${worker.activity} <span>已办 ${n[k]}${n[k]?' · '+(k==='supper'?'供餐台开张':'检修台已修好'):''}</span></div>
      <h3>${r.title}</h3><p>「${worker.line}」</p>
      <strong>${r.cost}</strong>　·　${r.ticks/10} 秒　·　邻里券 +${r.points}
      <p>${have}</p>
      ${confirm===k&&!lack?`${k==='repair'?streetMap('repair'):''}<p>交付即扣料，发出后无法撤回。</p><div>${key('cancel','取消')}${key('send-'+k,'确认交付',false,true)}</div>`:
        `<div>${key('ask-'+k,lack||'准备交付',!!lack,!lack)}
        ${k==='repair'?key('yard','标记 07'):key('plant','种高畦')}</div>`}</article>`;
  }).join('');
  const buff=[benefits(n),s.ecology?.buffTicks?'行粮 +15% · '+Math.ceil(s.ecology.buffTicks/10)+'秒':'',
    home?.rain?.bath?.freshTicks?'清爽 · '+Math.ceil(home.rain.bath.freshTicks/10)+'秒':''].filter(Boolean).join('　');
  return `<section class="wa-house-book">
    <div class="wa-book-title"><div><small>WILDARK　/　HOME　 40</small><h2>家事簿</h2></div>
    <strong>邻里券　${credit(n)}</strong>${key('map','‹ 踏勘地图')}</div>
    ${receipt?`<div class="wa-receipt"><b>${requests[receipt.kind].title}</b>
      ${wait?'配送还需 '+Math.ceil(wait/10)+' 秒 · 退出菜单继续计时':'回执已送到 · 邻里券 +'+requests[receipt.kind].points}
      ${key(wait?'resume':'collect',wait?'返回世界':'签收回执',false,true)}</div>`:''}
    ${s.secondRun?.stage==='closed'?`<div class="wa-receipt">旧城轮班 · 已送达 ${n.shifts??0} 趟　每趟 +1 券 · 暖食期间签班可带 2 格协同　Enter › 主线排班</div>`:''}
    <div class="wa-book-grid">
    <article class="wa-base"><small>01　/　住处</small>
      <h3>${home?templates[home.design.kind]+'　'+(level+1)+'F':'我的住宅 · '+all.length+' 栋'}</h3>
      ${stats?'<p>舒适度 '+stats.score+' · '+stats.advice+'</p><div>'+key('edit','装修本屋')+'</div>':
        all.length?'<div>'+all.map(p=>key('visit-'+p.id,templates[p.design.kind]+' '+p.id+' · '+Math.round(flat(feet, projectPoint(p.at, siteRegion(p.at), region)))+' m')).join('')+'</div>':''}
      <p>轻居 · 床与餐桌　${bill(true)}</p><p>炉边 · 加暖炉和餐边柜　${bill(false)}</p>
      <div>${key('compact','预演轻居')}${key('full','预演炉边')}</div>
      <p>不接水电也能睡眠和吃麦粥。预演不扣料。</p>
    </article>
    <article class="wa-travel"><small>02　/　出发前</small>
      <h3>${buff||'今天想去哪儿？'}</h3>
      <p>床边休息恢复生命和技力。睡足 10 秒，疾跑 +10% 持续 90 秒，舒适度达到 70 时延长到 120 秒。</p>
      <p>桌边按 ← → 选麦粥，消耗 1 份谷物，疾跑 +15% 持续 60 秒。洗浴后的清爽能提高舒适房间里的休息效率。</p>
      <p>疾跑增益取最高值，离线不计时。</p>
      ${lit?key('redeem',n.fed?'暖食生效中':'兑面包 · 2 券 / 暖食 60 秒',!!n.fed||credit(n)<2):''}
    </article>
    ${lit?tasks:'<article class="wa-lock"><h3>旧城来客</h3>修复旧城暖窗后，即可送餐或修缮站台。<div>'+key('map','去读街角来信')+'</div></article>'}
    </div>
    <p>在住宅内备货，出门后仍可签收。07 成品在洗矿产线领取，请为修缮预留原件。无租金，无逾期损失。</p>
    </section>`;
}
