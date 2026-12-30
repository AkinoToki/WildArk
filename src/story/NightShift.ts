import {routes,stopBudget,warningSeconds,type Pace} from '../escort/route';
import {residents} from '../recovery/sim/roster';
import {bench,bowls,canServe,counter,stall} from '../recovery/sim/market';
import {ticketLine} from './LastBell';
import { RosterDesk } from './RosterDesk';
import {SecondShift,type CrewHooks} from './SecondShift';
import type { PlayerController } from '../player/PlayerController';
import type { RecoveryController } from '../recovery/world/RecoveryController';
import { StreetEscort,escortPost,type EscortOutcome } from '../escort/StreetEscort';
import { projectPoint } from '../world/WorldRegistry';
import { routeReading } from '../ui/FieldRoute';
import { remember,type Keepsake } from './LastRun';
import type { Study } from './Study';
import type { Reading } from './Reading';

interface Hooks extends CrewHooks{
  track(goal:'post'|'garden'|'store'):void;
}

// Condensed from docs/narrative/LastRun.wa. Dialogue never solves a physical
// objective or supplies grain. Battle outcomes only come from StreetEscort.
export class NightShift{
  private card=document.createElement('section');
  private pinned=false;
  private second:SecondShift;
  private rota:RosterDesk;
  get movingRivet(){
    const h=this.driver.crew;
    return !!h&&(!h.plan||h.plan.crew.inspect==='rivet');
  }
  get escorting(){return !!this.driver.crew;}
  private stepsShown=false;
  private pace:Pace='bend';
  private lastCue='';
  private lastText='';
  private get s(){return this.world.state;}
  private get record(){return this.s.lastRun;}
  get lit(){return !!this.s.homestead?.stops[1].restored;}
  get active(){return this.driver.active;}
  get complete(){return this.record?.stage==='arrived';}
  get goal(){
    if(this.rota.unlocked)return this.rota.goal;
    return this.complete?this.second.goal:this.active?'首趟护车 · 查看战况或撤回':
      !this.record?'序章 · 收听公共频段':!this.lit?'为暖窗备齐四份谷物':'到暖窗以西的候车牌发车';
  }
  constructor(app:HTMLElement,private world:RecoveryController,private player:PlayerController,
      private reader:Reading,private study:Study,private hooks:Hooks){
    this.driver=new StreetEscort(player.physics);
    const pin=()=>{
      this.hooks.track('post');
      this.pinned=true;
    };
    this.second=new SecondShift(world,player,this.driver,reader,hooks,pin,()=>this.ticket(),()=>this.rota.invite());
    this.rota=new RosterDesk(world,player,this.driver,reader,hooks,pin,()=>this.second.open());
    this.card.id='wa-night-shift';
    this.card.className='wa-objective';
    this.card.hidden=true;
    this.card.innerHTML='<div class="wa-mission-title"><small>E-03</small><b></b><span></span></div><div class="wa-trip-strip" hidden><i></i></div><div class="wa-trip-order" hidden></div><div class="wa-night-line"></div><div class="wa-night-tip"></div>';
    app.querySelector('#wa-hud')!.append(this.card);
  }
  private driver:StreetEscort;
  reset(){
    this.driver.reset(this.player);
    this.unpin();
    this.card.hidden=true;
  }
  unpin(){this.pinned=false;}
  resume(){
    this.pinned=this.lit && this.s.secondRun?.stage!=='kitchen';
  }
  private commit(action:Parameters<typeof remember>[2]){
    if(remember(this.s,this.world.inTrial,action))this.world.saveNow();
  }
  interact(){
    const h=this.driver.crew;
    if(h?.plan)return this.rota.inspect(h);
    if(this.escorting)return this.second.inspect();
    if(this.rota.marketStop)return this.rota.market.open();
    if(this.rota.unlocked)return this.rota.invite();
    this.open();
  }
  open(){
    if(this.rota.unlocked&&(this.s.roster||this.rota.atPost))return this.rota.invite();
    if(this.complete)return this.second.open();
    if(this.active){
      const s=this.driver.status;
      return this.reader.page('旧城夜班　/　暂停','首趟护车',[
        '车灯 '+s.lamps+'/3　·　第 '+s.wave+' 波　·　'+Math.floor(s.progress*100)+'%',
        (s.pace==='bend'?'转弯线':'原直线')+' · 跟车 '+routes[s.pace].radius+' 米内 · 还可停车约 '+Math.max(0,Math.ceil(stopBudget(s)))+' 秒',
        '按 Q 对准来敌，试试冻结、束缚或把它们推开。红圈收紧前打断袭击。',
        '撤回会保留暖窗与发车选择。重新载入时从候车牌整备。',
        '桥洞岗　'+(s.guard?'已部署':'未部署')+' · '+(s.guardRemaining?'冷却 '+Math.ceil(s.guardRemaining)+' 秒':'就绪'),
      ],[['继续护送',()=>this.reader.close()],[s.guard?'撤下桥洞岗':'部署桥洞岗',()=>{
        const guard=this.driver.togglePost();
        if(guard!==undefined && this.record?.detail)this.commit({kind:'park',detail:this.record.detail,guard});
        this.open();
      }],['全队撤回',()=>{
        this.driver.reset(this.player);this.finish('left');
      }]]);
    }
    if(!this.record)return this.prologue();
    if(this.atPost())return this.atSign();
    this.objective();
  }
  private prologue(){
    this.study.mark('radio');
    this.reader.page('序章　/　高原外勤 · 公共频段','关门以前',[
      '第三遍听见那三声轻响，阿米娅才摘下一边耳机。值班员伸手去拆电池。她轻轻拦了一下。',
      '阿米娅｜请再等一等。前两回，最后一下都比这回快一点。',
      '她屈起手指，在送话器上也轻轻敲了三下。',
      '禾穗｜哎！你听见啦？',
      '阿米娅｜嗯，听得很清楚。这里是罗德岛，我是阿米娅。请问，您那边需要什么帮助吗？',
      '禾穗｜树庭东街，桥头有根灯杆。底下还有没有人？',
    ],[['接听',()=>this.reply()],['跳到当前目标',()=>this.accept()]]);
  }
  private reply(){
    this.reader.page('序章　/　树庭东街','晚到几点',[
      this.hooks.guide()?'管理员｜我这边只能看见杆顶。桥把底下挡住了。':'阿米娅往崖边走了几步。灯杆露出一点尖，下面全让断桥遮住了。',
      '阿米娅｜我可以过去。要是有人在等，您想让我捎句什么话？',
      '禾穗｜就说……今天晚一点关门。',
      '阿米娅｜好。那，晚到几点呢？',
      '听筒里传来衣袖擦过话筒的沙沙声。那人小声问旁边的人。',
      '禾穗｜咱们那趟车，最后是哪天开的？'
    ],[['记下地址',()=>this.accept()]]);
  }
  private accept(){
    this.commit({kind:'listen'});
    if(this.complete)return this.ticket();
    if(this.atPost())return this.atSign();
    this.objective();
  }
  private track(goal:'post'|'garden'|'store'){
    this.hooks.track(goal);
    this.pinned=goal==='post';
    this.reader.close();
  }
  private objective(){
    if(!this.lit){
      const grain=this.s.homestead?.cargo.grain??0;
      this.reader.page('前篇　/　给旧城留一盏灯','面包房想再开一次炉',[
        '禾穗｜路上碰到面粉袋，别捡。那是我拿来堵漏的。',
        '随身谷物　'+grain+' / 4',
        grain>=4?'到旧城暖窗按 F 取补给，再按 F 交粮。灯亮以后，去西边的候车牌。':
        '在平地按 I 预览高畦，F 浇水。五米内种花可增收，生息能催长。也可以修复首泵，在林田种植，按 O 从库里调拨。'
      ],[[grain>=4?'追踪暖窗':'追踪高畦种植',()=>this.track('garden')],
        ['追踪林田调拨',()=>this.track('store')],['重听广播',()=>this.prologue()]]);
    }else this.reader.page('旧城夜班　/　首趟','末班车还没到',[
      '隔了几天再来，阿米娅特意往桥底下站了站。果然，隔着老远也看得见灯罩里的那截麦穗。',
      '暖窗已亮。沿铁轨向西约九米，找到候车牌，落地按 F。'+(this.record?.detail?'上次选的饭盒或车把线索、岗位安排都保留了。':'')
    ],[['追踪候车牌',()=>this.track('post')],['重听广播',()=>this.prologue()]]);
  }
  private get inTown() {
    const region = this.player.physics?.frame?.region;
    return !region || region === 'whitecove';
  }
  private atPost(){
    return this.inTown && this.hooks.eligible() && this.lit && !this.complete && !this.world.inTrial && this.driver.near(this.player.position);
  }
  private atSign(){
    if(this.record?.detail)return this.plan(this.record.detail);
    this.reader.page('旧城暖窗　/　候车牌','两只空饭盒',[
      ...(this.s.homestead?.neighbors?.repair?['铆钉在新修的踏板上跳了两下。没响。他满意地又跳了一下。']:[]),
      '旧站牌翻了个面，上头新写了三个大字，末班车。阿米娅沿着生锈的轨道往远处张望。',
      '铆钉｜再往回看一点。对。再低一点。',
      '阿米娅｜啊……是这辆呀。',
      '禾穗｜车替他们拉东西。人呢，看见灯就知道该跟上了。',
      '禾穗把两只空饭盒塞进车底。盒盖上各贴着一张快洗烂的纸。'
    ],[['分清两只饭盒',()=>this.detail('box')],['握住车把',()=>this.detail('handle')]]);
  }
  private detail(detail:Keepsake){
    const box=detail==='box';
    this.reader.page('旧城暖窗　/　推车旁',box?'两张纸条':'做得太顺了',box?[
      '第一只写着「收炉以后再盛」。第二只用的是裁下来的检修标签。',
      '铆钉｜末车过后，回来取。看不清了吧？昨晚下雨。',
      '阿米娅｜那……今天先别收这两只盒子。到站以后，我再来问问。'
    ]:[
      '车往前溜了半步。阿米娅两手往回一收，小车就乖乖停下了。',
      '铆钉｜以前走到一半就卡住，正好让人喘一口气。',
      '禾穗｜还能让人赶上。',
      '她低头去捆饭盒。绳结明明已经打好了，她又打了一个。'
    ],[['看清两条来路',()=>this.plan(detail)]]);
  }
  private plan(detail:Keepsake){
    const bend=this.pace==='bend', timing=routes[this.pace];
    const depart=(guard:boolean)=>{
      if(!this.atPost()||!this.driver.start(guard,this.pace))return this.reader.close();
      this.commit({kind:'park',detail,guard});
      this.lastCue='';
      this.study.mark('depart');
      this.study.startTrip(this.pace,guard);
      this.reader.close();
    };
    const previous=this.record?.detail;
    this.reader.page('首趟整备　/　桥洞 A · 东巷 B','谁守哪一头',[
      previous?'上次选择　'+(this.record?.guard?'桥洞牵制岗':'独自护车')+'　·　'+(previous==='box'?'饭盒':'车把'):
        '阿米娅｜刚才在坡上，我还让大家都看着车头。站在这里才知道，得有人看着您身后。',
      '第一声守桥洞，第二声转向东巷，最后两头都会来。桥洞岗每 20 秒牵制一名敌人。按 Q 锁定，在红圈收紧前打断。',
      bend?'转弯线｜从围挡北侧绕行。沿金色箭头跟车，青圈外停车，累计超过 30 秒就赶不上了。':'原直线｜沿旧轨直行，出圈停车。三分钟到时收车。',
      '行车 '+timing.duration+' 秒　·　时限 '+timing.limit+' 秒　·　跟车 '+timing.radius+' 米',
      '保住一盏灯就能到站。离车超过 25 米持续 10 秒将撤回。'
    ],[['设桥洞岗发车',()=>depart(true)],['独自护车',()=>depart(false)],
      [bend?'切到原直线 · 150 秒':'切到转弯线 · 105 秒',()=>{
        this.pace=bend?'classic':'bend';this.plan(detail);
      }],['稍后再来',()=>this.track('post')]]);

  }
  private ticket(){
    const r=this.record!;
    const marked=!!this.s.clockout?.door;
    this.reader.page('旧站台　/　抵达 · '+r.lamps+' 盏灯',marked?'五个勾':'票根上少了一行',[
      r.lamps===3?'三盏灯依次越过白线。铆钉一脚抵住轮子，给跟车的人让路。':'阿米娅按住铆钉伸向裂灯罩的手，先把自己的手帕垫在了他手心。',
      r.detail==='box'?'两只饭盒还在最外面。':'她松开了车把。这回，小车稳稳地停下了。',
      '阿米娅｜铆钉先生？',
      '管线底下伸出一只手。',
      '铆钉｜正好，劳驾把手电递下来。末车过完，我再走一遍。',
      marked?ticketLine:'发车 √　到站 √　卸完 √　收车 √　　□',
      marked?'票根｜阿米娅，你坐里面。':'最后那个方框是阿米娅添的。半天，笔尖也没点下去。',
      ...(!this.s.secondRun?['下一趟｜回头接应铆钉。可独行，或带上已招募的管理员。击败奇点首领后可请 Astra 守前队。']:[])
    ],[['收好票根',()=>this.reader.close()],[this.second.ready?'下一趟 · 从队尾看':'次班 · 隔夜饭',()=>this.second.invite()],['重听广播',()=>this.prologue()]]);
  }
  private finish(result:EscortOutcome){
    const success=result==='success';
    this.commit({kind:'finish',lamps:success?this.driver.status.lamps:0});
    this.pinned=!success;
    this.study.mark(success?'arrival':'retreat');
    this.study.endTrip(result,this.driver.status);
    if(success)return this.ticket();
    if(result==='down')return this.hooks.say('已撤回 · 复归后到候车牌重新整备');
    this.reader.page('旧城夜班　/　撤回','空车也算一趟',[
      result==='loss'?'最后一盏灯灭了。':result==='timeout'?(this.driver.status.pace==='bend'?'停车超过 30 秒，错过了收车铃。下次留在青圈里。':'收车铃响了，小车还没能赶到。'):'大家离车太远，决定先回到亮处。',
      '阿米娅｜走侧巷！前面的人两两结伴。铆钉先生，您带路。我断后。',
      '回到炉边，禾穗举着勺子点名。点到最后，勺子还举着。',
      '阿米娅｜还少谁？','禾穗｜你呀。你说了自己断后，就不肯往亮处站站？',
      '阿米娅｜对不起，让您担心了。……加上我，都回来了。'
    ],[[this.atPost()?'重新整备':'追踪候车牌',()=>this.atPost()?this.atSign():this.track('post')],['暂离',()=>{this.unpin();this.reader.close();}]]);
  }
  tick(dt:number,formal:boolean){
    const h=this.driver.crew;
    if(h)h.controlled=this.hooks.controlled();
    if(!h)this.stepsShown=false;
    const wasDoor=h?.atDoor,wasRelieved=h?.relieved;
    const wasWaiting=h?.waiting,wasFlank=h?.flank,charge=h?.charge;
    const r=this.s.secondRun;
    const parked=this.s.roster?.lamps||(r&&r.stage!=='ready'?r.lamps:this.record?.lamps);
    const end=this.driver.update(dt,this.player,!formal || !this.inTown || !this.lit ? 'hidden':this.complete?'complete':'ready',parked,this.complete&&(this.second.ready||this.rota.unlocked));
    if(h){
      if(h.plan&&h.shattered&&this.s.roster?.route==='crate')this.rota.broke();
      if(end){
        this.pinned=end!=='success';
        return h.plan?this.rota.finish(end):this.second.finish(end);
      }
      if(!wasRelieved&&h.relieved&&h.plan)this.hooks.say('第二声铃 · '+residents[h.plan.crew.east]+'接管东巷，协同 +1');
      if(h.plan?.route==='steps'&&h.checked&&!this.stepsShown){
        this.stepsShown=true;this.hooks.say('西侧踏板已铺平 · 巡检员自行验板，继续跟车');
      }
      if(!wasDoor&&h.atDoor)this.hooks.say('车头到了，队尾还没过线 · 回车旁按 F');
      if(!wasWaiting&&h.waiting)this.hooks.say(h.plan?(h.plan.route==='bypass'?'行人先过 · 去旧轨北侧黄标按 F 回灯':'巡检员在等你 · 黄标处按 F 交接'):'铆钉还在队尾 · 回黄标处按 F 接应。跳到板上方可观察盾后。');
      if(!wasFlank&&h.flank)this.hooks.say('高处侦察 · 桥洞盾卫露出破绽');
      if(charge!==3 && h.charge===3)this.hooks.say('协同就绪 · 回车进入主线调度，选择合击或护灯');
      return;
    }
    if(this.active||end)this.study.trackTrip(this.driver.status,this.player.position.x-this.driver.cart.x);
    if(end)return this.finish(end);
    if(!this.active)return;
    const s=this.driver.status;
    const cue=s.warning??'';
    if(cue && cue!==this.lastCue){
      this.hooks.say((this.hooks.guide()?'管理员 · ':'阿米娅 · ')+(
        cue==='bridge'?'第一声铃！看车尾，桥下有动静。':cue==='alley'?'第二声铃，转向车头！东巷还有一队。':'两面都有！别追远，留意盾卫。'));
    }
    this.lastCue=cue;
  }
  claimsF(){
    if (!this.inTown) return false;
    if(this.rota.canAnswer())return true;
    if(this.rota.unlocked&&!this.active)return !!this.rota.marketStop||this.rota.atPost;
    return this.complete?this.second.canInteract():!this.active&&this.atPost();}
  show(visible:boolean,near:boolean,yaw:number){
    const running=this.active;
    this.card.hidden=!visible || !(near||running||(this.pinned&&this.lit));
    if(this.card.hidden)return;
    const h=this.driver.crew;
    const tail=h&&!h.atDoor&&!h.pedestrians&&(h.waiting || (h.checked&&h.rivet.x<121.5&&!h.walking&&!h.keepingPace));
    const market=!running&&near&&this.rota.marketStop;
    const meal=!running && !near && this.pinned && canServe(this.s)
      ? bowls(counter(this.s))&&!this.s.homestead?.neighbors?.fed ? bench : stall : undefined;
    const target=market||meal|| (tail?h.meeting:running?this.driver.cart:escortPost);
    const {distance,direction}=routeReading(this.player.position,projectPoint(target,'whitecove',this.player.physics?.frame?.region),yaw);
    const s=this.driver.status;
    const text=meal?['暖窗开市','留碗 '+bowls(counter(this.s)),(meal===bench?'长椅用餐':'共用早餐摊')+' · '+direction+' '+distance+' m','到达后按 F · J 改道']:market?['暖窗开市','留碗 '+bowls(counter(this.s)),market===stall?'F　共用早餐摊':'F　长椅用餐','开锅 · 分餐 · 补粮']:h ? [
      (h.plan?.last?'收工班 ':h.plan?'轮班 ':'次班 ')+s.wave+'/3','◆'.repeat(s.lamps)+'◇'.repeat(3-s.lamps),
      s.awayRemaining<10?'撤回 '+Math.ceil(s.awayRemaining)+' 秒':
      (h.atDoor?(near?'F 等队尾':'靠近车旁 · '+distance+' m'):h.pedestrians?'行人过街 · 等待 '+Math.ceil(h.pedestrians)+' 秒':near?(h.plan?(h.plan.route==='bypass'?'F 回灯放行':'F 验板交接'):'F 接应铆钉'):(tail?(h.plan?(h.waiting?'去黄标':'等巡检员'):'找铆钉'):s.progress>=1?'靠近终点':s.striking?'打断袭击':s.waiting?'回到车旁':'跟车')+' · '+direction+' '+distance+' m')+' · '+Math.ceil(h.limit-s.elapsed)+'秒',
      (h.relieved?'东巷已接防':'部署 '+h.dp)+'　'+(h.reserve?'护灯中':'协同 '+h.charge+'/3')+'　↵ 调度'
    ]:running ? [
      '首趟 '+s.wave+'/3', '◆'.repeat(s.lamps)+'◇'.repeat(3-s.lamps),
      Math.floor(100*s.progress)+'% · 余 '+Math.ceil(routes[s.pace].limit-s.elapsed)+' 秒 · '+direction+' '+distance+' m',
      s.awayRemaining<10?'即将撤回 · '+Math.ceil(s.awayRemaining)+' 秒':
      s.waiting?'回到 '+routes[s.pace].radius+' m 内 · 还可停 '+Math.max(0,Math.ceil(stopBudget(s)))+' 秒':
      s.striking?'红圈收紧 · 立即打断！':
        '来敌 '+s.threats+(s.guard?'　桥洞岗 '+(s.guardRemaining?Math.ceil(s.guardRemaining)+'s':'就绪'):'　独自护车')+'　↵ 调度'
    ]:this.rota.unlocked?['旧城轮班','',near?'F　查看班次':'候车牌 · '+direction+' '+distance+' m',this.rota.status]:this.complete?['次班 · 从队尾看','',near?'F　次班整备':'候车牌 · '+direction+' '+distance+' m','护送铆钉和手推车到站']:['末班车还没到','',near?'F　查看候车牌':'候车牌 · '+direction+' '+distance+' m',near?'首趟护车 · 可先整备':'沿暖窗西侧旧轨走 · J 改道'];
    const bar=this.card.querySelector<HTMLElement>('.wa-trip-strip')!;
    const order=this.card.querySelector<HTMLElement>('.wa-trip-order')!;
    bar.hidden=order.hidden=!running;
    if(running){
      const warning=warningSeconds(s);
      const directive=h
        ? h.atDoor?'白线前停车 · 等最后一个人':h.pedestrians?'步行分流 · 礼让行人':
          h.waiting?(h.plan?.route==='bypass'?'去北侧黄标 · 回灯放行':(h.flank?'已看清盾后':'上方侦察可破盾')+' · 折返接应'):
          h.relieved&&h.plan?(h.door?'牵好绳子 · 一起过线':residents[h.plan.crew.east]+'守东巷 · 照看队尾'):
          h.checked?(h.rivet.x>=121.5?'队尾已到 · 送车过线':h.walking||h.keepingPace?'巡检员已跟上':'回头靠近巡检员 · 6 m 内'):
          h.plan?(h.barrier?'东巷挡板 · 可拦截一次':h.shattered?'挡板已拦截 · 等待交接':h.plan.route==='steps'?'西侧踏板 · 自动验板':'步行分流 · 留意黄标'):'守住前队 · 等待铆钉呼叫'
        : s.waiting?'车已停 · 回到跟车圈内':
          s.warning==='both'?'双向夹击 · '+warning+' 秒后':
          s.warning==='alley'?'转向车头 · 东巷 B　'+warning+' s':
          s.wave===3?'守住两头 · 留意盾卫':
          s.wave===2?'东巷 B · '+(s.pace==='bend'?'绕过围挡守车头':'守车头'):'桥洞 A · 守车尾';
      if(order.textContent!==directive)order.textContent=directive;
      (bar.firstElementChild as HTMLElement).style.transform='scaleX('+s.progress.toFixed(3)+')';
      this.card.classList.toggle('shift-alert',!!s.warning||!!h?.waiting||!!h?.atDoor);
    }
    const key=text.join('/');
    if(this.lastText!==key){
      this.lastText=key;
      this.card.querySelectorAll('b,span,.wa-night-line,.wa-night-tip').forEach((el,i)=>el.textContent=text[i]);
      this.card.classList.toggle('urgent',running&&(s.striking||s.waiting));
    }
    return {id:'lastRun',shortCode:'E-03',label:(meal??market)===bench?'长椅':meal||market?'早餐摊':tail?(h.plan?'交接':'铆钉'):running?'末班车':'候车牌',position:target,color:'#ffda65'};
  }
}
