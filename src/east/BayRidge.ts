import * as T from 'three';
import { SurfacePaint as Paint } from '../visuals/Weathering';
import { skyField, type SkyUniforms } from '../visuals/SkyField';
import { CanyonBatch, type P } from './CanyonBatch';

const oxide=0x99604b, frame=0x414954, cable=0x273344;

// Truss, counterweight and slack hook above each ruined lift shaft.
// Only the part beyond the walkable bounds is drawn in this batch.
function derrick(batch:CanyonBatch, x:number, y:number, z:number, side:number, yaw:number) {
  const point=(u:number,h:number,v=0):P=>[x+u*yaw+v,y+h,z+side*u];
  const link=(a:P,b:P,r=.145,tint=frame)=>batch.rod(a,b,r,tint);
  for (const u of [-.7,.7]) for (const v of [-.7,.7]) {
    link(point(u,-22,v),point(u,3,v),.21,oxide);
    for(let i=0;i<11;i++){
      link(point(u,i*2-22,v),point(-u,i*2-20,v),.113);
    }
  }
  batch.box(point(0,-.22),[3.5,.68,4.7],frame);
  batch.box(point(1,1.3),[2.4,2.33,1.83],oxide);
  batch.box(point(1.31,1.6),[2.5,1.14,1.22],cable);
  batch.box(point(-5.5,1.58),[2.56,2.1,2.63],frame);
  for (const v of [-.54,.54]) {
    link(point(-6,2,v),point(.1,2,v),.26,oxide);
    link(point(-1.2,2,v),point(-.2,6.25,v*.6));
    link(point(1,2,v),point(-.2,6.25,v*.6));
    link(point(-5.9,2.23,v),point(-.2,6.25,v*.6),.086,cable);
    link(point(-.2,6.25,v*.6),point(14,7.2,v*.3),.084,cable);
    link(point(-.2,6.25,v*.6),point(8.3,5.46,v),.077,cable);
    link(point(.12,2,v),point(16.5,6.97,v*.19),.17,oxide);
    link(point(1,3.32,v),point(16.5,7.34,v*.19),.133,frame);
    for (let i=0;i<10;i++) {
      const u=1+i*1.51;
      link(point(u,2+u*.298,v*(1-u/20)),point(u+.77,3.24+u*.258,v*(1-(u+.77)/20)),.09);
      link(point(u+.77,3.24+u*.258,v*(1-(u+.77)/20)),point(u+1.51,2.44+u*.298,v*(1-(u+1.51)/20)),.09);
    }
  }
  link(point(14.7,6.7),point(14.7,-3.6),.103,cable);
  batch.box(point(14.7,-4),[.61,.83,.63],oxide);
  link(point(14.7,-4.1),point(14.7,-4.96),.187);
  link(point(14.7,-4.96),point(14.23,-4.6),.145);
}

// Unlike the smaller quartz in the mine these blades split lengthwise.
// Chisel a long steep face and leave a dark, narrow return along one side.
function blade(batch:CanyonBatch, root:P, tip:P, width:number, index:number) {
  const {sin,cos,PI}=Math;
  const point=(angle:number,t:number,r:number):P=>[
    T.MathUtils.lerp(root[0],tip[0],t)+r*width*cos(angle),
    T.MathUtils.lerp(root[1],tip[1],t),
    T.MathUtils.lerp(root[2],tip[2],t)+r*width*sin(angle),
  ];
  const colors = [0x697388,0xb6bcc5,0x445467,0x708097,0x95a5b4,0x395266];
  const base:P[]=[],neck:P[]=[];
  for(let i=0;i<6;i++) {
    const a=i*PI/3+index*.87;
    base.push(point(a,0,1.11));
    neck.push(point(a,.68+.16*cos(a-.6),.56+.15*sin(a+.41)));
  }
  for (let i=0;i<6;i++) {
    const j=(i+1)%6, tint=colors[(i+index)%6];
    batch.flake(base[i],neck[i],base[j],tint,Paint.Enamel);
    batch.flake(neck[i],neck[j],base[j],tint,Paint.Enamel);
    batch.flake(neck[i],tip,neck[j],colors[(i+index+2)%6],Paint.Enamel);
  }
}

export function buildBayRidge(light:SkyUniforms) {
  const batch = new CanyonBatch();
  // Keep the highest tip to the right of the old rail axis and allow sky
  // between the shorter fans. Two narrow shards run up the dominant blade.
  blade(batch,[230,-8,-14],[242,115,35],16.9,2);
  blade(batch,[231,-7,-9],[239,95,24.6],6.1,4);
  blade(batch,[236,-8,-9],[248,65,13],4.8,3);
  blade(batch,[247,-6,32],[249,79,11],7.1,5);
  blade(batch,[240,-3,14],[254,61,45],9.7,2);
  blade(batch,[241,-7,31],[240,99,9.4],5.37,4);
  blade(batch,[249,-7,13],[237,93,39.1],4.25,2);
  blade(batch,[248,-4,10],[246,73,38],3.2,1);
  blade(batch,[254,-8,32],[268,69,51],6.1,3);
  derrick(batch,216,80,5,1,.46);
  derrick(batch,226,70,44,-1,.25);
  const geometry=batch.bake();
  const material=new T.ShaderMaterial({
    uniforms:light, side:T.DoubleSide,vertexColors:true,
    vertexShader:`
      attribute float surfacePaint;
      varying float crystal;
      varying vec3 point, tint, facet;
      void main() {
        point=position;
        facet=normal;
        tint=color;
        crystal=step(4.5,surfacePaint);
        gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:skyField+`
      varying float crystal;
      varying vec3 point, tint, facet;
      void main() {
        vec3 face=normalize(facet);
        vec3 sight=point-cameraPosition;
        float reach=length(sight);
        vec3 ray=sight/max(.01,reach);
        float incidence=max(0.,dot(face,uSunDir));
        float day=1.-uNight-uDusk;
        float height=smoothstep(21.,89.,point.y);
        float wet=uWeather.x;
        vec3 ink=tint*(uHorizon*.42+uSunColor*incidence*(.94-.57*uNight));
        if(crystal>.5) {
          vec2 uv=vec2(point.z-.32*point.y,point.y)*vec2(.18,.017);
          vec4 drag=texture2D(uPigment,uv);
          vec4 split=texture2D(uPigment,uv*vec2(3.3,1.4)+.41);
          float mark=smoothstep(.54,.81,.47*drag.r+.26*drag.g+.27*split.r);
          float edge=pow(max(0.,1.-abs(dot(face,ray))),3.);
          ink=ink*mix(vec3(.66,.78,1.1),vec3(1.02,.82,.86),wet)*(.61+.42*drag.g);
          float seam=abs(fract(.39*point.z-.146*point.y+.13*drag.g)-.5);
          float stria=(1.-smoothstep(.013,.11,seam))*mark;
          ink+=uHorizon*(.021+.087*edge+.054*mark+.17*stria)*(.45+.55*height);
          ink+=vec3(.37,.56,.73)*(.18*mark+.34*incidence)*uNight;
        }
        vec3 sky=skyRadiance(max(0.,ray.y),dot(ray,uSunDir),uHorizon,uZenith,uSunColor);
        vec3 bank=mix(sky,uHorizon,.46+.32*wet);
        bank*=mix(vec3(.54,.72,.94),vec3(.91,.94,1.),height);
        bank+=uSunColor*vec3(.05,.027,.011)*height*day;
        float distanceAir=smoothstep(12.,182.,reach);
        float air=.029+.49*distanceAir+.105*wet;
        // Keep the pencil-thin top of the tallest shard against a white rain sky.
        air-=(.064+.116*wet)*crystal*smoothstep(46.,104.,point.y);
        air+=crystal*(.023+.059*distanceAir+.09*(1.-height));
        vec3 result=mix(ink,bank,min(.917,air));
        // Continue into the sky slightly later than the lower office blocks.
        float fade=smoothstep(169.,230.,reach);
        if(fade>.001) result=mix(result,skyForRay(ray,fade),fade);
        gl_FragColor=vec4(result,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const ridge=new T.Mesh(geometry,material);
  ridge.name='白汀湾 · 断晶与塔吊';
  return ridge;
}
