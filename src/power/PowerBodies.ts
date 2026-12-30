import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { inShaft, sampleWorldBiome, type GroundPoint } from '../world/WorldTerrain';
import { LINE_MARKERS } from './PowerSites';
import type { Point3, PowerGrid, PowerNodeKind } from './PowerGridSim';

type Buildable='relayTower'|'subPylon';
// [footprint width, foundation height, depth, mast width, total height]
const sizes:Record<PowerNodeKind,number[]>={
  protocolCore:[5.6,1.22,5.6,3.25,12],
  relayTower:[1.65,.72,1.65,1,8.5],
  subPylon:[1.2,.64,1.2,.86,3.2],
  stationBox:[3,3.24,4,0,3.24],
  generator:[1.6,1.5,1.3,0,1.5],
};
const embed=.5;
const identity={x:0,y:0,z:0,w:1};

export function buildableGround([x,y,z]:Point3,kind:Buildable) {
  const radius=sizes[kind][0]/2+.1;
  if(![x,y,z].every(Number.isFinite) || Math.abs(x)>699-radius || Math.abs(z)>599-radius)return false;
  for(const [dx,dz] of [[0,0],[-1,-1],[-1,1],[1,-1],[1,1]]) {
    const a=x+radius*dx,b=z+radius*dz;
    const site=sampleWorldBiome(a,b);
    if(inShaft(a,b) || site.waterY!==null || site.slope>.36 ||
       Math.abs(site.height-y)>(dx===0 ? .015 : .44))return false;
  }
  return true;
}

/** Own just the local Rapier representation. The grid, including distant
 * machines, always runs in absolute metres regardless of the current bank. */
export class PowerBodies {
  private readonly parts=new Map<string,SandboxBody>();
  private world?:RAPIER.World;
  private grid?:PowerGrid;
  private rev=-1;
  private ox=NaN;
  private oz=NaN;
  private lastX=NaN;
  private lastZ=NaN;
  constructor(private readonly physics:PhysicsWorld) {}

  private clear() {
    if(this.world===this.physics.world) for(const body of this.parts.values()) this.physics.retireBody(body);
    this.parts.clear();
  }

  sync(grid:PowerGrid|undefined,origin:GroundPoint,feet:Point3) {
    const {physics}=this;
    const reset=this.world!==physics.world || this.grid!==grid;
    const shift=this.ox!==origin.x || this.oz!==origin.z;
    if(!reset && !shift && (grid?.revision??-1)===this.rev &&
       (feet[0]-this.lastX)**2+(feet[2]-this.lastZ)**2<12**2)return;
    if(reset)this.clear();
    this.world=physics.world;
    this.grid=grid;
    this.ox=origin.x; this.oz=origin.z;
    this.lastX=feet[0]; this.lastZ=feet[2];
    this.rev=grid?.revision??-1;
    const keep=new Set<string>();
    let changed=reset||shift;
    if(grid) for(const [i,[x,y,z]] of LINE_MARKERS.entries()) {
      if((x-feet[0])**2+(z-feet[2])**2>260**2)continue;
      const id='marker-'+i;
      keep.add(id);
      const center=new Vector3(x-this.ox,y+1.21,z-this.oz);
      const body=this.parts.get(id);
      if (!body) {
        this.parts.set(id,physics.addWorldSurface(center,RAPIER.ColliderDesc.cuboid(.28,1.66,.58),'输电线测距标'));
        changed=true;
      } else if(shift) {
        body.body.setTranslation(center,false);
        body.mesh.position.copy(center);
      }
    }
    for(const node of grid?.nodes??[]) {
      const [x,y,z]=node.pos;
      if((x-feet[0])**2+(z-feet[2])**2>260**2)continue;
      keep.add(node.id);
      const existing=this.parts.get(node.id);
      const [w,h,d,mast,height]=sizes[node.kind];
      const center=new Vector3(x-this.ox,y+(h-embed)/2,z-this.oz);
      if(existing) {
        if(shift) {
          existing.body.setTranslation(center,false);
          existing.mesh.position.copy(center);
        }
        continue;
      }
      const body=physics.addWorldSurface(center,RAPIER.ColliderDesc.cuboid(w/2,(h+embed)/2,d/2),
        node.id==='core'?'07 协议核心':node.id==='pump'?'西岸灌溉泵':mast>0.9?'中继供电塔':'区域配电桩');
      if(mast) {
        const col=physics.world.createCollider(RAPIER.ColliderDesc.cuboid(mast/2,(height-h)/2,mast/2)
          .setTranslation(0,(height+embed)/2,0),body.body);
        physics.bodyByHandle.set(col.handle,body);
      }
      this.parts.set(node.id,body);
      changed=true;
    }
    for(const [id,body] of this.parts) if(!keep.has(id)) {
      physics.retireBody(body);
      this.parts.delete(id);
      changed=true;
    }
    if(changed)physics.world.updateSceneQueries();
  }

  readonly validSite=(pos:Point3,kind:Buildable) => {
    if(!buildableGround(pos,kind))return false;
    const [x,y,z]=pos;
    const [w,,d,,h]=sizes[kind];
    // Leave clearance above the accepted footprint. The terrain and connected
    // tree trunks share a body, so don't exclude an entire streamed body.
    const hit=this.physics.world.intersectionWithShape({x:x-this.ox,y:y+h/2+.04,z:z-this.oz},
      identity,new RAPIER.Cuboid(w/2+.14,h/2,d/2+.14),RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,undefined,undefined,c=>{
        const sb=this.physics.bodyByHandle.get(c.handle);
        return !(sb?.streamedTerrain && c.handle===sb.collider.handle);
      });
    return !hit;
  };
}
