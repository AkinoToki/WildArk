import { buildSpillway } from './Spillway';
import { buildBayRidge } from './BayRidge';
import { streetWater } from './StreetWater';
import { reservoirGarden } from './ReservoirGarden';
import { courtAir } from './CourtAir';
import { courtWater } from './CourtWater';
import { courtBlocks } from './CourtBanks';
import { urbanPass } from './CityPass';
import { skyUniforms } from '../visuals/SkyField';
import * as T from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';
import { buildTreeHouse } from './TreeHouse';
import { buildOverpass } from './Overpass';
import { buildCloudSteps } from './CloudSteps';
import { buildDryDock } from './DryDock';
import { garden, type Letters } from './Letters';
import { signalGarden } from './SignalGarden';
import type { Tracking } from '../ui/FieldRoute';
import { houseLight } from './HouseLight';
import { instruments, passageLights } from './PassageLights';
import type { WhaleTrail } from './WhaleTrail';
import { skyWhale } from './SkyWhale';
import type { PlayerController } from '../player/PlayerController';
import { canyonTowers, coastalCity, coastInView } from './CoastalCity';
import { installFerry } from './Ferry';
import { installViaduct } from './Viaduct';
import { concourse } from './Concourse';

// R47 hid these buildings behind the old bounds. Bake the same transformed
// cubes used by the renderer, keeping the gaps under the viaduct and between
// the leaning towers open. Ivy, lights and slender antennae remain decorative.
function openCoast(physics:PhysicsWorld, shore:T.InstancedMesh, ridge?:T.BufferGeometry) {
  const origin=new T.Vector3(188,-1,86); // inside the reservoir foundation
  const base=physics.addStaticBox(origin,new T.Vector3(.5,.5,.5),null,'白汀湾 · 沿岸楼群');
  const points:number[]=[], indices:number[]=[];
  const matrix=new T.Matrix4(), v=new T.Vector3();
  function append(g:T.BufferGeometry, transform:T.Matrix4) {
    const first=points.length/3;
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      v.fromBufferAttribute(p,i).applyMatrix4(transform).sub(origin);
      points.push(v.x,v.y,v.z);
    }
    const n=g.index?.count ?? p.count;
    for(let i=0;i<n;i++) indices.push(first+(g.index?.getX(i) ?? i));
  }
  const style=shore.geometry.attributes.parcel;
  for(let i=0;i<shore.count;i++) {
    if(style.getY(i)>3) continue;
    shore.getMatrixAt(i,matrix);
    append(shore.geometry,matrix);
  }
  for(const [x,z,w,d,h] of courtBlocks) {
    append(shore.geometry,matrix.makeScale(w,h+9,d).setPosition(x,(h-9)/2,z));
    append(shore.geometry,matrix.makeScale(w*.54,2.24,d*.74).setPosition(x+w*.21,h+1.12,z));
  }
  if(ridge) append(ridge,matrix.identity());
  const shape=RAPIER.ColliderDesc.trimesh(new Float32Array(points),new Uint32Array(indices),
    RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(base.collider.friction());
  const collider=physics.world.createCollider(shape,base.body);
  physics.bodyByHandle.set(collider.handle,base);
}

// Static meshes, including the triangulated cliffs, survive a full arena reset.
// Save only construction data, never a Rapier handle into the previous world.
function fixedPlan(bodies:SandboxBody[]) {
  const plan=bodies.map(({body,mesh,state,collider,staticShell})=>{
    const extra:RAPIER.Shape[]=[];
    for(let i=1;i<body.numColliders();i++) extra.push(body.collider(i).shape);
    const half=collider.halfExtents();
    return {at:mesh.position.clone(),rotation:mesh.quaternion.clone(),half:new T.Vector3(half.x,half.y,half.z),
      traits:[...state.traits],label:state.label,extra,staticShell};
  });
  return (physics:PhysicsWorld)=>{
    for(const item of plan) {
      const base=physics.addStaticBox(item.at,item.half,item.staticShell?null:new T.Group(),item.label,item.traits,item.rotation);
      for(const shape of item.extra) {
        const desc=new RAPIER.ColliderDesc(shape).setFriction(base.collider.friction());
        const collider=physics.world.createCollider(desc,base.body);
        physics.bodyByHandle.set(collider.handle,base);
      }
    }
  };
}

export class EastLine {
  readonly streetWater=streetWater;
  readonly root=new T.Group();
  private readonly windows={value:0};
  private readonly shore;
  private readonly spill;
  private readonly ridge;
  private readonly ridgeBounds=new T.Box3();
  private readonly coastVisible;
  private readonly signals;
  readonly station;
  readonly ready:Promise<void>;
  private readonly air;
  private readonly sprayLight;
  private readonly garden;
  private readonly room;
  private readonly lamps;
  private machines;
  private swim?:ReturnType<typeof skyWhale>;
  private passageTime=0;
  get orbitTime(){return this.passageTime;}
  private readonly pod=new T.Group();
  private readonly frustum=new T.Frustum();
  private readonly projection=new T.Matrix4();
  private readonly mount;
  private soil:SandboxBody;
  constructor(private physics:PhysicsWorld,mats:ProceduralMaterialSet,loader?:Pick<GLTFLoader,'loadAsync'>, sky=skyUniforms()) {
    const group=this.root;
    group.name='07 · 东线旧城';
    const start=physics.bodies.length;
    this.station=buildTreeHouse(group,physics,mats,loader);
    this.room=houseLight(group);
    this.lamps=passageLights(group);
    group.add(this.pod);
    this.air=[buildOverpass(group,physics,mats,this.windows),buildCloudSteps(group,physics,mats),buildDryDock(group,physics,mats)];
    if(urbanPass==='paint'){
      this.air.push(courtWater(group));
      this.sprayLight=courtAir(group);
      this.garden=reservoirGarden(group,sky);
    }
    canyonTowers(group,this.windows,sky);
    this.shore=coastalCity(group,this.windows,sky);
    this.spill=buildSpillway(group,physics,sky);
    this.ridge=buildBayRidge(sky);
    if(urbanPass==='paint'){
      this.ridgeBounds.setFromObject(this.ridge);
      group.add(this.ridge);
    }
    if(physics.frame) openCoast(physics,this.shore,this.ridge.parent ? this.ridge.geometry : undefined);
    this.coastVisible=coastInView(this.shore);
    this.ready=Promise.all([this.station.ready,installFerry(group,loader),
      loader && installViaduct(group,loader)]).then(()=>{});
    this.mount=fixedPlan(physics.bodies.slice(start));
    this.signals=signalGarden(group);
    concourse(group,mats);
    physics.scene.add(group);
    this.soil=this.plant();
    this.machines=instruments(this.physics);
    physics.world.updateSceneQueries();
  }
  private plant() {
    // The surface starts charred. A single melee sweep and an aimed T1 both
    // pass through the same real chemistry path as the highland training plot.
    return this.physics.addStaticBox(new T.Vector3(garden.x,garden.y+.21,garden.z),
      new T.Vector3(1.69,.21,.9),new T.Group(),'树庭 · 金盏菊花床',['Scorched']);
  }
  reset() {
    this.station.finish(false);
    this.mount(this.physics);
    this.soil=this.plant();
    this.machines=instruments(this.physics);
  }
  step(trail:WhaleTrail,dt:number,player:PlayerController) {
    return trail.step(dt,player,this.machines.burner.state,this.machines.cooler.state);
  }
  restoreGarden() {
    const soil = this.soil.state;
    soil.isScorched = false;
    soil.traits.delete('Scorched');
    soil.traits.add('Flammable');
    soil.traits.add('Regrowable');
  }
  observe(book:Letters) {return book.observe(this.soil);}
  update(book:Letters,trail:WhaleTrail,time:number,dt:number,daylight:number,rain:number,
    view:T.PerspectiveCamera,tracking:Tracking|null) {
    const eye=view.position;
    // The street facade and its shadow remain visible across the entire
    // approach. Frustum checks suppress CPU-only work on distant petals.
    view.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    this.shore.visible=this.coastVisible(this.frustum);
    this.spill(eye,this.frustum);
    // The last veil reaches the dome well before the original valley.
    this.ridge.visible=this.ridgeBounds.distanceToPoint(eye)<230 && this.frustum.intersectsBox(this.ridgeBounds);
    // Stagger the first warm apartment lights across dusk, rain and night.
    this.windows.value=1-T.MathUtils.smoothstep(daylight*(1-.31*rain),.03,.93);
    for(const update of this.air) update(time,daylight);
    this.sprayLight?.(time,daylight,eye);
    this.garden?.(eye,this.frustum);
    this.station.finish(book.complete);
    this.room(time,daylight,rain,eye.x,eye.y,eye.z);
    this.lamps(time,daylight,trail,eye,tracking!==null);
    this.signals(book,!this.soil.state.isScorched && !this.soil.state.isBurning,time,dt,tracking!==null && tracking!=='passage',eye,this.frustum);
    this.pod.visible=trail.unlocked && eye.x>38;
    if(trail.unlocked) this.passageTime+=dt;
    if(this.pod.visible) {
      this.swim??=skyWhale(this.pod);
      this.swim(this.passageTime,daylight);
    }
  }
}
