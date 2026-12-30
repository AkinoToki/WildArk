/** Run node_modules/.bin/vite-node scripts/sweep-m0.ts from the repo root. */
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { FrameWorkBudget } from '../src/core/FrameWorkBudget';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { terrainCollider } from '../src/world/TerrainCollider';
import { ChunkStreamer } from '../src/world/ChunkStreamer';
import { WorldFrame } from '../src/world/WorldFrame';
import { getRegion, toLocal, toWorld } from '../src/world/WorldRegistry';
import { ROAD_LINKS, terrainGeometry, sampleWorldHeight, WORLD_CHUNKS } from '../src/world/WorldTerrain';

const edges = new Map<string,number[][]>();
let comparisons=0, seams=0, fine=0, coarse=0, physicsFaces=0, minNormalY=1;
for (const tile of WORLD_CHUNKS) for(const near of [true,false]) {
  const g=terrainGeometry(tile,near);
  const {position:p,normal:n,color:c}=g.attributes;
  const idx=g.index!;
  let area=0;
  for(let i=0;i<idx.count;i+=3){
    const a=idx.getX(i),b=idx.getX(i+1),d=idx.getX(i+2);
    const half=((p.getZ(b)-p.getZ(a))*(p.getX(d)-p.getX(a))-
      (p.getX(b)-p.getX(a))*(p.getZ(d)-p.getZ(a)))/2;
    assert.ok(half>0);
    area+=half;
    if(near){
      const dx=p.getX(b)-p.getX(a),dy=p.getY(b)-p.getY(a),dz=p.getZ(b)-p.getZ(a);
      const ex=p.getX(d)-p.getX(a),ey=p.getY(d)-p.getY(a),ez=p.getZ(d)-p.getZ(a);
      minNormalY=Math.min(minNormalY,half*2/Math.hypot(dy*ez-dz*ey,half*2,dx*ey-dy*ex));
    }
  }
  assert.ok(area===40000||area===39928);
  for(const axis of ['x','z']) for(const bound of [0,200]) {
    const list=[];
    for(let j=0;j<p.count;j++){
      if((axis==='x'?p.getX(j):p.getZ(j))!==bound)continue;
      list.push([tile.x+p.getX(j),p.getY(j),tile.z+p.getZ(j),n.getX(j),n.getY(j),n.getZ(j),c.getX(j),c.getY(j),c.getZ(j)]);
    }
    list.sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
    const key=axis+':'+(axis==='x'?tile.x+bound:tile.z+bound)+':'+(axis==='x'?tile.z:tile.x);
    if(edges.has(key)){
      assert.deepEqual(list,edges.get(key));
      comparisons++;
      if(near)seams++;
    } else edges.set(key,list);
  }
  if(near) {
    fine+=idx.count/3;
    physicsFaces+=terrainCollider(tile).indices.length/3;
  } else coarse+=idx.count/3;
  g.dispose();
}
assert.equal(seams,71);
assert.ok(minNormalY>.68 && physicsFaces<fine && coarse<fine);
console.log({fine,coarse,physicsFaces,minNormalY,edges:edges.size,seams,comparisons});
const noop=()=>{};
const physics=new PhysicsWorld(new Scene(),{
  onFloatingNumber:noop,onReactionLog:noop,onSound:noop,onSpRefill:noop,
});
await physics.init();
// Exercise the production scheduler as well as the synchronous mesh sweep.
const budget=new FrameWorkBudget();
const chunks=new ChunkStreamer(physics.scene,physics,budget);
const frame=new WorldFrame(physics,(p,o)=>chunks.update(p,o));
const sound=new SoundSynth();
sound.enabled=false;
const camera=new PerspectiveCamera();
const player=new PlayerController(physics.scene,camera,physics,new EnergyCircuit(),sound);
const down=new Vector3(0,-1,0);
const input={moveX:0,moveZ:-1,mouseDX:0,mouseDY:0,selectSlot:null} as InputSnapshot;
let ticks=0,total=0,overallMax=0,peakPending=0;
for(const [from,to] of ROAD_LINKS){
  const a=new Vector3(...getRegion(from).anchor), b=new Vector3(...getRegion(to).anchor);
  const dir=b.clone().sub(a).normalize();
  const length=a.distanceTo(b)-180;
  a.addScaledVector(dir,90);
  a.y=sampleWorldHeight(a.x,a.z);
  player.resetPosition();
  player.position.copy(toLocal(from,a));
  player.velocity.set(0,0,0);
  budget.beginFrame();
  frame.enter(from,player.position);
  peakPending=Math.max(peakPending,chunks.stats().pending);
  camera.position.copy(player.position);
  player.yaw=Math.atan2(-dir.x,-dir.z);
  const order=[frame.region];
  let progress=0;
  for(let i=0;progress<length;i++){
    assert.ok(i<3500,from+' -> '+to+' stalled at '+progress);
    budget.beginFrame();
    player.update(1/30,input,false);
    if(frame.follow(player.position,camera.position,player.group.position))order.push(frame.region);
    const point=toWorld(frame.region,player.position);
    progress=(point.x-a.x)*dir.x+(point.z-a.z)*dir.z;
    const floor=physics.raycast(player.position.clone().addScaledVector(down,-1),down,2);
    assert.ok(floor,from+' '+to+' lost floor at '+JSON.stringify(point));
    const error=Math.abs(sampleWorldHeight(point.x,point.z)-floor.point.y);
    overallMax=Math.max(overallMax,error);
    assert.ok(error<.001);
    assert.equal(player.locomotion,'grounded');
    ticks++;
  }
  total+=progress;
  console.log(order.join(' -> '),progress.toFixed(2)+' m');
  assert.equal(frame.region,to);
}
const destination=toWorld(frame.region,player.position);
let settlingFrames=0;
while(chunks.stats().pending) {
  assert.ok(++settlingFrames<=300,'LOD queue failed to drain at the last waypoint');
  budget.beginFrame();
  chunks.update(destination,frame.origin);
}
console.log({ticks,total,overallMax,peakPending,settlingFrames,pending:chunks.stats().pending});
chunks.dispose();
assert.equal(physics.world.colliders.len(),0);
assert.equal(physics.bodyByHandle.size,0);
physics.world.free();
