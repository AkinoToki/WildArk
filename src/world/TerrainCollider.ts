import { finishAssembly } from '../core/FrameWorkBudget';
import { inShaft, terrainAxis, sampleWorldHeight, type GroundPoint } from './WorldTerrain';

/** Rapier-only terrain, also used for train prefetch outside the visible set.
 * Collapse runs along X only when each adjacent strip is constant along X.
 * The strips may still slope along Z. Their planes, rim vertices, shaft cuts
 * and every non-planar cell's diagonal remain identical to sampleWorldHeight. */
export function* assembleCollider(tile: GroundPoint) {
  const xs=terrainAxis(tile.x,'x',true), zs=terrainAxis(tile.z,'z',true);
  const width=xs.length, height=zs.length, size=width*height;
  const y=new Float32Array(size), keep=new Uint8Array(size), hole=new Uint8Array(size);
  let cells=(width-1)*(height-1);
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    if(i===0 && j%8===0) yield;
    const k=j*width+i;
    y[k]=sampleWorldHeight(xs[i],zs[j]);
    // Bound the aspect ratio of flat triangles to avoid very long thin faces.
    if(i%4===0 || i===width-1 || j===0 || j===height-1) keep[k]=1;
    if(!i || !j) continue;
    if(inShaft((xs[i-1]+xs[i])/2,(zs[j-1]+zs[j])/2)) {
      hole[k]=1;
      cells--;
    }
    if(hole[k] || y[k]!==y[k-1] || y[k-width]!==y[k-width-1])
      keep[k]=keep[k-1]=keep[k-width]=keep[k-width-1]=1;
  }

  // Each removed interior vertex saves one triangle in each bordering strip.
  const count=keep.reduce((sum,flag)=>sum+flag,0);
  const vertices=new Float32Array(3*count), indices=new Uint32Array(6*(cells-(size-count)));
  let vertex=0, face=0, previousRow=0;
  for(let j=0;j<height;j++) {
    if(j%16===0) yield;
    const row=vertex;
    let top=previousRow, bottom=row;
    for(let i=0;i<width;i++) {
      const k=j*width+i;
      if(keep[k]) {
        vertices[3*vertex]=xs[i]-tile.x;
        vertices[3*vertex+1]=y[k];
        vertices[3*vertex+2]=zs[j]-tile.z;
        vertex++;
      }
      if(!i || !j) continue;
      if(hole[k]) {
        top++; bottom++;
        continue;
      }
      // Zip the two compacted rows in X order, top first on ties. Adjacent
      // strips share the same row, so no T-junctions reach Rapier.
      if(keep[k-width]) {
        indices[face++]=top; indices[face++]=bottom; indices[face++]=++top;
      }
      if(keep[k]) {
        indices[face++]=top; indices[face++]=bottom; indices[face++]=++bottom;
      }
    }
    previousRow=row;
  }
  return {vertices,indices};
}

export function terrainCollider(tile:GroundPoint) {
  return finishAssembly(assembleCollider(tile));
}
