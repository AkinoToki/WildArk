import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { finishAssembly, type FrameWorkBudget } from '../core/FrameWorkBudget';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { PowerGrid } from '../power/PowerGridSim';
import { satinFinish, windowTexture } from '../visuals/ProceduralMaterials';
import { bakeHouse, bakeQuay, VillageShell, type BuildingSolid } from './VillageArchitecture';
import { VILLAGE_HOUSES, villageIds, type House, type DistrictId } from './VillagePlan';
import { bakeStreets } from './VillageStreets';
import { VillageWindows, type VillageLighting } from './VillageWindows';
import type { GroundPoint } from './WorldTerrain';

export { VILLAGE_DOORS, VILLAGE_PLOTS, inVillage, onVillagePath, type VillagePlot } from './VillagePlan';

type Level='near'|'mid'|'far';
interface Stage {
  group:T.Group;
  level:Exclude<Level,'far'>;
  solids:BuildingSolid[];
  bulbs:T.Points;
  shade?:T.Mesh;
}
interface District {
  regionId:DistrictId;
  houses:House[];
  lights:VillageLighting;
  range:number;
  desired:Level;
  stage?:Stage;
  job?:Generator<void,Stage>;
  bodies?:SandboxBody;
}

function disposeStage(stage:Stage) {
  stage.group.removeFromParent();
  for(const mesh of stage.group.children as (T.Mesh|T.Points)[]) {
    mesh.geometry.dispose();
    (mesh.material as T.Material).dispose();
  }
}

function* assemble(d:District, level:Stage['level']):Generator<void,Stage> {
  const near=level==='near';
  const windows=new VillageWindows();
  const shell=new VillageShell(near,windows);
  // Transform each house in its own slice, keeping the final pass to a
  // buffer copy instead of replaying every beam's transform in one frame.
  const parts:T.BufferGeometry[]=[];
  if(d.regionId==='whitecove')bakeQuay(shell);
  bakeStreets(shell,d.regionId,d.houses);
  if(near) {
    parts.push(shell.batch.bake());
    yield;
  }
  for(const [slot,h] of d.houses.entries()) {
    bakeHouse(shell,h,slot);
    parts.push(shell.batch.bake());
    yield;
  }
  const group=new T.Group();
  group.name='Village · '+d.regionId;
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  yield;
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius+=2;
  const skin=new T.MeshStandardMaterial({vertexColors:true,roughness:.73,metalness:.055});
  if(near)satinFinish(skin,d.lights.uWetness);
  const houses=new T.Mesh(geometry,skin);
  houses.name=d.regionId+' · village shells';
  houses.castShadow=houses.receiveShadow=near;
  const {windows:glass,bulbs}=windows.assemble(d.lights);
  group.add(houses,glass,bulbs);
  const shade=near?shell.contacts.mesh(d.lights.uDusk):undefined;
  if(shade)group.add(shade);
  return {group,level,solids:shell.solids,bulbs,shade};
}

/** Household lights use the same absolute coverage as the supply bus.
 * Locally heated rooms retain a dim pilot light if disconnected. */
export function suppliedAt(x:number,z:number,grid?:PowerGrid) {
  return !!grid && !grid.overloaded && grid.nodes.some(n=>n.powered && n.supplyRadiusM>0 &&
    (x-n.pos[0])**2+(z-n.pos[2])**2<=n.supplyRadiusM**2);
}

export class VillageBuilder {
  readonly root=new T.Group();
  private readonly atlas=windowTexture();
  private readonly districts:District[]=villageIds.map(regionId=>{
    const houses=VILLAGE_HOUSES.filter(h=>h.p.regionId===regionId)
      .sort((a,b)=>Math.floor(a.z/16)-Math.floor(b.z/16)||a.x-b.x);
    return {regionId,houses,desired:'far',range:Infinity,
      lights:{uAtlas:{value:this.atlas},uDusk:{value:0},uSupply:{value:new Float32Array(20)},
        uWetness:{value:0},uTime:{value:0}}};
  });
  private world?:RAPIER.World;
  private readonly rotation=new T.Quaternion();
  private readonly angles=new T.Euler();
  private readonly anchor=new T.Vector3();
  private disposed=false;

  constructor(private readonly physics:PhysicsWorld,private readonly budget?:FrameWorkBudget) {
    this.root.name='Settlements';
    physics.scene.add(this.root);
  }

  private unmount(d:District) {
    if(!d.bodies)return false;
    if(this.world===this.physics.world)this.physics.retireBody(d.bodies);
    d.bodies=undefined;
    return true;
  }

  private collision(d:District,origin:GroundPoint,shift:boolean) {
    const stage=d.stage;
    if(!stage || stage.level!=='near' || d.range>=260)return this.unmount(d);
    const base=stage.solids[0].at;
    this.anchor.set(base[0]-origin.x,base[1],base[2]-origin.z);
    if(d.bodies) {
      if(shift) {
        d.bodies.body.setTranslation(this.anchor,false);
        d.bodies.mesh.position.copy(this.anchor);
      }
      return shift;
    }
    for(const {at,half,yaw,pitch,roll} of stage.solids) {
      const shape=RAPIER.ColliderDesc.cuboid(...half)
        .setRotation(this.rotation.setFromEuler(this.angles.set(pitch,yaw,roll,'YXZ')));
      if(!d.bodies) {
        d.bodies=this.physics.addWorldSurface(this.anchor,shape,'村落建筑');
        d.bodies.state.traits.add('Facade');
      } else {
        shape.setTranslation(at[0]-base[0],at[1]-base[1],at[2]-base[2]);
        const col=this.physics.world.createCollider(shape,d.bodies.body);
        this.physics.bodyByHandle.set(col.handle,d.bodies);
      }
    }
    return true;
  }

  private advance(d:District) {
    if(!d.job)return;
    const budget=this.budget;
    const priority=d.desired==='near'?'near':'background';
    const build=()=>{
      if(!d.job)return;
      // A teleport into a doorway needs its floor before the next movement.
      const step=(!budget || d.range<22) ? {done:true,value:finishAssembly(d.job)} : d.job.next();
      if(!step.done)return;
      if(d.stage)disposeStage(d.stage);
      d.stage=step.value!;
      this.root.add(d.stage.group);
      d.job=undefined;
    };
    if(!budget)build();
    else if(d.range<22)budget.measure(priority,build);
    else while(d.job && budget.remaining(priority)>0)budget.measure(priority,build);
  }

  update(player:GroundPoint,origin:GroundPoint,dt:number,daylight:number,grid?:PowerGrid,wetness=0) {
    if(this.disposed)return;
    const reset=this.world!==this.physics.world;
    const shift=this.root.position.x!==-origin.x || this.root.position.z!==-origin.z;
    this.root.position.set(-origin.x,0,-origin.z);
    for(const d of this.districts) {
      if(reset)d.bodies=undefined;
      d.range=Infinity;
      for(const h of d.houses)d.range=Math.min(d.range,Math.hypot(player.x-h.x,player.z-h.z));
      const next:Level=d.range<280?'near':d.range<650?'mid':'far';
      if(d.desired!==next) {
        d.desired=next;
        d.job=next==='far'||next===d.stage?.level ? undefined : assemble(d,next);
        if(next==='far' && d.stage) {
          disposeStage(d.stage);
          d.stage=undefined;
        }
      }
    }
    this.world=this.physics.world;
    this.districts.sort((a,b)=>a.range-b.range);
    let changed=false;
    for(const d of this.districts) {
      this.advance(d);
      if(d.bodies || d.stage?.level==='near') {
        const sync=()=>this.collision(d,origin,shift);
        const dirty=this.budget && !d.bodies && d.range<260 ? this.budget.measure('near',sync) : sync();
        changed=dirty || changed;
      }
      if(!d.stage)continue;
      const lights=d.lights;
      lights.uTime.value+=dt;
      lights.uWetness.value=T.MathUtils.clamp(wetness,0,1);
      lights.uDusk.value=1-T.MathUtils.smoothstep(daylight,.04,.90);
      d.houses.forEach(({x,z},i)=>{
        const power=lights.uSupply.value;
        power[i]=T.MathUtils.damp(power[i],suppliedAt(x,z,grid)?1:0,4.2,dt);
      });
      d.stage.bulbs.visible=lights.uDusk.value>.01;
      if(d.stage.shade)d.stage.shade.visible=d.range<130;
    }
    if(changed)this.physics.world.updateSceneQueries();
  }

  stats() {
    return this.districts.map(d=>({regionId:d.regionId,level:d.stage?.level??'far',
      calls:d.stage?.group.children.filter(m=>m.visible).length??0,houses:d.houses.length,
      lights:d.lights.uSupply.value.filter(v=>v>.5).length}));
  }

  dispose() {
    if(this.disposed)return;
    for(const d of this.districts) {
      this.unmount(d);
      if(d.stage)disposeStage(d.stage);
      d.stage=undefined;
      d.job=undefined;
    }
    this.atlas.dispose();
    this.root.removeFromParent();
    this.disposed=true;
  }
}
