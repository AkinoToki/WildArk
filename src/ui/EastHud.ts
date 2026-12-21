import { courtHint } from '../east/CourtView';
import { siteNearby, stations, type WhaleTrail } from '../east/WhaleTrail';
import type { Tracking } from './FieldRoute';
import { epilogue, letters, nearReceiver, type Letters } from '../east/Letters';
import type { PlayerController } from '../player/PlayerController';
import './east.css';

export class EastHud {
  private readonly cue=document.createElement('div');
  private readonly note=document.createElement('aside');
  private timer=0;
  private readonly caption=document.createElement('div');
  private watching=false;
  private viewpoint?:'court'|'jib';
  constructor(private app:HTMLElement) {
    const hud=app.querySelector('#wa-hud')!;
    this.cue.className='wa-east-read';
    this.note.className='wa-east-letter';
    this.note.setAttribute('role','status');
    this.note.innerHTML='<small></small><b></b><p></p>';
    this.cue.hidden=this.note.hidden=true;
    hud.append(this.cue,this.note);
    this.caption.className='wa-watch-caption';
    this.caption.innerHTML='<small></small><strong></strong><span></span>';
    app.append(this.caption);
  }
  viewing(on:boolean,point?:'court'|'jib') {
    if(this.watching===on && this.viewpoint===point)return;
    this.viewpoint=point;
    if(on){
      this.caption.querySelector('small')!.textContent=point==='jib'?'07　/　SKY GARDEN':point?'07　/　WATER COURT':'07　/　SKY ROUTE';
      this.caption.querySelector('strong')!.textContent=point==='jib'?'雾海花园':point?'空中水庭':'云鲸过境';
      this.caption.querySelector('span')!.textContent='T 切换时段　·　'+(point?'F':'P')+' 或移动返回';
    }
    this.watching=on;
    this.app.classList.toggle('wa-watching',on);
  }
  reset() {this.cue.hidden=this.note.hidden=true;this.timer=0;}
  private show(label:string,title:string,text:string) {
    this.note.querySelector('small')!.textContent='07  /  '+label;
    this.note.querySelector('b')!.textContent=title;
    this.note.querySelector('p')!.textContent=text;
    this.timer=8;
  }
  update(dt:number,player:PlayerController,book:Letters,interact:boolean,canRead:boolean,
    grew:boolean,trail:WhaleTrail,changes:number,tracking:Tracking) {
    this.timer=Math.max(0,this.timer-dt);
    const standing=canRead && (player.locomotion==='grounded'||player.locomotion==='crouching');
    const index=standing ? letters.findIndex((_,i)=>nearReceiver(player.position,i)):-1;
    if(index>=0) {
      const text='F　'+(book.found.has(index)?'重读':'阅读')+' · '+letters[index].title;
      if(text!==this.cue.textContent) this.cue.textContent=text;
    }
    if(interact && index>=0) {
      const finished=book.complete;
      const page=book.read(player.position,standing)!;
      if(book.complete && !finished) {
        this.show(page.name+'　4 / 4','给明年的信 · 完',page.text+'　'+epilogue);
        this.timer=13;
      } else this.show(page.name+'　'+book.found.size+' / 4',page.title,page.text);
    }
    if(grew) this.show('树庭屋顶',book.complete?'给明年的信 · 完':'屋顶开花了',epilogue);
    if(changes && trail.complete) {
      this.show('候鲸航线　3 / 3','云鲸过境','三处航标都亮了。白崖上方，有一道长长的影子穿过云海。落地后按 P 观鲸。');
      this.timer=10;
    }
    const reading=index>=0 && this.timer<=0 && tracking!=='passage';
    const nearby=canRead && !reading && !player.chargeRatio && tracking!=='free'
      ? siteNearby(trail,player.position) : -1;
    const help=nearby>=0 && this.timer<=0 && tracking!=='passage';
    if(help){
      const text='候鲸　'+stations[nearby].hint;
      if(text!==this.cue.textContent)this.cue.textContent=text;
    }
    const seat=standing && !reading && !help && this.timer<=0 && !player.chargeRatio ? courtHint(player):'';
    if(seat && this.cue.textContent!==seat)this.cue.textContent=seat;
    this.cue.hidden=!reading && !help && !seat;
    this.note.hidden=this.timer<=0 || !canRead;
  }
}
