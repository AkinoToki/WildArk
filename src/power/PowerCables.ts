import * as T from 'three';
import { sampleWorldHeight } from '../world/WorldTerrain';
import type { Point3, PowerGrid, PowerNode } from './PowerGridSim';
import { socketY } from './PowerKit';

export const HOP_SECONDS = .18;

// The design sag remains on the link. Take up excess slack only if the
// drape would run underground, e.g. a long span between two low pylons.
function clearSag(a:PowerNode,b:PowerNode,sag:number) {
  const y=a.pos[1]+socketY[a.kind];
  const rise=b.pos[1]+socketY[b.kind]-y;
  for (let i=1;i<16;i++) {
    const t=i/16;
    const x=a.pos[0]+t*(b.pos[0]-a.pos[0]), z=a.pos[2]+t*(b.pos[2]-a.pos[2]);
    sag=Math.min(sag,(y+t*rise-sampleWorldHeight(x,z)-.16)/(4*t*(1-t)));
  }
  return Math.max(.01,sag);
}

// One row per permanent span, plus a reserved row for the active reel.
// The unit tube and span attributes stay on the GPU between topology edits.
function spans(count:number) {
  const g = new T.InstancedBufferGeometry();
  const tube = new T.CylinderGeometry(1,1,1,8,32,true);
  g.setIndex(tube.index);
  g.setAttribute('position',tube.attributes.position);
  g.setAttribute('uv',tube.attributes.uv);
  g.setAttribute('aFrom',new T.InstancedBufferAttribute(new Float32Array((count+1)*4),4));
  g.setAttribute('aTo',new T.InstancedBufferAttribute(new Float32Array((count+1)*4),4));
  // Negative sag marks the moving end. Hide this last row when the reel is stowed.
  g.attributes.aFrom.setW(count,-1);
  g.instanceCount=count;
  return g;
}

const vertexShader = /* glsl */`
  uniform float uTime;
  uniform vec4 uFeed;
  uniform vec3 uReel;
  attribute vec4 aFrom;
  attribute vec4 aTo;
  varying vec4 vCable;
  #include <fog_pars_vertex>
  void main() {
    bool hand=aFrom.w<0.;
    vec4 feed=hand ? uFeed : aFrom;
    vec3 endPos=hand ? uReel : aTo.xyz;
    float t=uv.y, bend=4.*t*(1.-t);
    vec3 axis=endPos-feed.xyz;
    float span=length(axis.xz);
    vec3 side=span>.001 ? vec3(axis.z,0.,-axis.x)/span : vec3(1.,0.,0.);
    float phase=uTime*1.53+feed.x*.18+feed.z*.08;
    float wind=(sin(phase)+.37*sin(phase*1.73))*min(span*.003,.16);
    vec3 slack=side*wind-vec3(0.,feed.w,0.);
    vec3 along=axis+4.*(1.-2.*t)*slack;
    vec3 tangent=length(along)>.0001 ? normalize(along) : vec3(0.,1.,0.);
    vec3 radial=position.x*side+position.z*cross(side,tangent);
    vec3 centre=feed.xyz+t*axis+bend*slack;
    // Prevent a close pass between the camera and the reel hiding the
    // operator or the pump. Preserve full width in the rest of the span.
    float distanceToEye=length((modelViewMatrix*vec4(centre,1.)).xyz);
    float radius=(hand ? .052 : .063)*smoothstep(.25,5.8,distanceToEye);
    vec4 mvPosition=modelViewMatrix*vec4(centre+radius*radial,1.);
    gl_Position=projectionMatrix*mvPosition;
    vec3 n=mat3(modelViewMatrix)*radial;
    vCable=vec4(t,aTo.w,hand?1.:0.,abs(dot(n,normalize(-mvPosition.xyz))));
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */`
  uniform float uTime, uAlert;
  varying vec4 vCable;
  #include <fog_pars_fragment>
  void main() {
    float t=vCable.x, facing=smoothstep(.46,.99,vCable.w);
    vec3 colour;
    if (vCable.z>.5) {
      float sheen=.5+.5*cos(24.*t-5.*uTime);
      vec3 orange=mix(vec3(2.4,.55,.016),vec3(3.,.043,.004),uAlert);
      colour=orange*(.77+.31*sheen)+vec3(1.6,1.34,.36)*facing*(1.-.84*uAlert);
    } else {
      colour=vec3(.022,.031,.042)*(1.26-.55*facing);
      // aTo.w < 0 means disconnected. The first front advances one BFS hop
      // per tick, followed by a quieter, slower maintenance pulse.
      if (vCable.y>=0.) {
        float age=uTime-vCable.y;
        float wake=age/${HOP_SECONDS}-t;
        float flash=(1.-smoothstep(.02,.42,abs(wake)))*smoothstep(-.16,0.,wake);
        float trail=smoothstep(0.,.19,wake)*(1.-smoothstep(.06,.84,age));
        float periodic=mod(age-1.1,3.35)/.94-t;
        float beat=step(1.1,age)*(1.-smoothstep(.0,.23,abs(periodic)));
        colour+=vec3(.08,1.65,2.1)*(flash+.22*trail+.53*beat)*(1.+.39*facing);
      }
    }
    gl_FragColor=vec4(colour,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export class PowerCables {
  private firstPulse=0;
  private lastHop=0;
  private readonly uniforms={
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    uTime:{value:0},uAlert:{value:0},uFeed:{value:new T.Vector4()},uReel:{value:new T.Vector3()},
  };
  readonly mesh=new T.Mesh(spans(0),new T.ShaderMaterial({
    uniforms:this.uniforms,vertexShader,fragmentShader,fog:true,
  }));

  constructor() {
    this.mesh.name='Power spans';
    this.mesh.frustumCulled=false;
    this.mesh.raycast=()=>{};
  }

  get pulseHop() {
    const hop=(this.uniforms.uTime.value-this.firstPulse)/HOP_SECONDS;
    return this.firstPulse>0 && hop>=0 && hop<this.lastHop ? hop : -1;
  }

  rebuild(grid:PowerGrid, nodes:ReadonlyMap<string,PowerNode>, epoch:number) {
    this.firstPulse=epoch;
    this.lastHop=0;
    const {mesh}=this;
    if (mesh.geometry.attributes.aFrom.count!==grid.links.length+1) {
      mesh.geometry.dispose();
      mesh.geometry=spans(grid.links.length);
    }
    const {aFrom,aTo}=mesh.geometry.attributes;
    grid.links.forEach((edge,i)=>{
      let a=nodes.get(edge.fromId)!, b=nodes.get(edge.toId)!;
      if (a.hopDistance>b.hopDistance) [a,b]=[b,a];
      const start=a.powered && b.powered ? epoch+a.hopDistance*HOP_SECONDS : -1;
      if (start>=0) this.lastHop=Math.max(this.lastHop,a.hopDistance+1);
      aFrom.setXYZW(i,a.pos[0],a.pos[1]+socketY[a.kind],a.pos[2],clearSag(a,b,edge.sagM));
      aTo.setXYZW(i,b.pos[0],b.pos[1]+socketY[b.kind],b.pos[2],start);
    });
    aFrom.needsUpdate=aTo.needsUpdate=true;
  }

  update(time:number, source:PowerNode|undefined, hand:Point3, length:number, alert:boolean) {
    const {mesh,uniforms:u}=this;
    u.uTime.value=time;
    mesh.geometry.instanceCount=mesh.geometry.attributes.aFrom.count-(source ? 0 : 1);
    mesh.visible=mesh.geometry.instanceCount>0;
    if (!source) return;
    const [x,y,z]=source.pos;
    // Tension takes up slack at the last ten metres. Keep the tangent at
    // the reel above the ground when a high mast feeds the low belt clip.
    const slack=Math.min(source.kind==='subPylon' ? 1.23 : 2.52,length*.043)
      *(1-.72*T.MathUtils.smoothstep(length,70,85));
    u.uFeed.value.set(x,y+socketY[source.kind],z,slack);
    u.uReel.value.fromArray(hand);
    u.uAlert.value=alert ? 1 : 0;
  }
}
