import {archive} from '../core/Playtest';
import rules from '../../data/chemistry_rules.json';
import type { SandboxEntityState } from '../arts/types';
import type { PlayerController } from '../player/PlayerController';
import type { Point } from './Letters';

// Each site lives beside a different yellow recorder. The two quests never
// advance one another. Markers refer to the surface under the instrument.
export const stations = [
  {name:'街谷引火炉',x:121,y:0,z:20.2,phase:'thermal',hint:'红炉 · 用 1 点涂或近战两次',message:'高架下的路灯又亮了。'},
  {name:'台地测风环',x:175,y:13,z:-25,phase:'kinetic',hint:'用 3 在圈内铺弹板，向上穿过光环',message:'风穿过了断环。'},
  {name:'归港号冷凝器',x:93.4,y:4.39,z:-24.1,phase:'cryo',hint:'蓝罐 · 用 2 点涂或近战两次',message:'归港号重新发出航行信号。'},
] as const;
export const windRing = { ...stations[1], y:17.65, radius:2.28 };
const archiveKey='wildark.east.whale.v1';
function archived() {
  try { return archive().getItem(archiveKey)==='1'; } catch { return false; }
}

type Traveller=Pick<PlayerController,'position'|'locomotion'|'hp'|'velocity'>;
type Source=Pick<SandboxEntityState,'destroyed'|'isBurning'|'temperature'>;

// Use the swept crossing of the torso through the instrument's horizontal
// aperture. Standing on a tall ice block or arriving above the coil is inert.
function crossesRing(start:Point,actor:Traveller,dt:number) {
  const p=actor.position;
  const dy=p.y-start.y;
  const height=windRing.y-.92;
  if(start.y>=height || p.y<height || actor.velocity.y<=0 || dy<=0 ||
    actor.locomotion==='grounded' || actor.locomotion==='crouching') return false;
  if(Math.hypot(p.x-start.x,dy,p.z-start.z)>dt*38+.02) return false;
  const t=(height-start.y)/dy;
  const x=start.x+(p.x-start.x)*t, z=start.z+(p.z-start.z)*t;
  return (x-windRing.x)**2+(z-windRing.z)**2 <= (windRing.radius-.25)**2;
}

export class WhaleTrail {
  readonly lit=[false,false,false];
  readonly charge=[0,0,0];
  private last?:Point;
  count=0;
  unlocked=archived();
  get complete() {return this.count===stations.length;}
  reset(){
    this.lit.fill(false);
    this.charge.fill(0);
    this.count=0;
    this.last=undefined;
  }

  // The heat exchangers must sustain the threshold uninterrupted. Time in
  // the journal, title or viewing mode never contributes. Return a bit per
  // transition so simultaneous completions cannot lose a lamp.
  step(dt:number,actor:Traveller,burner:Source,cooler:Source) {
    if(dt<=0 || this.complete) return 0;
    let changed=0;
    const alive=actor.hp>0 && actor.locomotion!=='defeated';
    for(let i=0;i<stations.length;i++){
      if(this.lit[i]) continue;
      const active=i===0 ? !burner.destroyed && burner.isBurning :
        i===1 ? alive && this.last && crossesRing(this.last,actor,dt) :
        !cooler.destroyed && !cooler.isBurning && cooler.temperature<=rules.thermal.freezeThreshold;
      this.charge[i]=active ? (i===1 ? 1 : Math.min(1,this.charge[i]+dt/.4)) : 0;
      if(this.charge[i]>=1){
        this.lit[i]=true;
        this.count++;
        changed|=1<<i;
      }
    }
    if(alive){
      const p=actor.position;
      const last=this.last??={x:0,y:0,z:0};
      last.x=p.x; last.y=p.y; last.z=p.z;
    }else this.last=undefined;
    if(this.complete && !this.unlocked) {
      this.unlocked=true;
      try {archive().setItem(archiveKey,'1');} catch { /* Current session still has a sighting. */ }
    }
    return changed;
  }
}

export function siteNearby(trail:WhaleTrail,p:Point) {
  return stations.findIndex((s,i)=>!trail.lit[i] && Math.abs(p.y-s.y)<(i===1?7:3.4) &&
    (p.x-s.x)**2+(p.z-s.z)**2<8.5**2);
}

export function trailGuide(trail:WhaleTrail,p:Point) {
  const id=trail.lit.findIndex(lit=>!lit);
  if(id<0) return {point:stations[1],tip:'东线按 P 观鲸',name:'候鲸航线',code:'W-03'};
  const site=stations[id];
  const step=(point:Point,tip:string)=>({point,tip,name:site.name,code:'W-0'+(id+1)});
  const via=(x:number,z:number,tip:string)=>step({x,y:0,z},tip);
  if(id<=1) {
    if(p.x<=121 && p.z<-12 && p.x>62 && id===0){
      if(p.x<105 && p.y>1.35)return via(107,-30,'从东面的舷梯下船');
      return via(128,-24,'往船坞东口走，绕过防波堤');
    }
    if(id===0 && p.x>121 && p.z<17 && p.y<1.5)return via(128,18,'沿楼房之间的小路向南走');
    if(p.x<34) return via(36,29,'从 07 号站南侧绕到东线旧路');
    if(p.x<62 && p.z<19) return via(59,22,'沿事务所西侧绕到南门');
    if(p.x<90 && p.x>=62 && p.z<=15) return via(76,18,'回到一楼，沿南门外的旧路向东走');
    if(p.x<96 && p.z>=15) return via(98,23,'沿旧路东行，穿过倒塌的高架');
  }
  if(id===0 && p.x>=142 && p.y>1) return via(170,23,'沿南侧草坡下到旧路');
  if(id===1 && p.x<169 && p.z>0) return via(170,23,'沿路向东，到白崖脚下再向北上坡');
  if(id===1 && p.x<135 && p.z<=0) return via(137,-23,'从船坞东侧沿草坡上台地');
  if(id===2){
    if(p.z>-12 && p.x<127) return via(128,22,'绕到高架东侧，再向北去船坞');
    if(p.x>134 && p.y>1) return via(133,-24,'从台地西侧沿草坡下行');
    if(p.z>0) return via(128,-25,'穿过高架东面的缺口进入船坞');
    if(p.x>107.8 && p.y<1) return via(107,-30,'走到归港号的东侧舷梯');
    if(p.x>100) return step({x:99.15,y:3.2,z:-26},'沿舷梯向西南上船');
  }
  return step(site,site.hint);
}
