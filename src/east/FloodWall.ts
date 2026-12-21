import * as T from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { SkyUniforms } from '../visuals/SkyField';
import { SurfacePaint as Paint } from '../visuals/Weathering';
import { CanyonBatch, rot, type P } from './CanyonBatch';
import { spillway as plan } from './SpillwayPlan';

const {x,bore,spacing,back,wallTop:top} = plan;
const span = 43.8, face = back-.037;
const oxide=0x874f36, rail=0x384652, lip=0x8aafb6, white=0xe9e5d5;
export const outfalls=[x-spacing,x,x+spacing];

// The joints between the four square wall panels stop at the opening. Each
// outfall has a real bevel, a return and a recessed back behind the curtain.
function pipe(b:CanyonBatch, cx:number) {
  const N=40;
  const rim=(i:number,r:number,z:number):P=>{
    const a=i*(Math.PI*2/N);
    return [cx+Math.cos(a)*r,bore+Math.sin(a)*r,z];
  };
  const frame=(i:number):P=>{
    const a=i*(Math.PI*2/N);
    return rim(i,3.26/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))),face);
  };
  const quad=(a:P,c:P,d:P,e:P,color:number,paint=Paint.Steel)=>{
    b.flake(a,c,d,color,paint);
    b.flake(a,d,e,color,paint);
  };
  for(let i=0;i<N;i++) {
    const j=i+1;
    quad(frame(i),frame(j),rim(j,2.39,face),rim(i,2.39,face),0x477c93,Paint.Concrete);
    const band=(r:number,z:number,w:number,v:number,c:number)=>
      quad(rim(i,r,z),rim(j,r,z),rim(j,w,v),rim(i,w,v),c);
    band(2.41,face,2.33,47.81,0x54798b);
    band(2.33,47.81,2.06,47.81,0x355c70);
    band(2.06,47.81,2.06,47.44,0x37647b);
    band(2.09,47.47,2.09,47.38,lip);
    band(2.09,47.38,1.945,47.38,0x739caf);
    band(1.945,47.38,1.88,47.56,0x284d64);
    band(1.88,47.56,1.88,48.23,0x1c384e);
    band(1.88,48.23,1.79,48.3,0x496779);
    band(1.79,48.3,1.73,49.63,0x102635);
    b.flake(rim(i,1.73,49.63),rim(j,1.73,49.63),[cx,bore,49.99],0x091626,Paint.Steel);
    if (i%2===0) b.box(rim(i,2.21,47.77),[.089,.089,.13],i%6?rail:oxide,rot(0,0,i*.157),Paint.Steel);
  }
}

function civilWorks(b:CanyonBatch) {
  const masonry=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
    b.box([x,y,z],[w,h,d],color);
  const panel=0x477c93;
  const w=3.26;
  for(const cx of outfalls){
    pipe(b,cx);
    for (const side of [-1,1]){
      const width=spacing*.5-w;
      masonry(cx+side*(w+width*.5),bore,face+.94,width,2*w,1.88,panel);
    }
  }
  const ends=(span-3*spacing)/2;
  for(const s of [-1,1]){
    masonry(x+s*(span-ends)/2,bore,face+.94,ends,2*w,1.88,0x506f84);
    masonry(x+s*(span/2-.82),top*.5,48.41,1.62,top,1.33,0x526471);
    masonry(x+s*span/2,top*.51,49.3,.37,top*1.02,2.8,0x818e95);
  }
  masonry(x,(bore-w)/2,face+.94,span,bore-w,1.88,0x3c7389);
  const lintel=top-bore-w;
  masonry(x,top-lintel/2,face+.94,span,lintel,1.88,0x5e8293);
  masonry(x,top/2,50.59,span,top,1.21,0x506579);
  masonry(x,top-.084,49.36,span+.22,.168,3.02,0x9babb0);
  for(const [a,c,z] of [[x-span/2,plan.ladder-.5,48.08],[plan.ladder+.5,x+span/2,48.08],[153.5,183.5,50.18]]){
    const count=Math.ceil((c-a)/2.4);
    for (const h of [.28,.73]) b.rod([a,top+h,z],[c,top+h,z],h>.7?.095:.054,rail);
    for(let k=0;k<=count;k++) {
      const u=a+(c-a)*k/count;
      b.rod([u,top,z],[u,top+.78,z],.091,rail);
    }
  }
  for(let i=0;i<21;i++){
    const cx=155.4+i*1.33;
    b.box([cx,top+.006,48.32],[1.07,.012,.11],i%3===0?oxide:0xc9ae6e,rot(),Paint.Steel);
    b.box([cx,top+.009,49.73],[1.28,.018,.18],rail,rot(),Paint.Steel);
    if(i%2===0) b.box([cx,top+.012,49.01],[.031,.026,1.23],0x5e6968);
  }
  for(const i of [-2,2]) {
    const cx=x+i*spacing;
    b.rod([cx,0,47.68],[cx,top+.02,47.68],.36,rail);
    for(let k=0;k<6;k++) b.box([cx,.67+k*1.96,47.7],[.49,.15,.48],oxide);
  }
  for(const s of [-1,1]){
    const cx=x+s*15.78;
    b.rod([cx,0,47.72],[cx,top,47.72],.35,0x314555);
    for(let k=0;k<8;k++) b.box([cx,.7+k*1.44,47.82],[.59,.15,.56],0x536b78);
    b.box([cx,top-.85,47.64],[.86,.89,.62],rail);
    b.box([cx,top-.79,47.29],[.55,.16,.11],white,rot(),Paint.Enamel);
  }
}

// The lattice tower and stay anchors sit on the old retaining wall.
function gantry(b:CanyonBatch) {
  const post=(t:number,s:number,q:number):P=>[184.5-1.24*t+s*(1.14-.74*t),top+11.3*t,49.39+q*(1.16-.66*t)];
  for(const s of [-1,1]) for(const q of [-1,1]){
    b.rod(post(0,s,q),post(1,s,q),.19,rail);
    for(let i=0;i<5;i++){
      const a=post(i/5,s,q),c=post((i+1)/5,-s,q);
      b.rod(a,c,.124,rail);
      b.rod(a,post(i/5,-s,q),.105,i===3?oxide:rail);
      b.rod(a,post((i+1)/5,s,-q),.107,rail);
    }
  }
  const arm:P=[179.16,21.46,48.25];
  b.rod(post(.68,-1,-1),arm,.21,rail);
  b.rod(post(1,-1,-1),arm,.18,rail);
  b.rod(post(.83,-1,-1),arm,.115,rail);
  b.rod(post(1,1,-1),post(1,-1,-1),.24,rail);
  b.rod([153.32,top,48.22],[153.22,14.77,48.22],.19,oxide);
  for(const end of [151.4,154.8]) b.rod([end,top,48.45],[153.22,13.24,48.22],.114,rail);
  for(let i=0;i<2;i++){
    let a=arm;
    for(let j=1;j<=32;j++){
      const t=j/32;
      const next:P=[179.16-25.94*t,21.46-6.94*t-(9+i*5.2)*t*(1-t),48.25+.28*i*t];
      b.rod(a,next,i?.026:.038,rail);
      a=next;
    }
  }
  for (const [cx,width,drop] of [[149.8,2.45,4.61],[155,1.68,2.74],[162.6,2.67,2.39],
    [174.65,1.34,1.68],[183.85,3.31,2.92],[188.7,2.46,4.9]]) {
    b.ivy.ledge(cx,top,47.78,width,drop,-1);
    for(let i=0;i<8;i++){
      const t=i/8;
      b.stone([cx+(t-.44)*width,top+.057,48.23],[width*.42,.46+.28*Math.cos(18*t),1.03],
        [0x7d9144,0xa8bb53,0x677e45][i%3],rot(.18,t*3,.16),Paint.Growth);
    }
  }
}

// A handful of salvaged canvas strips, pinned on the upper messenger wire.
// Model the folds now, then move their free edges with the shared wind.
function pennants(b:CanyonBatch) {
  for(const [t,width,drop,color] of [
    [.143,1.39,.92,0x45554b],[.241,.9,1.49,0xf0eacb],[.338,1.17,1.61,0x394849],
    [.41,.82,.81,0x536153],[.467,.49,1.14,0xc16d44],[.63,1.49,1.08,0x63715b],
    [.77,.59,.8,0xe9eed8],
  ]) {
    function flap(i:number,j:number):P {
      const u=i/7,v=j/5,along=t+(u-.5)*width/25.94;
      const rag=j===5 ? .16*Math.sin(11*i+t*8) : 0;
      return [179.16-25.94*along,
        21.46-6.94*along-9*along*(1-along)-drop*v+rag,
        48.25-.31*v+.087*Math.sin(i*1.9+8*t+v)*v];
    }
    for(let i=0;i<7;i++) for(let j=0;j<5;j++) {
      if(j>2 && i===3 && t===.338 || j===4 && i===0 && t>.4) continue;
      const tint=j===3 && t===.241 ? 0x548486 : color;
      b.flake(flap(i,j),flap(i+1,j),flap(i,j+1),tint,Paint.Enamel);
      if(j<4 || i!==1) b.flake(flap(i+1,j),flap(i+1,j+1),flap(i,j+1),tint,Paint.Enamel);
    }
  }
}

function ladder(b:CanyonBatch,cx:number) {
  for(const s of [-1,1]){
    const u=cx+s*.29;
    b.rod([u,.09,47.68],[u,top+.87,47.68],.071,oxide);
    b.rod([u,top+.87,47.68],[u,top+.82,48.4],.076,oxide);
    for(let k=0;k<5;k++) b.rod([u,k*2.53+.75,47.67],[u,k*2.53+.75,48.05],.082,rail);
  }
  for(let k=0;k<29;k++) b.rod([cx-.31,.3+.385*k,47.68],[cx+.31,.3+.385*k,47.68],.059,rail);
  // Eroded staff gauge. Long white bars mark each metre.
  for(let i=0;i<23;i++) {
    const w=i%5?.16:.46;
    b.box([cx+.64+.5*w,.14+i*.2,47.94],[w,.078,.047],i%5?0x88a297:0xd2d3ad,rot(),Paint.Steel);
  }
}

export function floodWall(group:T.Group, physics:PhysicsWorld, sky:SkyUniforms) {
  const b=new CanyonBatch();
  civilWorks(b);
  gantry(b);
  pennants(b);
  ladder(b,plan.ladder);
  // The direct light is always north of this rim. Shadows from the
  // parapet would land behind the playable district in every preset.
  const mat=b.finish(group,'白汀湾 · 三孔泄水堤',false);
  const paint=mat.onBeforeCompile;
  mat.customProgramCacheKey=()=>'weir-masonry';
  mat.onBeforeCompile=(shader,renderer)=>{
    paint.call(mat,shader,renderer);
    shader.uniforms.sluiceTime=sky.uTime;
    shader.uniforms.sluiceNight=sky.uNight;
    shader.vertexShader='uniform float sluiceTime;\n'+shader.vertexShader
      .replace('#include <project_vertex>',`
        if(surfacePaint>4.5 && position.y>11.25) {
          float u=(179.16-position.x)/25.94;
          float slack=clamp(21.46-6.94*u-9.*u*(1.-u)-position.y,0.,1.65);
          float wave=sin(3.3*sluiceTime+position.x*1.28+slack*2.41);
          float swing=(.21+.5*ivyWind.x)*slack;
          transformed.x+=swing*(.68+.5*wave);
          transformed.y+=swing*(.18+.12*wave);
          transformed.z+=swing*(.41*wave+.31*cos(slack*3.-5.37*sluiceTime));
        }
        #include <project_vertex>`);
    shader.fragmentShader='uniform float sluiceTime,sluiceNight;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        vec3 wallPoint=vWeatherPosition;
        if (wallPoint.y<11.21 && wallPoint.z<48.05) {
          vec2 uv=vec2(wallPoint.x,wallPoint.y);
          vec4 stain=texture2D(uPigment,uv*vec2(.052,.083));
          vec4 seep=texture2D(uPigment,uv*vec2(.36,.032)+.011*stain.rg);
          float crust=smoothstep(.53,.73,.52*stain.r+.32*seep.r+.16*seep.g);
          float low=1.-smoothstep(1.76,10.,uv.y+2.7*(seep.r-.5));
          float col=abs(uv.x-169.);
          float drain=min(abs(col-10.45),col);
          float damp=low*(1.-smoothstep(1.35,3.7,drain+seep.r));
          if(vSurfacePaint>1.5 && vSurfacePaint<2.5) {
            float panel=abs(fract((uv.x-169.)/5.225+.5)-.5);
            float joint=smoothstep(.49,.498,panel);
            float mottling=.65+.71*stain.r+.29*(seep.g-.5);
            outgoingLight*=mottling*(1.-.32*joint);
            outgoingLight=mix(outgoingLight,outgoingLight*vec3(.78,.84,.42),crust);
            outgoingLight+=waRockSky*vec3(.008,.04,.072)*(.52+low);
          }
          float shimmer=texture2D(uPigment,uv*vec2(.083,.36)+vec2(.034,-.16)*sluiceTime).g;
          outgoingLight+=waRockSky*vec3(.015,.18,.21)*(damp+.35*low)*(.18+shimmer);
          if(vSurfacePaint>4.5) outgoingLight+=vec3(2.4,.95,.28)*sluiceNight;
          if(vSurfacePaint>3.5 && vSurfacePaint<4.5 && wallPoint.z>47.33) {
            float under=length(vec2(drain,uv.y-7.43));
            float reflected=(1.-smoothstep(1.4,2.36,under))*(.43+shimmer*.68);
            outgoingLight+=waRockSky*vec3(.009,.064,.092)*reflected;
          }
        } else if(vSurfacePaint>4.5){
          outgoingLight+=waRockSky*diffuseColor.rgb*.33;
        }
        #include <opaque_fragment>`);
  };
  // The lower 2.8 m already belong to the perimeter. Extend only upwards,
  // away from every legal floor tile, including old slots on the very edge.
  physics.addStaticBox(new T.Vector3(x,(top+2.8)/2,back+1.59),new T.Vector3(span/2,(top-2.8)/2,1.59),
    new T.Group(),'白汀泄水堤',['ClimbableWall']);
}
