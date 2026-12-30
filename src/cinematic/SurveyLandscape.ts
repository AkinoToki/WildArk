import * as T from 'three';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { getRegion, type RegionId } from '../world/WorldRegistry';
import { sampleWorldHeight } from '../world/WorldTerrain';
import type { Landmarks } from '../world/Landmarks';
import type { VisitId } from './VisitTracker';
import { HERO_PATHS } from './HeroCameraSpline';
import { northDetails } from './NorthDetails';
import { southDetails } from './SouthDetails';
import { hiddenDetails } from './HiddenDetails';
import skyFragment from './SurveySky.glsl?raw';

const palettes = {
  // Zenith, horizon, distant haze, cloud, key, ground bounce
  morning:[0x368acf,0xf4e6c6,0xa7cce1,0xfff8e8,0xfff2d9,0x92989a],
  alpine: [0x306cc0,0xcfe6fe,0xaccce8,0xf9fcff,0xfff5df,0x93a5b2],
  sunset: [0x657abd,0xffba77,0xf3bda0,0xffd69c,0xffc083,0xbe8778],
  storm:  [0x26346e,0x89c5f3,0x759ccb,0x7091cf,0xbed8ff,0x6283bc],
  mine:   [0x0e1423,0x394555,0x344c69,0x734936,0xbcd2ff,0x526283],
};

export function randomStream(seed:number) {
  return ()=> (seed=Math.imul(seed,16807)>>>0)/4294967296;
}

function heaven(scene:T.Scene, id:VisitId, rand:()=>number, time:T.IUniform<number>) {
  const {light,ledge}=HERO_PATHS[id];
  const [top,horizon,fog,cloud,key,bounce]=palettes[light];
  const mine=light==='mine', dusk=light==='sunset', blue=light==='storm';
  const span=Math.hypot(ledge[0],ledge[2]);
  scene.background=new T.Color(top);
  scene.fog=new T.Fog(fog,mine?40:span*.47,mine?240:span+385);
  const sun=new T.DirectionalLight(key,mine?3.5:blue?3.6:4.35);
  sun.position.set(-48,dusk?26:57,27);
  sun.castShadow=true;
  const box=Math.max(68,span*.55);
  Object.assign(sun.shadow.camera,{left:-box,right:box,bottom:-box,top:box,near:.1,far:240});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.normalBias=.17;
  sun.shadow.bias=-.0003;
  // Landmark solids are fixed throughout a shot. Render their map once.
  sun.shadow.autoUpdate=false;
  sun.shadow.needsUpdate=true;
  scene.add(sun,new T.HemisphereLight(mine?0x90b9fc:0xc4dbff,bounce,mine?1.8:1.65));
  if(mine) {
    const lamp=new T.PointLight(0xffa854,1100,65,1.65);
    lamp.position.set(8,7,17);
    scene.add(lamp);
    return;
  }
  const field=new T.DataTexture(Uint8Array.from({length:128*128},()=>rand()*256),128,128,T.RedFormat);
  field.wrapS=field.wrapT=T.RepeatWrapping;
  field.minFilter=field.magFilter=T.LinearFilter;
  field.needsUpdate=true;
  const sky=new T.Mesh(new T.SphereGeometry(900,32,18),new T.ShaderMaterial({
    uniforms:{uTime:time,uField:{value:field},uSeed:{value:rand()},uCloud:{value:new T.Color(cloud)},
      uTop:{value:new T.Color(top)},uHorizon:{value:new T.Color(horizon)}},
    vertexShader:`varying vec3 vRay;
      void main(){vRay=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;}`,
    fragmentShader:skyFragment,side:T.BackSide,depthWrite:false,
  }));
  sky.renderOrder=-10;
  sky.frustumCulled=false;
  scene.add(sky);
  // Connected, receding ridgelines. Tint by slope and depth so their
  // silhouettes stay readable without hard black facets behind the lettering.
  const vertices:number[]=[], colors:number[]=[], faces:number[]=[];
  const tint=new T.Color(), haze=new T.Color(fog), snow=new T.Color(0xc9dbe8);
  const step=8, rows=5;
  for(let layer=0;layer<3;layer++) {
    const phase=rand()*6.28, base=layer===0?0x7192ac:layer===1?0x50728d:0x3c596e;
    const z=-246+layer*68;
    const summit=(x:number)=>92-layer*29 + (1-.2*layer)*(
      24*Math.sin(x*.021+phase)+12*Math.sin(x*.057+phase)+5*Math.sin(x*.19+phase));
    for(let col=-90;col<=90;col++) {
      const x=col*step, height=summit(x)+5*rand();
      const fold=12*Math.sin(x*.082+phase)+5*Math.sin(x*.17);
      const facesLight=T.MathUtils.smoothstep(summit(x+step)-summit(x-step),-17,22);
      for(let j=0;j<rows;j++) {
        const k=j/(rows-1);
        vertices.push(x+(rand()-.5)*4+k*12, T.MathUtils.lerp(height,-18,k)+rand()*4,
          z+fold+58*k+5*rand());
        tint.setHex(base).multiplyScalar(.69+facesLight*.49+rand()*.085)
          .lerp(snow,T.MathUtils.smoothstep(height-72*k,106,136)*.73)
          .lerp(haze,.06+.31*k*k);
        colors.push(tint.r,tint.g,tint.b);
        if(col>-90 && j) {
          const n=vertices.length/3-1;
          faces.push(n-rows-1,n-rows,n, n-rows-1,n,n-1);
        }
      }
    }
  }
  const geometry=new T.BufferGeometry().setIndex(faces)
    .setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    .setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const ridge=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  if(id==='skyPlus') ridge.position.y=-67;
  scene.add(ridge);
}

function grove(b:PaintedBatch, x:number, y:number,z:number,s:number,red:boolean,rand:()=>number) {
  b.add('trunk',0x493a35,x,y+s*.32,z,s*.091,s*.91,s*.085);
  for(let i=0;i<5;i++) {
    const a=i*2.4, r=s*.19*(i?1:0);
    b.add('canopy',red?[0xd14923,0xa52620,0xe15625,0xc43824,0xe87f2d][i]:
      [0x8f9e49,0x486c46,0x75954b,0x528149,0x749248][i],
      x+r*Math.sin(a),y+s*(i?.54+.22*rand():.88),z+r*Math.cos(a),s*.65,s*.37,s*.54,a,.08);
  }
}

function terrain(scene:T.Scene,id:RegionId,rand:()=>number,time:T.IUniform<number>) {
  const {anchor:[ax,,az]}=getRegion(id);
  const site=HERO_PATHS[id];
  const water=id==='frostlake'||id==='whitecove';
  const lake=id==='frostlake', farm=id==='maplevale';
  const coast=lake?10:45;
  const ground=(x:number,z:number)=>{
    // Keep the view corridor below the edge of the survey deck, including
    // dry ridges that would otherwise cross the water behind the replay pier.
    const h=sampleWorldHeight(x+ax,z+az);
    if(water&&z>coast-5&&Math.abs(x)<105)return -.4;
    const r=Math.hypot(x-site.ledge[0],z-site.ledge[2]);
    // Keep the railway cutting below the truss, including the left approach.
    const cut=id==='outpost07' && z>0 ? Math.min(h,1.2) : h;
    return cut*T.MathUtils.smoothstep(r,18,Math.max(70,site.ledge[2]*.71));
  };
  const g=new T.PlaneGeometry(660,490,96,80).rotateX(-Math.PI/2);
  const p=g.attributes.position;
  const c=new T.Color(), tints=[];
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), z=p.getZ(i)+88;
    const height=ground(x,z);
    p.setXYZ(i,x,height-.28,z);
    c.setHex(farm?0xb3a751:id==='quarry04'?0x897566:0x819657)
      .lerp(new T.Color(0x42596a),T.MathUtils.smoothstep(height,1,14)*.75);
    tints.push(c.r,c.g,c.b);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  g.computeVertexNormals();
  const grass=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}));
  grass.receiveShadow=true;
  scene.add(grass);
  const trees=new PaintedBatch();
  for(let i=0;i<105;i++) {
    const x=(rand()-.5)*330,z=-32+rand()*site.ledge[2];
    // Leave the approach to the main structure clear along the full dolly.
    // At shallow angles a single 10 m crown can obscure an entire building.
    const u=Math.max(0,z/site.ledge[2]);
    if(Math.abs(x-site.ledge[0]*u)<(1-u)*53+18 || u>.69) continue;
    if(water&&z>coast-3&&Math.abs(x)<112) continue;
    const y=ground(x,z);
    if(id==='outpost07'&&z>0&&x<70&&x>-148) continue;
    grove(trees,x,y-.5,z,3+rand()*10,rand()<(farm?.72:.16),rand);
  }
  if(lake || id==='whitecove' || farm) {
    // Small, connected groups on the near banks, with a few warm accents.
    for(const x of [-92,-78,-70,-60,67,78,88]) {
      const z=-4-rand()*10;
      grove(trees,x,ground(x,z)-.52,z,9+rand()*8,x===-70||x===78||farm,rand);
    }
  }
  const treeMesh=new T.Mesh(trees.bake(),grass.material);
  treeMesh.castShadow=true;
  scene.add(treeMesh);
  if(water) {
    // The lookout sees one continuous surface. No reflection or depth pass.
    const surface=new T.Mesh(new T.PlaneGeometry(400,220).rotateX(-Math.PI/2),
      new T.ShaderMaterial({
        uniforms:{t:time,coast:{value:coast},deep:{value:new T.Color(lake?0x348caa:0x486e93)}},
        vertexShader:`varying vec3 wp;
          void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
        fragmentShader:`varying vec3 wp;uniform float t,coast;uniform vec3 deep;
          void main(){
            float r=wp.z-coast;
            float w=sin(6.3*r+.9*t+1.7*sin(.42*wp.x+.75*r))+sin(3.7*r-t+.25*wp.x);
            vec3 color=mix(vec3(.43,.72,.72),deep,smoothstep(.0,53.,r));
            float bank=1.-smoothstep(0.,14.,r);
            color=mix(color,vec3(.083,.24,.32),.58*bank+.23*(1.-smoothstep(1.,13.,abs(wp.x+w))));
            gl_FragColor=vec4(color+.48*smoothstep(1.53,1.9,w)+.027*w,1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }));
    surface.position.set(0,.15,coast+110);
    scene.add(surface);
  }
}

function highlandWorks(b:PaintedBatch) {
  for(const x of [-59,-34,27,58]) {
    const height=x===-34?46:32;
    b.add('trunk',0xd1dbe1,x,height*.49,2,3,height,3);
    b.add('round',0xffb834,x,height*.8,2,2.42,1.6,2.42);
    for(let i=0;i<3;i++){
      const a=i*2.094+x;
      b.limb([x,height,3],[x+13*Math.cos(a),height+13*Math.sin(a),3],1.27,0xecf2f2,'box');
    }
    b.add('round',0x434d5a,x,height,3,3,5,3,0,1.57);
  }
  for(let i=0;i<7;i++){
    const x=(i-3)*6;
    b.add('box',0x496170,x,59,-.8,1.6,8,23,0,.12,-.14);
    b.add('box',0x73e6ff,x,56,.9,1,1.8,23,0,.12,-.14);
  }
  for(const x of [-22,20,32,-27,9,-12]){
    b.add('rock',0x526379,x,44+Math.sin(x)*5,2,6,8,6,0,x,.42);
    b.add('rock',0x637372,x*.7,37,1,2.8,4.6,2.5,0,x);
  }
  b.add('box',0xc2d1d5,-6,17,9,14,33,14);
  b.add('box',0x3e5364,-6,32,9,22,8,18);
  b.add('box',0xffba31,-6,35,9,23,1.1,19);
  // Glazed station, front bracing and an access bridge across the rift.
  const steel=0x495566, rail=0xb7c5c5, yellow=0xf3b133;
  b.add('box',0x619db8,-6,31.8,18.14,20,3.6,.62);
  b.add('box',rail,-6,29.8,18.6,23,.56,1.9);
  for(let j=-3;j<=3;j++) b.add('box',steel,-6+j*3,32,18.63,.37,4.3,.32);
  for(const side of [-1,1]) {
    b.add('box',steel,-6+side*6,17,16,1.73,23,2);
    b.add('box',yellow,-6+side*6,24,17.1,1.31,2.7,.31);
    b.limb([-6+side*6,23,16],[-6+side*10,29,16],1,steel,'box');
    b.limb([-6+side*5,24,16],[-6-side*5,12,16],.8,steel,'box');
    for(const h of [52,55]) b.add('hex',h===52?0x88eaff:steel,13*side,h-side,-6,13,.5,13);
    // Exposed beacon decks on the broken hull.
    for(const h of [63,66]) b.add('box',h===66?rail:steel,side*14,h-1.68*side,6,13,1.25,2.7,.17,0,-.12);
  }
  for(let i=0;i<10;i++) {
    const x=10+i*7;
    b.add('box',steel,x,26,10,7.1,.9,5);
    b.add('box',rail,x,27,10,7.1,.96,6);
    b.add('box',steel,x,24,12.4,7.1,.41,.6);
    b.limb([x-3.5,24,12.4],[x,26,12.4],.42,steel,'box');
    b.limb([x+3.5,24,12.4],[x,26,12.4],.42,steel,'box');
    if(i%4===2) b.add('box',rail,x,12,10,4.3,26,4.3);
  }
  b.add('box',0x305269,-7,71,1,13,4.7,1.65,.17,0,-.12);
  for(let i=-2;i<=2;i++) b.add('box',rail,-7+i*2.6,71-i*.3,2-i*.46,.38,5,.61,.17,0,-.12);
  b.limb([-13,78,-4],[-14,87,-4],.46,steel);
  b.add('box',0xd95132,-16,86,-4,4.6,1.75,.33,.18,0,.18);
  b.add('box',yellow,-9,85,-4,5.2,.86,1.62,.17,0,-.12);
}

// Use the same surveyed skyline mesh and height field for both arrival and
// remote playback. Neither path rebases Rapier or loads a different save.
export function surveyLandscape(scene:T.Scene,id:VisitId,skyline:Landmarks,time:T.IUniform<number>) {
  const rand=randomStream(id.length*401+id.charCodeAt(1)*873);
  heaven(scene,id,rand,time);
  const batch=new PaintedBatch();
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  if(id==='skyPlus'||id==='deepMine04') hiddenDetails(batch,id);
  else {
    const landmark=new T.Mesh(skyline.shotGeometry(id),material);
    landmark.castShadow=landmark.receiveShadow=true;
    scene.add(landmark);
    if(id==='highlands') highlandWorks(batch);
    northDetails(batch,id);
    southDetails(batch,id);
    terrain(scene,id,rand,time);
  }
  const secondary=new T.Mesh(batch.bake(),material);
  secondary.castShadow=secondary.receiveShadow=true;
  scene.add(secondary);
}
