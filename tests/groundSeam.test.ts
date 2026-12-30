import { expect, it } from 'vitest';
import { terrainCollider } from '../src/world/TerrainCollider';
import { REGIONS } from '../src/world/WorldRegistry';
import {
  CHUNK_SIZE, WORLD_CHUNKS, sampleWorldBiome, sampleWorldHeight, terrainGeometry, type GroundPoint,
} from '../src/world/WorldTerrain';

type Side = 'west' | 'east' | 'north' | 'south';
type Edge = number[][];

// Coarse stitching appends vertices in fan order. Compare in world-space
// order, retaining duplicates so that missing and extra samples both fail.
function perimeter(tile:GroundPoint,p:ArrayLike<number>,n?:ArrayLike<number>,c?:ArrayLike<number>) {
  const edges:Record<Side,Edge>={west:[],east:[],north:[],south:[]};
  for(let i=0;i<p.length;i+=3) {
    const u=p[i], v=p[i+2];
    if(u!==0 && v!==0 && u!==CHUNK_SIZE && v!==CHUNK_SIZE) continue;
    const point=[tile.x+u,p[i+1],tile.z+v];
    if(n && c) point.push(n[i],n[i+1],n[i+2],c[i],c[i+1],c[i+2]);
    if(u===0) edges.west.push(point);
    if(u===CHUNK_SIZE) edges.east.push(point);
    if(v===0) edges.north.push(point);
    if(v===CHUNK_SIZE) edges.south.push(point);
  }
  for(const edge of Object.values(edges)) edge.sort((a,b)=>a[0]-b[0] || a[2]-b[2]);
  return edges;
}

function renderEdges(tile:GroundPoint,near:boolean) {
  const g=terrainGeometry(tile,near);
  const {position,normal,color}=g.attributes;
  const edges=perimeter(tile,position.array,normal.array,color.array);
  g.dispose();
  return edges;
}

function match(a:Edge,b:Edge,fields:number,label:string) {
  if(a.length!==b.length) throw Error(`${label} vertex counts ${a.length} / ${b.length}`);
  for(let i=0;i<a.length;i++) for(let k=0;k<fields;k++) {
    if(!Number.isFinite(a[i][k]) || a[i][k]!==b[i][k])
      throw Error(`${label} vertex ${i} field ${k} differs: ${a[i][k]} / ${b[i][k]}`);
  }
}

it('joins all 71 interior boundaries exactly across both render LODs and the independent Rapier mesh',()=>{
  const tiles=WORLD_CHUNKS.map(tile=>({
    ...tile, near:renderEdges(tile,true), coarse:renderEdges(tile,false),
    collider:perimeter(tile,terrainCollider(tile).vertices),
  }));
  const seams={east:0,south:0}, eps=1e-6;
  let maxDelta=0;
  for(const a of tiles) for(const [side,opposite] of [['east','west'],['south','north']] as const) {
    const dx=side==='east'?1:0, dz=1-dx;
    const b=tiles.find(t=>t.x===a.x+dx*CHUNK_SIZE && t.z===a.z+dz*CHUNK_SIZE);
    if(!b) continue;
    seams[side]++;
    const key=`${a.x},${a.z} ${side}`;
    for(const l of ['near','coarse'] as const) for(const r of ['near','coarse'] as const)
      match(a[l][side],b[r][opposite],9,`${key} ${l}/${r}`);
    const edge=a.near[side];
    match(edge,a.collider[side],3,key+' first collider');
    match(edge,b.collider[opposite],3,key+' second collider');

    // Only the comparison with the analytical sampler rounds to Float32.
    // Probe both sides at vertices and halfway along every shared segment.
    const along=dx ? 2 : 0, start=dx ? a.z : a.x;
    if(edge[0]?.[along]!==start || edge[edge.length-1][along]!==start+CHUNK_SIZE)
      throw Error(key+' missing corner');
    for(let i=0;i<edge.length;i++) {
      const [x,y,z]=edge[i];
      if(y!==Math.fround(sampleWorldHeight(x,z))) throw Error(key+' wrong height at '+x+','+z);
      const span=i ? edge[i][along]-edge[i-1][along] : 0;
      if(i && (span<=0 || span>4)) throw Error(key+' invalid edge spacing '+span);
      for(const shift of i ? [0,span/2] : [0]) {
        const u=x-dz*shift, v=z-dx*shift, h=sampleWorldHeight(u,v);
        maxDelta=Math.max(maxDelta,Math.abs(sampleWorldHeight(u-dx*eps,v-dz*eps)-h),
          Math.abs(sampleWorldHeight(u+dx*eps,v+dz*eps)-h));
      }
    }
  }
  expect(tiles).toHaveLength(42);
  expect(seams).toEqual({east:36,south:35});
  expect(maxDelta).toBeLessThan(2*eps);
});

it('keeps a level 2 m landing around each of the seven survey anchors',()=>{
  expect(REGIONS).toHaveLength(7);
  for(const {id,anchor:[x,y,z]} of REGIONS) {
    // Test the actual floor. The broad shading normal also sees the adjacent
    // meadow knoll four metres from the highlands anchor.
    const floor=[];
    for(const u of [-1,0,1]) for(const v of [-1,0,1]) floor.push(sampleWorldHeight(x+u,z+v));
    expect(floor,id).toEqual(Array(9).fill(y));
    expect(sampleWorldBiome(x,z).height,id).toBe(y);
  }
});

it('samples normalized biomes and heights independently of query order',()=>{
  const points=WORLD_CHUNKS.map(({x,z})=>[x+32.125,z+83.75]);
  const samples=points.map(([x,z])=>structuredClone(sampleWorldBiome(x,z)));
  for(let i=points.length-1;i>=0;i--) {
    const [x,z]=points[i], s=sampleWorldBiome(x,z);
    const {grass,crest,stone,gravel,road}=s.weights;
    const weights=[grass,crest,stone,gravel,road];
    if(s.height!==sampleWorldHeight(x,z) || !s.zone || !(s.slope>=0 && Number.isFinite(s.slope))
      || !(s.normalY>0 && s.normalY<=1 && s.moisture>=0 && s.moisture<=1)
      || !weights.every(w=>w>=0 && w<=1) || Math.abs(weights.reduce((a,b)=>a+b,0)-1)>1e-6)
      throw Error('Invalid biome at '+x+','+z);
    expect(s).toEqual(samples[i]);
  }
});
