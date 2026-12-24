import { minePowered,mineCount,canResetMine } from '../sim/mineCircuit';
import { areaNames,excerpts,ending,mineHint,mineArea,mineMeter,stationNames } from '../world/MineGuide';
import { destinations,mapRoads,mapBridge,type MineRoute,turnDegrees } from '../world/MineRoute';
import type { Vec3Like } from '../sim/types';
import type { RecoveryController } from '../world/RecoveryController';
import './mine.css';

const set=(e:Element,t:string)=>{if(e.textContent!==t)e.textContent=t;};
const table:[
  keyof typeof areaNames,number,number,string
][]=[
  ['A',84.8,-36,'实验室'],['B',109,-38,'天车栈道'],['C',146,-36,'卷扬站'],
  ['Y',81.5,-14,'初见台'],['H',103,-9,'井心'],['D',156,-12,'货梯'],
  ['G',87,10,'旧矿轨'],['F',115,12,'暗河滩'],['E',146,10,'泵房'],
];
// One metre in the SVG is one metre of world X/Z. The marker and heading
// never consume trigger results or expose a fast-travel interface.
function plan(x:number,z:number,yaw:number,active:string,solved:string,bridge:boolean,route?:MineRoute){
  const line=route && !route.arrived ? 'M'+x+' '+z+'L'+route.path.map(v=>v.x+' '+v.z).join('L'):'';
  const overlay=line ? '<path class="wm-trace" d="'+line+'" stroke="#142a31" stroke-width="2.16"/>'+
    '<path d="'+line+'" stroke="#ffbf52" stroke-width="1.2" stroke-linecap="round"/>':'';

  const pins=table.map(([k,u,v,n])=>{
    const target=route?.target===k;
    const col=target?'#ffcb67':solved.includes(k)?'#72f6d5':active===k?'#ffce64':'#e0e7e2';
    const labelY=v< -30?5.93:v>0?6.12:5.88;
    return '<g transform="translate('+u+' '+v+')">'+
      (target?'<circle fill="none" r="3.16" stroke="#ffcb67" stroke-width=".35"/>':'')+
      '<circle r="2.41" fill="'+col+'" stroke="#11232b" stroke-width=".36"/>'+
      '<text y=".98" font-size="2.78" fill="#12222c" font-weight="900">'+k+'</text>'+
      '<text y="'+labelY+'" fill="'+col+'" stroke="#15282f" stroke-width=".85" paint-order="stroke">'+n+'</text></g>';
  });
  return '<svg viewBox="56 -49 116 76" role="img" aria-label="上北下南，蓝绿色显示已确认的站点，黄色标记当前位置和朝向" xmlns="http://www.w3.org/2000/svg">'+
    '<defs><pattern id="wa-mgrid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5V0H5" fill="none" stroke="#34535a" stroke-width=".13"/></pattern></defs>'+
    '<path fill="url(#wa-mgrid)" d="M56 -49h116v76H56z"/>'+
    '<g fill="#233e46" stroke="#46636b" stroke-width=".2">'+
    '<path d="M77 -43h21v15H77z M132 -43h31v11H132z M132 8h31v9H132z M77 6h22v11H77z M151 -16h12v8h-12z M99 -13h8v8h-8z M77 -16h18v6H77z"/>'+
    '<path d="M111 -35h3v22h4V1h-7v-10h-2v-18h2z" fill="#14272e"/></g>'+
    '<g stroke-width="1.24" stroke-linejoin="round" stroke="#87aeb7" fill="none">'+
    '<path d="'+mapRoads+'"/>'+
    '<path d="M90 -13.34L95 -12.95" stroke="#15282f" stroke-width="3.1"/><path d="M90 -13.34L94.42 -13" stroke="#afc5cb"/>'+
    '<path d="'+mapBridge+'" stroke="'+(bridge?'#64f1cf':'#d3964c')+'" stroke-dasharray="'+(bridge?'none':'1.4 1.28')+'"/>'+
    overlay+'</g>'+
    '<g text-anchor="middle" font-size="2.68" font-weight="650" font-family="system-ui,sans-serif">'+
    '<text x="66" y="-39" fill="#a6cbd6">白晶洞</text><text x="125.2" y="-15.8" fill="#749ca7" font-size="2.14">采掘机</text>'+
    '<text x="166.5" y="-39" fill="#cedbd8">N</text><path d="M166.5 -45l-1.17 3.95 1.17-.7 1.17.7z" fill="#dbe6de"/>'+
    pins.join('')+'</g><g transform="translate('+Math.max(60,x)+' '+z+') rotate('+(-yaw*180/Math.PI)+')">'+
    '<circle r="2.59" stroke="#ffce50" fill="none" stroke-width=".45"/><path fill="#ffe269" d="M0 -4.7L1.84 1.75 0 .93 -1.84 1.75Z" stroke="#18252a" stroke-width=".43"/></g></svg>';
}

export class MinePanel {
  private root=document.createElement('section');
  private map=document.createElement('section');
  private transit=document.createElement('section');
  private place:HTMLElement;
  private advice:HTMLElement;
  private steps:HTMLElement;
  private lamps:HTMLElement[];
  private nav:HTMLElement;
  private arrow:HTMLElement;
  private meter:HTMLElement;
  private status:HTMLProgressElement;
  private action:HTMLElement;
  private reveal=false;
  constructor(app:HTMLElement,private recovery:RecoveryController) {
    this.root.className='wa-mine-info';
    this.root.innerHTML='<header><b></b><kbd>5　井图</kbd></header><div><i>A 称重</i><i>C 制动</i><i>E 排水</i><strong></strong></div>'+
      '<div class="wm-nav"><span aria-hidden="true"><svg viewBox="0 0 18 18"><path d="M9 1 16 16 9 12 2 16Z" fill="currentColor"/></svg></span><b></b><small></small></div>'+
      '<section class="wm-meter" hidden><div><span></span><b></b></div><progress max="100"></progress></section>'+
      '<p></p><aside role="status" hidden></aside>';
    this.root.hidden=this.map.hidden=this.transit.hidden=true;
    this.place=this.root.querySelector('b')!;
    this.steps=this.root.querySelector('strong')!;
    this.advice=this.root.querySelector('p')!;
    this.lamps=Array.from(this.root.querySelectorAll('i'));
    this.nav=this.root.querySelector('.wm-nav')!;
    this.arrow=this.nav.querySelector('span')!;
    this.meter=this.root.querySelector('.wm-meter')!;
    this.status=this.root.querySelector('progress')!;
    this.action=this.root.querySelector('aside')!;
    this.map.className='wa-mine-sheet';this.transit.className='wa-mine-transit';
    this.transit.innerHTML='<div><b>D　/　回程货梯</b><span></span><progress max="1"></progress></div>';
    app.querySelector('#wa-hud')!.append(this.root);app.append(this.map,this.transit);
  }
  get opened(){return !this.map.hidden;}
  close(){this.map.hidden=true;this.reveal=false;}
  travel(t:number){
    this.transit.hidden=t<=0;
    if(t<=0)return;
    this.transit.style.background='rgba(8,18,23,'+Math.min(1,Math.max(0,(t-.72)*4))+')';
    this.transit.querySelector('progress')!.value=t;
    set(this.transit.querySelector('span')!,t>.72?'经联络廊返回 07 检修院':'提升中　·　04 辅井');
  }
  update(p:Vec3Like,yaw:number,show:boolean,aiming:boolean,prompt?:string){
    if(this.root.hidden===show)this.root.hidden=!show;
    const deep=this.recovery.bridge.deep;
    if(!show||!deep)return;
    const c=deep.annex.circuit,s=this.recovery.state,a=mineArea(p),n=mineCount(s);
    const route=this.recovery.navigator.route(s,c.open,p);
    set(this.place,a+'　'+areaNames[a]+'　'+Math.round(p.y)+' m');
    set(this.steps,minePowered(s)?'H 已复位':canResetMine(s)?c.open?'已通桥':'展桥中':n+' / 2');
    const values=[s.sample04,s.brake04,s.drain04];
    for(let j=0;j<3;j++)this.lamps[j].classList.toggle('live',!!values[j]);
    const meter=mineMeter(s,c,deep.scale,a);
    if(this.meter.hidden===!!meter)this.meter.hidden=!meter;
    if(meter){
      set(this.meter.firstElementChild!.firstElementChild!,meter.label);
      set(this.meter.firstElementChild!.lastElementChild!,meter.value);
      const percent=Math.round(meter.ratio*100);
      if(this.status.value!==percent)this.status.value=percent;
      this.meter.classList.toggle('warn',meter.warning);
    }
    const seeking=!!route && !route.arrived && !aiming;
    if(this.nav.hidden===seeking)this.nav.hidden=!seeking;
    if(seeking){
      set(this.nav.children[1],destinations[route.target]);
      set(this.nav.children[2],Math.max(1,Math.round(route.distance))+' m');
      const turn='rotate('+turnDegrees(p,yaw,route.next)+'deg)';
      if(this.arrow.style.transform!==turn)this.arrow.style.transform=turn;
    }
    if(this.advice.hidden!==aiming)this.advice.hidden=aiming;
    if(!aiming)set(this.advice,mineHint(s,c,p,route));
    const action=!!prompt && !aiming;
    if(this.action.hidden===action)this.action.hidden=!action;
    if(action)set(this.action,prompt);
  }
  change(p:Vec3Like,yaw:number,direction:number,toggle:boolean){
    const c=this.recovery.bridge.deep?.annex.circuit;
    if(!this.opened||!c)return;
    if(direction)this.recovery.navigator.cycle(this.recovery.state,c.open,direction);
    if(toggle)this.reveal=!this.reveal;
    this.open(p,yaw);
  }
  open(p:Vec3Like,yaw:number){
    const c=this.recovery.bridge.deep?.annex.circuit;
    if(!c)return;
    const s=this.recovery.state,n=mineCount(s),a=mineArea(p),on=minePowered(s);
    const done=(s.sample04?'A':'')+(s.brake04?'C':'')+(s.drain04?'E':'')+(on?'HD':'');
    const route=this.recovery.navigator.route(s,c.open,p);
    const auto=this.recovery.navigator.tracking==='auto';
    const tasks=this.reveal?[
      '向东推入配重，或在框内放两块蓄力冰。载荷至少 5，保持 1 秒。',
      '面朝北，用 4 生息或 2 凝霜分别点射双筒，同时停稳 1.5 秒。',
      '朝南，用 1 熔燃打开左侧 E2，用 2 凝霜或 4 生息关右侧 E1，等 4 秒。',
    ]:[
      '黄框是秤台。载荷来自静止的重物，轨道西侧可以召回配重。',
      '北墙的两只卷筒共用一套制动器。只停一只，另一只还会拖动它。',
      '先检查出口。即使冰封解除，进水量也比排水量大。',
    ];
    const items=tasks.map((hint,i)=>{
      const id=stationNames[i][0],ok=done.includes(id);
      const label=ok?'已确认':n>=2?'可选':this.reveal?'解法':'线索';
      return '<li class="'+(ok?'live':id===route?.target?'target':'')+'"><b>'+stationNames[i]+'</b><small>'+label+'</small><p>'+(ok?excerpts[i]:hint)+'</p></li>';
    });
    const goal=on?'D 货梯已通电':c.open?'去 H 手动复位':n>=2?'检修桥展开中，关闭井图后继续':'任选两站接通检修桥';
    const target=route?(auto?'自动　':'追踪　')+destinations[route.target]:'暂无通路';
    const length=route?route.arrived?'已到达':'约 '+Math.round(route.distance)+' m':'';
    const note=!this.recovery.inTrial&&s.expedition?.track==='relay'?
      (on?(s.expedition.shore?'冰岸回电 · 双端已通电':'冰岸回电 · 乘 D 货梯回站，去寒湖北岸'):'冰岸回电 · 任意两站后去 H 复位'):
      n===3?ending:on?'沿指引乘梯回站，或补齐最后一条记录。'
      :c.open?'从 B 或 F 过桥，在中央检修台按 F 复位。'
      :n>=2?'井图打开时，桥面与机关暂停。':'沿黄色线路步行。架空平台与下层梯廊不相通。';
    this.map.innerHTML='<article><header><h2><em>04</em>深井检修图</h2><span>'+goal+'</span></header>'+
      '<div class="wm-grid"><div><div class="wm-plan">'+plan(p.x,p.z,yaw,a,done,c.open,route)+'</div>'+
      '<div class="wm-selection"><kbd>←</kbd><kbd>→</kbd> 切换目的地 <b>'+target+'</b><span>'+length+'</span></div></div>'+
      '<div class="wm-list"><h3>当班记录　'+n+' / 3</h3><ul>'+items.join('')+'</ul></div></div>'+
      '<div class="wm-key"><b>◆</b> '+areaNames[a]+'　'+p.y.toFixed(1)+' m　 ·　'+(c.open?'B — H — F 已贯通':'虚线为待接通桥段')+'</div>'+
      '<footer><div>'+note+'</div>'+(!this.recovery.inTrial&&!(on&&s.expedition?.shore)?'<kbd>F　'+(s.expedition?.track==='relay'?'取消追踪':'冰岸回电')+'</kbd>':'')+(n<3?'<kbd>空格　'+(this.reveal?'收起解法':'查看解法')+'</kbd>':'')+'<kbd>5　返回</kbd></footer></article>';
    this.map.hidden=false;
  }
}
