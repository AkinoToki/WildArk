import type {RecoveryController} from '../recovery/world/RecoveryController';
import type {PlayerController} from '../player/PlayerController';
import {bowls,canServe,counter,cookTicks,kitchenOrder,mealPlace,neighborsFed,walkTicks} from '../recovery/sim/market';
import {team,civicAction,demand,period,streetPort} from '../recovery/sim/district';
import {districtSources,sendDistrict} from '../recovery/sim/districtDispatch';
import {credit} from '../recovery/sim/neighborhood';
import {residents} from '../recovery/sim/roster';
import type {Reading} from './Reading';

type Button=[string,()=>void];
const sec=(ticks:number)=>Math.ceil(ticks/10)+' 秒';
export class MarketDesk{
  constructor(private world:RecoveryController,private player:PlayerController,private reader:Reading,private back:()=>void){}
  open(message=''){
    const s=this.world.state;
    if(this.world.inTrial||!canServe(s))return;
    const n=s.homestead!.neighbors!,m=counter(s),d=s.district!,crew=team(s);
    const here=mealPlace(this.player.position),ready=bowls(m),served=neighborsFed(m);
    const {stock,protectedStock,incoming,gap}=demand(s);
    const work=m?.work??0,left=m?.queued??0,phase=d.elapsed%period;
    const panel=document.createElement('div');
    panel.className='wa-roster wa-civic wa-market';
    const row=(label:string,text:string)=>{
      const el=document.createElement('p'),b=document.createElement('b');
      b.textContent=label;el.append(b,'　',text);panel.append(el);
    };
    const options:Button[]=[];
    const commit=(ok:boolean,note='')=>{
      if(ok)this.world.saveNow();
      this.open(ok?note:'安排有变，请再看一眼交班簿。');
    };
    const act=(a:Parameters<typeof kitchenOrder>[2],note:string)=>commit(
      kitchenOrder(this.world.state,this.world.inTrial,a,this.player.position),note);
    const offer=(label:string,fn:()=>void)=>{
      const b=document.createElement('button');
      b.textContent=label;b.onclick=fn;panel.append(b);
    };
    if(message)row('暖窗',message);
    row(!d.enabled?'排班已停':crew?residents[crew.kitchen]+' 当值':'轮休中',!d.enabled?'开启自主排班后继续。':
      !crew?'下一班还有 '+sec(period-phase):phase<walkTicks?'正在赶来，'+sec(walkTicks-phase)+' 后到岗':
      work?'熬粥中，还需值守 '+sec(cookTicks-work):!left?'等一张新单。':ready===2?'先把架上的粥分了再开火。':
      stock-protectedStock<2?'等暖窗仓收齐谷物。':'备料齐了，关窗开火。');
    const strip=document.createElement('ol');
    for(const text of ['待开锅 '+left,'留碗 '+ready+' / 2','已招待 '+served+' 人']){
      const li=document.createElement('li');li.textContent=text;li.className='done';strip.append(li);
    }
    panel.append(strip);
    if(ready){
      if(!here)row('到摊用餐','去暖窗北侧红白篷或西侧长椅旁按 F。');
      else if(n.fed)row('暖食生效中','还剩 '+sec(n.fed)+'，无法叠加。');
      else options.push(['吃一碗',()=>act('eat','暖食 60 秒，疾跑加快 15%。趁热签班可带 2 格协同。')]);
      options.push(['请街坊吃一碗',()=>act('share',served===2?'第三只空碗送回来了。街坊在棚前挂起了新旗。':'值夜的街坊捧走了热粥。')]);
    }
    row('邻里券 '+credit(n),'每招待 3 人得 1 券，还差 '+(3-served%3)+' 人。首次达成挂上开市旗。');
    row('摊单','每锅用公共仓谷物 ×2，值守 8 秒。街坊和你各一碗，留满两碗暂停。');
    if(!d.enabled)options.push(['开启自主排班',()=>commit(civicAction(s,this.world.inTrial,'start'))]);
    if(!left&&!work){
      offer('订一锅 · 2 谷物',()=>act('one','已记一锅，开火时领料。'));
      offer('订三锅 · 共 6 谷物',()=>act('three','按锅领料。缺粮时等下一批到站。'));
    }else if(left)offer('撤销待开 '+left+' 锅',()=>act('cancel','已撤销未开火的订单。已领料的这锅照常煮完。'));
    row('暖窗仓','谷物 '+stock+'　留存 '+protectedStock+'　在途 '+incoming+'　下一锅缺 '+gap);
    for(const r of s.homestead?.distribution?.routes??[]){
      if(r.to!==streetPort||r.item!=='grain')continue;
      if(r.flight)row('线路 '+r.id,'还有 '+sec(r.flight.duration-r.flight.elapsed)+' 到站。');
      else if(r.enabled)row('线路 '+r.id,r.repeat?'循环补货中':'单趟待发');
    }
    if(gap){
      const choices=districtSources(s);
      for(const c of choices){
        if(c.error){row(c.name,c.error);continue;}
        offer((c.reuse?'再发':'调拨')+' · '+c.name+' × '+c.amount,()=>
          commit(sendDistrict(this.world.state,this.world.inTrial,c.plan.from),'已安排一趟补粮。撤单不会召回货物。'));
      }
      if(!choices.length)row('补粮','可在 07 寄存谷物，或按 Shift+L 查看到货线路。');
    }
    options.push(['交班簿',this.back],['返回世界',()=>this.reader.close()]);
    this.reader.page('树庭东街　/　暖窗开市　·　暂停','共用早餐摊',[],options,'story',panel);
  }
}
