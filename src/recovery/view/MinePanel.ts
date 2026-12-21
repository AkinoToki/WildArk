import { minePowered,mineCount,canResetMine } from '../sim/mineCircuit';
import { areaNames,excerpts,ending,mineHint,mineArea,stationNames } from '../world/MineGuide';
import type { Vec3Like } from '../sim/types';
import type { RecoveryController } from '../world/RecoveryController';
import './mine.css';

const set=(e:Element,t:string)=>{if(e.textContent!==t)e.textContent=t;};
const table:[
  keyof typeof areaNames,number,number,string
][]=[
  ['A',86,-36,'实验室'],['B',109,-38,'天车栈道'],['C',146,-36,'卷扬站'],
  ['Y',81.5,-14,'初见台'],['H',103,-9,'井心'],['D',156,-12,'货梯'],
  ['G',87,10,'旧矿轨'],['F',115,12,'暗河滩'],['E',146,10,'泵房'],
];
// One metre in the SVG is one metre of world X/Z. The marker and heading
// never consume trigger results or expose a fast-travel interface.
function plan(x:number,z:number,yaw:number,active:string,solved:string,bridge:boolean){
  const pins=table.map(([k,u,v,n])=>{
    const col=solved.includes(k)?'#72f6d5':active===k?'#ffce64':'#e0e7e2';
    const labelY=v< -30?5.93:v>0?6.12:5.88;
    return '<g transform="translate('+u+' '+v+')"><circle r="2.41" fill="'+col+'" stroke="#11232b" stroke-width=".36"/>'+
      '<text y=".98" font-size="2.78" fill="#12222c" font-weight="900">'+k+'</text>'+
      '<text y="'+labelY+'" fill="'+col+'" stroke="#15282f" stroke-width=".85" paint-order="stroke">'+n+'</text></g>';
  });
  return '<svg viewBox="65 -47 105 71" role="img" aria-label="上北下南，蓝绿色显示已确认的站点，黄色标记当前位置和朝向" xmlns="http://www.w3.org/2000/svg">'+
    '<defs><pattern id="wa-mgrid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5V0H5" fill="none" stroke="#34535a" stroke-width=".13"/></pattern></defs>'+
    '<path fill="url(#wa-mgrid)" d="M65 -47h105v71H65z"/>'+
    '<g fill="#233e46" stroke="#46636b" stroke-width=".2">'+
    '<path d="M77 -43h21v15H77z M132 -43h31v11H132z M132 8h31v9H132z M77 6h22v11H77z M151 -16h12v8h-12z M99 -13h8v8h-8z M77 -16h18v6H77z"/>'+
    '<path d="M111 -35h3v22h4V1h-7v-10h-2v-18h2z" fill="#14272e"/></g>'+
    '<g stroke-width="1.24" stroke-linejoin="round" stroke="#87aeb7" fill="none">'+
    '<path d="M65 -35H72V-14H81.5 M81.5 -14V-31H94.3V10H81.5V-14 M94.3 -31V-38H155V10.8H137L121 12.35H94.3V10 M137 -38V11 M155 -12H161"/>'+
    '<path d="M81.5 -13H95" stroke="#15282f" stroke-width="2.71"/><path d="M81.5 -13H95" stroke="#afc5cb"/>'+
    '<path d="M103 -38V12.4" stroke="'+(bridge?'#64f1cf':'#d3964c')+'" stroke-dasharray="'+(bridge?'0':'1.4 1.28')+'"/></g>'+
    '<g text-anchor="middle" font-size="2.44" font-weight="650" font-family="system-ui,sans-serif">'+
    '<text x="72" y="-41" fill="#a6cbd6">07 井口</text><text x="125.2" y="-15.8" fill="#749ca7" font-size="2.14">采掘机</text>'+
    '<text x="166.5" y="-39" fill="#cedbd8">N</text><path d="M166.5 -45l-1.17 3.95 1.17-.7 1.17.7z" fill="#dbe6de"/>'+
    pins.join('')+'</g><g transform="translate('+Math.max(66,x)+' '+z+') rotate('+(-yaw*180/Math.PI)+')">'+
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
  constructor(app:HTMLElement,private recovery:RecoveryController) {
    this.root.className='wa-mine-info';
    this.root.innerHTML='<header><b></b><kbd>5　井图</kbd></header><div><i>A 称重</i><i>C 制动</i><i>E 排水</i><strong></strong></div><p></p>';
    this.root.hidden=this.map.hidden=this.transit.hidden=true;
    this.place=this.root.querySelector('b')!;
    this.steps=this.root.querySelector('strong')!;
    this.advice=this.root.querySelector('p')!;
    this.lamps=Array.from(this.root.querySelectorAll('i'));
    this.map.className='wa-mine-sheet';this.transit.className='wa-mine-transit';
    this.transit.innerHTML='<div><b>D　/　回程货梯</b><span></span><progress max="1"></progress></div>';
    app.querySelector('#wa-hud')!.append(this.root);app.append(this.map,this.transit);
  }
  get opened(){return !this.map.hidden;}
  close(){this.map.hidden=true;}
  travel(t:number){
    this.transit.hidden=t<=0;
    if(t<=0)return;
    this.transit.style.background='rgba(8,18,23,'+Math.min(1,Math.max(0,(t-.72)*4))+')';
    this.transit.querySelector('progress')!.value=t;
    set(this.transit.querySelector('span')!,t>.72?'经联络廊返回 07 检修院':'提升中　·　04 辅井');
  }
  update(p:Vec3Like,show:boolean,aiming:boolean){
    if(this.root.hidden===show)this.root.hidden=!show;
    const c=this.recovery.bridge.deep?.annex.circuit;
    if(!show||!c)return;
    const s=this.recovery.state,a=mineArea(p),n=mineCount(s);
    set(this.place,a+'　'+areaNames[a]+'　'+Math.round(p.y)+' m');
    set(this.steps,minePowered(s)?'H 已复位':canResetMine(s)?c.open?'通桥':'展桥中':n+' / 2');
    const values=[s.sample04,s.brake04,s.drain04];
    for(let j=0;j<3;j++)this.lamps[j].classList.toggle('live',!!values[j]);
    if(this.advice.hidden!==aiming)this.advice.hidden=aiming;
    set(this.advice,mineHint(s,c,p));
  }
  open(p:Vec3Like,yaw:number){
    const c=this.recovery.bridge.deep?.annex.circuit;
    if(!c)return;
    const s=this.recovery.state,n=mineCount(s),a=mineArea(p),on=minePowered(s);
    const done=(s.sample04?'A':'')+(s.brake04?'C':'')+(s.drain04?'E':'')+(on?'HD':'');
    const tasks=[
      '向东推动配重，或在黄框内并排造两块蓄力冰。保持 1 秒。',
      '用生息或凝霜分别命中两只卷筒，使它们同时停稳 1.5 秒。',
      '熔燃解冻 E2，凝霜或生息截断 E1。保持至水位见底。',
    ];
    const items=tasks.map((hint,i)=>{
      const ok=done.includes(stationNames[i][0]);
      return '<li class="'+(ok?'live':'')+'"><b>'+stationNames[i]+'</b><small>'+(ok?'已确认':'待检修')+'</small><p>'+(ok?excerpts[i]:hint)+'</p></li>';
    });
    const goal=on?'D 货梯已通电':n>=2?'去 H 手动复位':'任选两站接通检修桥';
    this.map.innerHTML='<article><header><h2><em>04</em>深井检修图</h2><span>'+goal+'</span></header>'+
      '<div class="wm-grid"><div><div class="wm-plan">'+plan(p.x,p.z,yaw,a,done,c.open)+'</div>'+
      '<p class="wm-key"><b>◆</b> 当前位置　'+areaNames[a]+'　'+p.y.toFixed(1)+' m　 ·　'+(c.open?'B — H — F 已贯通':'虚线为待接通桥段')+'</p></div>'+
      '<div class="wm-list"><h3>当班记录　'+n+' / 3</h3><ul>'+items.join('')+'</ul></div></div>'+
      '<footer><div>'+(n===3?ending:on?'可乘 D 货梯返井，余下一站会补全记录。':n>=2?'从 B 或 F 过桥，在中央检修台按 F 复位。':'按住右键瞄准，轻点左键施术。长按左键蓄力，松开施放。')+'</div><kbd>5　返回</kbd></footer></article>';
    this.map.hidden=false;
  }
}
