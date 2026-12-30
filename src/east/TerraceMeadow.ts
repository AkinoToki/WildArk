import { offsetOf } from '../world/WorldRegistry';
import { inVillage } from '../world/VillagePlan';
import * as THREE from 'three';
import { getBrushField } from '../visuals/BrushField';
import { highlandWind } from '../visuals/HighlandWind';
import { meadowGrowth, meadowWave } from '../visuals/MeadowShade';
import { bladeMask, bladeInk, tuft, wildflowers } from '../visuals/MeadowPlants';
import { PlantRange, plantDetail } from '../visuals/PlantRange';
import { fieldWeather } from '../visuals/WeatherGround';
import { SurfacePaint } from '../visuals/Weathering';

// Lower clouds run across the stepped meadow. Their short blue shadows and
// chalk scuffs are painted once in world coordinates for turf and grass tips.
export const cloudShade = `
  uniform sampler2D stepBrush;
  uniform vec4 stepWeather;
  vec3 shelfLight(vec3 p){
    // The field changes from cool sedge to straw in broad patches. Keep the
    // patch boundary rooted in the soil while its cloud shadow drifts over it.
    vec4 wash=texture2D(stepBrush,vec2(p.x*.027+p.z*.011,p.z*.052));
    float dry=smoothstep(.29,.70,wash.r+.19*(wash.g-.5));
    vec3 meadow=mix(vec3(.58,.72,.89),vec3(1.13,.98,.76),dry);
    vec2 q=p.xz+vec2(0.,1.6)+vec2(-.49,.28)*stepWeather.w;
    vec4 broad=texture2D(stepBrush,q*.017);
    float dab=texture2D(stepBrush,q*.069).g;
    float d=broad.r+.19*(dab-.5)+.1*(broad.g-.5);
    return meadow*mix(vec3(.186,.25,.51),vec3(1.),smoothstep(.377,.49,d));
  }
`;
function terraceMaterial(street=false) {
  const m=new THREE.MeshLambertMaterial({side:THREE.DoubleSide});
  m.customProgramCacheKey=()=>street?'street-meadow':'terrace-meadow';
  m.onBeforeCompile=shader=>{
    shader.uniforms.uFieldWeather=fieldWeather;
    shader.uniforms.stepWeather=fieldWeather;
    shader.uniforms.stepBrush={value:getBrushField()};
    shader.uniforms.uMask={value:bladeMask()};
    const vary='varying vec3 maskUV, vTrail;\n';
    shader.vertexShader=highlandWind+meadowWave+plantDetail+vary+'attribute float petal;\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);')
      .replace('#include <begin_vertex>',`
        vec3 root=instanceMatrix[3].xyz;
        maskUV=vec3(uv,petal);
        vec2 wave=windFront(root.xz);
        float flutter=sin(root.x*1.7+root.z*.18-uFieldWeather.w*4.8);
        float gust=uFieldWeather.x;
        float beta=clamp(.15+.44*wave.x+.11*wave.y+.052*flutter+.2*gust,.0,.92);
        vec2 lean=vec2(.8,-.6)*beta+vec2(.6,.8)*(.061*wave.y+.026*flutter);
        // Bend in world space, then return the displacement to each card's
        // local axes so the standard shadow, light and fog passes follow it.
        float joint=petal>.5 ? .84 : position.y;
        float bend=joint*mix(joint,1.,smoothstep(.56,.96,beta));
        vec2 ax=instanceMatrix[0].xz,az=instanceMatrix[2].xz;
        vec3 transformed=position;
        transformed.xz+=vec2(dot(lean,ax),dot(lean,az))*bend*instanceMatrix[1].y/dot(ax,ax);
        transformed.y-=(1.-sqrt(1.-beta*beta))*bend;
        transformed*=plantDetail(root);
        vTrail=(instanceMatrix*vec4(position.x,0.,position.z,1.)).xyz;
        float tip=smoothstep(.04,.87,position.y);
        float sheen=smoothstep(.23,.67,beta)*(.48+.52*wave.x);
        vec3 leaves=mix(vec3(.107,.176,.064),vec3(.85,.97,.35),tip)*instanceColor;
        leaves+=tip*sheen*vec3(.23,.19,.07)*(1.+gust);
        leaves*=mix(vec3(1.),vec3(.65,.74,.84),uFieldWeather.y*(1.-.6*tip));
        vColor=petal>.5?(petal>1.5?vec3(.95,.48,.03):instanceColor)*2.2:leaves;
      `);
    shader.fragmentShader=cloudShade+vary+'uniform sampler2D uMask;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal*=faceDirection;')
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 painted=diffuseColor.rgb;
        ${bladeInk}
        diffuseColor.rgb=painted;
      `)
      .replace('#include <opaque_fragment>',`
        vec3 sunwash=${street?'mix(vec3(.62,.74,.71),vec3(.90,.89,.72),texture2D(stepBrush,vTrail.xz*.066).r)':'shelfLight(vTrail)'};
        outgoingLight*=mix(sunwash,sqrt(sunwash),.78*step(.5,maskUV.z));
        #include <opaque_fragment>
      `);
  };
  return m;
}

type Turf = {pos:number[],paints:number[]};

export function plantTerraces(group:THREE.Group,turf:Turf,trailEnd:number,terrainEnd:number) {
  let seed=227;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const a=new THREE.Vector3(), b=a.clone(), c=a.clone(), n=a.clone();
  const plant=new THREE.Object3D(), color=new THREE.Color();
  const stems:number[]=[], blooms:number[]=[];
  // Keep the two arms of the L-shaped meadow separate. A single AABB
  // includes the empty corner nearest the station, where every blade
  // would already have faded out in the vertex shader.
  const north=new PlantRange(),south=new PlantRange();
  for(let i=0;i<terrainEnd;i+=9) {
    if(turf.paints[i/3]!==SurfacePaint.Growth) continue;
    a.fromArray(turf.pos,i);
    b.fromArray(turf.pos,i+3).sub(a);
    c.fromArray(turf.pos,i+6).sub(a);
    n.crossVectors(b,c);
    const area=Math.abs(n.y)*.5;
    if(area<.001)continue;
    // Preserve the path at the crest, concentrating fine blades where
    // the two lookouts meet. Sparse caps still break up the cliff edges.
    const summit=i<trailEnd && b.y===0 && c.y===0;
    const density=summit ? 3.6 : i<trailEnd ? 1.56 : .36;
    const count=Math.floor(area*density+random());
    for(let j=0;j<count;j++){
      const s=Math.sqrt(random()),t=random();
      plant.position.copy(a).addScaledVector(b,s*t).addScaledVector(c,s*(1-t));
      const {x,z}=plant.position;
      const track=Math.min(Math.abs(x-170+.95*Math.sin(z*.31)),Math.abs(z+24+.62*Math.sin(x*.63)));
      const edge=THREE.MathUtils.smoothstep(track,.57,2.05);
      const patch=meadowGrowth(x*2.1,z*2.1);
      const size=(.247+.29*random()+patch*.29)*(.12+.88*edge);
      const width=(.83+.45*random())*(.35+.65*edge);
      plant.rotation.y=random()*Math.PI*2;
      plant.position.y-=.029;
      (z < -15 ? north : south).add(plant.position);
      plant.scale.set(width,size,width);
      plant.updateMatrix();
      // Fit both axes to the actual triangle, even on the steep switchback.
      const m=plant.matrix.elements;
      m[1]=-(n.x*m[0]+n.z*m[2])/n.y;
      m[9]=-(n.x*m[8]+n.z*m[10])/n.y;
      plant.matrix.toArray(stems,stems.length);
      color.setScalar(.55+.53*patch+.32*random()).toArray(stems,stems.length);
      const drift=meadowGrowth(x*4.98+z*1.6,z*5.8);
      // Three denser drifts line the high shoulders above the worn trail.
      const patchSeed=summit?Math.max(
        1-Math.hypot(x-165,z+19)*.55,
        1-Math.hypot(x-167,z+22)*.65,
        1-Math.hypot(x-166,z+27)*.44
      ):0;
      if(track>1.4 && random()<Math.max(patchSeed,(summit ? .31 : .11)*THREE.MathUtils.smoothstep(drift,.54,.78))){
        const height=size*(1.08+.47*random());
        plant.scale.set(height*.72,height,height*.72);
        plant.updateMatrix();
        plant.matrix.toArray(blooms,blooms.length);
        color.setHex(wildflowers[Math.floor(random()*wildflowers.length)]).toArray(blooms,blooms.length);
      }
    }
  }
  addBeds(group,stems,blooms,north,south,'逐云台地');
}

// Reuse the same wind, blade mask and wildflower prototypes. Street shadows
// come from the overhead structures, without the terrace cloud projection.
export function plantVerge(group:THREE.Group){
  const stems:number[]=[],blooms:number[]=[];
  const west=new PlantRange(),east=new PlantRange();
  const plant=new THREE.Object3D(), tint=new THREE.Color();
  let seed=8363;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const quay=offsetOf('whitecove');
  function scatter(x:number,z:number,street:boolean){
    if(x<115 && z>12 && inVillage(x+quay.x,z+quay.z,.2))return;
    // Exclude the open mine shaft, paved service court and cultivated beds.
    if ((x < 56.65 && z > -16.6 && z < 13.8) || (x < 61.8 && z >= 13.8 && z < 20.8)) return;
    const lane=Math.abs(z-23);
    if(!street && (x>96 && z<34 || z<-9 && x>62 || x>=61 && x<=91 && z<15.9 && z>-5.5 ||
        Math.abs(x-76)<2.35 && z<23 && z>15 || lane<2.24 || Math.abs(z+24)<2.1))return;
    if(street && (lane<1.6 || (lane<2.94 && rand()>.14) || Math.hypot(x-121,z-20.2)<1.4))return;
    const growth=meadowGrowth(x*1.7,z*1.7);
    if(rand()>.44+.82*growth)return;
    const edge=THREE.MathUtils.smoothstep(lane,1.85,4.1);
    const width=(.62+.55*rand())*(.36+.64*edge);
    const height=(.22+.31*rand()+.31*growth)*(.18+.82*edge);
    plant.position.set(x,-.018,z);
    (x<96?west:east).add(plant.position);
    plant.rotation.y=rand()*Math.PI*2;
    plant.scale.set(width,height,width);
    plant.updateMatrix();
    plant.matrix.toArray(stems,stems.length);
    tint.setScalar(.56+.53*growth+.31*rand()).toArray(stems,stems.length);
    if(edge>.64 && rand()<.24*THREE.MathUtils.smoothstep(meadowGrowth(4*x+z,5*z),.48,.79)){
      plant.scale.set(.75*height,1.19*height,.75*height);
      plant.updateMatrix();
      plant.matrix.toArray(blooms,blooms.length);
      tint.setHex(wildflowers[Math.floor(rand()*wildflowers.length)]).toArray(blooms,blooms.length);
    }
  }
  for(let i=0;i<19500;i++)scatter(50+96*rand(),94*rand()-47,false);
  for(let i=0;i<2210;i++)scatter(96+49*rand(),14.75+16.5*rand(),true);
  // Thin lines of volunteer grass in the transverse slab joints.
  for(let i=0;i<18;i++)for(let j=0;j<14;j++){
    const z=23+(rand()-.5)*5.6;
    if(Math.abs(Math.abs(z-23)-.76)<.15)continue;
    const x=100.4+i*2.4+(rand()-.5)*.14;
    plant.position.set(x,.023,z);
    plant.rotation.y=rand()*Math.PI;
    plant.scale.set(.21,.08+rand()*.16,.21);
    plant.updateMatrix();
    plant.matrix.toArray(stems,stems.length);
    tint.setScalar(.55+.56*rand()).toArray(stems,stems.length);
  }
  addBeds(group,stems,blooms,west,east,'旧城');
}

function addBeds(group:THREE.Group,stems:number[],blooms:number[],north:PlantRange,south:PlantRange,name:string){
  const plant=new THREE.Object3D(),color=new THREE.Color();
  const mat=terraceMaterial(name==='旧城');
  function bed(data:number[],flowers:boolean){
    const count=data.length/19;
    const mesh=new THREE.InstancedMesh(tuft(flowers),mat,count);
    for(let i=0;i<count;i++){
      mesh.setMatrixAt(i,plant.matrix.fromArray(data,i*19));
      mesh.setColorAt(i,color.fromArray(data,i*19+16));
    }
    mesh.name=name+(flowers?' · 风花':' · 风草');
    if(name==='旧城')mesh.userData.groundPlant=true;
    mesh.receiveShadow=true;
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius+=1.25;
    // The shape is also in use across the valley. Cull only this
    // instance batch, never the shared geometry's draw range.
    // From the lake the bounding sphere of the long east verge can span
    // the entire path, even when every blade is behind the camera. Test
    // the actual planting rectangle as well. Re-evaluate for mirror views.
    const clip = new THREE.Matrix4(), frustum = new THREE.Frustum();
    if (name==='旧城') {
      mesh.computeBoundingBox();
      // Include the full blade bend and the shrink back to each root.
      mesh.boundingBox!.expandByScalar(2);
    }
    mesh.onBeforeRender=(_renderer,_scene,camera)=>{
      let show=north.inView(camera.position)||south.inView(camera.position);
      if (show && name==='旧城' && mesh.boundingBox) {
        clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
        show=frustum.setFromProjectionMatrix(clip).intersectsBox(mesh.boundingBox);
      }
      mesh.count=show?count:0;
    };
    return mesh;
  }
  const grass=bed(stems,false);
  grass.add(bed(blooms,true));
  group.add(grass);
}
