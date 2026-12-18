import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { InputSnapshot } from '../core/InputManager';
import type { PlayerController } from '../player/PlayerController';
import { courtShot, frameVista } from '../visuals/VistaCamera';
import { deck, streetCrowns } from './CourtPlan';

type Visitor=Pick<PlayerController,'group'|'position'|'seated'|'locomotion'|'castTimer'|'chargeRatio'|'swinging'|'hp'>;

export function atCourtSeat(p:Visitor) {
  const {x,y,z}=p.position;
  return p.hp>0 && p.locomotion==='grounded' && !p.chargeRatio && !p.swinging && p.castTimer<=0 &&
    Math.abs(y-deck.y)<.08 && x>deck.outer && x<deck.outer+2.95 && z>deck.rear+.42 && z<=deck.edge;
}

export function courtHint(p:Visitor){
  if(atCourtSeat(p))return 'F　坐下 · 空中水庭';
  const {x,y,z}=p.position, tower=streetCrowns[0];
  if(x>deck.outer && x<tower.x+tower.w/2 && z>tower.z-tower.d/2 && z<tower.z+tower.d/2 &&
      Math.abs(y-deck.y)<.08)return '空中水庭 · 向西走到系红布的检修台';
  if(Math.abs(x-tower.x)<2.7 && z>14.8 && z<17 && y<2.5)
    return '空中水庭 · 沿北侧外墙攀上楼顶';
  return '';
}

// Take over the render rig only. F never teleports the capsule to the edge,
// nor changes the heading of the gameplay camera on the way back.
export class CourtView {
  private camera=new PerspectiveCamera(38,1,.1,320);
  private origin=new Vector3();
  private rotation=new Quaternion();
  private visitor?:Visitor;
  private time=0;

  close(){
    if(!this.visitor)return;
    const {group}=this.visitor;
    group.position.copy(this.origin);
    group.quaternion.copy(this.rotation);
    this.visitor.seated=false;
    this.visitor=undefined;
    this.time=0;
  }

  frame(p:Visitor,input:InputSnapshot,dt:number,aspect:number,allowed:boolean){
    if(!this.visitor && !input.interactPressed)return;
    if(!allowed || !atCourtSeat(p) || (this.visitor && input.interactPressed) ||
      input.moveX || input.moveZ || input.jumpPressed || input.ridePressed || input.rollPressed ||
      input.resetPressed || input.operatorPressed || input.previewDefeatPressed || input.watchPressed ||
      input.tabHeld || input.aimHeld || input.lmbHeld || input.lmbPressed || input.lmbReleased ||
      input.starHeld || input.wellHeld || input.wellReleased || input.lockOnPressed || input.descendHeld){
      this.close();
      return;
    }
    if(!this.visitor){
      this.origin.copy(p.group.position);
      this.rotation.copy(p.group.quaternion);
      this.visitor=p;
      p.seated=true;
    }
    this.time+=dt;
    const camera=this.camera;
    camera.aspect=aspect;
    frameVista(camera,p.group,courtShot);
    const settle=MathUtils.smoothstep(this.time,0,3.2);
    if(settle<1){
      camera.fov-=4*(1-settle)*MathUtils.smoothstep(aspect,.65,1.5);
      camera.updateProjectionMatrix();
    }
    return camera;
  }
}
