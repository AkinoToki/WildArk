// Repeated build/demolish profile with fixed spatial input. CPU only.
// Run: node_modules/.bin/vite-node scripts/cover-bench.ts
import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { FloorCover } from '../src/visuals/FloorCover';
import { firstHome } from '../src/recovery/sim/firstHome';

const group = new Group();
const plants = new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),15200);
plants.userData.groundPlant=true;
group.add(plants);
const m=new Matrix4();
let seed=7301;
const random=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);
for(let i=0;i<plants.count;i++)
  plants.setMatrixAt(i,m.makeTranslation(random()*100-50,.24,random()*100-50));
const hash=()=>createHash('sha256').update(plants.instanceMatrix.array).digest('hex').slice(0,12);
const original=hash();
const cover=new FloorCover(group);
const houses=Array.from({length:12},(_,i)=>({
  id:i+1,...firstHome(false),at:{x:(i%4)*18-27,y:0,z:Math.floor(i/4)*18-18,turn:i%4},
}));
const samples:number[]=[];
let digest='';
for(let i=0;i<40;i++) {
  const start=performance.now();
  for(let n=1;n<=12;n++)cover.sync(houses.slice(0,n));
  const built=performance.now();
  const occupied=hash();
  if(i===0)digest=occupied;
  assert.equal(occupied,digest);
  const remove=performance.now();
  for(let n=11;n>=0;n--)cover.sync(houses.slice(0,n));
  if(i>=10)samples.push(built-start+performance.now()-remove);
  assert.equal(hash(),original);
}
samples.sort((a,b)=>a-b);
console.log('24 floor edits, ms per cycle',{plants:plants.count,median:samples[14],p95:samples[28],original,digest});
