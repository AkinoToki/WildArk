import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, RingGeometry, Vector3, type Scene } from 'three';
import { BOWLING_LANE, BOWLING_RESET } from '../sandbox/BowlingTrial';
import type { SurfacePatch } from '../physics/PhysicsWorld';

const {deckHeight,lipZ,rampAngle,run} = BOWLING_LANE;
const guide = new Color(0xffdf63), ready = new Color(0x86f6ff);
const foot = lipZ + Math.cos(rampAngle)*run;

/** Inlaid markers are a visual aid. A cast can hit anywhere on the incline.
 * These points sample ice cover, never scoring, launching or steering a crate. */
export const laneSpots = [-18.4,-14.6,-10.8,-7,-3.4,.45].map(z =>
  new Vector3(24,Math.max(0,deckHeight-(z-lipZ)*Math.tan(rampAngle)),z));

export function icedSpots(patches:readonly SurfacePatch[]) {
  let result=0;
  for (const patch of patches) {
    if (patch.kind!=='ice_slide' || patch.remainingSec<=0) continue;
    for (let i=0;i<laneSpots.length;i++) {
      if (patch.position.distanceToSquared(laneSpots[i])<patch.radius**2) result |= 1<<i;
    }
  }
  return result;
}

export class BowlingLane {
  private readonly arrows: InstancedMesh;
  private readonly reset: Mesh;
  private mask=-1;
  constructor(scene:Scene) {
    const geo=new BufferGeometry();
    geo.setAttribute('position',new Float32BufferAttribute([
      -.67,0,-.34, 0,0,.13, .67,0,-.34, .67,0,-.08, 0,0,.42, -.67,0,-.08,
    ],3));
    geo.setIndex([0,1,4,0,4,5,1,2,3,1,3,4]);
    const material=new MeshBasicMaterial({side:DoubleSide, toneMapped:false});
    const arrows=this.arrows=new InstancedMesh(geo,material,laneSpots.length);
    const transform=new Matrix4();
    laneSpots.forEach(({x,y,z},i)=>{
      arrows.setMatrixAt(i,transform.makeRotationX(z<foot ? rampAngle : 0).setPosition(x,y+.035,z));
      arrows.setColorAt(i,guide);
    });
    const pad=BOWLING_RESET;
    this.reset=new Mesh(new RingGeometry(pad.radius-.09,pad.radius,48),new MeshBasicMaterial({color:guide,toneMapped:false}));
    this.reset.position.set(pad.x,pad.y+.026,pad.z);
    this.reset.rotation.x=-Math.PI/2;
    arrows.visible=this.reset.visible=false;
    scene.add(arrows,this.reset);
  }

  update(visible:boolean,mask:number) {
    this.arrows.visible=this.reset.visible=visible;
    if (!visible || mask===this.mask) return;
    this.mask=mask;
    for (let i=0;i<laneSpots.length;i++) this.arrows.setColorAt(i,mask&(1<<i) ? ready : guide);
    this.arrows.instanceColor!.needsUpdate=true;
  }
}
