import {streetMap} from '../ui/StreetMap';
import {MarketDesk} from './MarketDesk';
import {canServe,mealPlace} from '../recovery/sim/market';
import {DistrictDesk} from './DistrictDesk';
import {LastBell,arrangements} from './LastBell';
import type { PlayerController } from '../player/PlayerController';
import type { RecoveryController } from '../recovery/world/RecoveryController';
import { conflict, duty, exchangeCrew, freightLeft, jobs, jobsFor, newRoster, readyIn, residents, routes,
  type Resident,type Route,type Reply } from '../recovery/sim/roster';
import { stationSupply } from '../recovery/sim/guestWork';
import { credit,household } from '../recovery/sim/neighborhood';
import { allowed,type Handover,type Partner } from '../escort/Handover';
import type { StreetEscort,EscortOutcome } from '../escort/StreetEscort';
import type { CrewHooks } from './SecondShift';
import type { Reading } from './Reading';
import { deployment } from './Dispatch';
import { changeRoster } from './RosterActions';
import './roster.css';

type Button=[string,()=>void];
const labels={kitchen:'炉房收尾',east:'东巷接防',inspect:'末车巡检'};
const seconds=(ticks:number)=>Math.ceil(ticks/10)+' 秒';
export class RosterDesk {
  constructor(private world:RecoveryController,private player:PlayerController,
    private driver:StreetEscort,private reader:Reading,private hooks:CrewHooks,
    private pin:()=>void,private history:()=>void){
    this.market=new MarketDesk(world,player,reader,()=>this.district.open());
    this.district=new DistrictDesk(world,reader,()=>this.open(),()=>this.market.open());
    this.bellStory=new LastBell(world,reader,()=>this.open(),hooks.guide);
  }
  private district:DistrictDesk;
  readonly market:MarketDesk;
  get marketStop(){
    if(!this.world.inTrial&&canServe(this.s)&&this.hooks.eligible())return mealPlace(this.player.position);
  }
  private bellStory:LastBell;
  private get last(){return !!this.s.clockout&&!this.s.clockout.door;}
  canAnswer(){
    const h=this.driver.crew;
    return !!h?.atDoor&&this.hooks.eligible()&&this.player.position.distanceTo(this.driver.cart)<6;
  }
  private get s(){return this.world.state;}
  private get r(){return this.s.roster??newRoster();}
  get unlocked(){return this.s.secondRun?.stage==='closed';}
  get atPost(){return this.hooks.eligible()&&this.driver.near(this.player.position);}
  get goal(){
    if(this.driver.crew?.atDoor)return '回到车旁 · 等最后一个人';
    if(this.driver.crew?.plan)return '轮班护车 · 查看调度';
    if(this.s.clockout?.door&&!this.s.clockout.tomorrow)return '第三声铃 · 回答禾穗';
    if(this.r.reply&&!this.s.clockout)return '收工站 · 约定晚餐';
    if(this.s.clockout?.tomorrow&&this.r.stage==='closed')return '旧城复苏 · 街坊与票根';
    if(this.last&&this.r.stage==='draft')return '收工站 · 安排最后一班';
    return this.r.stage==='bell'?'暖窗 · 听收车铃':this.r.stage==='closed'?'收工回执 · 再排一班':
      this.r.stage==='booked'?this.status:'旧城排班 · 还差一块砖';
  }
  get status(){
    const r=this.r,t=this.s.header.tick,wait=readyIn(r,t),box=freightLeft(r,t);
    return r.stage==='booked'?(wait?'备勤中 · '+seconds(wait):'整队完毕 · 站牌发车'):
      box?'挡板在途 · '+seconds(box):r.shipped!==null?'挡板已到站':'旧城排班';
  }
  private act(a:Parameters<typeof changeRoster>[2]){
    if(!changeRoster(this.s,this.world.inTrial,a))return false;
    this.world.saveNow();return true;
  }
  invite(){
    if(this.s.roster)return this.open();
    this.reader.page('07 检修院　/　领料单','还差一块砖',[
      '铆钉摊开两张单子。站台踏板、东巷挡板。两张单子最后一行都写着一锭铁，一块路基砖。',
      '铆钉｜打个比方，要是今天只领得出这一块。',
      '阿米娅｜没领到砖的那边，今晚谁去？',
      '禾穗｜给你们送饭。别把我也算进去了，我看那两块板子都挺平的。',
      '阿米娅｜那就多抄一张。两边都领不到，我们先带人走外边。',
      '可以直接分流。领料须用 07 背包里的工业成品，住宅库存和已有工单不动。'
    ],[['打开排班表',()=>{this.act({type:'plan',crew:this.r.crew,route:'bypass'});this.open();}],['重读后厨回信',this.history]]);
  }
  open(){
    const r=this.r;
    if(this.canAnswer())return this.bellStory.threshold(this.driver.crew!);
    if(this.driver.crew?.plan)return this.tactics();
    if(this.s.clockout?.door&&!this.s.clockout.tomorrow)return this.bellStory.returnPage();
    if(r.stage==='bell')return this.bell();
    if(r.stage==='closed')return this.receipt();
    if(r.stage==='booked')return this.departure();
    const panel=document.createElement('div');
    panel.className='wa-roster';
    function row(title:string){
      const el=document.createElement('div'),b=document.createElement('b');
      b.textContent=title;el.append(b);panel.append(el);return el;
    }
    function note(text:string){
      const el=document.createElement('p');el.textContent=text;panel.append(el);
    }
    const button=(parent:Element,label:string,selected:boolean,change?:()=>void)=>{
      const b=document.createElement('button');
      b.textContent=label;b.disabled=!change;
      b.setAttribute('aria-pressed',String(selected));
      b.setAttribute('aria-label',parent.firstElementChild!.textContent+' '+label);
      if(change)b.onclick=()=>{change();this.open();};
      parent.append(b);
    };
    const n=this.s.homestead?.neighbors??household(),stock=stationSupply(this.s),t=this.s.header.tick;
    const rest=(Object.keys(residents) as Resident[]).find(p=>!duty(r.crew,p))!;
    for(const job of jobs){
      const el=row(labels[job]);
      for(const p of jobsFor[job]){
        const next=exchangeCrew(r.crew,job,p);
        button(el,residents[p],r.crew[job]===p,next?()=>this.act({type:'plan',crew:next,route:r.route}):undefined);
      }
    }
    note('本班轮空 · '+residents[rest]+'　可对调合适的岗位。一人一岗，工单另计。');
    note('禾穗备勤快 4 秒，巡防员守东巷缩短冷却，铆钉带队过线更快。');
    const lane=row('领料方式');
    for(const route of Object.keys(routes) as Route[]){
      button(lane,routes[route],route===r.route,()=>this.act({type:'plan',crew:r.crew,route}));
    }
    panel.insertAdjacentHTML('beforeend',streetMap(r.route));
    const box=freightLeft(r,t),wait=readyIn(r,t),busy=conflict(this.s,r.crew);
    const need=r.route==='steps'?!r.repaired:r.route==='crate'&&r.shipped===null;
    const lack=need&&(!this.s.rewards.firstIrrigation||!stock.fe||!stock.brick);
    const send=r.route==='crate'&&r.shipped===null;
    note(r.route==='steps'?(r.repaired?'踏板已修复，今后免领料。':'西侧踏板永久生效，巡检员自行验板。与家事簿的暖窗检修台分开领料。'):
      r.route==='crate'?'运输用时 12 秒。挡板只拦东巷一次撞击，撤回也不能复原。':'无需材料。人先行，车后走。听到呼叫后去黄标按 F 回灯。');
    const supply=row('07 背包');
    supply.className='wa-roster-stock';
    supply.append('铁锭 '+stock.fe+'　路基砖 '+stock.brick+'　'+(r.shipped!==null?(box?'在途 '+seconds(box):'挡板已签收'):''));
    if(lack)note('首泵通水后，在 07 洗矿压砖并领取成品。也可以先选步行分流。');
    if(busy)note(residents[busy]+'还有住宅工单。调换人选或在家事簿签收回执。');
    note('邻里券 '+credit(n)+'　'+(n.fed?'暖食生效 · 签班带 2 格协同':'家事簿兑面包后签班，可带 2 格协同'));
    const buttons:Button[]=[];
    if(this.s.clockout?.tomorrow)buttons.push(['旧城复苏',()=>this.district.open()]);
    if(r.reply&&!this.s.clockout)buttons.push(['收工站',()=>this.bellStory.offer()]);
    if(!lack&&send)buttons.push(['发货 · 扣铁锭和砖各 1',()=>this.confirm(true)]);
    if(!lack&&!busy&&!wait&&!send&&!(r.route==='crate'&&box))
      buttons.push([need?'铺西侧踏板并签班':'确认排班',()=>need?this.confirm(false):this.book()]);
    if(wait)note('轮休剩余 '+seconds(wait)+'，关闭窗口继续计时。');
    buttons.push([box?'返回世界等货':'返回世界',()=>this.reader.close()],['回看旧信',this.history]);
    this.reader.page('旧城　/　轮班 '+String(r.trips+1).padStart(2,'0')+'　·　暂停',this.last?'最后一班 · '+arrangements[this.s.clockout!.supper]:'收车前的三张单子',[],buttons,'story',panel);
  }
  private confirm(ship:boolean){
    this.reader.page('07　/　工业出库',ship?'发往东巷':'加铺西侧踏板',[
      '从 07 背包扣铁锭和路基砖各 1。确认后不退料。',
      ship?'关窗后开始运输。先走分流也可以，货到后留给下趟。':'修复记录长期保留，撤回后不用重新领料。'
    ],[['确认出库',()=>{if(!ship)return this.book();this.act({type:'ship'});this.open();}],['回去改单',()=>this.open()]]);
  }
  private book(){
    if(this.act({type:'book'}))this.pin();
    this.open();
  }
  private departure(){
    const r=this.r,wait=readyIn(r,this.s.header.tick);
    const options:Button[]=[];
    if(!wait&&this.atPost)options.push(['轮班发车',()=>{
      if(!this.atPost||this.r.stage!=='booked'||readyIn(this.r,this.s.header.tick))return;
      const p=this.s.secondRun!.partner;
      const partner=allowed(p,this.hooks.guide(),this.hooks.astra())?p:'solo';
      if(this.driver.startSecond(partner,{route:r.route,crew:{...r.crew},meal:r.meal,last:this.last}))this.reader.close();
    }]);
    options.push([wait?'返回世界备勤':'追踪候车牌',()=>{this.pin();this.reader.close();}],
      ['撤班改排',()=>{this.act({type:'cancel'});this.open();}]);
    this.reader.page('旧城　/　'+routes[r.route],this.status,[
      jobs.map(j=>labels[j]+' · '+residents[r.crew[j]]).join('　'),
      '窗口暂停计时。准备好后，在暖窗西侧的候车牌旁落地按 F 发车。',
      r.route==='steps'?'换手验板，不必折返。':r.route==='crate'?'挡板已送到东巷。听到呼叫后，回检修板按 F 交接。':'两把伞并排过不去。听到呼叫后，到旧轨北边黄标按 F 回灯。',
      ...(this.last?['最后一班 · 白线前车会停一次，回到车旁按 F 等最后一个人。']:[]),
      '桥洞执盾、东巷瞭望已经就位。按 Enter 进入主线调度。陪巡检员和车过线，120 秒内留一盏灯。'
    ],options);
  }
  private tactics(msg=''){
    const h=this.driver.crew!;
    const panel=deployment(h,this.driver.status,()=>this.tactics(),()=>{
      const list=(['solo','guide','astra'] as Partner[]).filter(p=>allowed(p,this.hooks.guide(),this.hooks.astra()));
      h.partner=list[(list.indexOf(h.partner)+1)%list.length];h.controlled=this.hooks.controlled();
      this.tactics(list.length===1?'尚无其他同行者。':'前队已交接。');
    },kind=>this.tactics(this.driver.command(kind,this.player)?(kind==='rescue'?'已预留护灯。':'合击命中。'):'目标被遮挡或超出射程。'));
    this.reader.page('轮班　/　战术暂停 · '+Math.ceil(h.limit-this.driver.status.elapsed)+' 秒',routes[h.plan!.route],
      [msg||(h.waiting?'先到黄标旁落地按 F。':'车灯 '+this.driver.status.lamps+' / 3　'+(h.shattered?'挡板已折断':h.barrier?'挡板就位':'跟紧巡检员'))],
      [['继续护送',()=>this.reader.close()],['撤回整队',()=>{this.driver.reset(this.player);this.finish('left');}]],'story',panel);
  }
  inspect(h:Handover){
    if(this.canAnswer())return this.bellStory.threshold(h);
    if(!this.hooks.eligible()||!h.check(this.player.position))return;
    const walk=h.plan!.route==='bypass';
    this.reader.page('旧城　/　交接',walk?'两把伞':'一张薄票',walk?[
      '坡口的手电闪了两下。两把伞并在一起，车轮停在了白线前。','巡检员｜看见了。先让他们走，等四秒，我们再推。'
    ]:['岗员把票往板缝里一送。铆钉的手伸到一半，又收回去了。','铆钉｜明天你来试。记得把票交给下一班。'],
      [['陪巡检员过线',()=>this.reader.close()]]);
  }
  broke(){
    if(this.act({type:'break'}))this.hooks.say('东巷挡板已折断 · 拦下一次冲撞。下趟可分流。');
  }
  finish(result:EscortOutcome){
    if(result==='success'){
      const h=this.driver.handover;
      if(this.act({type:'finish',lamps:this.driver.status.lamps,door:h?.door,route:h?.plan?.route}))this.open();
      return;
    }
    if(result==='down')return this.hooks.say('撤回 · 复归后回候车牌，排班保留');
    this.reader.page('轮班　/　未结算','再点一次名',[
      result==='loss'?'车灯全灭。试试把协同留给护灯。':result==='timeout'?'收车铃响了，巡检员也要过线。':'街坊们退回了站台。',
      '原班保留。已折断的挡板无法复原，可改走分流。'
    ],[['查看班次',()=>this.open()],['离开',()=>this.reader.close()]]);
  }
  private bell(){
    const r=this.r;
    const answer=(reply:Reply)=>{if(this.act({type:'answer',reply}))this.receipt();};
    this.reader.page('暖窗　/　到站 '+r.lamps+' 灯 · 邻里券 +1','剪断铃绳的人',[
      '收车铃只响了半声。禾穗手里还拿着剪面袋的剪刀。她把三张旧单子摊在新班表旁边。',
      '炉房收尾，东巷收岗，末车巡检。三张旧单子的替班栏，写的都是阿米娅。',
      '禾穗｜今晚要是罗德岛叫你回去呢？','阿米娅｜……我会回去。',
      '阿米娅｜我算过时间。只要每一班都准时，我就赶得上。可是，真有哪一班出了事，才需要人替班呀。',
      '铆钉｜干不完叫一声，我听见就回来了。','阿米娅｜那您就得在能听见我叫您的地方，等上整整一晚。',
      this.s.secondRun?.stage==='closed'&&this.s.secondRun.ending==='ask'?'半截粉笔还在窗边。那天她连几点都没来得及问。':'她摸到裹过锅巴的纸。原来「明天不用来了」不是客气话。'
    ],[['我来跟大家说',()=>answer('strike')],['让我看看您的手',()=>answer('gentle')]]);
  }
  private receipt(){
    const r=this.r;
    const options:Button[]=this.s.clockout?.tomorrow?[['旧城复苏',()=>this.district.open()],['重读第五格',()=>this.bellStory.returnPage()]]:[['收工站',()=>this.bellStory.offer()]];
    if(canServe(this.s))options.unshift(['早餐摊',()=>this.market.open()]);
    options.push(['再排一班',()=>{this.act({type:'next'});this.open();}],['回看旧信',this.history],['收好回执',()=>this.reader.close()]);
    this.reader.page('轮班回执　/　累计 '+r.trips+' 趟','最后半声铃',[
      r.reply==='strike'?'阿米娅把旧单子并排贴在候车牌上。她从第一张念起，念到自己的名字时，停了一下。':'禾穗伸开手，食指上还有一道绳印。阿米娅把那半截绳子收进了口袋。',
      '本趟 '+r.lamps+' 灯到站。邻里券余额 '+credit(this.s.homestead!.neighbors!)+'。可在家事簿兑暖食。',
      (r.repaired?'新踏板已铺好。':'站台仍需巡检。')+'已用挡板 '+r.broken+' 副。'+(r.shipped===null?'':this.status),
      '每班结束轮休 10 秒，关窗后继续计时。可以提前安排下一班。'
    ],options);
  }
}
