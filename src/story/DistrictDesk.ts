import type {RecoveryController} from '../recovery/world/RecoveryController';
import {team,civicAction,demand,period,projects,streetPort,workTicks} from '../recovery/sim/district';
import {districtSources,sendDistrict} from '../recovery/sim/districtDispatch';
import {residents} from '../recovery/sim/roster';
import type {Reading} from './Reading';

const time=(n:number)=>Math.ceil(n/10)+' 秒';
type Button=[string,()=>void];
export class DistrictDesk {
  constructor(private world:RecoveryController,private reader:Reading,private back:()=>void,private market:()=>void){}
  open(notice=''){
    const s=this.world.state,d=s.district,done=d?.built??0,project=projects[done],crew=team(s);
    if(!s.clockout?.tomorrow||this.world.inTrial)return;
    const panel=document.createElement('div');
    panel.className='wa-roster wa-civic';
    function note(label:string,message:string){
      const line=document.createElement('p'),b=document.createElement('b');
      b.textContent=label;line.append(b,'　',message);panel.append(line);
    }
    const refresh=(ok:boolean)=>{if(ok)this.world.saveNow();this.open(ok?'':'安排有变，请核对最新班表和物流线路。');};
    const act=(action:Parameters<typeof civicAction>[2])=>refresh(civicAction(s,this.world.inTrial,action));
    const elapsed=(d?.elapsed??0)%period;
    const options:Button[]=[];
    if(notice)note('提示',notice);
    note('街坊值班',!d?.enabled?'自主排班已停。开启后每班值守 20 秒，轮休 10 秒。':
      crew?'炉房 · '+residents[crew.kitchen]+'　东巷 · '+residents[crew.east]+'　巡检 · '+residents[crew.inspect]:
      '交班休息，距下一班还有 '+time(period-elapsed)+'。');
    if(crew)note('距轮休',time(workTicks-elapsed)+'　住宅工单优先。手动签班时暂停施工。');
    const strip=document.createElement('ol');
    projects.forEach((p,i)=>{
      const li=document.createElement('li');
      li.className=i<done?'done':i===done?'now':'';
      li.textContent=(i<done?'已建 ':('0'+(i+1)+' '))+p.name;strip.append(li);
    });
    panel.append(strip);
    if(project){
      const {stock,protectedStock,incoming,gap}=demand(s);
      const work=d?.work??0;
      note(project.name,project.result+'。'+(work?'已领料，施工 '+Math.floor(100*work/workTicks)+'%':
        (d?.approved?'已授权':'待同意')+' · 开工一次领用暖窗仓'+project.goods+' × 2，不动背包。'));
      if(!work){
        note('暖窗仓',project.goods+' '+stock+'　留存 '+protectedStock+'　在途 '+incoming+'　缺口 '+gap);
        for(const r of s.homestead?.distribution?.routes??[]){
          if(r.to!==streetPort||r.item!==project.item)continue;
          if(r.flight)note('线路 '+r.id,r.flight.amount+' 件在途，约 '+time(r.flight.duration-r.flight.elapsed)+' 后到站。');
          else if(r.enabled)note('线路 '+r.id,r.repeat?'已开通循环供货。':'单趟待发，等待库存或空闲运力。');
        }
        if(gap){
          const sources=districtSources(s);
          for(const c of sources){
            if(c.error){note(c.name,c.error);continue;}
            const btn=document.createElement('button');
            btn.textContent='调拨 · '+c.name+' → 暖窗 × '+c.amount+'　'+Math.ceil(c.distance)+' m';
            btn.onclick=()=>refresh(sendDistrict(this.world.state,this.world.inTrial,c.plan.from));
            panel.append(btn);
          }
          note('调拨','点击即开单趟线路。可先在 07 寄存物资，或用 Shift+L 查看和调整已有线路。');
        }
        if(d?.approved)options.push(['撤销领用',()=>act('cancel')]);
        else if(d?.enabled)options.push(['同意领用',()=>act('approve')]);
      }
    }else{
      note('共用早餐摊','已开张，按锅下单。去红白篷或长椅旁按 F 吃粥。');
      options.push(['早餐摊',this.market]);
    }
    note('世界时间','关窗后计时。暂停排班保留施工进度，已发货物仍会送达。');
    options.push(d?.enabled?['暂停排班',()=>act('pause')]:['开启自主排班',()=>act('start')],
      ['回到班表',this.back],['返回世界',()=>this.reader.close()]);
    this.reader.page('暖窗　/　旧城复苏　'+done+' / 3　·　暂停','街坊的交班簿',[],options,'story',panel);
  }
}
