import { gridIron, SUPPLY_RADIUS_M, type Point3, type PowerGrid, type PowerNode } from './PowerGridSim';
import { aimedTower, REEL_LIMIT_M, type WireEvent, type WirePullState } from './WirePullController';
import './wire.css';

const names={protocolCore:'协议核心',relayTower:'中继塔',subPylon:'配电桩',stationBox:'变电箱',generator:'发电机'};
const label=(n:PowerNode)=>n.id==='pump' ? '西岸水泵' : names[n.kind];

export function pumpBearing(feet:Point3,forward:[number,number],target:Point3) {
  const dx=target[0]-feet[0], dz=target[2]-feet[2];
  const distance=Math.hypot(dx,dz);
  const angle=Math.atan2(forward[0]*dz-forward[1]*dx,forward[0]*dx+forward[1]*dz)*180/Math.PI;
  const turn=distance<5 ? '附近' : Math.abs(angle)>155 ? '身后' :
    Math.abs(angle)<12 ? '前方' : angle>0 ? '向右' : '向左';
  return {angle,turn,distance:Math.round(distance)};
}

const markup=`
  <svg viewBox="0 0 40 40" aria-hidden="true">
    <g fill="none" stroke-width="3.8" stroke="currentColor">
      <path d="M8 32a17 17 0 1 1 24 0" opacity=".23"/>
      <path d="M8 32a17 17 0 1 1 24 0" pathLength="100" stroke-dasharray="100" data-wire="arc"/>
      <path d="M6 34a20 20 0 1 1 28 0" pathLength="101" stroke-width="1" stroke-dasharray="1 9"/>
    </g>
    <path data-wire="arrow" fill="currentColor" d="M20 9l8 20-8-5-8 5Z"/>
  </svg>
  <div class="wa-wire-face">
    <div class="wa-wire-row">
      <strong data-wire="route"></strong>
      <span data-wire="length"></span>
      <kbd data-wire="key"></kbd><b data-wire="action"></b>
    </div>
    <div class="wa-wire-extra">
      <div class="wa-wire-row"><span data-wire="hint" role="status"></span><span data-wire="supply"></span></div>
      <div class="wa-wire-row"><span data-wire="keys"></span><span data-wire="power"></span></div>
    </div>
  </div>`;

/** A single compass and span dial. Only changes in mode, reach or network
 * status open the second readout, so walking doesn't restart the animation. */
export class WireHud {
  private readonly root=document.createElement('div');
  private readonly fields:Record<string,HTMLElement>={};
  private last='';
  private openFor=0;
  private toast='';
  private toastFor=0;

  constructor(app:HTMLElement) {
    this.root.className='wa-wire';
    this.root.hidden=true;
    this.root.innerHTML=markup;
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-wire]')) this.fields[el.dataset.wire!]=el;
    app.querySelector('#wa-hud')!.append(this.root);
  }

  hide() {
    this.root.hidden=true;
    this.last=this.toast='';
    this.openFor=this.toastFor=0;
  }

  private text(field:string,value:string) {
    const el=this.fields[field];
    if (el.textContent!==value) el.textContent=value;
  }

  update(grid:PowerGrid,s:WirePullState,feet:Point3,forward:[number,number],dt:number,event?:WireEvent,motorRunning=grid.pumpRunning) {
    this.toastFor-=dt;
    if (event) {
      this.toast=event==='break' ? '电缆已自动收回' : event==='cancel' ? '已收线' :
        event==='place' ? names[s.kind]+'已通电 · 继续向前' : event==='remove' ? '已拆除 · 材料已返还' :
        event==='connect' ? '接线完成' : event==='invalid' ? s.hint || '无法接线' : '';
      this.toastFor=this.toast ? 1.5 : 0;
    }
    if (this.toastFor<=0) this.toast='';
    if (!s.active && !s.nearId && !this.toast) {
      if (!this.root.hidden) this.hide();
      return;
    }

    const near=grid.nodes.find(n=>n.id===s.nearId);
    const target=grid.nodes.find(n=>n.id===s.snapTargetNodeId);
    const pump=grid.nodes.find(n=>n.id==='pump');
    const reclaim=!!near && aimedTower(near,feet,forward);
    const live=near?.powered && near.kind!=='stationBox' && near.kind!=='generator';
    const taut=s.currentLengthM>s.maxLengthM, placing=s.active && !target;
    const coverage=s.newlyPoweredPreviewIds;
    const signature=[s.sourceNodeId,s.nearId,s.kind,s.hint,s.snapTargetNodeId,coverage.length,
      s.currentLengthM>=s.maxLengthM-10,s.currentLengthM>=50,reclaim,motorRunning,grid.overloaded].join('/');
    if (event || signature!==this.last) this.openFor=4;
    this.last=signature;
    this.openFor-=dt;
    this.root.hidden=false;
    this.root.classList.toggle('pulling',s.active);
    this.root.classList.toggle('expanded',this.openFor>0 || !!s.hint || s.reclaim>0 || !!target || grid.overloaded);
    this.root.classList.toggle('warning',taut || grid.overloaded || event==='break');
    this.root.classList.toggle('ready',!!target && s.previewValid);
    this.root.classList.toggle('blocked',s.active && !s.previewValid);

    const route=pump && pumpBearing(feet,forward,pump.pos);
    this.text('route',motorRunning ? '西岸水泵运行中' : grid.pumpRunning ? '电流传输中' :
      pump?.powered ? '西岸水泵已接入' :
      route ? `水泵 ${route.turn} ${route.distance}m` : '输电网');
    this.fields.arrow.style.transform=`rotate(${route?.angle.toFixed(1) ?? 0}deg)`;
    const fraction=s.reclaim || (s.active ? s.currentLengthM/s.maxLengthM : 1);
    this.fields.arc.style.strokeDashoffset=(100-100*Math.min(1,fraction)).toFixed(1);
    this.text('length',s.reclaim ? Math.round(100*s.reclaim)+'%' :
      s.active ? `${s.currentLengthM.toFixed(1)} / ${s.maxLengthM.toFixed(1)}m` : near ? label(near) : '');
    this.text('key',s.reclaim ? 'X' : taut ? '' : target ? '左键 / F' :
      placing ? '左键' : live ? 'E' : reclaim ? '长按 X' : '');
    this.text('action',s.reclaim ? '回收中' : taut ? '向回走' : target ? '接入'+label(target) :
      placing ? '立'+names[s.kind] : live ? '牵引电缆' : reclaim ? '回收' : near ? near.powered ? '已接入' : '未通电' : '');

    const preview=coverage.includes('pump') ? '将点亮水泵' : coverage.length ? `将接通 ${coverage.length} 处` :
      target ? '接口已对准' : s.kind==='subPylon' ? `覆盖半径 ${SUPPLY_RADIUS_M}m` : '沿箭头前进 · 黄标约每 57m 一处';
    this.text('hint',s.reclaim ? '松开 X 取消回收' : taut ? `张力过高 · 超过 ${REEL_LIMIT_M}m 自动收线` :
      this.toast || s.hint || (s.active ? preview : motorRunning ? '已抽水 '+(grid.pumpedMl/1000).toFixed(1)+' L' :
        live ? '牵引电缆到远端水泵' : near?.powered ? '已接入电网' : '从通电的塔牵线至此'));
    this.text('supply',grid.kits ? '套件 × '+grid.kits : '铁锭 × '+gridIron(grid));
    const toggle=s.kind==='relayTower' ? '配电桩' : '中继塔';
    this.text('keys',s.active ? `E 切${toggle}　右键 / Esc 收线` : reclaim ? '长按 X 回收' : '');
    const kw=(w:number)=>(w/1000).toFixed(1);
    this.text('power',`${grid.overloaded ? '过载' : '供需'} ${kw(grid.allocatedW)} / ${kw(grid.requestedW)} kW`);
  }
}
