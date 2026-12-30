import {archive} from '../core/Playtest';
import type { BowlingTrial } from '../sandbox/BowlingTrial';
import type { PlayerController } from '../player/PlayerController';
import { BowlingLane, icedSpots } from '../visuals/BowlingLane';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import './bowling.css';

const recordKey = 'wildark.bowling.v1';
type Score = Pick<BowlingTrial,'hits'|'peakSpeed'>;

export function bestBowling(previous:Score, current:Score): Score {
  const {hits,peakSpeed} = current;
  if (!Number.isInteger(hits) || hits<1 || hits>3 || !Number.isFinite(peakSpeed) || peakSpeed<=0) return previous;
  return hits>previous.hits || (hits===previous.hits && peakSpeed>previous.peakSpeed)
    ? {hits,peakSpeed} : previous;
}

export function inBowlingLane(p:PlayerController['position']) {
  return p.x>18 && p.x<30 && p.z>=-26.7 && p.z<7 && p.y<12;
}

export function bowlingTip(p:PlayerController['position'], hits:number, ice:number, south:boolean, motion:BowlingTrial['motion']='ready') {
  if (hits===3) return '三靶全中！回坡顶黄圈可重摆';
  if (motion==='sliding') return '重箱滑行中 · 只有高速撞靶才计分';
  if (hits) return '用重箱撞剩下的靶，或回坡顶重摆';
  if (motion==='moved') return '重箱未撞中靶 · 回坡顶黄圈重摆';
  if (p.z>-20.5 || p.y<4.25) return '登上坡顶，用重箱高速撞击三座靶';
  if (!south) return '面朝南方 S 180°，对准坡底靶机';
  if (ice===63) return '3　松开右键，长按左键重击推箱';
  if (p.y<5.8 && !ice) return '跳上中间的 22 号箱，面向坡底';
  return '2　右键瞄准黄箭头，左键由远至近铺冰';
}

export class BowlingHud {
  private readonly card=document.createElement('div');
  private readonly lane:BowlingLane;
  private readonly pins:HTMLElement[];
  private readonly title:HTMLElement;
  private readonly tip:HTMLElement;
  private readonly back:HTMLElement;
  private readonly record:HTMLElement;
  private readonly lights:HTMLElement[];
  private last=0;
  private best:Score={hits:0,peakSpeed:0};
  get personalBest() { return this.best; }

  constructor(app:HTMLElement,private physics:PhysicsWorld) {
    this.lane=new BowlingLane(physics.scene);
    try {
      const saved = JSON.parse(archive().getItem(recordKey) ?? 'null');
      if (saved) this.best=bestBowling(this.best,saved);
    } catch { /* Private browsing still supports session scores. */ }
    this.card.className='wa-objective wa-bowl';
    this.card.hidden=true;
    this.card.innerHTML=`<div class="wa-mission-title"><small>Z-03</small><b>冰道保龄球</b><span></span></div>
      <div class="wa-bowl-pins"><i></i><i></i><i></i><b></b></div>
      <div class="wa-bowl-ice">冰道覆盖 ${'<i></i>'.repeat(6)}</div>
      <div class="wa-mission-tip"></div>
      <div class="wa-bowl-reset"><kbd>F</kbd> 重摆球道</div>`;
    app.querySelector('#wa-hud')!.append(this.card);
    this.title=this.card.querySelector('.wa-mission-title span')!;
    this.pins=Array.from(this.card.querySelectorAll<HTMLElement>('.wa-bowl-pins i')).reverse();
    // Pin position, not which case hit it. Facing south, east is on the left.
    this.pins.forEach((pin,i)=>pin.textContent=['右靶','中靶','左靶'][i]);
    this.lights=Array.from(this.card.querySelectorAll<HTMLElement>('.wa-bowl-ice i')).reverse();
    this.tip=this.card.querySelector('.wa-mission-tip')!;
    this.back=this.card.querySelector('.wa-bowl-reset')!;
    this.record=this.card.querySelector('.wa-bowl-pins b')!;
  }

  update(trial:BowlingTrial,player:PlayerController,visible:boolean) {
    const {hits,peakSpeed}=trial;
    const struck = hits>this.last;
    this.last=hits;
    if (struck) {
      const next=bestBowling(this.best,trial);
      if (next!==this.best) {
        this.best=next;
        try { archive().setItem(recordKey,JSON.stringify(next)); } catch { /* session only */ }
      }
    }
    const ice=visible ? icedSpots(this.physics.patches) : 0;
    this.lane.update(visible,ice);
    this.card.hidden=!visible;
    if (!visible) return;
    if (struck) {
      if (trial.complete) player.sound.playReady('bio');
      else player.sound.playUiSwitch('kinetic');
    }
    const south=Math.cos(player.yaw)<-.998;
    this.text(this.title,hits+' / 3');
    this.card.classList.toggle('strike',trial.complete);
    this.pins.forEach((pin,i)=>pin.classList.toggle('lit',trial.pins[i]));
    this.lights.forEach((light,i)=>light.classList.toggle('lit',!!(ice&(1<<i))));
    this.text(this.tip,bowlingTip(player.position,hits,ice,south,trial.motion));
    this.text(this.record,hits ? peakSpeed.toFixed(1)+' m/s' : this.best.hits ? '最佳 '+this.best.hits+'/3' : '— m/s');
    this.back.hidden=!trial.canReset(player);
  }

  private text(el:HTMLElement,value:string) {
    if (el.textContent!==value) el.textContent=value;
  }
}
