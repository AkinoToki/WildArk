import { LOD, Mesh, Vector3 } from 'three';

// One cutoff per folded leaf, flower, shrub volume or ivy stem. Jittering
// by the original vertex offset avoids taking out an entire planter at once.
// Sixteen narrow distance bands per metre, with no GPU-side LOD state.
const steps=16;
export class GardenParts {
  readonly bands:number[]=[];
  keep(end:number,near:number,far:number,seed=end) {
    // A golden-ratio sequence spreads even regularly spaced vertex offsets.
    const t=(seed*.61803398875)%1;
    const band=Math.floor((near+t*(far-near))*steps);
    while(this.bands.length<end/3) this.bands.push(band);
  }
}

// Bucket-sort the non-indexed triangles once, longest-lived first. Both the
// depth and colour pass can now draw a prefix of the same vertex buffers.
function order(mesh:Mesh,bands:number[]) {
  const geometry=mesh.geometry;
  if(bands.length*3!==geometry.attributes.position.count) throw new Error('Unmarked garden triangles');
  let last=0;
  for(const d of bands) last=Math.max(last,d);
  // Keep a trailing zero so the furthest band also gets a write cursor.
  const counts=new Uint32Array(2+last);
  for(const d of bands) counts[d]+=3;
  for(let i=counts.length-2;i>=0;i--) counts[i]+=counts[i+1];
  for(const attribute of Object.values(geometry.attributes)){
    // A band's first vertex follows the full prefix of longer-lived pieces.
    const cursor=counts.slice(1);
    const values=attribute.array, src=values.slice(), size=attribute.itemSize;
    for(let i=0;i<bands.length;i++){
      const d=bands[i];
      const k=cursor[d]*size;
      cursor[d]+=3;
      for(let j=0;j<3*size;j++) values[k+j]=src[3*i*size+j];
    }
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return counts;
}

export function gardenLod(mesh:Mesh,plants:GardenParts,vines:GardenParts) {
  const geometry=mesh.geometry;
  const counts=order(mesh,plants.bands.concat(vines.bands));
  const center=geometry.boundingBox!.getCenter(new Vector3());
  const eye=new Vector3(), focus=new Vector3();
  const lod=new LOD();
  lod.addLevel(mesh);
  // Three updates LODs per view before it builds the shadow list. Use the
  // actual camera (including reflections), never the player's ground position.
  lod.update=camera=>{
    eye.setFromMatrixPosition(camera.matrixWorld);
    focus.copy(center).applyMatrix4(mesh.matrixWorld);
    const distance=eye.distanceTo(focus)/mesh.matrixWorld.getMaxScaleOnAxis();
    const count=counts[Math.floor(distance*steps)]??0;
    geometry.setDrawRange(0,count);
    mesh.visible=count>0;
  };
  return lod;
}
