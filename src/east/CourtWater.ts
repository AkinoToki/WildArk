import * as T from 'three';
import { getBrushField } from '../visuals/BrushField';
import { cloudLight, cloudUniforms } from '../visuals/CloudLight';
import { fieldHorizon, fieldWeather } from '../visuals/WeatherGround';
import { canal } from './CourtPlan';
import { courtSun } from './CourtSun';

const {x, water, width, lip, end, inlet, spout} = canal;
const gravity=9.81, speed=1.55, jetSpeed=2.1;
const plunge=(v:number,depth:number)=>(Math.sqrt(v*v+2*gravity*depth)-v)/gravity;
const flight=plunge(0,water-3);
type Point=[number,number,number];

// The channel and the central fall share a lip, a clock and an initial speed.
// Use time of flight as the longitudinal UV so the texture stretches naturally
// on the way down. Render the finer, windblown strands over the main sheet.
function geometry() {
  const positions:number[]=[], uv:number[]=[], flow:number[]=[], indices:number[]=[];
  function grid(cols:number,rows:number,kind:number,phase:number,
                point:(u:number,t:number)=>Point, duration=1) {
    const stride=cols+1;
    for(let row=0;row<=rows;row++) for(let col=0;col<=cols;col++) {
      const u=2*col/cols-1,t=row*duration/rows;
      const i=positions.length/3;
      positions.push(...point(u,t));
      uv.push(u,t);
      flow.push(kind,phase);
      if(col<cols && row<rows) indices.push(i,i+stride,i+1,i+1,i+stride,i+stride+1);
    }
  }

  grid(1,1,0,0,(u,t)=>[x+u*width/2,water,lip-speed*t],(lip-end)/speed);
  const fall=(t:number)=>water-.5*gravity*t*t;
  function ribbon(offset:number,span:number,v:number,veer:number,seed:number) {
    grid(seed ? 2 : 8,26,1,seed,(u,t)=>[
      x+offset+u*span*(.5+.09*t*t)+veer*t,
      fall(t),
      lip-t*(v+.09*Math.sin(4*u+seed)*Math.min(1,t))
    ],flight);
  }
  ribbon(0,width,speed,0,0);
  ribbon(-.67,.23,1.28,-.31,1.7);
  ribbon(.48,.45,1.88,.32,3.1);
  ribbon(-.29,.34,2.02,-.02,4.8);

  // The round supply jet contracts immediately after the pipe, then aerates.
  grid(12,12,2,0,(u,t)=>{
    const r=.415*Math.sqrt(jetSpeed/(jetSpeed+gravity*t))+.19*t*t;
    return [x+r*Math.sin(u*Math.PI),spout-jetSpeed*t-.5*gravity*t*t,inlet-r*Math.cos(u*Math.PI)];
  },plunge(jetSpeed,spout-water));

  // Positive sizes are spray, negative ones are individual ballistic drops.
  function sprite(center:Point,size:number,seed:number) {
    grid(1,1,3+size,seed,()=>center);
  }
  for(let i=0;i<5;i++) {
    const a=i*2.4;
    sprite([x+.38*Math.sin(a),water+.16,inlet+.41*Math.cos(a)],.6+.11*i,a);
  }
  for(let i=0;i<9;i++) {
    const t=.46+.29*i;
    sprite([x+.59*t*Math.sin(i*4),fall(t),lip-speed*t],.61+t*1.08,i*2.7);
  }
  for(let i=0;i<44;i++) sprite([x,water,inlet],-.017-.009*(i%4),i*2.4);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('flow',new T.Float32BufferAttribute(flow,2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  geo.boundingSphere!.radius+=9; // moving spray cards and downwind margin
  return geo;
}

const vertexShader=/* glsl */`
  #include <fog_pars_vertex>
  attribute vec2 flow;
  uniform float seconds;
  uniform vec4 weather;
  varying vec4 stream;
  varying vec3 world;
  void main() {
    vec3 p=position;
    float kind=flow.x, seed=flow.y, t=uv.y;
    stream=vec4(uv,flow);
    if (kind==1.) {
      float drift=t*t*.11;
      p.x+=drift*(.52+1.6*weather.x+.26*sin(3.1*seconds-7.*t+seed));
      p.z-=t*(.21*weather.y+.078*sin(4.7*seconds-11.*t+seed));
    } else if(kind>2.5) {
      float size=kind-3.;
      vec2 corner=vec2(uv.x,uv.y*2.-1.);
      stream.xy=corner;
      if(size<0.) {
        float lifetime=.45+.41*fract(seed*.17);
        float f=fract(seconds/lifetime+seed*.31);
        p.xz+=vec2(cos(seed),sin(seed))*(.25+f*(.54+lifetime*.34));
        p.y+=4.905*lifetime*lifetime*f*(1.-f);
        corner*=vec2(.62,1.51)*abs(size)*sin(3.14159*f);
      } else {
        float sway=.32*sin(seed+seconds*1.8);
        p.x+=size*(sway+.62*weather.x);
        p.y+=size*(.21+sway*.41);
        corner*=size*vec2(1.26,.8);
      }
      p+=vec3(corner,0.)*mat3(viewMatrix);
    }
    world=p;
    vec4 mvPosition=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader=/* glsl */`
  #include <fog_pars_fragment>
  ${cloudLight}
  ${courtSun}
  uniform sampler2D pigment;
  uniform vec3 horizon;
  uniform float seconds, daylight;
  uniform vec4 weather;
  varying vec3 world;
  varying vec4 stream;
  void main() {
    vec2 p=stream.xy;
    float kind=stream.z, seed=stream.w;
    float beam=daylight*(1.-.86*weather.z)*courtSun(world)
              *(.5+.5*cloudVisibility(pigment,world));
    vec3 fill=mix(vec3(.088,.18,.26),vec3(.30,.46,.56),daylight);
    vec3 sun=vec3(1.,.96,.85)*beam;
    vec3 bright=fill+sun*1.68;
    vec3 color;
    float alpha;
    if(kind>2.5) {
      float r=dot(p,p);
      if(kind<3.) {
        color=bright*1.74;
        alpha=.95*(1.-smoothstep(.22,1.,r));
      } else {
        vec2 q=p*.37+vec2(seed-weather.w*.064,-seconds*.12);
        float noise=texture2D(pigment,q).r+.56*(texture2D(pigment,q.yx*1.8+.17).g-.5);
        float mist=(1.-smoothstep(.5,1.,r))*(1.-smoothstep(-.08,.91,r+1.28*(noise-.5)));
        mist*=.45+.51*smoothstep(.38,.63,noise);
        color=fill+sun*1.21;
        alpha=mist*mix(.29,.23,smoothstep(3.8,5.,kind));
      }
    } else {
      // Pigment bristles are stretched along the current. Two advection
      // speeds open narrow gaps between the plumes as they leave the gutter.
      vec2 q=vec2((p.y-seconds)*.43,p.x*.41+seed);
      vec4 wash=texture2D(pigment,q);
      vec4 grain=texture2D(pigment,q*vec2(.61,1.54)+vec2(-.042*seconds,.023*wash.r));
      float density=.62*wash.r+.38*grain.r+.14*(grain.g-.5);
      float foam=smoothstep(.33,.69,density);
      if(kind==0.) {
        float radius=length(world.xz-vec2(${x},${inlet}))+.17*(wash.r-.5);
        float rings=smoothstep(.55,.97,sin(radius*23.-seconds*9.+grain.g));
        float surge=1.-smoothstep(.18,1.13,radius-.18*rings);
        float lipFoam=1.-smoothstep(.0,.37,-p.y);
        float edge=smoothstep(.86,.99,abs(p.x)+.19*(wash.r-.5));
        float grazing=1.-abs(normalize(cameraPosition-world).y);
        float shade=smoothstep(.35,.69,grain.r+.18*p.x);
        vec3 base=(fill+.26*sun)*vec3(.056,.32,.34)*(.48+.52*foam);
        base*=.76+.24*shade-.42*abs(p.x);
        float glitter=smoothstep(.58,.84,.5*grain.g+.5*wash.g);
        color=mix(base,horizon,.009+.23*grazing*grazing)+sun*(.12*glitter+.041*shade);
        color+=vec3(.45,.74,.68)*beam*smoothstep(.59,.85,foam)*smoothstep(.55,.86,wash.g);
        color=mix(color,bright,clamp(.42*edge*foam+.6*lipFoam+surge*(.72+.36*foam),0.,1.));
        alpha=.97;
      } else {
        bool jet=kind>1.5;
        float fringe=smoothstep(.59,1.,abs(p.x)+.71*(.5-density));
        float crest=jet?smoothstep(.7,1.,p.y):1.-smoothstep(0.,.31,p.y);
        float broken=smoothstep(.08,1.62,p.y);
        float wisps=smoothstep(.28,.73,density+.38*(grain.g-.5)+.16*(grain.b-.5));
        float sheet=mix(.81,.06+.95*wisps,broken);
        sheet*=1.-.76*smoothstep(1.16,2.74,p.y);
        color=mix(fill*vec3(.19,.32,.46),bright,clamp(.16+.61*foam+.38*crest+.32*wisps,0.,1.));
        if(!jet) color*=.53+.61*beam+.18*wisps;
        alpha=jet ? .24+.36*foam : (1.-fringe)*sheet*(seed>0.?.64:1.);
      }
    }
    alpha*=smoothstep(3.,29.,world.y)*smoothstep(.18,.88,distance(cameraPosition,world));
    gl_FragColor=vec4(color,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export function courtWater(parent:T.Group) {
  const uniforms={
    ...T.UniformsUtils.clone(T.UniformsLib.fog), ...cloudUniforms,
    pigment:{value:getBrushField()}, horizon:fieldHorizon, weather:fieldWeather,
    seconds:{value:0},daylight:{value:1},
  };
  const material=new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,
    fog:true,side:T.DoubleSide,forceSinglePass:true,
  });
  const mesh=new T.Mesh(geometry(),material);
  mesh.name='空中水庭 · 引水渠与飞瀑';
  parent.add(mesh);
  return (time:number, daylight:number)=>{
    uniforms.seconds.value=time;
    uniforms.daylight.value=T.MathUtils.clamp(daylight,0,1);
  };
}
