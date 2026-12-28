import type { RecoveryController } from '../recovery/world/RecoveryController';
import type { Handover } from '../escort/Handover';
import {availableTables,invite,rest,type Door,type Supper,type Tomorrow} from './Clockout';
import type {Reading} from './Reading';

type Button=[string,()=>void];
export const ticketLine='发车 √　到站 √　卸完 √　收车 √　收工 √';
export const arrangements={bread:'提前取餐',table:'站台轮桌',home:'借桌一晚'};

export class LastBell {
  constructor(private world:RecoveryController,private reader:Reading,private open:()=>void,private guide:()=>boolean){}
  private get s(){return this.world.state;}
  private get c(){return this.s.clockout!;}
  offer(){
    const s=this.s,r=s.roster!;
    const buttons:Button[]=[['提前取餐',()=>this.choose('bread')],['站台轮桌',()=>this.choose('table')]];
    const homes=availableTables(s);
    if(homes.length)buttons.push(['借桌一晚',()=>this.reader.page('住宅　/　一次邀请','今晚请进',[
      '只借用同层有完好餐桌和座椅的封闭房间。不会取柜里的东西。若改建后桌椅不可用，就改在公共站台。'
    ],[...homes.slice(0,3).map(p=>['借用住宅 '+p.id,()=>this.choose('home',p.id)] as Button),['返回',()=>this.offer()]])]);
    buttons.push(['稍后再说',()=>this.reader.close()]);
    this.reader.page('暖窗　/　第八场','收工站',[
      r.reply==='gentle'?'禾穗摊开手。阿米娅挑开最后一个绳结，轻轻揉平了掌心里那三张纸。':'阿米娅把三张单子并排钉上候车牌，把自己答应过的时间挨个念了一遍。',
      '阿米娅｜这三个班，我不能再这样答应了。东巷，我可以守到第二声铃。到时谁来接我？',
      r.repaired||r.broken?'学会验板的岗员举手说，只能来一趟。她在他名字后面端端正正写下「一趟」。':'铆钉在第一栏画了支箭。走在坡上的人回个灯，他就和车一起回来。',
      '禾穗｜最后一锅得提前出。再有人来，谁跟人家说没有了？','铆钉｜我说。',
      '禾穗｜上回连那只跟车的鸟，你都给盛了半碗。',
      '两种公共安排都不需要材料。定好晚餐后，再签一班，送最后一趟车回家。'
    ],buttons);
  }
  private choose(kind:Supper,home:number|null=null){
    if(invite(this.s,this.world.inTrial,kind,home))this.world.saveNow();
    if(!this.s.clockout)return this.offer();
    this.reader.page('收工站　/　'+arrangements[kind],kind==='bread'?'半块也算':kind==='table'?'谁洗最后一只碗':'只借今晚',
      kind==='bread'?[
        '晚来的客人掰走一半，把另一半放回篮子里。篮底的小块头朝不同的方向，像一群歇脚的鸟。',
        '阿米娅｜要是收车时最像小鸟的那块还在……能留给我吗？'
      ]:kind==='table'?[
        '禾穗｜洗碗的写最前面。上趟洗过的，这趟坐里面。',
        '阿米娅在第一格写了个左耳旁。禾穗咳了一声。她把那两笔描成了一只耳朵，又添一只。',
        '阿米娅｜这是今天不用洗碗的人。','禾穗｜画小点儿，旁边也给我留块地方。'
      ]:[
        '铆钉把门上的「请进」改成了「今晚请进」。','禾穗｜下回还在这儿？',
        '阿米娅｜下回先敲门吧。我在家里练琴，同一个地方已经拉错四天了。',
        '门外立刻响了两下。','阿米娅｜今天还没开始练呢！'
      ],[['安排最后一班',this.open]]);
  }
  threshold(h:Handover){
    const answer=(door:Door)=>{
      if(!h.atDoor||h.door)return;
      h.door=door;h.atDoor=false;this.reader.close();
    };
    this.reader.page('暖窗　/　第二声之后','末班车还没到',[
      '第二声铃时，岗员从她手里接过了东巷的灯。','接班的岗员｜我以为您起码会再叮嘱一遍。','阿米娅｜我也是这么以为的。',
      h.plan?.route==='steps'?'接班的人举起检修票。那张票塞不进缝里，可以走了。':
        h.shattered?'折断的挡板旁，岗员指了指外侧那条路。':'沿街的手电光绕过弯，稳稳地照了回来。',
      '车头已经看得见了。绳子只剩下一小截，另一截系在车尾，走在最后的人够得着。',
      '街坊｜车都回来了，还不关门呀？','选好后，跟车和巡检员一起越过白线。'
    ],[['请再等一等',()=>answer('waited')],['让禾穗看看队尾',()=>answer('quiet')]]);
  }
  returnPage(){
    const c=this.c;
    const answer=(v:Tomorrow)=>{
      if(rest(this.s,this.world.inTrial,v))this.world.saveNow();
      this.epilogue();
    };
    this.reader.page('第三声铃　/　'+c.lamps+' 灯到站','进来吧',[
      c.door==='quiet'?'禾穗看向车尾，替她说出了那句话。禾穗说，末班车还没到。':'阿米娅｜请再等一等。末班车还没到。',
      '车轮过线。铆钉指着线外最后一只鞋。阿米娅踮起脚才发现，原来是他自己的。他故意把脚抬高了一点，放进线里，才去拉绳。',
      '铃响的同时，搪瓷勺碰了一下碗沿。阿米娅在亲手添的第五个方框里落下了一个勾。',ticketLine,
      c.fallback?'原先的餐桌已经不能用了。大家把饭盒拿回了公共站台。':
      c.supper==='bread'?'面包小鸟还在。禾穗给它点了两颗芝麻眼睛。阿米娅决定先吃尾巴。':c.supper==='table'?'满桌汤碗一起往左晃。铆钉用脚勾住垫桌脚的工具箱。':'门外排起了队。每个人都轻轻敲了两下门。',
      '禾穗｜阿米娅，明晚还来吗？','阿米娅｜明天轮到我休息了。东巷已经……','禾穗｜我知道。我问你来不来吃饭。'
    ],c.tomorrow?[['重读尾声',()=>this.epilogue()]]:[['来，我想坐窗边',()=>answer('seat')],['后天还可以来吗',()=>answer('far')]]);
  }
  epilogue(){
    const c=this.c;
    this.reader.page('尾声　/　树庭','窗边的椅子',[
      c.tomorrow==='seat'?'第二天，阿米娅来早了。禾穗隔着玻璃，让她先去树庭等。她乖乖把挽到一半的袖子放了下来。':'阿米娅走了很远。以前飞过许多次的山坡，草里藏着小小的蓝花。回来时门缝里有张字条，写着「后天也开」。',
      '斜放的椅子歪得正好。从这里坐着，就能看见回来的人。',
      this.guide()?'管理员｜那说定了。两个人，都得休假。':'阿米娅｜不用转接小队。今天只是想和大家说，我在这边很好。……嗯，真的在休假。',
      '旧票被抚平了。五个勾下面，多出一行没画方框的小字。','票根｜阿米娅，你坐里面。'
    ],[['回到旧城',this.open],['收好票根',()=>this.reader.close()]]);
  }
}
