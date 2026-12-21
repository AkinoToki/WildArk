import * as T from 'three';
import { CanyonBatch,rot,type P } from './CanyonBatch';
import { skyField, type SkyUniforms } from '../visuals/SkyField';
import { SurfacePaint as Paint } from '../visuals/Weathering';

// Scrub on the far intake and three kites circling above the void.
// The flight paths and wind are evaluated in the vertex shader. A single
// static buffer covers the crowns and the birds, even in reflection views.
export function reservoirGarden(parent:T.Group,sky:SkyUniforms) {
  const garden=new CanyonBatch();
  let state=5889;
  const random=()=>(state=state*16807%2147483647)/2147483647;
  const greens=[0x345a43,0x63863e,0x99aa43,0x455f30,0x818d38,0xabc355];
  const leaf=()=>greens[Math.floor(random()*greens.length)];
  const branch=0x3a3530;
  function grove(x:number,y:number,z:number,r:number){
    const top=y+r*.89;
    garden.rod([x,y-.42,z],[x+.19,top,z-.14],r*.105,branch);
    for(let i=0;i<5;i++) {
      const a=i*2.4+random()*.5, width=r*(.68+random()*.61);
      const u=x+.56*r*Math.cos(a),v=z+.46*r*Math.sin(a);
      const h=top+r*(.65+random()*.44-.14*i);
      if(!(i%2))garden.rod([x+.1,y+r*.51,z],[u,h,v],r*.076,branch);
      garden.stone([u,h,v],[width*1.29,width*.74,width],leaf(),rot(.32,a,-.26),Paint.Growth);
      for(let j=0;j<11;j++){
        const b=j*2.4, cx=u+.54*width*Math.cos(b),cz=v+.49*width*Math.sin(b);
        const cy=h+width*(.42*random()-.13);
        garden.flake([cx-.3*width,cy,cz],[cx+.2*width,cy+.11*width,cz+.27*width],
          [cx+.24*width,cy-.08*width,cz-.24*width],leaf());
      }
    }
  }
  for(const [x,y,z,r] of [
    [181.8,17.96,79.83,1.25],[183.6,17.89,81.1,2.1],[185,17.9,79.9,1.05],
    [176.2,18.74,85.2,2.26],[180.5,17.91,90.6,2.48],[183,17.94,92,1.37],
    [195.3,18.72,96,3.26],[195.6,18.68,94.4,1.93],[192.7,18.7,95.3,1.76],
    [200.6,18.85,88.12,2.84],[201.5,18.94,85.21,1.82],[203.24,18.5,84.65,1.39],
    [198,18.12,77.91,1.7],[195.5,18.12,77.8,1.26],[189.45,18.04,78.17,.88],
    [203.1,51.23,96,1.37],[202,51.11,94.46,.95],[175.8,38.85,98.33,.97],
  ])grove(x,y,z,r);
  for(let i=0;i<86;i++){
    const t=random(),s=i%2?1:-1;
    const x=i%3?189+s*(9.4+random()*1.7):177+t*22;
    const z=i%3?79.8+t*14:87+s*(6.6+random()*1.4);
    const radius=.48+1.8*random();
    garden.stone([x,17.72+random()*.51,z],[radius*1.6,radius*.86,radius],leaf(),rot(.23,t*4,.26),Paint.Growth);
  }
  // Bake the banking silhouettes in wing coordinates. The horizontal axis
  // is span, the beak points along +Z. Use a few splayed primary feathers.
  const feathers:number[]=[];
  for(let id=1;id<=3;id++){
    const triangle=(a:P,b:P,c:P)=>{
      garden.flake(a,b,c,0x24344b,Paint.Steel);
      feathers.push(id,id,id);
    };
    for(const s of [-1,1]){
      const breast:P=[0,.022,.32],tail:P=[0,-.043,-.26],hip:P=[.112*s,-.056,-.1];
      triangle(breast,hip,tail);
      triangle([0,.059,.48],[.076*s,-.013,.125],[0,-.031,.153]);
      triangle(tail,hip,[.185*s,-.035,-.56]);
      const wrist:P=[.68*s,.17,.21],elbow:P=[.55*s,.11,-.125],tip:P=[1.19*s,.04,-.084];
      triangle(hip,[0,.04,.121],wrist);
      triangle(hip,wrist,elbow);
      triangle(elbow,wrist,tip);
      triangle(elbow,tip,[.87*s,.066,-.212]);
      for(let j=0;j<4;j++)triangle([.96*s,.097,.064-.073*j],
        [(1.35-.072*j)*s,.058+.032*j,-.13-.085*j],[.8*s,.108,-.12]);
    }
  }
  const geometry=garden.bake();
  const flight=new Uint8Array(geometry.getAttribute('position').count);
  flight.set(feathers,flight.length-feathers.length);
  geometry.setAttribute('kite',new T.BufferAttribute(flight,1));
  // Fully enclose the three ellipses and the grove, excluding the rest
  // position of the bird meshes at the origin.
  const scrub=new T.Box3(new T.Vector3(171,14,73),new T.Vector3(209,56,105));
  const gliders=new T.Box3(new T.Vector3(148,58,38),new T.Vector3(178,67,72));
  geometry.boundingSphere=scrub.clone().union(gliders).getBoundingSphere(new T.Sphere());
  const material=new T.ShaderMaterial({
    uniforms:sky,side:T.DoubleSide,vertexColors:true,
    vertexShader:`
      uniform float uTime;
      attribute float kite;
      varying vec3 point,leaf,facet;
      varying float bird;
      void main(){
        leaf=color; facet=normal; bird=kite;
        point=position;
        if(kite>.5){
          float k=kite-1.;
          float a=2.67+.245*uTime+.55*k;
          vec2 axis=vec2(cos(a),sin(a));
          float t=7.8*uTime+k*2.;
          float flap=sin(t)*smoothstep(.5,.95,sin(a*2.+k));
          vec3 p=position*(1.-.087*k);
          float lift=p.y+(.22+.16*sin(1.6*a))*p.x+.34*abs(p.x)*flap;
          lift+=max(0.,abs(p.x)-.59)*.36*sin(t-.85)*abs(flap);
          point.xz=vec2(160.+2.7*k,48.+7.*k)+vec2(9.2,7.6)*axis;
          point.xz+=axis*p.x+vec2(-axis.y,axis.x)*p.z;
          point.y=63.22-1.05*k+1.39*sin(1.5*a+.8*k)+lift;
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:skyField+`
      varying float bird;
      varying vec3 point,leaf,facet;
      void main(){
        float front=clamp(dot(facet,uSunDir),0.,1.);
        vec4 rake=texture2D(uPigment,point.xz*.21+point.y*.22);
        float wet=uWeather.x,day=1.-uNight-uDusk;
        float light=.26+.82*front+.59*rake.g;
        vec3 ink=leaf*light*(.081+.81*day+.38*uDusk);
        ink+=vec3(.148,.16,.017)*rake.a*front*day;
        float reach=distance(point,cameraPosition);
        float mist=.038+.111*smoothstep(21.,114.,reach)+.22*wet;
        if(bird<.5 && max(leaf.r,leaf.g)>.07) {
          float speckle=texture2D(uPigment,vec2(point.x+point.z,point.y)*.572).g;
          ink*=.54+.66*speckle;
          ink+=vec3(.29,.31,.08)*day*front*smoothstep(.63,.77,rake.r+.24*(speckle-.5));
        }
        if(bird>.5) {
          ink=leaf*(.56+.5*front)*(.25+.75*day);
          mist=min(.39,.042+.6*smoothstep(27.,118.,reach));
        }
        vec3 tint=mix(vec3(.46,.59,.81),vec3(.76,.84,.91),wet);
        gl_FragColor=vec4(intoSky(mix(ink,tint*uHorizon,mist),point),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='白汀湾 · 鸢与屋顶花园';
  parent.add(mesh);
  return (eye:T.Vector3,frustum:T.Frustum)=>{
    const trees=frustum.intersectsBox(scrub) && scrub.distanceToPoint(eye)<171;
    const birds=frustum.intersectsBox(gliders) && gliders.distanceToPoint(eye)<171;
    mesh.visible=trees || birds;
    // If only the kites are in view, skip the entire canopy vertex range.
    const crowns=flight.length-feathers.length;
    geometry.setDrawRange(trees?0:crowns,(trees?crowns:0)+(birds?feathers.length:0));
  };
}
