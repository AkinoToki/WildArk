import * as T from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import stationUrl from '../assets/environment/garden-station/GardenStation.glb?url';
import { modelUrl } from '../core/ModelAsset';
import { PaintedParts } from '../visuals/CargoCase';
import type { HouseTools } from './TreeHouse';
import { windowDesk } from './HousePlan';

// A single painted silhouette is both the distant view through the window
// and the stand-in if the web asset is still decoding or unavailable.
function silhouette() {
  const p=new PaintedParts(),pine=0x316159,brass=0xad7541;
  p.box([3.6,.11,1.30],[0,.94,0],0xce9863);
  p.box([.86,.89,1.15],[-1.24,.445,0],pine);
  for(const z of [-.51,.51]) p.box([.093,.92,.093],[1.53,.46,z],brass);
  p.box([.79,.15,.71],[.14,.62,1.13],pine);
  p.box([.77,.73,.10],[.14,1.06,1.52],brass);
  for(const x of [-.17,.45])p.box([.08,.61,.66],[x,.31,1.12],brass);
  p.cylinder(.233,.47,[1.28,1.23,-.16],pine);
  p.cylinder(.20,.37,[1.28,1.62,-.16],0x679046);
  for(let i=0;i<6;i++)p.cylinder(.112,.145,[1.28+.18*Math.cos(i),1.87+.12*(i%3),-.16+.22*Math.sin(i)],0xffb728);
  p.box([.05,.86,.05],[-1.20,1.43,.08],brass);
  p.box([.58,.06,.06],[-.94,1.88,.08],brass);
  p.cylinder(.236,.24,[-.70,1.91,.08],pine);
  p.cylinder(.205,.07,[-.70,1.78,.08],0xffe3a2);
  return new T.Mesh(p.merge(),new T.MeshLambertMaterial({vertexColors:true,emissive:0x211607}));
}

function prepareModel(group:T.Group) {
  const lamp=new T.Vector3(-.702,1.826,.096);
  // Express the falloff in local metres, independent of the camera and sun.
  group.traverse(part=>{
    if(!(part instanceof T.Mesh))return;
    part.receiveShadow=true;
    const m=part.material as T.MeshStandardMaterial;
    if(!m.isMeshStandardMaterial || m.emissive.r>.5)return;
    m.onBeforeCompile=shader=>{
      shader.uniforms.botanyLamp={value:lamp};
      shader.vertexShader='varying vec3 vBench;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvBench=position;');
      shader.fragmentShader='varying vec3 vBench; uniform vec3 botanyLamp;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
        vec3 d=botanyLamp-vBench;
        float cone=smoothstep(.44,.89,d.y/max(length(d),.001));
        outgoingLight+=diffuseColor.rgb*(vec3(.32,.20,.126)+
          vec3(1.85,1.17,.46)*cone/(.43+dot(d,d)));
        #include <opaque_fragment>`);
    };
  });
  return group;
}

export function gardenStation({solid,shell}:Pick<HouseTools,'solid'|'shell'>,loader?:Pick<GLTFLoader,'loadAsync'>) {
  const {x,y,z}=windowDesk;
  solid(x,y+.50,z,3.60,1,1.30,'树庭 · 育种台');
  solid(x-.14,y+.69,z-1.15,.89,1.38,.94,'树庭 · 窗边的椅子');
  const root=new T.LOD();
  root.name='Tree House · seed library';
  root.position.set(x,y,z);
  root.rotation.y=Math.PI;
  const proxy=silhouette();
  const mount=new T.Group().add(proxy.clone());
  const close=new T.Group().add(mount);
  root.addLevel(close,0);
  root.addLevel(proxy,30,.12);
  root.addLevel(new T.Group(),57,.08);
  shell.add(root);
  // The final line of the letter mentions one petal on the chair.
  const petal=new T.Mesh(new T.SphereGeometry(1,10,5),new T.MeshBasicMaterial({color:0xffbe2b}));
  petal.scale.set(.063,.012,.134);
  petal.position.set(.05,.71,1.1);
  petal.rotation.y=-.62;
  petal.name='Tree House · next spring';
  petal.visible=false;
  close.add(petal);
  const ready=loader ? modelUrl(stationUrl).then(url=>loader.loadAsync(url)).then(({scene})=>{
    const model=prepareModel(scene);
    mount.clear().add(model);
  }).catch(error=>console.warn('Using the painted window desk',error)) : Promise.resolve();
  return {ready, finish(on:boolean){petal.visible=on;}};
}
