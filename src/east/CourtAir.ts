import * as T from 'three';
import { getBrushField } from '../visuals/BrushField';
import { fieldWeather } from '../visuals/WeatherGround';
import { courtSun } from './CourtSun';

// At street level the overhead decks admit daylight through their gaps.
// Higher up the same air lies below the viewer. Stagger two banks of
// vapour and the shaft so a glider never passes through a hard fog wall.
export function courtAir(parent:T.Group){
  const points:number[]=[],cells:number[]=[];
  const sheet=(kind:number, map:(u:number,v:number)=>number[])=>{
    for(const k of [0,1,3,3,2,0]){
      const u=k%2,v=k>>1;
      points.push(...map(u,v));cells.push(u,v,kind);
    }
  };
  sheet(0,(u,v)=>[34+179*u,-37+152*v,49.4]);
  for(const i of [0,1])sheet(1,(u,v)=>[58+138*u,19+12*i+3*u,49.5-75*v]);
  for(const i of [0,1])sheet(2,(u,v)=>{
    const x=102+51*u,z=28.3-i*3.1-.21*(x-117);
    return [x,45.4+1.06*(x-116.6)+.36*(z-30)+14*(v-.5),z];
  });
  // Mist against the broken end of the viaduct. The lower bank stays
  // beneath the rooftop garden, the upper one gathers in the open bays.
  for(const i of [0,1])sheet(3+i,(u,v)=>[118+125*u,-31+92*v,62+13*i+4*u]);
  // A shallow streak along the far sluice, behind the birds. Avoid
  // tinting the open sky when looking up from the street.
  sheet(5,(u,v)=>[114+175*u,30+65*v,112+9*u]);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('cell',new T.Float32BufferAttribute(cells,3));
  const day={value:1};
  const mat=new T.ShaderMaterial({
    uniforms:{day,weather:fieldWeather,pigment:{value:getBrushField()}},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec3 cell;
      varying vec3 c,p;
      void main(){
        p=position; c=cell;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:courtSun+`
      varying vec3 c,p;
      uniform sampler2D pigment;
      uniform float day;
      uniform vec4 weather;
      void main(){
        float d=distance(cameraPosition,p);
        float wind=weather.w*.005;
        float haze=texture2D(pigment,vec2(p.x+p.y*.54,p.z-p.y)*.029+wind).r;
        float e=smoothstep(30.,52.,cameraPosition.y);
        float edge=1.-smoothstep(.32,.5,max(abs(c.x-.5),abs(c.y-.5)));
        vec3 tone=mix(vec3(.009,.023,.051),vec3(.019,.055,.086),day);
        float alpha;
        if(c.z<.5){
          float fall=1.-smoothstep(-6.,49.,p.y);
          tone*=.59+.32*haze+.29*(1.-fall);
          alpha=e*edge*(.45+.31*fall+.23*haze)*smoothstep(.6,17.,p.z-cameraPosition.z);
          alpha*=1.-smoothstep(35.,68.,p.y);
          // The high wind disperses the street fog beyond the pump tower.
          float east=smoothstep(132.,165.,p.x);
          tone=mix(tone,vec3(.23,.32,.49)*day*day,east*(.65+.35*haze));
          alpha*=1.-.79*east;
          alpha*=smoothstep(.13,.53,(p.z-cameraPosition.z)/max(.1,d));
        }else if(c.z<1.5){
          float spread=(1.-smoothstep(.31,.5,abs(c.x-.5)))*smoothstep(.0,.27,c.y)
                        *(1.-smoothstep(.66,1.,c.y));
          tone*=.45+.4*haze;
          alpha=e*spread*(.41+.47*haze)*smoothstep(1.,12.,cameraPosition.y-p.y);
        }else if(c.z<2.5){
          float beam=courtSun(p)*smoothstep(.1,.41,c.x)*(1.-smoothstep(.73,1.,c.x));
          float streak=texture2D(pigment,vec2(c.x*.2+wind,c.y*1.63)).g;
          tone=vec3(.96,.95,.82);
          alpha=day*(1.-.92*weather.z)*smoothstep(12.,25.,cameraPosition.y)*beam*edge*(.125+.128*haze+.094*streak);
          alpha*=smoothstep(2.,16.,abs(cameraPosition.z-p.z-.21*(p.x-cameraPosition.x)));
        }else if(c.z>4.5){
          vec2 stripe=p.xy*vec2(.011,.074);
          float w=texture2D(pigment,stripe+vec2(wind*.17,.08+haze*.14)).g;
          float rim=texture2D(pigment,stripe*vec2(.22,.95)+.18).r;
          float layer=smoothstep(.25,.81,.6*w+.4*rim);
          float sun=smoothstep(61.,87.,p.y+3.*haze);
          tone=mix(vec3(.38,.57,.82),vec3(.81,1.05,1.19),layer)*(.12+.88*day);
          float bank=1.-smoothstep(56.,76.,p.y-4.*layer);
          alpha=e*edge*(.12+.36*layer+.18*bank)*(.83+.17*sun)*day*smoothstep(119.,148.,cameraPosition.x);
        }else{
          vec2 st=vec2(p.x-.45*p.y,p.y)*.022+vec2(.53*wind,.002*wind);
          vec4 f=texture2D(pigment,st);
          float wisp=texture2D(pigment,st*vec2(2.53,1.7)+vec2(0.,.52*wind)).r;
          float layer=c.z-3.;
          float crest=22.+7.*layer+11.*f.r+10.*(wisp-.5)+5.*(haze-.5);
          float fall=smoothstep(crest-22.,crest+6.,p.y);
          float room=smoothstep(131.,151.,cameraPosition.x);
          float breakwater=1.-smoothstep(2.,23.,abs(p.x-179.));
          float lift=(.38+.62*f.g)*(.83+.34*haze);
          float pool=smoothstep(12.,17.,p.y)*breakwater;
          tone=mix(vec3(.041,.083,.165),vec3(.54,.67,.94),day);
          tone*=.83+.36*wisp+.27*fall;
          alpha=(.71-.38*pool)*e*edge*room*lift*(1.-fall)*smoothstep(6.,21.,p.z-cameraPosition.z);
        }
        alpha*=(1.-smoothstep(36.,54.,abs(cameraPosition.x-120.)))*smoothstep(-24.,-8.,cameraPosition.z);
        gl_FragColor=vec4(tone,min(1.,alpha)*smoothstep(1.,12.,d));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name='空中水庭 · 谷雾与斜光';
  // Draw the banks before the glassy waterfall and its spray.
  mesh.renderOrder=-1;
  parent.add(mesh);
  return (_time:number,daylight:number,eye:T.Vector3)=>{
    day.value=daylight;
    mesh.visible=eye.y>12 && Math.abs(eye.x-120)<54 && eye.z>-24;
  };
}
