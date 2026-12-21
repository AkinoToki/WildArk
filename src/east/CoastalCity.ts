import facade from './CityFacade.glsl?raw';
import { CityVolumes, bayMasses, streetCrowns, streetFloor } from './CityVolumes';
import { reservoir, reservoirLots } from './Reservoir';
import { urbanPass } from './CityPass';
import * as T from 'three';
import lots from './CityLots.json';
import { EAST_WALL } from './Bounds';
import { fieldHorizon, fieldWeather } from '../visuals/WeatherGround';
import { skyField, skyUniforms, type SkyUniforms } from '../visuals/SkyField';
import { getBrushField } from '../visuals/BrushField';

// One repeated unit cube builds the three profiles from the node layout.
// World metres keep the ribbon windows continuous across setbacks. Different
// levels of the same building share a tint and the same vertical service run.
export function coastalCity(parent:T.Group, lamps:T.IUniform<number>, light=skyUniforms()) {
  const city=new CityVolumes();
  bayMasses(city);
  reservoir(city);
  for(const [x,z,w,d,floors,form,band] of lots) {
    // Reserve the two footprints and the spread of their broken roof decks.
    if (reservoirLots(x,z) || (x>129 && x<171 && z<100) || (x>196 && x<251 && z>44 && z<83)) continue;
    const seed=(x*.131+z*.61)%1;
    const top=3.14*floors-7;
    const wing=city.section(x,0,z,0,0,seed,band,top);
    const cut=form===1 ? top-6.28 : top;
    wing(0,-19,0,w,cut,d,form);
    if (form===1) wing(w*.07,cut,-d*.04,w*.81,top,d*.77,1);
    if (form===0) wing(-w*.33,-18,0,w*.22,top+.78,d+.67,3);
    if (form===2) wing(0,-16,d*.34,w+.86,top+2.3,d*.27,3);
    if (urbanPass==='mass') continue;
    // Fixed at construction. Keep the skyline and beacon masts, but
    // spend the distant plant rooms and antenna crossbars on the near
    // ruins instead. No camera-dependent swaps in the shared batch.
    const far=Math.hypot(Math.max(0,x-w/2-EAST_WALL),Math.max(0,z-d/2-50))>124;
    if (!far) wing(w*.12,top,0,w*.53,top+.94+seed*2,d*.46,3);
    if (seed>.71) {
      wing(-w*.22,top,0,.22,top+4.8+seed*4.2,.22,4);
      if (!far) wing(-w*.22,top+4.4,0,1.77,top+4.63,.3,4);
      if(seed>.9) wing(-w*.22,top+4.8+seed*4.2,0,.32,top+5.17+seed*4.2,.32,5);
    }
    // The 40 cm sill is lost in haze beyond the last antenna row.
    if(!far && (form===1 || seed>.81)) wing(0,cut-.33,0,w+.71,cut+.07,d+.69,4);
  }
  const blocks=cityMesh(city,lamps,light);
  blocks.name='白汀湾 · 沿岸楼群';
  parent.add(blocks);
  return blocks;
}

export function canyonTowers(parent:T.Group,lamps:T.IUniform<number>, light=skyUniforms()) {
  const city=new CityVolumes();
  for(const {x,z,w,d,top,seed,floors} of streetCrowns) {
    const box=city.section(x,0,z,0,0,seed,0,top);
    const base=streetFloor*floors;
    box(0,base,0,w,top,d,seed>.2?0:2);
    if(urbanPass==='mass') continue;
    for (let i=0;i<=4;i++) {
      const u=(w-.86)*(i/4-.5);
      if(i!==2) box(u,base,0,i===1?.89:.28,top,d+.88,3);
      box(0,base,(d-.79)*(i/4-.5),w+.75,top,.26,3);
    }
    // Mechanical floor and deep lintel where the two scales meet.
    box(0,base+.11,0,w+.38,base+1.64,d+.4,4);
    box(0,base+1.63,0,w+.71,base+1.92,d+.73,3);
    for(let y=base;y<top-.7;y+=7.68) {
      box(0,y,0,w+.93,y+.58,d+.95,3);
      box(0,y+.55,0,w+.85,y+.67,d+.87,4);
    }
  }
  const crowns=cityMesh(city,lamps,light);
  crowns.material.defines.COURT_WALL=1;
  // The upper storeys share the street fog. Only the distant coast uses sky extinction.
  crowns.material.fog=true;
  Object.assign(crowns.material.uniforms,T.UniformsUtils.clone(T.UniformsLib.fog));
  crowns.name='倒悬街谷 · 高层';
  crowns.castShadow=true;
  parent.add(crowns);
  return crowns;
}

function cityMesh({matrices:stages,parcels:data}:CityVolumes, lamps:T.IUniform<number>, light:SkyUniforms) {
  const geo=new T.BoxGeometry();
  geo.setAttribute('parcel',new T.InstancedBufferAttribute(new Float32Array(data),4));
  const material=new T.ShaderMaterial({
    uniforms:{ lamps, sky:fieldHorizon, weather:fieldWeather, pigment:{value:getBrushField()}, ...light },
    vertexShader:`
      #include <fog_pars_vertex>
      attribute vec4 parcel;
      varying vec3 site;
      flat varying vec4 info;
      varying vec3 wall;
      varying vec3 cutout;
      flat varying vec3 face;
      void main() {
        info=parcel;
        vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
        face=normalize(mat3(instanceMatrix)*normal);
        site=world.xyz;
        cutout=position;
        // Project onto the true local axes. A tilted wall takes its window
        // rows and its overhanging garden with it, with no UV stretching.
        vec3 axis=normal.x!=0.?instanceMatrix[2].xyz:instanceMatrix[0].xyz;
        vec3 vertical=instanceMatrix[1].xyz;
        vec3 along=normal.y!=0.?instanceMatrix[2].xyz:vertical;
        wall=vec3(dot(site,normalize(axis)),dot(site,normalize(along)),(.5-position.y)*length(vertical));
        vec4 mvPosition=viewMatrix*world;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:urbanPass==='mass' ? `
      varying vec3 site;
      flat varying vec3 face;
      void main(){
        float l=.18+.5*max(0.,dot(face,normalize(vec3(-.44,.87,-.3))))+.12*face.y+.055*face.z;
        float d=smoothstep(44.,221.,distance(cameraPosition,site));
        gl_FragColor=vec4(mix(vec3(l)*vec3(.88,.95,1.),vec3(.7,.81,.87),clamp(.04+d*.84+.25*(1.-smoothstep(0.,31.,site.y)),.0,1.)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` : skyField+facade,
    defines:urbanPass==='paint'?{ CITY_PAINT:1 }:{}
  });
  const blocks=new T.InstancedMesh(geo,material,stages.length);
  stages.forEach((m,i)=>blocks.setMatrixAt(i,m));
  blocks.computeBoundingSphere();
  return blocks;
}

// A sphere around the entire L-shaped coast encloses most of the playable
// valley. Test smaller static cells against the existing camera frustum,
// without splitting the shared mesh or rewriting the instance buffer.
export function coastInView(mesh:T.InstancedMesh) {
  const cells=new Map<number,T.Box3>();
  const matrix=new T.Matrix4(),part=new T.Box3();
  mesh.geometry.computeBoundingBox();
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix);
    const key=Math.floor(matrix.elements[12]/48)*100+Math.floor(matrix.elements[14]/48);
    let bounds=cells.get(key);
    if(!bounds){bounds=new T.Box3();cells.set(key,bounds);}
    bounds.union(part.copy(mesh.geometry.boundingBox!).applyMatrix4(matrix));
  }
  const boxes=Array.from(cells.values());
  return (frustum:T.Frustum)=>{
    for(const box of boxes)if(frustum.intersectsBox(box))return true;
    return false;
  };
}
