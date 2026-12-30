import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canGather, FIELD_NODES, type EstateState, type Forage } from '../recovery/sim/farmEstate';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { sampleWorldHeight } from './WorldTerrain';

// Compact, distinctive silhouettes. A single draw handles all species and
// their cooldowns, including the harvested stumps left close to the soil.
function herb(kind:Forage) {
  const b=new PaintedBatch();
  b.add('rock',0x686241,0,.006,0,1.39,.2,1.26);
  const green=0x6e9239, dark=0x466633;
  for(let j=0;j<8;j++){
    const a=j*2.4, x=Math.cos(a), z=Math.sin(a);
    b.add('bud',j%2 ? dark:green,x*.246,.19,z*.246,.18,.71,.24,-a,0,-1.2);
  }
  if(kind==='fungus'){
    b.limb([-.48,.18,-.18],[.55,.28,.04],.38,0x715641,'hex');
    for(let i=0;i<7;i++) {
      const x=Math.sin(i*2.31)*.4, z=.3*Math.cos(i*2.31);
      const h=.22+.062*i, r=.24+.045*i;
      b.add('trunk',0xe2d6a2,x,h/2,z,.12,h,.12);
      b.add('hex',0xdabb87,x,h-.024,z,r,.108,r);
      b.add('canopy',i%3 ? 0xbc622a : 0xd28944,x,h+.03,z,r*1.16,.215,r*1.16);
    }
  } else if(kind==='shoot'||kind==='bloom'){
    for(let i=0;i<6;i++){
      const a=i*2.4, x=Math.cos(a)*.267,z=Math.sin(a)*.267,h=.67+i*.092;
      b.limb([0,0,0],[x,h,z],.038,green);
      b.add('bud',i%2?dark:green,x,.44,z,.126,.91,.24,-a,0,-.49);
      if(kind==='shoot'){
        b.add('bud',0xd88f86,x,h,z,.151,.61,.151,-a,0,-.21);
        b.add('bud',0xffede1,x*1.17,h+.143,z*1.17,.116,.454,.116,-a,0,-.21);
      } else {
        b.add('canopy',0xfff5d8,x,h,z,.31,.29,.31);
        for(let k=0;k<4;k++)b.add('rock',0xf6f4c8,x+Math.cos(k*1.57)*.12,h+.038,z+Math.sin(k*1.57)*.12,.17,.17,.17);
      }
    }
  } else {
    const citrus=kind==='citrus', chili=kind==='pepper';
    const height=citrus?1.35:1.03;
    for(let j=0;j<8;j++) {
      const a=j*2.4, x=Math.cos(a), z=Math.sin(a), h=height*(.43+.076*j);
      b.limb([0,.1,0],[x*.38,h,z*.38],.068,dark);
      b.add('rock',j%2?0x62832c:0x7d9838,x*.29,h-.125,z*.29,.72,.48,.64);
      b.add('bud',0x9ba841,x*.31,h+.071,z*.31,.257,.463,.255,-a,0,-1.28);
      if(citrus){
        b.add('canopy',j%3?0xffa125:0xe2bd2d,x*.557,h-.12,z*.557,.275,.314,.275);
      } else if(chili){
        b.add('trunk',j%2?0xc43116:0xe54926,x*.516,h+.04,z*.516,.115,.334,.124,-a,0,-.25);
        b.add('bud',0xe7431b,x*.58,h+.191,z*.58,.089,.232,.089,-a,0,-.45);
      } else {
        b.add('hex',0xffac2a,x*.48,h+.085,z*.48,.125,.13,.125);
        for(let k=0;k<5;k++)b.add('bud',j%2?0xb1afeb:0xd9dbff,x*.48+Math.cos(k*1.256)*.096,
          h+.067,z*.48+Math.sin(k*1.256)*.096,.184,.13,.18);
      }
    }
  }
  return b.bake();
}

export const fieldPoints=FIELD_NODES.map(n=>({...n,y:sampleWorldHeight(n.x,n.z)}));

export function* assembleForage() {
  const geometries:T.BufferGeometry[]=[];
  for(const [i,{x,y,z,kind}] of fieldPoints.entries()) {
    if(kind==='sap')continue; // Maple and bucket rendered in the tree batch.
    const g=herb(kind);
    const a=new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*4),4);
    // Pack a thin-cap flag in the fractional bit of the integer node code.
    const code=kind==='fungus' ? i+.5 : i;
    for(let j=0;j<a.count;j++) a.setXYZW(j,x,y,z,code);
    geometries.push(g.translate(x,y,z).setAttribute('aBush',a));
    yield;
  }
  const compact=mergeGeometries(geometries);
  for(const g of geometries)g.dispose();
  return compact;
}

export class FarmForage {
  private readonly growth={value:new Float32Array(FIELD_NODES.length).fill(1)};
  private readonly actor={value:new T.Vector3()};
  readonly mesh:T.Mesh;
  constructor(geometry:T.BufferGeometry) {
    const material=new T.MeshLambertMaterial({vertexColors:true});
    const mesh=this.mesh=new T.Mesh(geometry,material);
    mesh.name='高原采集点';
    mesh.receiveShadow=true;
    material.customProgramCacheKey=()=>'field-nodes-v1';
    material.onBeforeCompile=shader=>{
      shader.uniforms.uActorPos=this.actor;
      shader.uniforms.uGrowth=this.growth;
      shader.vertexShader=`attribute vec4 aBush; uniform vec3 uActorPos;
        uniform float uGrowth[${FIELD_NODES.length}]; varying float vHarvest,vCap;
      `+shader.vertexShader.replace('#include <begin_vertex>',`
        float f=uGrowth[int(aBush.w)];
        vec3 transformed=mix(aBush.xyz,position, f);
        float d=length(uActorPos-aBush.xyz);
        vHarvest=(1.-smoothstep(1.,3.1,d))*f;
        vCap=step(.25,fract(aBush.w))*smoothstep(.16,.29,position.y-aBush.y);
        if(d>180.)transformed=aBush.xyz;
      `);
      shader.fragmentShader='varying float vHarvest,vCap;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 eye=normalize(vViewPosition);
        float rim=pow(1.-min(1.,abs(dot(eye,normal))),2.);
        #if NUM_DIR_LIGHTS > 0
          // The shadow-casting sun supplies both colour and direction.
          vec3 sun=directionalLights[0].direction;
          float wrap=pow(max(0.,dot(-eye,sun)),3.);
          float thin=vCap*max(0.,-dot(sun,normal))*(.038+.116*rim+.089*wrap);
          outgoingLight+=diffuseColor.rgb*directionalLights[0].color*
            (vec3(.026+.085*wrap)+thin*vec3(1.,.74,.48));
        #endif
        outgoingLight+=vec3(1.,.73,.29)*rim*vHarvest*.72;
        #include <opaque_fragment>
      `);
    };
  }

  update(f:EstateState|undefined,tick:number,player:{x:number;y:number;z:number}) {
    this.actor.value.copy(player);
    let active=false;
    for(const [i,n] of fieldPoints.entries()) {
      if(n.kind==='sap')continue;
      if((player.x-n.x)**2+(player.z-n.z)**2<180**2)active=true;
      this.growth.value[i]=f && !canGather(f,i,tick) ? .16 : 1;
    }
    this.mesh.visible=active;
  }
}
