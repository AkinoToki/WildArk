import type { Study } from './Study';
import './reading.css';
type Option=[string,()=>void];

/** Both readers share one native focus boundary. Replacing a page never resumes play. */
export class Reading {
  private el=document.createElement('dialog');
  private kind?:'study'|'story';
  get current(){return this.el.open ? this.kind : undefined;}
  constructor(private toggle:(open:boolean)=>void){
    this.el.id='wa-reading';
    this.el.setAttribute('aria-labelledby','wa-page-title');
    this.el.onkeydown=e=>e.stopPropagation();
    this.el.oncancel=e=>{e.preventDefault();this.dismiss();};
    document.body.append(this.el);
  }
  private onDismiss?:()=>void;
  private dismiss(){
    this.onDismiss?.();
    this.close();
  }
  close(){
    if(!this.current)return;
    this.onDismiss=undefined;
    this.el.close();
    this.toggle(false);
  }
  page(label:string,title:string,lines:string[],options:Option[],kind:'study'|'story'='story',extra?:HTMLElement,onDismiss?:()=>void){
    this.onDismiss=onDismiss;
    this.kind=kind;
    const dlg=this.el;
    dlg.innerHTML='<header><small></small><button aria-label="关闭">×</button></header><h2 id="wa-page-title" tabindex="-1"></h2><article></article><footer></footer>';
    dlg.querySelector('small')!.textContent=label;
    dlg.querySelector('button')!.onclick=()=>this.dismiss();
    const heading=dlg.querySelector('h2')!;
    heading.textContent=title;
    for(const line of lines){
      const p=document.createElement('p');
      const i=line.indexOf('｜');
      if(i>0){
        const b=document.createElement('b');
        b.textContent=line.slice(0,i);
        p.append(b);
      }
      p.append(line.slice(i+1));
      dlg.querySelector('article')!.append(p);
    }
    if(extra)dlg.querySelector('article')!.append(extra);
    for(const [text,click] of options){
      const btn=document.createElement('button');
      btn.textContent=text; btn.onclick=click;
      dlg.querySelector('footer')!.append(btn);
    }
    if(!dlg.open){this.toggle(true); dlg.showModal();}
    heading.focus({preventScroll:true});
  }
  study(log:Study){
    const data=log.report();
    const redraw=()=>this.study(log);
    const buttons:Option[]=log.recording ? [['停止记录',()=>{log.stop();redraw();}]]
      : data ? [] : [['开始本次记录',()=>{log.start();this.close();}]];
    if(data)buttons.push(['导出 JSON',()=>{
      const a=document.createElement('a');
      a.download='WildArk-Study.json';
      a.href=URL.createObjectURL(new Blob([JSON.stringify(log.report(),null,2)],{type:'application/json'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    }],['清除本次记录',()=>{log.discard();redraw();}]);
    buttons.push(['返回',()=>this.close()]);
    this.page('PRTS　/　LOCAL ONLY','试玩记录',[
      data ? (log.recording?'记录中':'已停止')+'　'+Math.floor(data.ms/1000)+' 秒　·　场景 '+(data.fps??'—')+' FPS' : '默认关闭。开始后只统计本次前台游玩的操作次数、界面停留、首次达成时间和帧率。首趟另记节奏、换边时机、最长操作间隔、停车时长与结果。',
      '不采集输入文字、身份信息或存档内容。数据只留在页面内，不会自动上传。刷新或关闭页面会清空。',
      '进入游戏后，按回车打开终端，可停止、导出或清除记录。'
    ],buttons,'study');
  }
}
