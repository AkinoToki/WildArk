import * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { FARM_PLOTS, TERRACES, cropStage, type Crop, type EstateState } from '../recovery/sim/farmEstate';

type XYZ={x:number;y:number;z:number};
type P=[number,number,number];

/** Broad paired blades around three bowed ears. All root, leaf and ear
 * vertices are stamped once; growth, gusts and footfall happen in the GPU. */
function sheaf() {
  const pos:number[]=[], light:number[]=[], normals:number[]=[], tip:number[]=[];
  const triangle=(a:P,b:P,c:P,ear:P=[0,0,0])=>{
    for(const v of [a,b,c]){
      pos.push(...v);
      const l=.4+.63*v[1];
      light.push(l,l,l);
      const n=new T.Vector3(.92*v[0],.71,.92*v[2]).normalize();
      normals.push(n.x,n.y,n.z);
      tip.push(...ear);
    }
  };
  for(let i=0;i<3;i++) {
    const angle=i*2.094, x=Math.cos(angle), z=Math.sin(angle);
    const p=(r:number,y:number,side:number):P=>[x*r-z*side,y*(1-.07*i),z*r+x*side];
    const shoulder=p(.154,.74,0);
    triangle(p(.07,0,-.094),p(.07,0,.094),shoulder);
    triangle(p(.11,.11,-.06),p(.038,.11,.059),p(.07,.7,0));
    for(const side of [-1,1]) {
      const root=p(.05,.03,0), edge=p(.16,.38,.065*side), fold=p(.13,.41,.237*side);
      const end=p(.24,.71+.115*side,.25*side);
      triangle(root,edge,fold);
      triangle(edge,fold,end);
    }
    const left=p(.18,.86,.05),right=p(.18,.86,-.05),peak=p(.242,1.022,0);
    const a=p(.13,.86,0), b=p(.23,.86,0), heart=p(.18,.86,0);
    triangle(shoulder,left,right,heart);
    triangle(peak,left,right,heart);
    triangle(shoulder,a,b,heart);
    triangle(peak,a,b,heart);
    triangle(p(.22,.969,-.017),p(.22,.969,.017),p(.288,1.113,-.012),heart);
  }
  return new T.BufferGeometry()
    .setAttribute('position', new T.Float32BufferAttribute(pos,3))
    .setAttribute('normal',new T.Float32BufferAttribute(normals,3))
    .setAttribute('color',new T.Float32BufferAttribute(light,3))
    .setAttribute('aEar',new T.Float32BufferAttribute(tip,3));
}

const preamble=/*glsl*/`
  uniform vec3 uActorPos,uTrail,uCompanion;
  uniform float uFarmTime;
  attribute vec3 aEar;
  attribute vec4 aBloom;
  vec2 bendField(vec3 foot,vec3 stalk) {
    vec2 d=stalk.xz-foot.xz;
    float pressure=(1.-smoothstep(.12,1.4,length(d)))*(1.-smoothstep(.6,1.4,abs(stalk.y-foot.y)));
    return d*inversesqrt(dot(d,d)+.002)*pressure;
  }
`;
const sway=/*glsl*/`
  vec3 root=instanceMatrix[3].xyz;
  vec2 bow=bendField(uActorPos,root)+.65*bendField(uTrail,root)+.82*bendField(uCompanion,root);
  float strength=min(length(bow),1.);
  float gust=sin(root.x*.63+root.z*.27+uFarmTime*1.8)+.6*sin(root.z*1.24-uFarmTime*1.06);
  float weight=position.y*position.y;
  vec3 transformed=position;
  if(aEar.y>0.) {
    // Bud centres collapse to a point before flowering. The same template
    // opens into a flat flower, a plump citrus fruit or a narrow ear.
    if(aBloom.a==0.)transformed=aEar;
    if(aBloom.a>=2.) {
      vec3 shape=aBloom.a==2. ? vec3(2.1,.34,2.1) : vec3(1.87,.71,1.87);
      transformed=aEar+shape*(position-aEar);
      transformed.y-=.05;
    }
  } else if(aBloom.a>=2.) {
    transformed.xz*=1.18;
  }
  // The terraces are authored in absolute metres. Rotate a world-space
  // displacement back into each randomly oriented sheaf's object frame.
  vec2 drift=vec2(.078,.039)*gust+(.54/max(1.,length(bow)))*bow;
  vec2 axis=normalize(instanceMatrix[0].xz);
  transformed.xz+=vec2(dot(drift,axis),dot(drift,vec2(-axis.y,axis.x)))*weight;
  transformed.y*=1.-.64*strength;
`;
const headColor:Record<Crop,number>={wheat:0xffdb72,buckwheat:0xc5c4ec,marigold:0xf7b03e,citrus:0xf59035,greens:0xd7e774};
const base=[0x709549,0x82a34d,0xb8ae49,0xe0b252];
const heights:Record<Crop,number>={wheat:1.02,buckwheat:.75,marigold:.64,citrus:.95,greens:.52};
const units=8, perPlot=units*units;
const flowerCount=TERRACES.length*68;
const count=FARM_PLOTS.length*perPlot+flowerCount;

export class FarmCrops {
  readonly mesh:T.InstancedMesh;
  private readonly head=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
  private readonly actors={
    uActorPos:{value:new T.Vector3()},uTrail:{value:new T.Vector3()},
    uCompanion:{value:new T.Vector3()},uFarmTime:{value:0},
  };
  private readonly stage=FARM_PLOTS.map(()=>-1);
  private readonly m=new T.Matrix4();
  private readonly color=new T.Color();
  private initialized=false;

  constructor() {
    const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    material.customProgramCacheKey=()=>'estate-wind-v1';
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.actors);
      shader.vertexShader=preamble+shader.vertexShader
        .replace('#include <begin_vertex>',sway)
        .replace('#include <color_vertex>',`
          #include <color_vertex>
          if(aEar.y>0.)vColor.rgb=aBloom.rgb*color.rgb;
          vec2 bed=instanceMatrix[3].xz;
          vColor.rgb*=.98+.08*sin(bed.x*.78+bed.y*.63+sin(bed.y));
        `);
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n normal*=faceDirection;')
        .replace('#include <opaque_fragment>',`
          // One soft transmission lobe, strongest against the low sun.
          #if NUM_DIR_LIGHTS > 0
            float wrap=pow(max(0.,dot(normalize(-vViewPosition),directionalLights[0].direction)),3.);
            outgoingLight+=diffuseColor.rgb*directionalLights[0].color*(.018+.062*wrap);
          #endif
          #include <opaque_fragment>
        `);
    };
    const geo=mergeVertices(sheaf()).setAttribute('aBloom',this.head);
    const mesh=this.mesh=new T.InstancedMesh(geo,material,count);
    mesh.name='灰芦麦梯田 · 金盏菊授粉带';
    mesh.receiveShadow=true;
    mesh.boundingSphere=new T.Sphere(new T.Vector3(159,1,-305),29);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    let k=FARM_PLOTS.length*perPlot;
    for(const {y,z} of TERRACES) for(let j=0;j<68;j++) {
      const color=j%4===0 ? 0xfff0b9 : 0xfda223;
      this.m.makeRotationY(j*4.37).scale(new T.Vector3(.77,.49+.096*Math.sin(j*3.5),.77));
      this.m.setPosition(147.4+j*.346,y+.02,z+5.87+.09*Math.sin(j));
      mesh.setMatrixAt(k,this.m);
      mesh.setColorAt(k,this.color.setHex(0x6d8d3f));
      const c=this.color.setHex(color);
      this.head.setXYZW(k++,c.r,c.g,c.b,2);
    }
  }

  /** Only restamp the plot whose growth stage changed on a simulation step. */
  sync(f:EstateState) {
    const {mesh,m,color,head}=this;
    let changed=false;
    const scale=new T.Vector3();
    for(const [i,p] of FARM_PLOTS.entries()) {
      const stage=cropStage(f,i);
      if(stage===this.stage[i])continue;
      changed=true;
      this.stage[i]=stage;
      let seed=379+769*i;
      const rand=()=>(seed=seed*16807%2147483647)/2147483647;
      const wheat=p.kind==='wheat';
      const h=[.19,.51,.79,1][stage]*heights[p.kind];
      const tint=stage<2 || wheat ? base[stage] : 0x779442;
      const bloom=new T.Color(stage===2 && wheat ? 0xf3db80 : headColor[p.kind]);
      for(let j=0;j<perPlot;j++) {
        const x=p.x+((j%units)+.5-.5*units)*.494+(rand()-.5)*.135;
        const z=p.z+(Math.floor(j/units)+.5-.5*units)*.494+(rand()-.5)*.135;
        const w=.89+.34*rand();
        m.makeRotationY(rand()*6.28).scale(scale.set(w,h*(.866+.18*rand()+.048*Math.sin(x+z)),w));
        const slot=i*perPlot+j;
        mesh.setMatrixAt(slot,m.setPosition(x,p.y,z));
        mesh.setColorAt(slot,color.setHex(tint).multiplyScalar(.91+.15*rand()));
        head.setXYZW(slot,bloom.r,bloom.g,bloom.b,stage<2 ? 0 : wheat ? 1 : p.kind==='citrus' ? 3 : 2);
      }
    }
    if(changed)mesh.instanceMatrix.needsUpdate=mesh.instanceColor!.needsUpdate=head.needsUpdate=true;
  }

  move(dt:number,actor:XYZ,friend?:XYZ) {
    const u=this.actors;
    u.uFarmTime.value=(u.uFarmTime.value+dt)%3600;
    u.uActorPos.value.copy(actor);
    const trail=u.uTrail.value;
    if(!this.initialized || trail.distanceToSquared(actor)>16)trail.copy(actor);
    else trail.lerp(u.uActorPos.value,1-Math.exp(-7*dt));
    this.initialized=true;
    if(friend)u.uCompanion.value.copy(friend);
    else u.uCompanion.value.set(0,-1000,0);
  }
}
