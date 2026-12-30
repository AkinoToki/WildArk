import * as T from 'three';
import type { PaintedBatch } from '../recovery/world/PaintedBatch';
import { sampleWorldHeight } from './WorldTerrain';

/** Slightly clipped corners and a worn bevel give a readable silhouette
 * without a normal map or an extra material. Width and depth are unit size. */
function pavingStone() {
  const plan=[[-.46,-.5],[-.5,-.44],[-.5,.47],[-.42,.5],[.474,.5],[.5,.452],[.5,-.423],[.45,-.5]];
  const position:number[]=[], index:number[]=[];
  for (const y of [-.5,.24,.5]) {
    for (const [x,z] of plan) {
      const w=y===.5?.967:1;
      position.push(x*w,y,z*w);
    }
  }
  for(let i=0;i<8;i++) {
    const j=(i+1)%8;
    for (const offset of [0,8]) index.push(offset+i,offset+j,offset+j+8,offset+j+8,offset+i+8,offset+i);
    if(i>0 && i<7)index.push(16,16+i,17+i);
  }
  const slab=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(position,3))
    .setIndex(index).toNonIndexed();
  slab.computeVertexNormals();
  return slab;
}

const paving=[0xb9b3a1,0xbeb8ac,0xb1ad9e,0xb6b3a9,0xbebaa6,0xabaa9d];
export function* farmPaths(batch:PaintedBatch) {
  const slab=pavingStone();
  let seed=58217;
  const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
  // A continuous compacted bed under the joints. The stagger changes
  // row by row so a lane reads as broad slabs, not a high-frequency grid.
  const path=(x0:number,z0:number,x1:number,z1:number,alongX:boolean) => {
    const length=alongX ? x1-x0 : z1-z0, width=alongX ? z1-z0 : x1-x0;
    batch.add('box',0x918773,(x0+x1)/2,-.031,(z0+z1)/2,x1-x0,.087,z1-z0);
    const n=Math.ceil(length/.994), spacing=length/n;
    for(let i=0;i<n;i++){
      const a=(i+.5)*spacing, split=width*(.365+.27*rnd());
      const seams=width>2.5 ? i%3===2 ? [0,.23*width,.67*width,width] : [0,split,width]
        : i%3===1 ? [0,split,width] : [0,width];
      for(let k=1;k<seams.length;k++){
        const b=(seams[k]+seams[k-1])/2, w=seams[k]-seams[k-1]-.021;
        const x=x0+(alongX?a:b), z=z0+(alongX?b:a);
        const y=sampleWorldHeight(x,z)-.013+.007*rnd();
        batch.add(slab,paving[Math.floor(rnd()*paving.length)],x,y,z,alongX?spacing-.022:w,.089,
          alongX?w:spacing-.022,rnd()*.018-.009);
      }
    }
  };

  // East towpath, granary turn and the lane to the village square.
  path(174.8,-327.66,178,-274,false);
  yield;
  path(162.32,-330.34,178,-327.66,true);
  path(159.68,-337.5,162.32,-327.66,false);
  // Bridge approaches between the terraces. The last spur opens out
  // at the front of the wheat, leaving a grassy path to the spring.
  for (const z of [-298,-312])path(145.86,z-.74,174.8,z+.74,true);
  path(164,-284,174.8,-282.4,true);
  yield;
}
