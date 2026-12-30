import { MathUtils, Color, BufferGeometry, BufferAttribute, Sphere, Vector3 } from 'three';
import { finishAssembly } from '../core/FrameWorkBudget';
import plateau from '../../data/world/plateau.json';
import { LAKE_BOUNDS } from '../sandbox/LakePlan';
import { meadowHeight } from '../physics/MeadowReactions';
import { getRegion, offsetOf, REGIONS, type RegionId } from './WorldRegistry';

export type GroundPoint = Readonly<{x: number; z: number}>;
export const CHUNK_SIZE = 200;
export const WORLD_CHUNKS = Array.from({length: 7 * 6}, (_, i) => ({
  x: -700 + i % 7 * CHUNK_SIZE, z: -600 + Math.floor(i / 7) * CHUNK_SIZE,
}));

const smooth = MathUtils.smoothstep;
const meadows = [offsetOf('frostlake'), offsetOf('highlands')];
const quarry = offsetOf('quarry04');
const shafts = [quarry,offsetOf('outpost07')].map(o => ({
  x0:o.x+50, x1:o.x+56, z0:o.z-16, z1:o.z-4,
}));
function cutEdge(a:number,axis:'x'|'z') {
  return shafts.some(s => axis==='x' ? a===s.x0 || a===s.x1 : a===s.z0 || a===s.z1);
}
export function inShaft(x: number, z: number) {
  return shafts.some(s => x>s.x0 && x<s.x1 && z>s.z0 && z<s.z1);
}

// Absolute coordinates, independent of the player's current local origin.
// The two inland roads meet the perimeter road at the engineering yard and farm.
export const ROAD_LINKS: readonly [RegionId,RegionId][] = [
  ['frostlake','outpost07'], ['outpost07','maplevale'], ['maplevale','quarry04'],
  ['quarry04','whitecove'], ['whitecove','singularity'], ['singularity','highlands'],
  ['highlands','frostlake'], ['outpost07','highlands'], ['maplevale','whitecove'],
];
const roadShoulder = 78;
const roads = ROAD_LINKS.map(([from,to]) => {
  const [x,,z] = getRegion(from).anchor;
  const [endX,,endZ] = getRegion(to).anchor;
  const dx = endX-x, dz = endZ-z;
  return {x,z,dx,dz,inv: 1/(dx*dx+dz*dz),
    minX:Math.min(x,endX)-roadShoulder,maxX:Math.max(x,endX)+roadShoulder,
    minZ:Math.min(z,endZ)-roadShoulder,maxZ:Math.max(z,endZ)+roadShoulder};
});

export function roadDistance(x:number,z:number, localOnly=false) {
  let d2 = Infinity;
  for (const road of roads) {
    if (localOnly && (x<road.minX || x>road.maxX || z<road.minZ || z>road.maxZ)) continue;
    const u = x-road.x, v = z-road.z;
    const t = MathUtils.clamp((u*road.dx + v*road.dz) * road.inv, 0, 1);
    d2 = Math.min(d2, (u-t*road.dx)**2 + (v-t*road.dz)**2);
  }
  return Math.sqrt(d2);
}

// Shallow fords cross the main north-south channel at the old highway.
// The valley opens out upstream of the old ford. Keep the western
// abutment inside the x=100 tile and the east towpath clear at x=141.
function millPond(z:number) {
  return smooth(z,-435,-385)*(1-smooth(z,-315,-277));
}
export function riverX(z:number) {
  return MathUtils.lerp(127 + 13*Math.sin(z*.023) + 7*Math.cos(z*.038),121,millPond(z));
}

export function riverHalfWidth(z:number) {
  return MathUtils.lerp(4.8 + .9*Math.sin(.055*z),18.8,millPond(z));
}

// Shared with the river mesh, including the shallower road crossings.
export function riverWaterY(road:number) {
  return .065 + .055*smooth(road,2,8);
}

const clearings = REGIONS.map(({id,anchor:[x,,z]}) => ({
  x, z, halfX: id==='whitecove' ? 85 : id==='frostlake' ? 78 : 56,
  halfZ: 56,
}));
function clearingDistance(x:number,z:number) {
  let d = Infinity;
  for (const c of clearings) {
    d = Math.min(d, Math.max(Math.abs(x-c.x)-c.halfX, Math.abs(z-c.z)-c.halfZ));
  }
  return d;
}

// One eased riser per contour. No position-dependent jitter at the lips.
export function terraceHeight(height:number) {
  const t = height/plateau.terraceMetres, level = Math.floor(t);
  return plateau.terraceMetres * (level + smooth(t-level,.18,.82));
}

function elevation(x:number,z:number,road:number,river:number) {
  // Preserve every R47 bank sample, then feather the outermost row into the hills.
  for (const o of meadows) {
    const u = x-o.x, v = z-o.z, edge = Math.max(Math.abs(u),Math.abs(v));
    if (edge <= 50) return meadowHeight(u,v);
    if (edge < 62) return (1-smooth(edge,50,62))*meadowHeight(
      MathUtils.clamp(u,-50,50), MathUtils.clamp(v,-50,50));
  }
  const rise = Math.min(smooth(clearingDistance(x,z),6,84), smooth(road,6,roadShoulder), smooth(river,12+14*millPond(z),88));
  if (rise===0) return 0;
  let height = plateau.baseMetres;
  for (const fold of plateau.folds) height += fold.amplitude*Math.sin(fold.x*x + fold.z*z + fold.phase);
  return terraceHeight(rise*height);
}

// The coarse grid always includes the survey cuts. Refine only the two
// legacy meadow axes to their original 2 m pitch, use 4 m in the wilderness.
function finer(a: number, axis: 'x'|'z') {
  return meadows.some(o => Math.abs(o[axis]-a)<=50)
    || cutEdge(a,axis);
}
export function terrainInterval(v:number, axis:'x'|'z') {
  const a = Math.floor(v/4)*4;
  const pitch = finer(a+2,axis) ? 2 : 4;
  return [Math.floor(v/pitch)*pitch,pitch];
}
function surveyVertex(x:number,z:number) {
  return elevation(x,z,roadDistance(x,z,true),Math.abs(x-riverX(z)));
}

/** Height of the exact triangle used by both the near mesh and Rapier.
 * Inside an open shaft this is the lip datum. Only the mine provides support. */
export function sampleWorldHeight(x:number,z:number):number {
  // The overwhelming majority of requests come from exact 4 m lattice sites.
  if (x%4===0 && z%4===0) return surveyVertex(x,z);
  const [x0,w] = terrainInterval(x,'x'), [z0,h] = terrainInterval(z,'z');
  if(x===x0 && z===z0) return surveyVertex(x,z);
  const u = (x-x0)/w, v = (z-z0)/h;
  const right=surveyVertex(x0+w,z0), bottom=surveyVertex(x0,z0+h);
  return u+v<=1 ? (1-u-v)*surveyVertex(x0,z0) + u*right + v*bottom
    : (u+v-1)*surveyVertex(x0+w,z0+h) + (1-u)*bottom + (1-v)*right;
}

// Retain the original M0 query name for older validation scripts.
export { sampleWorldHeight as worldHeight };

export function terrainAxis(start:number, axis:'x'|'z', near:boolean) {
  const points:number[] = [];
  for(let t=start;t<=start+CHUNK_SIZE;t+=2) {
    if ((t-start)%8===0 || (near && (t%4===0 || finer(t,axis))) ||
        cutEdge(t,axis)) points.push(t);
  }
  return points;
}

const palette = plateau.palette;
const grass = new Color(palette.meadow), crest = new Color(palette.crest), stone = new Color(palette.rock);
const gravel = new Color(palette.gravel), track = new Color(palette.road);
const oldTown = getRegion('whitecove').anchor;
const summit = getRegion('singularity').anchor;
const lake = meadows[0];

export interface BiomeSample {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  /** Rise in metres per horizontal metre. */
  slope: number;
  zone: 'lake' | 'river' | 'road' | 'bank' | 'rock' | 'upland' | 'meadow';
  moisture: number;
  waterY: number | null;
  grove: boolean;
  weights: { grass:number; crest:number; stone:number; gravel:number; road:number };
}

/** Pure world-metre query. A fixed difference stencil makes slope, tint and
 * ecology independent of triangle density, tile order and floating origin. */
export function sampleWorldBiome(x:number,z:number): BiomeSample {
  const height=sampleWorldHeight(x,z);
  const dx=(sampleWorldHeight(x-4,z)-sampleWorldHeight(x+4,z))/8;
  const dz=(sampleWorldHeight(x,z-4)-sampleWorldHeight(x,z+4))/8;
  const slope=Math.sqrt(dx*dx+dz*dz), normalY=1/Math.sqrt(1+slope*slope);
  const roadDistanceM=roadDistance(x,z,true), river=Math.abs(x-riverX(z));
  const u=x-lake.x, v=z-lake.z;
  const lakeEdge=Math.max(LAKE_BOUNDS.minX-u,u-LAKE_BOUNDS.maxX,LAKE_BOUNDS.minZ-v,v-LAKE_BOUNDS.maxZ);
  const channelEdge=river-riverHalfWidth(z);
  const isLake=lakeEdge<channelEdge;
  const edge=isLake ? lakeEdge : channelEdge;
  const waterline=isLake ? LAKE_BOUNDS.surfaceY : riverWaterY(roadDistanceM);
  const above=height-waterline;
  const moisture=(1-smooth(edge,0,isLake ? 12 : 26))*(1-smooth(above,0,2));
  // A low inland plaza isn't a beach. Only use the waterline near its bank.
  const shore=(1-smooth(edge,isLake ? 0 : 1,isLake ? 5 : 15))*(1-smooth(above,0,.85));
  const plaza = Math.min(Math.sqrt((x-oldTown[0])**2+(z-oldTown[2])**2)-62,
    Math.sqrt((x-summit[0])**2+(z-summit[2])**2)-34,
    Math.sqrt((x-quarry.x-52)**2+(z-quarry.z+10)**2)-32);
  const rock=Math.max(1-smooth(normalY,.9,.976),.78*(1-smooth(plaza,0,24)));
  const high=smooth(above,0,15);
  const road=1-smooth(roadDistanceM,2.8,6.1);
  const gravel=(1-road)*shore, land=(1-road)*(1-shore), turf=land*(1-rock);
  const wet=edge<=1e-6 && above<=0;
  const zone=wet ? (isLake ? 'lake' : 'river') : road>.5 ? 'road' : shore>.5 ? 'bank'
    : rock>.5 ? 'rock' : high>.5 ? 'upland' : 'meadow';
  return {height,normalX:dx*normalY,normalY,normalZ:dz*normalY,slope,zone,moisture,
    waterY:wet ? waterline : null,
    grove:clearingDistance(x,z)>9 && channelEdge>5 && roadDistanceM>11 && normalY>.84,
    weights:{grass:turf*(1-high),crest:turf*high,stone:land*rock,gravel,road}};
}

function ink(tint:Color, sample:BiomeSample) {
  const w=sample.weights;
  const stratum=w.stone*(1+.045*Math.cos(sample.height*Math.PI*2/plateau.terraceMetres));
  const blend = (c:'r'|'g'|'b') => grass[c]*w.grass + crest[c]*w.crest + stone[c]*stratum +
    gravel[c]*w.gravel + track[c]*w.road;
  return tint.setRGB(blend('r'),blend('g'),blend('b'));
}

/** One opaque draw per tile. Each seam has the same vertices at either LOD.
 * Positions stay relative to the tile, making origin changes translation-only. */
export function* assembleTerrain(tile:GroundPoint, near:boolean):Generator<void,BufferGeometry> {
  const xs = terrainAxis(tile.x,'x',near), zs = terrainAxis(tile.z,'z',near);
  const xEdge = near ? [] : terrainAxis(tile.x,'x',true);
  const zEdge = near ? [] : terrainAxis(tile.z,'z',true);
  const perimeter = near ? 0 : 2*(xEdge.length + zEdge.length - 4);
  const capacity = xs.length*zs.length + perimeter;
  const positions = new Float32Array(capacity*3), colors = new Float32Array(capacity*3);
  const indices:number[] = [];
  const tint = new Color();
  const normals = new Float32Array(capacity*3);
  let count=0;
  const vertex = (x:number,z:number) => {
    const sample=sampleWorldBiome(x,z);
    positions[count]=x-tile.x; positions[count+1]=sample.height; positions[count+2]=z-tile.z;
    normals[count]=sample.normalX; normals[count+1]=sample.normalY; normals[count+2]=sample.normalZ;
    ink(tint,sample).toArray(colors,count);
    count+=3;
    return count/3-1;
  };
  for(const z of zs) {
    for(const x of xs) vertex(x,z);
    yield;
  }
  const stride=xs.length;
  for(let j=1;j<zs.length;j++) for(let i=1;i<xs.length;i++) {
    if(i===1 && j%8===1) yield;
    const x=xs[i-1], z=zs[j-1], endX=xs[i], endZ=zs[j];
    if(inShaft((x+endX)/2,(z+endZ)/2)) continue;
    const a=(j-1)*stride+i-1, b=a+stride, c=b+1, d=a+1;
    if(near || (i>1 && j>1 && i<xs.length-1 && j<zs.length-1)) {
      indices.push(a,b,d,b,c,d);
      continue;
    }
    // Stitch a coarse rim to the finer perimeter with a local triangle fan.
    const rim=[a];
    if(i===1) for(const v of zEdge) if(z<v && v<endZ) rim.push(vertex(x,v));
    rim.push(b);
    if(j===zs.length-1) for(const u of xEdge) if(x<u && u<endX) rim.push(vertex(u,endZ));
    rim.push(c);
    if(i===xs.length-1) for(let k=zEdge.length-1;k>=0;k--) {
      const v=zEdge[k]; if(z<v && v<endZ) rim.push(vertex(endX,v));
    }
    rim.push(d);
    if(j===1) for(let k=xEdge.length-1;k>=0;k--) {
      const u=xEdge[k]; if(x<u && u<endX) rim.push(vertex(u,z));
    }
    const centre=vertex((x+endX)/2,(z+endZ)/2);
    for(let k=0;k<rim.length;k++) indices.push(centre,rim[k],rim[(k+1)%rim.length]);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position',new BufferAttribute(positions,3));
  geo.setAttribute('color',new BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.setAttribute('normal',new BufferAttribute(normals,3));
  // The terrain envelope is 0..20 m, so no second vertex scan is needed.
  geo.boundingSphere = new Sphere(new Vector3(100,10,100),142);
  return geo;
}

export function terrainGeometry(tile:GroundPoint, near:boolean) {
  return finishAssembly(assembleTerrain(tile,near));
}
