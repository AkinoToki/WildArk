import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { FrameWorkBudget } from '../core/FrameWorkBudget';
import type { RecoverySnapshot } from '../recovery/sim/types';
import { ECOLOGY_CONFIG } from '../recovery/sim/ecology';
import {
  createEstate, cropStage, ensureEstate, FARM_PLOTS, gatherPlant, GRANARY_SIGN, TERRACES, tendPlot,
  type EstateState,
} from '../recovery/sim/farmEstate';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { FarmCrops } from './FarmCrops';
import { farmPaths } from './FarmPaths';
import { assembleForage, FarmForage, fieldPoints } from './FarmForage';
import { riverX, sampleWorldHeight, type GroundPoint } from './WorldTerrain';

type Feet=GroundPoint & {y:number};
type Pad={x:number;z:number;w:number;d:number;top:number};
const yard={x:159,z:-305};
const channel={x:145,z:-305,w:1.68,d:43,top:.176};
const stone=0x818984, shale=0x556469, trim=0xadb0a2, wood=0x82583c;
const pads:Pad[]=[channel];
for(const [i,{z,y}] of TERRACES.entries()) {
  for(let step=0;step<=i;step++){
    const extension=.56*step;
    pads.push({x:yard.x,z,w:24+2*extension,d:12+2*extension,top:y-step*.19});
  }
}

function* terraces() {
  const b=new PaintedBatch();
  const height=sampleWorldHeight(yard.x,yard.z);
  for(const p of pads) {
    const h=p.top+.18;
    b.add('box',stone,p.x,height+(p.top-.18)/2,p.z,p.w,h,p.d);
  }
  for(const [i,{z,y}] of TERRACES.entries()) {
    const top=height+y;
    b.add('box',0x81553b,159,top,z,23.68,.028,11.69);
    for(let row=0;row<3;row++)for(let col=0;col<6;col++) {
      const x=149+4*col, v=z+(row-1)*4;
      for(let n=0;n<5;n++) {
        b.add('box',0x946745,x-1.52+.76*n,top+.027,v,.63,.043,3.74);
      }
    }
    // Pale coping with wide joints. The exposed stone face thickens uphill.
    for(const s of [-1,1]) {
      for(let k=0;k<12;k++){
        const x=148+k*2;
        b.add('box',k%3 ? trim:0xa2a79b,x,top+.013,z+s*5.94,1.964,.112,.236);
        b.add('box',k%4 ? stone:0x717b78,x,top-.12,z+s*6,1.972,.242,.092);
      }
      for(let k=0;k<6;k++) {
        b.add('box',trim,159+s*11.94,top+.027,z-5+k*2,.234,.136,1.96);
        b.add('box',shale,159+s*12,top-.112,z-5+k*2,.084,.199,1.98);
      }
    }
    // Inset cornerstones follow the terrace height. Brass tally strips
    // mark the gate order from the foreground path.
    for(const side of [-1,1]) {
      const x=170.91, end=z+side*5.91;
      b.add('box',stone,x,top+.049,end,.383,.304,.383);
      b.add('box',trim,x,top+.207,end,.432,.09,.432);
      b.add('box',shale,x+.198,top+.056,end,.018,.183,.295);
      for(let n=0;n<=i;n++)b.add('box',0xefbd58,x+.21,top+.056,end+(n-i/2)*.076,.018,.112,.039);
    }
    // Water flows across three small side weirs. A timber grate crosses
    // the intake and meets the terrace steps at each gate.
    const intakeZ=z-3.3;
    b.add('box',shale,146.3,.085,intakeZ,1.47,.16,.8);
    b.add('box',0x3e9bb6,146.28,.182,intakeZ,1.52,.045,.56);
    for(const s of [-1,1]) {
      b.add('box',trim,146.27,.213,intakeZ+.352*s,1.51,.106,.14);
      b.add('box',wood,145,.178,z+s*.65,2.36,.052,.122);
    }
    for(let k=0;k<9;k++)
      b.add('box',k%2?0x946440:0xa6794c,145,.207,z+(k-4)*.164,2.49,.064,.151);
    for(const s of [-1,1]) {
      b.add('box',shale,145+s*.435,.313,intakeZ,.155,.539,.165);
      b.add('box',0xf1b638,145+s*.435,.592,intakeZ,.166,.085,.18);
    }
    b.add('box',wood,145,.514,intakeZ,.77,.12,.15);
    b.add('box',0xe8ddd0,145,.375,intakeZ,.59,.2,.11);
    for(let j=0;j<=i;j++)b.add('box',shale,145+(j-i/2)*.135,.375,intakeZ+.063,.06,.12,.018);
    yield;
  }

  // The blue albedo range is reserved for the channel shader.
  const bank=riverX(-284.42);
  b.add('box',shale,145,.182,-305,1.44,.038,42.57);
  b.add('box',0x3e9bb6,145,.207,-305,1.37,.024,42.57);
  for(const s of [-1,1]) {
    for(let i=0;i<21;i++)
      b.add('box',trim,145+.799*s,.101,-324.97+2*i,.204,.291,1.982);
    b.add('box',stone,(bank+144.3)/2,.083,-284.42+s*.684,144.3-bank,.256,.165);
  }
  b.add('box',shale,(bank+144.3)/2,.062,-284.42,144.3-bank,.126,1.202);
  b.add('box',0x3e9bb6,(bank+144.3)/2,.151,-284.42,144.3-bank,.035,1.192);
  yield;
  yield* farmPaths(b);
  return b.bake();
}

export class FarmEstate {
  readonly root=new T.Group();
  private readonly soil=new T.Group();
  private readonly wet={value:0};
  private readonly clock={value:0};
  private job?:Generator<void,void>;
  private crops?:FarmCrops;
  private forage?:FarmForage;
  private body?:SandboxBody;
  private world?:RAPIER.World;
  private ox=NaN;
  private oz=NaN;
  private readonly preview=createEstate();
  private estate?:EstateState;
  private lastWater=-1;
  private lastRevision=NaN;
  private pumping=false;

  constructor(private readonly physics:PhysicsWorld,private readonly budget?:FrameWorkBudget) {
    this.root.name='枫蜜农庄 · 三阶明渠';
    this.root.add(this.soil);
    physics.scene.add(this.root);
  }

  private *assemble() {
    const ground=yield* terraces();
    const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.79});
    material.customProgramCacheKey=()=>'farm-channel-flow-v1';
    material.onBeforeCompile=shader=>{
      shader.uniforms.uGate=this.wet;
      shader.uniforms.uFlowTime=this.clock;
      shader.vertexShader='varying vec2 vChannel;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vChannel=position.xz;');
      shader.fragmentShader='uniform float uGate,uFlowTime; varying vec2 vChannel;\n'+shader.fragmentShader.replace(
        '#include <color_fragment>',`
          #include <color_fragment>
          if(vColor.b>vColor.r*3.) {
            float ripple=sin((vChannel.x-vChannel.y)*4.5-uFlowTime*3.+sin(vChannel.x*7.));
            vec3 current=diffuseColor.rgb*(1.+.13*ripple)+vec3(.19,.22,.19)*smoothstep(.94,.99,ripple);
            diffuseColor.rgb=mix(vec3(.072,.087,.083),current,uGate);
          }
        `);
    };
    const civil=new T.Mesh(ground,material);
    civil.receiveShadow=true;
    civil.name='阶田石埂与灌溉水渠';
    yield;
    this.crops=new FarmCrops();
    this.soil.add(civil,this.crops.mesh);
    yield;
    this.forage=new FarmForage(yield* assembleForage());
    this.root.add(this.forage.mesh);
  }

  private mount(origin:GroundPoint,near:boolean) {
    const {physics}=this;
    if(this.world!==physics.world) {
      this.world=physics.world;
      this.body=undefined;
    }
    if(!near) {
      if(this.body) {
        physics.retireBody(this.body);
        this.body=undefined;
        physics.world.updateSceneQueries();
      }
      return;
    }
    if(this.body && origin.x===this.ox && origin.z===this.oz)return;
    this.ox=origin.x;
    this.oz=origin.z;
    const base=new T.Vector3(yard.x-this.ox,sampleWorldHeight(yard.x,yard.z),yard.z-this.oz);
    if(this.body) {
      this.body.body.setTranslation(base,false);
      this.body.mesh.position.copy(base);
    } else for (const p of pads) {
      const h=p.top+.18;
      const box=RAPIER.ColliderDesc.cuboid(p.w/2,h/2,p.d/2)
        .setTranslation(p.x-yard.x,p.top-h/2,p.z-yard.z);
      if(!this.body) this.body=physics.addWorldSurface(base,box,'枫蜜梯田');
      else {
        const c=physics.world.createCollider(box,this.body.body);
        physics.bodyByHandle.set(c.handle,this.body);
      }
    }
    physics.world.updateSceneQueries();
  }

  update(state:RecoverySnapshot,feet:Feet,origin:GroundPoint,dt:number,companion?:Feet) {
    this.root.position.set(-origin.x,0,-origin.z);
    const d2=(feet.x-yard.x)**2+(feet.z-yard.z)**2;
    const near=d2<280**2;
    const physical=d2<260**2;
    if (!this.forage) {
      this.job??=this.assemble();
      while(this.job && (!this.budget || d2<60**2 || this.budget.remaining('background')>0)){
        const step=()=>this.job!.next();
        if((this.budget ? this.budget.measure('background',step) : step()).done)this.job=undefined;
      }
    }
    this.mount(origin,physical);
    this.soil.visible=d2<650**2;
    const f=d2<76**2 ? ensureEstate(state) : state.farmEstate;
    this.forage?.update(f,state.header.tick,feet);
    this.pumping=!!state.grid?.pumpRunning;
    if(this.pumping)this.clock.value+=dt;
    const fill=(state.grid?.channelMl??0)/ECOLOGY_CONFIG.field.moistureCapMl;
    this.wet.value=T.MathUtils.damp(this.wet.value,Math.sqrt(fill),3,dt);
    if(this.estate!==f)this.lastRevision=NaN;
    this.estate=f;
    if(this.crops) {
      this.crops.mesh.visible=near;
      if(near) {
        // Idle simulation steps increment both counters in lockstep.
        // Only a player action or a complete paid dose can change a bed.
        const actionRevision=state.header.revision-state.header.tick;
        if(this.lastRevision!==actionRevision || this.lastWater!==(f?.irrigatedMl??-1)) {
          this.crops.sync(f??this.preview);
          this.lastRevision=actionRevision;
          this.lastWater=f?.irrigatedMl??-1;
        }
        this.crops.move(dt,feet,companion);
      }
    }
  }

  private action(state:RecoverySnapshot,feet:Feet,bio:boolean,apply:boolean) {
    const d2=(x:number,y:number,z:number)=>(x-feet.x)**2+(y-feet.y)**2+(z-feet.z)**2;
    const node=fieldPoints.findIndex(n=>d2(n.x,n.y,n.z)<2.1**2);
    if(node>=0)return gatherPlant(state,node,apply);
    if(d2(GRANARY_SIGN.x,0,GRANARY_SIGN.z)<2.65**2){
      if(!apply)return 'F 查看谷仓库存';
      const b=ensureEstate(state).store;
      return '谷仓 · 灰芦麦 '+b.wheat+' · 荞花 '+b.buckwheat+' · 柑实 '+b.citrus+' · 金盏菊 '+b.marigold+' · 野蔬 '+b.greens;
    }
    if(d2(yard.x,0,yard.z)>27**2)return;
    // Half-open bounds keep a standing player on a shared seam in one bed.
    const i=FARM_PLOTS.findIndex(p=>feet.x>=p.x-2 && feet.x<p.x+2 &&
      feet.z>=p.z-2 && feet.z<p.z+2 && Math.abs(feet.y-p.y)<1.1);
    if(i>=0)return tendPlot(state,i,bio,apply);
  }

  prompt(state:RecoverySnapshot,feet:Feet,bio=false) {return this.action(state,feet,bio,false);}
  interact(state:RecoverySnapshot,feet:Feet,bio=false) {return this.action(state,feet,bio,true);}

  stats() {
    const f=this.estate??this.preview;
    const stages=[0,0,0,0];
    FARM_PLOTS.forEach((_,i)=>stages[cropStage(f,i)]++);
    let draws=0;
    this.root.traverseVisible(o=>{if(o instanceof T.Mesh)draws++;});
    return {plots:FARM_PLOTS.length, stages, draws,colliders:this.world===this.physics.world ? this.body?.body.numColliders()??0 : 0,
      store:{...f.store},irrigatedMl:f.irrigatedMl,pump:this.pumping,
      harvested:Object.values(f.store).reduce((a,b)=>a+b,0),
      forage:fieldPoints.length, collected:f.forage.reduce((sum,r)=>sum+r.count,0)};
  }

  dispose() {
    if(this.body && this.physics.world===this.world)this.physics.retireBody(this.body);
    this.body=undefined;
    this.root.removeFromParent();
    this.root.traverse(o=>{
      if(o instanceof T.Mesh) {o.geometry.dispose();o.material.dispose();}
      if(o instanceof T.InstancedMesh)o.dispose();
    });
  }
}
