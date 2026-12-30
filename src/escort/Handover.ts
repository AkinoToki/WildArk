import type { EnemyKind } from '../combat/EnemyAI';
import type { Lane, EscortStatus, EscortOutcome } from './route';

import type { Door } from '../story/Clockout';
import type { Roster } from '../recovery/sim/roster';
export type Assignment=Pick<Roster,'route'|'crew'|'meal'>&{last?:boolean};
export const crossing={x:104.5,y:0,z:18.5};
export const shiftWaves:typeof secondWaves=[
  [2,'alley','slug'],[6,'bridge','slug'],[11,'bridge','slug'],
  [20,'bridge','guard'],[24,'alley','slug'],[29,'alley','slug'],
  [39,'alley','guard'],[42,'bridge','slug'],[46,'bridge','slug'],[50,'alley','slug']
];
// A quieter last trip. The relief arrives before the final pair from the east.
export const closingWaves:typeof secondWaves=[
  [2,'alley','slug'],[9,'bridge','slug'],
  [21,'bridge','guard'],[28,'alley','slug'],
  [39,'alley','slug'],[43,'bridge','slug'],[49,'alley','slug']
];
export const reliefPost={x:123.8,y:1.25,z:22.95};
export type Partner='solo'|'guide'|'astra';
export type Duty='shield'|'watch';
export type Link='counter'|'rescue';
export const seam={x:104.5,y:0,z:22.9};
export const secondWaves:ReadonlyArray<readonly [number,Lane,EnemyKind]>=[
  [2,'bridge','slug'],[9,'bridge','slug'],[16,'alley','slug'],
  [30,'bridge','guard'],[35,'alley','slug'],[43,'bridge','slug'],
  [57,'alley','guard'],[60,'bridge','slug'],[65,'alley','slug'],[70,'bridge','slug'],
];
export const costs={shield:2,watch:3};
export const posts={bridge:100,alley:126};
interface Feet{x:number;y:number;z:number}
const distance=(a:Feet,b:Feet)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
export function allowed(p:Partner,guide:boolean,astra:boolean){
  return p==='solo'||p==='guide'&&guide||p==='astra'&&astra;
}
function slot(){return {lane:null as Lane|null,cooldown:0,rejoin:0};}

/** Transient orders. Only the chosen crew and verified result cross a save boundary. */
export class Handover {
  readonly duties={shield:slot(),watch:slot()};
  readonly rivet={...seam};
  readonly pulses: {from:Feet;to:Feet;color:number}[]=[];
  dp=5;
  private clock=0;
  charge=0;
  linked?:Link;
  recovering=0;
  reserve=false;
  support=0;
  flank=false;
  waiting=false;
  checked=false;
  walking=false;
  keepingPace=false;
  controlled:Partner='solo';
  door?:Door;
  atDoor=false;
  relieved=false;
  reliefCooldown=0;
  reliefShots=0;
  pedestrians=0;
  barrier=false;
  shattered=false;
  constructor(public partner:Partner,readonly plan?:Assignment){
    if(plan){
      this.barrier=plan.route==='crate';
      this.order('shield','bridge');
      this.order('watch','alley');
      if(plan.meal)this.charge=2;
    }
  }
  get limit(){return this.plan?120:150;}
  get meeting(){return this.waiting&&this.plan?.route==='bypass'?crossing:this.rivet;}

  get backup(){
    // When taking direct control of the companion, Amiya assumes the watch.
    return this.partner!=='solo' && this.controlled===this.partner ? 'amiya':this.partner;
  }
  order(id:Duty,lane:Lane|null){
    const d=this.duties[id];
    if(!lane){
      if(!d.lane)return false;
      d.lane=null;
      d.rejoin=12;
      this.dp=Math.min(9,this.dp+1);
      return true;
    }
    if(d.lane||d.rejoin>0||this.dp<costs[id])return false;
    d.lane=lane;
    this.dp-=costs[id];
    return true;
  }
  credit(){
    if(!this.reserve)this.charge=Math.min(3,this.charge+1);
  }
  link(which:Link){
    if(this.charge<3||this.reserve||this.recovering>0)return false;
    this.charge=0;
    this.reserve=which==='rescue';
    this.recovering=12;
    if(!this.reserve)this.linked=which;
    return true;
  }
  canCheck(p:Feet){return this.waiting&&!this.checked&&distance(p,this.meeting)<2.65;}
  check(p:Feet){
    if(!this.canCheck(p))return false;
    this.checked=true;
    if(this.plan?.route==='bypass')this.pedestrians=4;
    this.waiting=false;
    this.credit();
    return true;
  }
  advance(s:EscortStatus,dt:number,p:Feet,cart:Feet){
    this.pulses.length=0;
    this.clock+=dt;
    if(this.clock>=6-1e-8){
      this.clock=Math.max(0,this.clock-6);
      this.dp=Math.min(9,this.dp+1);
    }
    const decay=(v:number)=>v<=dt+1e-8?0:v-dt;
    this.support=decay(this.support);
    this.reliefCooldown=decay(this.reliefCooldown);
    this.recovering=decay(this.recovering);
    for(const d of [this.duties.shield,this.duties.watch]){
      d.rejoin=decay(d.rejoin);
      d.cooldown=decay(d.cooldown);
    }
    s.elapsed+=dt;
    const first=this.plan?18:26,second=this.plan?37:55;
    s.wave=s.elapsed<first?1:s.elapsed<second?2:3;
    s.warning=s.elapsed<2?(this.plan?'alley':'bridge'):s.elapsed>=first&&s.elapsed<first+4?'bridge':
      s.elapsed>=second-2&&s.elapsed<second+2?'both':null;
    if(s.elapsed>=first && !this.checked){
      if(this.plan?.route==='steps'){this.checked=true;this.credit();}
      else this.waiting=true;
    }
    if(this.waiting && !this.flank && p.y>=1.65 && p.y<8 &&
      Math.hypot(p.x-seam.x,p.z-seam.z)<5){
      this.flank=true;
      this.credit();
    }
    const r=distance(p,this.rivet);
    const crossingNow=this.pedestrians>0;
    this.pedestrians=decay(this.pedestrians);
    // On the last run the inspector stays by the rope behind the cart.
    // The answer releases the brake. It does not move anyone past the line.
    const target=this.plan?.last?Math.min(121.5,Math.max(seam.x,cart.x-(this.door?.5:1.35))):121.5;
    this.keepingPace=!!this.plan?.last&&this.checked&&!crossingNow&&r<=6&&this.rivet.x<121.5;
    this.walking=this.checked && !crossingNow && r<=6 && this.rivet.x<target;
    if(this.walking)this.rivet.x=Math.min(target,this.rivet.x+dt*(this.plan?.crew.inspect==='rivet'?1.48:1.15));
    if(this.plan?.last){
      if(s.elapsed>=37&&!this.relieved){
        this.relieved=true;
        this.credit();
      }
      this.atDoor=!this.door&&s.progress>=.88;
    }
    const gap=distance(p,cart);
    s.awayRemaining=Math.min(gap,r)>25?decay(s.awayRemaining):10;
    s.waiting=this.atDoor||this.waiting||crossingNow||gap>11||(this.checked&&cart.x-this.rivet.x>7);
    if(!s.waiting)s.progress=Math.min(1,s.progress+dt/(this.plan?65:90));
  }
  result(s:EscortStatus,hp:number,feet:Feet,cart:Feet):EscortOutcome|undefined{
    if(hp<=0)return 'down';
    if(!s.lamps)return 'loss';
    if((!this.plan?.last||this.door)&&s.progress>=1-1e-8 && this.checked && this.rivet.x>=121.5 && distance(feet,cart)<=6)return 'success';
    if(!s.awayRemaining)return 'left';
    if(s.elapsed>=this.limit)return 'timeout';
  }
}
