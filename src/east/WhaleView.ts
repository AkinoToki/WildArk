import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { whalePosition } from './WhaleOrbit';
import type { InputSnapshot } from '../core/InputManager';
import { focalLengthToFov } from '../cinematic/Lens';

// Keep the full orbit visible with the original wide (54°) composition.
const ORBIT_FOV = focalLengthToFov(23.55);

// Only an explicit request can take over framing. The simulation is paused
// until the player returns, so the lens cannot carry them across the world.
export class WhaleView {
  private aim=new Vector3();
  private camera=new PerspectiveCamera(ORBIT_FOV,1,.1,320);
  active=false;
  time=0;
  close(){this.active=false;this.time=0;}
  frame(input:InputSnapshot,dt:number,aspect:number,allowed:boolean,passageTime=this.time) {
    if(!allowed || (this.active && input.watchPressed) || input.resetPressed || input.moveX ||
      input.moveZ || input.aimHeld || input.lmbHeld || input.lmbReleased || input.tabHeld ||
      input.jumpPressed || input.interactPressed || input.ridePressed || input.rollPressed ||
      input.starHeld || input.wellHeld || input.previewDefeatPressed || input.operatorPressed){
      this.close();
      return;
    }
    if(!this.active && input.watchPressed) this.active=true;
    if(!this.active)return;
    this.time=passageTime+dt;
    const camera=this.camera;
    const narrow=1-MathUtils.smoothstep(aspect,.55,1.6);
    camera.fov=ORBIT_FOV+20*narrow;
    camera.aspect=aspect;
    whalePosition(this.aim,this.time,false);
    const setback=Math.max(0,23/(Math.tan(camera.fov*Math.PI/360)*aspect)-26);
    const retreat=MathUtils.smoothstep(this.aim.z,-40.5,-33);
    camera.position.set(169,16.4,-12+12*retreat+Math.min(49,setback));
    this.aim.y-=3.2;
    camera.lookAt(this.aim);
    camera.updateProjectionMatrix();
    return camera;
  }
}
