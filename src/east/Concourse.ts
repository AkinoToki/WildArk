import { plantVerge } from './TerraceMeadow';
import { shadeGround } from '../visuals/MeadowShade';
import { cloudUniforms } from '../visuals/CloudLight';
import * as T from 'three';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';
import { finishSurface } from '../visuals/SurfaceFinish';
import { meadowHeight } from '../physics/MeadowReactions';

// Reclaimed tramway. Narrow, broken slabs keep the south doors in sight;
// yellow edge bars lead from the old station to the opening under the flyover.
export function concourse(parent:T.Group,mats:ProceduralMaterialSet) {
  const vertices:number[]=[], uv:number[]=[], colors:number[]=[];
  const color=new T.Color();
  let seed=149;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  function tile(x:number,z:number,w:number,h:number,c:number,rise=0) {
    color.setHex(c).multiplyScalar(.76+rand()*.22);
    for(const j of [0,2,1,1,2,3]){
      const a=x+w*((j&1)-.5), b=z+h*((j>>1)-.5);
      vertices.push(a,meadowHeight(a,b)+.016+rise,b);
      uv.push(a*.13,b*.13);
      colors.push(color.r,color.g,color.b);
    }
  }
  for(let i=0;i<33;i++){
    const x=33+i*2,z=23+6*(1-T.MathUtils.smoothstep(x,33,56));
    for(let j=-1;j<=1;j++) {
      if (i<8 && j===-1 || j!==0 && rand()<.16) continue;
      tile(x,z+j*1.48,1.95,1.43,j===0?0xc6bfae:0x96968a);
    }
    if(i%3!==0) tile(x,z+1.79,1.65,.09,0xffbb28,.018);
  }
  for(let i=0;i<4;i++) tile(76,15.91+i*1.46,3.72,1.42,0xd5c6ae);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const mat=mats.stonePath.clone();
  mat.vertexColors=mat.polygonOffset=true;
  mat.polygonOffsetFactor=-1;
  mat.polygonOffsetUnits=-3;
  shadeGround(mat,cloudUniforms.waCloudTime);
  finishSurface(mat,'paving');
  const path=new T.Mesh(geo,mat);
  path.receiveShadow=true;
  parent.add(path);

  plantVerge(parent);
}
