import { allowed, type Partner } from '../escort/Handover';
import type { StreetEscort,EscortOutcome } from '../escort/StreetEscort';
import type { PlayerController } from '../player/PlayerController';
import type { RecoveryController } from '../recovery/world/RecoveryController';
import { secondAction,type Ending } from './SecondRun';
import type { Reading } from './Reading';
import {deployment,partnerName} from './Dispatch';

type Button=[string,()=>void];
export interface CrewHooks{
  guide():boolean;
  astra():boolean;
  controlled():Partner;
  say(text:string):void;
  eligible():boolean;
}
export class SecondShift{
  private get record(){return this.world.state.secondRun;}
  private get crew(){return this.driver.crew;}
  private get atPost(){return this.hooks.eligible()&&this.driver.near(this.player.position);}
  get ready(){return !this.record||this.record.stage==='ready';}
  get goal(){
    return this.crew?'次班 · 调度与协同':!this.record?'重读票根 · 开启次班':
      this.ready?'次班 · 到候车牌接班':this.record.stage==='kitchen'?'回后厨 · 隔夜饭':'重读后厨回信';
  }
  constructor(private world:RecoveryController,private player:PlayerController,
    private driver:StreetEscort,private reader:Reading,private hooks:CrewHooks,
    private pin:()=>void,private ticket:()=>void,private roster:()=>void){}
  private save(action:Parameters<typeof secondAction>[2]){
    if(secondAction(this.world.state,this.world.inTrial,action))this.world.saveNow();
  }
  private allowed(p:Partner){return allowed(p,this.hooks.guide(),this.hooks.astra());}
  private track(){
    if(!this.record)this.save({type:'prepare',partner:'solo'});
    this.pin();this.reader.close();
  }
  canInteract(){
    if(this.crew)return this.hooks.eligible()&&this.crew.canCheck(this.player.position);
    return this.ready&&this.atPost;
  }
  open(){
    if(this.crew)return this.board();
    if(!this.record&&!this.atPost)return this.ticket();
    if(!this.ready)return this.kitchen();
    this.invite();
  }
  invite(){
    if(!this.ready)return this.kitchen();
    if(this.atPost)return this.choose();
    this.reader.page('次班　/　旧城背街','从队尾看',[
      '铆钉｜最后一个人踩过，我才知道这板子翘不翘。',
      this.world.state.lastRun?.detail==='box'?'阿米娅认出了工具箱上那种窄窄的检修标签。':'阿米娅想起那对新轴承。现在，连车轮都不等他了。',
      '回到暖窗西侧候车牌，按 F 整备。次班要把检修的人也带回去。'
    ],[['追踪次班候车牌',()=>this.track()],['重读首趟票根',this.ticket]]);
  }
  // Escape before departure cancels staging. Only the departure button starts the clock.
  private cancelStaging=()=>{
    if(this.crew&&!this.driver.status.elapsed)this.driver.reset(this.player);
  };
  private choose(){
    const list:Button[]=[];
    const current=this.crew?.partner??this.record?.partner;
    for(const id of ['guide','astra','solo'] as const){
      if(!this.allowed(id))continue;
      list.push([partnerName(id)+(current===id?' · 当前':''),()=>{
        if(!this.allowed(id))return this.choose();
        if(this.crew)this.crew.partner=id;
        else if(!this.atPost||!this.driver.startSecond(id))return this.reader.close();
        this.save({type:'prepare',partner:id});
        this.board();
      }]);
    }
    if(this.crew)list.push(['返回调度',()=>this.board()]);
    else list.push(['重读首趟票根',this.ticket]);
    this.reader.page('次班　/　选择同行方式','把前队交给谁',[
      '阿米娅｜今天我走在最后。要是我停下了，你们记得回头看一眼。',
      ...(this.hooks.guide()?['管理员接管电台，每 10 秒牵制一名近车敌人。']:[]),
      ...(this.hooks.astra()?['Astra 从前队支援，每 8 秒发射一枚星矢。']:[]),
      '也可独自折返。收到呼叫后，跳起或滑翔到检修板上方观察盾后，落地按 F 接应铆钉。',
      this.crew?'换班保留技能冷却、部署点和车灯。':'选定后进入暂停整备。尚未同行的角色不会出现在这里。'
    ],list,'story',undefined,this.cancelStaging);
  }
  private board(message=''){
    const h=this.crew;
    if(!h)return;
    h.controlled=this.hooks.controlled();
    const panel=deployment(h,this.driver.status,()=>this.board(),()=>this.choose(),kind=>{
      const ok=this.driver.command(kind,this.player);
      this.board(ok?(kind==='rescue'?'护灯已就绪，下一次袭击将被拦下。':'合击命中。'):'16 米内没有视线通畅的目标，协同已保留。');
    });
    const s=this.driver.status;
    this.reader.page('次班　/　战术暂停 · '+s.lamps+' 灯 · '+Math.ceil(150-s.elapsed)+' 秒','街口调度',
      [message||(!s.elapsed?'先布岗，再发车。关闭取消整备。听到呼叫后，回检修板旁按 F。':
        h.waiting?'车在等你。先回检修板旁落地，按 F 接应。':'回车打开终端，随时调整部署。')],
      [[s.elapsed?'继续护送':'次班发车',()=>this.reader.close()],['撤回整队',()=>{
        this.driver.reset(this.player);this.finish('left');
      }]],'story',panel,this.cancelStaging);
  }
  inspect(){
    const h=this.crew;
    if(!h||!this.canInteract()||!h.check(this.player.position))return;
    const note=h.partner==='guide'?'管理员｜前面交给我。刚才我说了三次“收到”。可后面没人说过“我到了”。':
      h.partner==='astra'?'一道蓝光贴着铁板亮起来，照出了盾卫脚边的空隙。':
      h.flank?'铆钉｜你落地啊，我这次算你也过了！':'阿米娅把手电转了个方向，照亮铆钉还没查的半块板。';
    this.reader.page('次班　/　桥下的接缝','等一句回话',[
      '阿米娅｜我在这儿等您。收好工具，我们一起走吧。',
      '铆钉｜你要在后面等，我还得等你先走。',
      '手电晃了晃她的鞋。阿米娅低头看见自己正踩在他要检查的那条缝上。',
      '阿米娅｜……啊。对不起。',note,
      '离铆钉六米内，陪他向东过线。协同满三格后，可以合击破盾或留给车尾护灯。'
    ],[['一起走',()=>this.reader.close()],['查看调度',()=>this.board()]]);
  }
  finish(result:EscortOutcome){
    const h=this.driver.handover;
    if(result==='success'&&h){
      this.save({type:'arrive',result:{partner:h.partner,lamps:this.driver.status.lamps,link:h.linked??null,flank:h.flank}});
      return this.kitchen();
    }
    if(result==='down')return this.hooks.say('次班已撤回 · 复归后回候车牌整备');
    this.reader.page('次班　/　全队撤回','再点一次名',[
      result==='timeout'?'收车铃响了。人和车都要过线，才算到站。':result==='loss'?'最后一盏灯灭了。下次可以把协同留给车尾。':'街坊们从侧巷回到了亮处。',
      '阿米娅｜铆钉先生？','铆钉｜在。手电也在。','首趟票根与同行选择已保留。'
    ],[[this.atPost?'重新整备':'追踪次班候车牌',()=>this.invite()],['暂离',()=>this.reader.close()]]);
  }
  private kitchen(){
    const r=this.record;
    if(!r||r.stage==='ready')return;
    const ending=r.stage==='closed'?r.ending:null;
    const options:Button[]=ending?[[ending==='ask'?'重读 · 粉笔':'重读 · 手套',()=>this.ending(ending)]]:
      [['给晚饭添一站',()=>this.ending('ask')],['挽起袖子洗锅',()=>this.ending('wash')]];
    if(ending)options.push(['旧城排班',this.roster]);
    options.push(['重读首趟票根',this.ticket]);
    this.reader.page('次班抵达　/　树庭东街 · '+r.lamps+' 灯','隔夜饭',[
      r.link==='rescue'?'车灯晃了一下，伸过来的一双手稳稳地护住了它。':
        r.link==='counter'?'合击的余光熄灭了。铆钉合上手电。':r.flank?'她落地时的影子掠过铁板。铆钉朝她抬了抬手。':'铆钉把手电塞进工具箱，慢慢跨过白线。',
      r.partner==='guide'?'阿米娅｜管理员，我们到了。两个人，都到了。':r.partner==='astra'?'白线边，第三点星光终于落下。':'最后一个脚步声也停了。',
      '禾穗坐在门槛上，一边膝盖托着一只饭盒。阿米娅把两只盒子接了过来。',
      '阿米娅｜禾穗小姐，这一份是您给铆钉先生留的吗？',
      '铆钉｜我跟她说了，我那份给她吃。','禾穗｜巧了。',
      '两只盒沿在手里碰了一下。阿米娅扑哧一声笑了。锅盖突然响了，禾穗又要站起来。'
    ],options);
  }
  private ending(ending:Ending){
    this.save({type:'choose',ending});
    const ask=ending==='ask';
    this.reader.page('次班　/　后厨回信',ask?'有人反对':'今晚的办法',ask?[
      '阿米娅｜我们能不能也给这顿饭留一点时间？就写在这儿。','铆钉｜添一站。叫收工。',
      '禾穗｜万一我又没赶上呢？一街的人站在雨里，等我洗锅？',
      '阿米娅｜那我可以先来。等您收炉，我就把锅……',
      '禾穗轻轻从她指间抽走了那截粉笔。','禾穗｜阿米娅，你也总有一天来不了吧。'
    ]:[
      '阿米娅｜我来吧。能给我留一点锅巴吗？',
      '禾穗在门槛上坐足了一顿饭的工夫。等阿米娅洗到第三只锅，锅巴已经凉透了。',
      '第二天，她在水槽边找到了落下的手套。洗干净了，里朝外，里面塞着一小块新烤的锅巴。',
      '禾穗的字条｜趁热。明天不用来了。'
    ],[['收好回信',()=>this.reader.close()],['旧城排班',this.roster]]);
  }
}
