import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { course, distanceOnBed, inlet, soilStart } from '../../visuals/ChannelCourse';
import { channelWater } from '../../visuals/ChannelWater';
import { getBrushField } from '../../visuals/BrushField';
import type { HomesteadState } from '../sim/homestead';
import { channelFlowing, silt } from '../sim/lakeChannel';
import { PaintedBatch } from './PaintedBatch';

const shale = [0x766657,0x947f6d,0xc3ac8c,0x555452,0x918b7c];
const metal = 0x354a4c, brass = 0xdc8c37;

function mesh(b:PaintedBatch) {
  const m=new T.Mesh(b.bake(),new T.MeshLambertMaterial({vertexColors:true}));
  m.receiveShadow=true;
  return m;
}

// Broken retaining wall, old iron outlet, measuring posts and warm gravel.
// The low pieces sit on the bank and leave both the footpath and shot clear.
function edging(front:T.IUniform<number>) {
  const b=new PaintedBatch();
  for(let i=1;i<course.length;i++) {
    const a=course[i-1], p=course[i], span=p.d-a.d;
    for(const side of [-1,1]){
      const x=a.x+a.dx*a.r*side*1.27, z=a.z+a.dz*a.r*side*1.27;
      const dx=p.x+p.dx*p.r*side*1.27-x,dz=p.z+p.dz*p.r*side*1.27-z;
      const n=Math.ceil(span/.78);
      for(let k=0;k<n;k++){
        const tag=i*7+k+(side+1)*13, f=(k+.5)/n;
        const ox=x+dx*f,oz=z+dz*f;
        if (tag%4!==1) {
          const height=.14+.018*(tag%6);
          b.add('box',shale[tag%5],ox,.057,oz,.22,height,Math.hypot(dx,dz)/n*.90,
            Math.atan2(dx,dz)+.11*Math.sin(tag*4),.078*Math.sin(tag),.13*Math.cos(tag));
        } else {
          b.add('rock',shale[tag%5],ox,.087,oz,.48,.31,.56,tag);
        }
        if (tag%3!==0) b.add('rock',shale[(tag+1)%5],ox+side*.17,.083,oz-.185,
          .28,.18,.24,tag);
      }
    }
  }
  // Silt catches broken shale and last year's reeds in clusters. Leave the
  // centre open for the existing farms, and the feeder mouth for the wash.
  let seed=1397;
  const rand=()=>(seed=seed*16807%2147483647)/2147483647;
  for(let i=0;i<23;i++){
    const a=i*2.4;
    const x=silt.x+Math.sin(a)*(silt.rx+.12),z=silt.z+Math.cos(a)*(silt.rz+.12);
    if ((z<18.47 && x>-8.5) || i%4===1) continue;
    const count=2+i%3;
    for(let j=0;j<count;j++) {
      const size=.075+.41*rand()**2;
      const u=x+rand()*.64-.32,v=z+rand()*.7-.35;
      b.add('rock',shale[(i+j)%5],u,.037,v,size,.08+size*.32,size*1.28,rand()*6);
    }
    if(i%3===0)continue;
    for(let j=0;j<6;j++) {
      const u=x+.16*rand(),v=z+.17*rand();
      b.limb([u,.027,v],[u+.29*rand()-.065,.065+.22*rand(),v+.28*rand()-.18],.054,
        [0xc6b169,0x88753e,0x63562e,0x837843][j%4],'bud');
    }
  }
  // Loose chips and scoured bars break up the edges of the straight run.
  for(let i=5;i<course.length;i++){
    const node=course[i];
    for(let j=0;j<6;j++){
      const shift=(j%2?1:-1)*node.r*(.75+.58*rand());
      const x=node.x+node.dx*shift+node.dz*.58*rand();
      const z=node.z+node.dz*shift-node.dx*.47*rand();
      const r=.042+.131*rand();
      b.add('rock',shale[(i+j)%5],x,.085,z,r,.27*r+.05,1.55*r,rand()*2);
    }
  }
  for (const [x,z] of [[-7.7,5.24],[-6.73,10.33],[-5.14,10.47],[-7.98,16.96]]) {
    b.add('box',metal,x,.28,z,.115,.64,.14);
    b.add('box',brass,x,.52,z,.137,.124,.165);
    for (let i=0;i<3;i++) b.add('box',0xf7e8c9,x,.19+i*.093,z+.074,.098,.031,.011);
  }
  b.add('hex',metal,-7.73,.258,5.61,.68,1.21,.68,.98,Math.PI/2);
  b.add('round',0x835335,-7.31,.258,5.9,.754,.105,.754,.98,Math.PI/2);
  b.add('round',0x203538,-7.245,.258,5.94,.502,.118,.502,.98,Math.PI/2);
  for(const dz of [-.115,0,.115]) b.add('box',brass,-7.18+dz,.26,5.99-dz*1.44,.028,.4,.028);
  const edging=mesh(b), geo=edging.geometry, pos=geo.getAttribute('position');
  // Precompute a flow station for each vertex. Stones at the foot of
  // the channel darken as the flood passes over them, including on load.
  const mark=new T.BufferAttribute(new Float32Array(pos.count),1);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i);
    const d=z>18.3 ? soilStart+1.67*(1+(z-silt.z)/silt.rz)+.56*Math.abs(x-silt.x)/silt.rx
      : distanceOnBed({x,z});
    mark.setX(i,d);
  }
  geo.setAttribute('flowMark',mark);
  edging.material.customProgramCacheKey=()=> 'shore-edging';
  edging.material.onBeforeCompile=shader=>{
    shader.uniforms.waStoneFront=front;
    shader.uniforms.waScree={value:getBrushField()};
    shader.vertexShader='attribute float flowMark; varying float waMark; varying vec3 waChip;\n'
      +shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        waMark=flowMark;
        waChip=position;
      `);
    shader.fragmentShader='varying float waMark; varying vec3 waChip; uniform float waStoneFront; uniform sampler2D waScree;\n'
      +shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec4 stroke=texture2D(waScree,(waChip.xz+waChip.y*vec2(.83,-.77))*vec2(.26,.53));
        float salt=smoothstep(.48,.77,stroke.g+.24*stroke.a);
        float edge=smoothstep(.08,.2,waChip.y+.11*(stroke.r-.5));
        float damp=(1.-edge)*smoothstep(-.29,.33,waStoneFront-waMark);
        diffuseColor.rgb*=.63+.58*stroke.g+.27*salt;
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.26,.48,.62),damp);
      `);
  };
  return edging;
}

// Reeds respond to the water at their roots. The separate succession field
// remains the sole source of wild meadow flowers and their pollination.
function reeds() {
  const leaves=new PaintedBatch();
  for (let i=0;i<27;i++) {
    const a=i*2.4;
    const x=silt.x+Math.sin(a)*(silt.rx+.07),z=silt.z+Math.cos(a)*(silt.rz+.07);
    if ((z<18.45 && x>-8.5) || (z>22.57 && x>-9.8) || i%5===4) continue;
    for(let j=-2;j<=2;j++){
      const s=.21+.21*Math.sin(a*3+j*.8);
      const tip:[number,number,number]=[x+.149*j,s+.18,z+Math.sin(j)*.24];
      leaves.limb([x,.012,z],tip,.104,j%2 ? 0x94bd4f : 0x439867,'bud');
    }
    if(i%3===0) {
      leaves.add('trunk',0xb9ba5b,x,.26,z,.035,.58,.035,a);
      leaves.add('hex',0xc67335,x,.6,z,.073,.194,.073,a);
    }
  }
  return mesh(leaves);
}

// Per-pixel clearance along the view ray to the operator's body. Dither
// the intervening surface only, retaining its silhouette, depth and shadow.
// In particular casting *at* the gate leaves the entire strike face opaque.
function cutaway(material:T.Material, feet:T.IUniform<T.Vector3>) {
  const paint=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-clearance';
  material.onBeforeCompile=(shader,renderer)=>{
    paint.call(material,shader,renderer);
    shader.uniforms.waFeet=feet;
    shader.vertexShader='varying vec3 waSlateWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      waSlateWorld=(modelMatrix*vec4(position,1.)).xyz;
    `);
    shader.fragmentShader='uniform vec3 waFeet; varying vec3 waSlateWorld;\n'
      +shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        vec3 toFeet=waFeet-waSlateWorld;
        if(dot(toFeet,toFeet)<13.){
          vec3 ray=normalize(waSlateWorld-cameraPosition);
          vec3 base=toFeet+vec3(0.,.52,0.);
          vec3 height=vec3(0.,1.03,0.);
          vec3 offset=base-ray*dot(ray,base);
          vec3 axis=height-ray*dot(ray,height);
          float t=clamp(-dot(offset,axis)/max(.0001,dot(axis,axis)),0.,1.);
          float gap=length(offset+t*axis);
          float cut=(1.-smoothstep(.41,.85,gap))*smoothstep(.05,.51,dot(base+height*t,ray));
          float screen=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          if(screen<.975*cut) discard;
        }
      `);
  };
}

function fault() {
  const b=new PaintedBatch();
  const slab=new RoundedBoxGeometry(2.1,1.84,1.46,1,.27);
  // Cut the shoulders without perturbing either hitting face.
  const attr=slab.attributes.position;
  for(let i=0;i<attr.count;i++){
    const x=attr.getX(i),y=attr.getY(i),z=attr.getZ(i);
    const crown=Math.max(y-.45,0);
    attr.setXYZ(i,x*(.995-.245*Math.max(y,0))-.28*crown,
      y-.39*Math.max(x+.14,0)*crown+.16*crown*Math.sin(x*6+z*3),
      z*(1-.47*crown)+.11*crown);
  }
  slab.computeVertexNormals();
  b.add(slab,0x786868,0,-.024,0,1,1,1);
  for(const sign of [-1,1]){
    b.add('rock',0x646066,sign*.74,-.68,.19,.85,.8,1.37,sign*.5);
    b.add('rock',0x9a8273,sign*.83,-.69,-.16,.72,.57,1.1,-sign*.45);
    b.add('rock',0x8e8173,sign*.67,-.8,sign*.64,.74,.69,.52,sign*.23);
  }
  b.add('rock',0x98847c,-.41,.73,-.08,1.12,.64,1.16,-.52,0,-.22);
  b.add('rock',0x6c6165,.61,-.56,.62,.49,.6,.45,.1);
  const core=mesh(b);
  slab.dispose();
  core.castShadow=true;
  const chill={value:0};
  core.material.customProgramCacheKey=()=> 'shore-slate';
  core.material.onBeforeCompile=shader=>{
    shader.uniforms.waSlateInk={value:getBrushField()};
    shader.uniforms.waChill=chill;
    shader.vertexShader='varying vec3 facePos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfacePos=position;');
    shader.fragmentShader='uniform sampler2D waSlateInk; uniform float waChill; varying vec3 facePos;\n'
      +shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 q=vec2(facePos.x+.38*facePos.z,facePos.y+.25*facePos.x);
        vec4 grain=texture2D(waSlateInk,q*vec2(.31,.62));
        float band=smoothstep(.44,.62,grain.g+.18*sin(q.y*15.+grain.r*2.+facePos.z*3.));
        diffuseColor.rgb*=.57+.58*grain.r+.44*band;
        float rim=smoothstep(.3,.85,facePos.y+.07*grain.r);
        diffuseColor.rgb+=vec3(.102,.118,.141)*rim;
        float ice=waChill*(.33+.44*grain.g+.24*rim+.17*band);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.76,.94),ice);
      `).replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=ice*vec3(.06,.20,.29);
      `);
  };
  const seams=new PaintedBatch();
  const lines=[
    [[-.84,.13],[-.48,.04],[-.26,.13],[.035,-.06],[.26,.045],[.47,-.14],[.888,-.19]],
    [[-.42,.06],[-.48,.36],[-.31,.55],[-.37,.674]],
    [[-.27,.13],[-.04,.34],[.27,.42],[.34,.6]],
    [[.035,-.06],[-.12,-.29],[.15,-.45],[-.03,-.776]],
    [[.47,-.14],[.48,-.36],[.76,-.51]],
  ];
  for(const side of [1,-1]) for(const line of lines) {
    for(let k=1;k<line.length;k++){
      const [x,y]=line[k-1],[u,v]=line[k];
      const w=(k===line.length-1 ? .027 : .057);
      seams.limb([x,y,side*.742],[u,v,side*.742],w,0xffffff,'trunk');
    }
  }
  for (const side of [1,-1]) {
    seams.add('bud',0xffffff,.035,-.06,side*.741,.27,.205,.14,0,0,.23);
    const ridge = (y:number,z:number):[number,number,number] =>
      [side*(1.057-.258*Math.max(y,0)),y,z];
    const center=ridge(.085,-.06);
    seams.limb(ridge(-.13,.51),ridge(-.079,.25),.045,0xffffff);
    seams.limb(ridge(-.079,.25),center,.064,0xffffff);
    seams.limb(center,ridge(-.014,-.52),.052,0xffffff);
    seams.limb(center,ridge(.33,.06),.057,0xffffff);
    seams.limb(ridge(.33,.06),ridge(.48,.27),.036,0xffffff);
    seams.limb(ridge(-.079,.25),ridge(-.52,.1),.033,0xffffff);
  }
  const crack=new T.Mesh(seams.bake(),new T.MeshBasicMaterial({color:0xffb458,toneMapped:false}));
  core.add(crack);
  const feet={value:new T.Vector3(0,-100,0)};
  cutaway(core.material,feet);
  cutaway(crack.material,feet);
  return {core,chill,crack,feet};
}

export class ChannelView {
  readonly bed = new T.Group();
  readonly rock = fault();
  private front={value:inlet};
  private time={value:0};
  private rushes=reeds();
  private stop=0;

  constructor(){
    this.bed.name='寒湖 · 旧引渠';
    this.bed.add(channelWater(this.front,this.time),edging(this.front),this.rushes);
  }
  private limit(h?:HomesteadState) {
    if(channelFlowing(h)) return soilStart+4.5;
    return h?.stops[0].restored ? this.stop : Math.min(inlet+.72,this.stop);
  }
  reset(h:HomesteadState|undefined,at:{x:number;z:number}) {
    this.stop=Math.max(.04,distanceOnBed(at)-.52);
    this.front.value=this.limit(h);
    this.update(h,false,0);
  }
  update(h:HomesteadState|undefined,cold:boolean,dt:number) {
    this.time.value+=dt;
    const d=this.front.value=Math.min(this.limit(h),this.front.value+dt*4.1);
    const green=T.MathUtils.smoothstep(d,soilStart+.79,soilStart+4.1);
    this.rushes.visible=green>.001;
    this.rushes.scale.y=green;
    this.rock.chill.value=cold ? 1 : 0;
    this.rock.crack.material.color.setHex(cold ? 0xddffff : 0xffb458);
  }
}
