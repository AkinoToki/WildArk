import * as T from 'three';
import { weatherUniforms, type SkyUniforms } from '../visuals/SkyField';
import { spillway } from './SpillwayPlan';
import { outfalls } from './FloodWall';
import fragment from './SpillFlow.glsl?raw';

const lipHeight=spillway.bore-.98;
const speed=2.46;
const flight=Math.sqrt(2*lipHeight/9.81);
const plunge=47.38-flight*speed;

// Each elliptical section rotates with the tangent to the ballistic arc.
// The UV is time along a streamline so glints accelerate with the fall.
function buildFlow() {
  const distant:number[]=[];
  const positions:number[]=[], uv:number[]=[], flow:number[]=[], index:number[]=[];
  function grid(columns:number,rows:number,kind:number,phase:number,
    sample:(u:number,v:number)=>[number,number,number]) {
    const stride=columns+1;
    for(let y=0;y<=rows;y++) for(let x=0;x<=columns;x++){
      const i=positions.length/3, u=x/columns, v=y/rows;
      positions.push(...sample(u,v)); uv.push(u,v); flow.push(kind,phase);
      if(x<columns && y<rows) {
        index.push(i,i+1,i+stride,i+stride,i+1,i+stride+1);
        // A coarser index stream reuses the very same crest, trajectory
        // and uvs. Distant fine strands and individual drops disappear.
        if(kind===0 && !(x%2 || y%2)){
          const j=i+2*stride;
          distant.push(i,i+2,j,j,i+2,j+2);
        } else if(kind===2) distant.push(i,i+1,i+stride,i+stride,i+1,i+stride+1);
      }
    }
  }
  for(const [j,cx] of outfalls.entries()){
    const seed=j*5.41+.87;
    const w=1.48+.104*Math.sin(seed);
    const fall=(t:number)=>lipHeight-4.905*Math.max(0,t)**2;
    grid(32,32,0,seed,(u,v)=>{
      const t=(v*1.39-.31)*flight;
      const a=u*2*Math.PI;
      const angle=Math.atan2(9.81*Math.max(.0,t),speed);
      const h=Math.sin(a)*(.56-.21*v+.26*v*v);
      const width=w*(.98+.079*v*v+.028*Math.sin(a*5+v*7.));
      // In the throat a stream has a free upper surface and a curved
      // underside resting on the bore. Outside, gravity draws the sheet
      // downward. The low resolution pass samples these same vertices.
      const dx=width*Math.cos(a);
      const bed=spillway.bore-Math.sqrt(Math.max(.04,1.89**2-dx*dx));
      const surface=lipHeight+.53+.04*Math.cos(5.*a+seed);
      const mouth=T.MathUtils.lerp(bed,surface,1+Math.min(0,Math.sin(a)));
      const arc=T.MathUtils.smoothstep(v,.203,.48);
      return [cx+dx,T.MathUtils.lerp(mouth,fall(t)+h*Math.cos(angle),arc),
        47.38-speed*t-arc*Math.sin(angle)*h];
    });
    for(let i=0;i<17;i++){
      const a=i*2.4+seed;
      const f=seed+i*.91;
      const part=w*Math.sin(a)*1.084;
      const width=.26+.28*(.5+.5*Math.sin(17*f));
      grid(3,18,1,f,(u,v)=>{
        const t=v*flight;
        const z=47.43-t*speed-(.34+.31*Math.sin(a*1.43))*Math.sin(t*1.87);
        return [cx+part*(1.+v*v*.26)+(u-.5)*width,fall(t)+.37*Math.cos(a),z];
      });
    }
    // Fine spindrift rises in separate arcs alongside a low veil of mist.
    for(let i=0;i<119;i++){
      const f=seed+32.752*i;
      grid(1,1,i<22?2:3,f,()=>[cx,.06,plunge]);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('flow',new T.Float32BufferAttribute(flow,2));
  geometry.setIndex(index.concat(distant));
  geometry.setDrawRange(0,index.length);
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius+=3;
  return {geometry,count:index.length,farCount:distant.length};
}

const vertex=`
  #include <fog_pars_vertex>
  uniform float uTime;
  uniform vec4 uWeather;
  attribute vec2 flow;
  varying vec4 course;
  varying vec3 site;
  varying float alpha;
  void main(){
    float phase=flow.y;
    float t=uv.y;
    vec3 p=position;
    course=vec4(uv,flow);
    alpha=1.;
    if(flow.x<1.5) {
      float f=t-uTime*.63;
      float mist=smoothstep(.12,1.,t);
      float k=phase+sin(uv.x*6.283)*4.1;
      float weave=.112*sin(k+f*17.)+.069*sin(k*2.-f*31.);
      if(flow.x<.5) {
        float edge=cos(uv.x*6.283);
        p.x+=edge*mist*.081*cos(phase+f*24.+edge*7.);
        p.y+=(.031+.093*smoothstep(.15,.3,t))*sin(k+f*18.)*(1.-smoothstep(.23,.74,t));
      }
      p.z+=weave*mist;
      p.x+=mist*(weave+.24*t*uWeather.z);
      if(flow.x>.5) p.x+=.18*t*sin(phase+t*7.+uTime*3.17);
    } else {
      vec2 corner=uv*2.-1.;
      bool spray=flow.x>2.5;
      float life=(spray?.45:1.02)+.37*fract(phase*.193);
      float f=fract(uTime/life+phase);
      vec2 offset=vec2(cos(phase),sin(phase));
      float strength=fract(phase*4.123);
      p.xz+=offset*vec2(1.74,1.07)*(.47+f*(.32+strength));
      p.x+=.38*uWeather.z*f;
      p.y+=spray ? 4.905*life*life*f*(1.-f) : .12+f*(.64+1.07*strength);
      alpha=sin(f*3.14159);
      corner*=spray ? vec2(.014,.04)*(1.+2.*strength) : vec2(1.48,.82)*(.62+.94*strength);
      p+=vec3(corner,0.)*mat3(viewMatrix);
    }
    site=p;
    vec4 mvPosition=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`;

export function spillFlow(parent:T.Group,sky:SkyUniforms) {
  const mat=new T.ShaderMaterial({
    uniforms:{...sky,...T.UniformsUtils.clone(T.UniformsLib.fog)},
    vertexShader:vertex,fragmentShader:weatherUniforms+fragment,
    depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,fog:true,
  });
  const {geometry,count,farCount}=buildFlow();
  const falls=new T.Mesh(geometry,mat);
  falls.name='白汀湾 · 泄洪与飞沫';
  parent.add(falls);
  return (distance:number)=>{
    if(distance>58) geometry.setDrawRange(count,farCount);
    else geometry.setDrawRange(0,count);
  };
}
