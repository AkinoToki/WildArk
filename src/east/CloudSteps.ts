import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';
import { weatherSurface, SurfacePaint } from '../visuals/Weathering';
import { fieldWeather } from '../visuals/WeatherGround';
import { getBrushField } from '../visuals/BrushField';
import { plantTerraces, cloudShade } from './TerraceMeadow';
import { makeCloudAir } from './CloudAir';

type Point = [number,number,number];
type Row = [Point,Point];
const { sin, cos, PI } = Math;
const slate = 0x4d627f, pale = 0xa6b8c7, moss = 0xa3cb56, grass = 0x84b549;
const grassPaint = SurfacePaint.Growth, stone = SurfacePaint.Slate, chalk = SurfacePaint.MossySlate;
const tint = new THREE.Color();

class Facets {
  pos:number[] = [];
  colors:number[] = [];
  paints:number[] = [];
  phases:number[] = [];
  liftPhase=0;

  face(a:Point,b:Point,c:Point,hex:number,light=1,paint=stone) {
    this.pos.push(...a,...b,...c);
    tint.setHex(hex).multiplyScalar(light);
    for(let i=0;i<3;i++) {
      this.colors.push(tint.r,tint.g,tint.b);
      this.paints.push(paint);
      this.phases.push(this.liftPhase);
    }
  }

  quad(a:Point,b:Point,c:Point,d:Point,hex:number,light=1,paint=stone) {
    this.face(a,b,c,hex,light,paint);
    this.face(a,c,d,hex,light,paint);
  }

  finish(group:THREE.Group,name:string) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.setAttribute('surfacePaint',new THREE.Uint8BufferAttribute(this.paints,1));
    g.setAttribute('liftPhase',new THREE.Float32BufferAttribute(this.phases,1));
    g.computeVertexNormals();
    const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    // Cast the reverse faces of the escarpment. Letting its broad sun-facing
    // planes write their own depth creates marching PCF stripes on the grass.
    m.shadowSide=THREE.BackSide;
    weatherSurface(m,'mixed');
    const paint=m.onBeforeCompile;
    m.customProgramCacheKey=()=>'cloud-steps-stone';
    m.onBeforeCompile=(shader,renderer)=>{
      paint.call(m,shader,renderer);
      shader.uniforms.stepWeather=fieldWeather;
      shader.uniforms.stepBrush={value:getBrushField()};
      // Every vertex in one small shard shares its phase. The walkable terraces
      // have a zero phase and always stay aligned with their collision mesh.
      shader.vertexShader='uniform vec4 stepWeather; attribute float liftPhase;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          if(liftPhase>0.) transformed.y+=.63*sin(liftPhase+.36*stepWeather.w);
        `);
      shader.fragmentShader=cloudShade+shader.fragmentShader.replace('#include <opaque_fragment>',`
        if(vSurfacePaint<.5){
          vec2 ground=vWeatherPosition.xz;
          vec4 marks=texture2D(stepBrush,ground*vec2(.04,.14));
          float trail=min(abs(ground.x-170.+.95*sin(.31*ground.y)),abs(ground.y+24.+.62*sin(.63*ground.x)));
          float exposed=(1.-smoothstep(.42,1.7,trail)) * smoothstep(.43,.65,marks.r+.42*(marks.g-.5));
          vec3 sunwash=shelfLight(vWeatherPosition);
          vec3 earth=waRockSky*vec3(.93,.78,.62)*mix(vec3(.44,.56,.72),vec3(1.),sunwash.g);
          float rim=(1.-smoothstep(.28,.84,abs(vWeatherNormal.y)))*(.18+.4*marks.r);
          outgoingLight+=waRockSky*diffuseColor.rgb*rim;
          outgoingLight=mix(outgoingLight*sunwash,earth,exposed*.42);
        } else if(vSurfacePaint>2.5 && vSurfacePaint<3.5){
          // A broken glacial seam runs through adjoining facets. Cool light
          // bounces off the white underscarp even when the sun is behind it.
          vec3 rock=vWeatherPosition;
          float run=rock.x+.58*rock.z;
          vec4 cleft=texture2D(stepBrush,vec2(run*.081,rock.y*.014));
          vec4 seam=texture2D(stepBrush,vec2(run*.036,(rock.y-.12*run)*.068+.034*cleft.r));
          float mineral=smoothstep(.43,.7,cleft.r+.28*(seam.r-.5)+.16*(cleft.g-.5));
          float fissure=smoothstep(.54,.76,.74*seam.r+.26*cleft.r+.22*(seam.g-.5)+.2*cleft.a);
          // Broad vertical chalk beds and slanted brush edges follow the
          // escarpment, including faces that used to clip to solid white.
          vec2 faceUV=vec2(rock.x-.81*rock.z,rock.y-.38*run);
          vec4 strata=texture2D(stepBrush,faceUV*vec2(.041,.099));
          float split=smoothstep(.46,.61,.45*cleft.g+.39*strata.r+.16*seam.g);
          float drip=smoothstep(.54,.73,.68*cleft.r+.21*seam.r+.16*strata.g);
          float grass=smoothstep(.55,.72,.57*cleft.r+.4*strata.r+.12*seam.a);
          float streak=.6*mineral+.4*split;
          vec3 mass = mix(vec3(.19,.263,.418),vec3(.859,.925,.978),.32+.68*streak);
          vec3 damp = mix(vec3(.183,.29,.36),vec3(.29,.386,.179),grass);
          outgoingLight *= mix(mass,damp,drip*.55)*(.47+.27*strata.g)*(1.-.48*fissure);
          outgoingLight+=waRockSky*vec3(.47,.71,.99)*(.021+.104*mineral+.065*seam.a)*(1.-.54*fissure);
        } else if(vSurfacePaint>4.5){
          outgoingLight+=waRockSky*(.65+.51*texture2D(stepBrush,vWeatherPosition.xy*.05).g);
        }
        #include <opaque_fragment>
      `);
    };

    const mesh=new THREE.Mesh(g,m);
    mesh.name=name;
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    return mesh;
  }
}

// Weld the repeated vertices of the painted triangles. The ramps and the exposed
// climbing faces share their edge with the walkable crown, even at a switchback.
function attachTerrain(physics:PhysicsWorld, batch:Facets, foundation?:SandboxBody) {
  const vertices:number[]=[], indices:number[]=[];
  const ids=new Map<string,number>();
  const origin=new THREE.Vector3(170,-1,-24);
  for (let i=0;i<batch.pos.length;i+=3) {
    // Suspended shards bob in the vertex shader and cannot provide a floor.
    if (batch.phases[i/3]) continue;
    const [x,y,z]=batch.pos.slice(i,i+3);
    const key=[x,y,z].join(',');
    let id=ids.get(key);
    if (id===undefined) {
      id=vertices.length/3;
      ids.set(key,id);
      vertices.push(x-origin.x,y-origin.y,z-origin.z);
    }
    indices.push(id);
  }
  const base=foundation ?? physics.addStaticBox(origin,new THREE.Vector3(.5,.5,.5),new THREE.Group(),'逐云台地',['ClimbableWall']);
  const desc=RAPIER.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),
    RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(base.collider.friction());
  const surface=physics.world.createCollider(desc,base.body);
  physics.bodyByHandle.set(surface.handle,base);
  return base;
}

// Leave the walkable faces welded. Split a few exposed shoulders into
// pale flakes, with a tuft trailing from the joint above each break.
// The near flakes hug the rock. Distant escarpments have deeper overhangs.
function flake(batch:Facets,a:Point,b:Point,foot:Point,far:boolean,rand:()=>number) {
  const dx=b[0]-a[0],dz=b[2]-a[2],span=Math.hypot(dx,dz);
  if(span<.7 || rand()<.34) return;
  const scale=far?Math.min(2.5,span*.45):1;
  const depth=(far ? .48 : .082)*scale;
  const width=Math.min(span*.34,scale*(.33+.71*rand()));
  const cut=.14+.52*rand();
  const at=(u:number,drop:number,push:number):Point=>[
    a[0]+(foot[0]-a[0])*drop+(dx*u-dz*push)/span,
    a[1]+(foot[1]-a[1])*drop+(b[1]-a[1])*u/span,
    a[2]+(foot[2]-a[2])*drop+(dz*u+dx*push)/span
  ];
  const lip=at(0,0,0), point=at(width,0,0), peak=at(width*.34,0,depth);
  peak[1]+=far?scale*(.02+.13*rand()):.04;
  const spur=at(width*.1,cut*.77,depth*.94);
  const tail=at(0,cut,0), shoulder=at(width*.69,cut*.4,depth*.79);
  batch.face(lip,point,peak,0xb9d569,.96,grassPaint);
  batch.quad(lip,peak,spur,tail,0xecf2f2,1.12,chalk);
  batch.quad(peak,point,shoulder,spur,0xb0c1d3,.93,chalk);
  batch.face(spur,shoulder,tail,slate,.67);
  batch.face(point,tail,shoulder,0x697e98,.7);
  if(rand()>.62)return;
  for(let k=0;k<3;k++){
    const u=span*(.27+.13*k+.16*rand()), reach=scale*(.35+rand()*.59);
    const half=Math.min(span*.1,(.04+.091*rand())*scale);
    const root=at(u-half,0,0), right=at(u+half,0,0);
    // Hang the runners over the vertical sod edge before the wall recedes.
    const end=at(u-.58*half,0,.112), elbow=at(u+half,0,.085);
    elbow[1]-=.31*reach;
    end[1]-=reach;
    batch.face(root,right,elbow,0xb6d05a,1.06,grassPaint);
    batch.face(root,elbow,end,0x809a4b,1,grassPaint);
    if(k===1){
      const tip=at(u+.2*half,0,.106), heel=at(u-1.17*half,0,.121);
      tip[1]-=1.69*reach;
      heel[1]-=.72*reach;
      batch.face(root,end,heel,0x516849,.84,grassPaint);
      batch.face(heel,end,tip,0x547c47,1,grassPaint);
      batch.face(heel,at(u-1.79*half,.061,.095),end,0x92ae4e,1,grassPaint);
    }
  }
}

/** A piecewise planar ascent, a viewing platform, then a different route down
 * to the stranded ferry. The first and last vertices meet the east floor at y=0. */
export function buildCloudSteps(group:THREE.Group,physics:PhysicsWorld,_mats:ProceduralMaterialSet) {
  let seed=5297;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const land=new Facets(), sky=new Facets();
  // Decorative cuts use their own stream to keep the collision shape,
  // air currents and distant orbiting fragments stable between art passes.
  let seedCuts=314;
  const cuts=()=>((seedCuts=Math.imul(seedCuts,1664525)+1013904223>>>0)/4294967296);
  const skirts:[Point,Point,Point][]=[];

  function edge(a:Point,b:Point) {
    const lip=(p:Point):Point=>[p[0],p[1]-.21-.14*sin(p[0]*p[2]),p[2]];
    const foot=(p:Point):Point=>[p[0],-.5,p[2]];
    const ta=lip(a),tb=lip(b);
    land.quad(a,b,tb,ta,0x668149,.82,grassPaint);
    land.face(ta,tb,foot(a),0xb8c6d6,.85+.33*rand(),chalk);
    land.face(foot(a),tb,foot(b),0x7286a5,.74+.37*rand(),chalk);
  }

  function ramp(rows:Row[]) {
    for(let i=1;i<rows.length;i++) {
      const [a,b]=rows[i-1], [d,c]=rows[i];
      land.quad(a,b,c,d,moss,.95+.06*rand(),grassPaint);
      edge(a,d);
      edge(c,b);
    }
  }
  const topA:Point=[162,13,-15], topB:Point=[180,13,-15], topC:Point=[182,13,-33], topD:Point=[162,13,-33];
  ramp([
    [[158,0,23],[185,0,23]], [[160,1.2,18],[183,1.2,18]],
    [[161,2.6,13],[182,2.6,13]], [[159,3.7,9],[178,3.7,9]],
    [[162,4.1,5],[179,4.1,5]], [[165,6.3,0],[179,6.3,0]],
    [[164,9.4,-6],[182,9.4,-6]], [[161,11.6,-10],[181,11.6,-10]], [topA,topB]
  ]);
  ramp([
    [[135,0,-30],[135,0,-17]], [[143,4,-29],[143,4,-17]],
    [[149,7.4,-31],[149,7.4,-19]], [[153,8.2,-32],[153,8.2,-19]], [topD,topA]
  ]);
  land.quad(topA,topB,topC,topD,0xa6cb52,1,grassPaint);
  const crown:Point=[172,13,-37];
  land.face(topD,topC,crown,grass,1,grassPaint);
  edge(topB,topC); edge(topC,crown); edge(crown,topD);

  const trailEnd=land.pos.length;
  // Fractured rock pillars. The lichen cap projects over an eroded dark base.
  function shelf(batch:Facets,x:number,y:number,z:number,w:number,d:number,h:number,tilt:number,cap=true) {
    const count=w<3?5:10;
    const rim:Point[]=[],toe:Point[]=[],ledge:Point[]=[];
    for(let i=0;i<count;i++) {
      const angle=(i+.15*rand())*PI*2/count;
      const u=cos(angle)*(.72+.28*rand()),v=sin(angle)*(.7+.3*rand());
      const p:Point=[x+w*u,y+u*tilt,z-d*v];
      rim.push(p);
      ledge.push([p[0],p[1]-Math.min(h*.19,.18+rand()*.54),p[2]]);
      const k=.52+.48*rand();
      const drift=batch===sky?tilt*.62:0;
      toe.push([x+w*u*k+drift,y-h-h*.18*rand(),z-d*v*k]);
    }
    for(let i=0;i<count;i++) {
      const j=(i+1)%count, lit=.7+rand()*.38;
      batch.face([x,y,z],rim[i],rim[j],cap?moss:pale,1.05,cap?grassPaint:stone);
      batch.quad(rim[j],rim[i],ledge[i],ledge[j],cap?0x69833c:slate,lit,cap?grassPaint:stone);
      batch.face(ledge[i],toe[i],toe[j],cap?0x869bb9:slate,lit,cap?chalk:stone);
      if(batch===sky && w>4 && i%3===0){
        const [xx,yy,zz]=ledge[i];
        const split:Point=[xx+(x-xx)*.15,yy-h*.81,zz+(z-zz)*.06];
        batch.face(ledge[i],split,ledge[j],0xe4ebf7,lit*.92,chalk);
        batch.face(split,toe[j],ledge[j],0x7e90ae,lit*.65,chalk);
      } else {
        batch.face(ledge[i],toe[j],ledge[j],cap?(i%3?0xdce3ed:pale):slate,lit,cap?chalk:stone);
      }
      if(h<y+8) batch.face([x,y-h*1.24,z],toe[j],toe[i],0x344768,.79);
      if(batch===land) skirts.push([rim[i],rim[j],toe[i]]);
      else if(!batch.liftPhase) flake(batch,rim[i],rim[j],toe[i],true,cuts);
    }
  }
  shelf(land,152,6.5,11,6,8,8,1);
  shelf(land,149,3.2,16,3,4,4,-.5);
  shelf(land,156,3.7,12,3,6,5,-1);
  shelf(land,149,9.7,-4,4,6,11,1.1);
  shelf(land,153,10.7,-4,8,9,14,-1.1);
  shelf(land,187,7,8,6,11,9,.4);
  shelf(land,188,15,-10,5,11,17,-.72);
  shelf(land,188,4.8,18,5,6,7,1.1);
  shelf(land,188,2.1,24,3,5,4,-.54);
  shelf(land,189,12,-21,4,6,13,-1.1);
  shelf(land,187,7,-27,5,3,8,.5);
  shelf(land,143,11,-40,9,6,14,.7);
  shelf(land,158,17,-42,7,4,18,.6);
  shelf(land,189,9,-38,4,6,11,1.2);
  shelf(land,153,10,-41,4,5,12,-1.2);
  shelf(land,146,5,-34,4,2,6,.6);
  shelf(land,175,7,-44,9,3,9,-.6);
  const foundation=attachTerrain(physics,land);
  const terrainEnd=land.pos.length;
  for(const [a,b,foot] of skirts)flake(land,a,b,foot,false,cuts);
  land.finish(group,'逐云台地 · 草甸与悬崖');
  plantTerraces(group,land,trailEnd,terrainEnd);

  // Preserve the original fragment and flock stream as the meadow changes.
  seed=199287105;

  // Strong silhouettes to the left and right of the gap, then a pale far range
  // where all three levels of the same broken landscape can be read at once.
  for (const [x,y,z,w,d,h,t] of [
    [149,21,-69,17,12,23,-2],[131,32,-82,24,22,46,-3],[156,13,-53,8,6,8,.5],
    [183,10,-61,14,10,15,-1],[202,25,-65,21,16,30,2],[201,15,-53,10,6,8,2],
    [176,11,-91,24,10,31,1],[146,32,-108,24,16,44,-5],[215,32,-99,20,18,31,-1],
    [222,14,-25,18,19,26,3],[214,24,6,17,20,44,-2],[233,37,18,13,15,45,1],
    [212,12,41,12,20,26,-2],[201,14,23,4,7,6,-1],
    [150,15,-56,12,7,3,1.3],[138,28,-67,10,9,5,-2],[192,15,-59,14,8,4,2],
    [194,27,-70,13,6,3,1],[224,31,-15,21,8,6,4],[229,19,-33,15,12,5,3]
  ]) shelf(sky,x,y,z,w,d,h,t);
  // Splintering strata run mainly parallel to the escarpment. Give the
  // nearest plates individual silhouettes instead of repeating vertical pillars.
  for(const [x,y,z,w,d,t] of [
    [151,19,-62,8,4,1.6],[137,15,-61,8,4,-.8],[148,26,-70,10,5,-1.6],
    [188,22,-72,11,6,1.4],[190,13,-53,8,4,1.3],[196,19,-52,8,5,2.2],
    [214,14,-10,9,4,.6],[219,21,-10,9,5,-.8],[214,24,-9,8,4,1.6]
  ]) shelf(sky,x,y,z,w,d,3,t);
  for(let i=0;i<71;i++) {
    const x=i%2?185+rand()*24:144+rand()*15;
    const size=.18+rand()**3*2.16;
    sky.liftPhase=(1+i)*2.4;
    shelf(sky,x,8+rand()*31,-52-rand()*28,size*(.6+2*rand()),size*.84,size*(.38+2.6*rand()),(rand()-.45)*size*2.6,i%6===0);
  }
  sky.liftPhase=0;
  // Incomplete, tilted survey rings. Varying depth and key stones let the
  // front plates catch the sun while the inner bore stays a cold blue.
  function arch(x:number,y:number,z:number,r:number,slant:number,turn:number) {
    const point=(a:number,radius:number,depth:number):Point=>{
      const u=cos(a)*radius, v=sin(a)*radius;
      return [x+u*cos(turn)+depth*sin(turn),y+v,z+depth*cos(turn)-u*sin(turn)+slant*v];
    };
    const axis=PI/36;
    for(let i=0;i<72;i++){
      if(i>=21&&i<=24 || i===36 || i>=41&&i<=47 || i>=60&&i<=63 || i===8)continue;
      const key=i%6===0;
      const a=i*axis+.001,b=(i+1)*axis-.001, w=r*(key ? .134 : .086),h=r*(key ? .081 : .052);
      const s=point(a,r-w,h), e=point(b,r-w,h), p=point(a,r,h), q=point(b,r,h);
      sky.quad(s,p,q,e,key?0xe3ecf1:0xc9ddf2,1.2,SurfacePaint.Enamel);
      sky.quad(point(a,r-w,-h),point(b,r-w,-h),point(b,r,-h),point(a,r,-h),0xd3e0ef,1,SurfacePaint.Enamel);
      sky.quad(point(a,r,-h),point(b,r,-h),q,p,slate,.96);
      sky.quad(e,s,point(a,r-w,-h),point(b,r-w,-h),0x627591,.95);
      sky.quad(p,s,point(a,r-w,-h),point(a,r,-h),pale,.81);
      sky.quad(q,e,point(b,r-w,-h),point(b,r,-h),pale,.61);
      if (i%8<6) {
        // Slim fragments of the old inner guide rail, offset from the ceramic.
        const ir=r*.846;
        sky.quad(point(a,ir,h),point(b,ir,h),point(b,ir+r*.008,h),point(a,ir+r*.008,h),0xc4f4ff,1,SurfacePaint.Enamel);
      }
      if(key){
        const f=a+.019,g=b-.019;
        sky.quad(point(f,r*.91,h+.02),point(g,r*.91,h+.02),point(g,r*.97,h+.02),point(f,r*.97,h+.02),0x213a56,.96);
        sky.quad(point(f+.01,r*.924,h+.04),point(g-.01,r*.924,h+.04),point(g-.01,r*.94,h+.04),point(f+.01,r*.94,h+.04),0x6bfbd5,.8,SurfacePaint.Enamel);
      }
    }
  }
  arch(172,20,-57,15,-.18,.19);
  arch(172,20,-77,8,.12,-.25);
  arch(211,21,-22,23,.34,-1.24);
  if(physics.frame) attachTerrain(physics,sky,foundation);
  sky.finish(group,'逐云台地 · 断环群峰').castShadow=false;
  return makeCloudAir(group,rand);
}
