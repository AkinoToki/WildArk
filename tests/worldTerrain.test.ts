import {describe, expect, it} from 'vitest';
import plateau from '../data/world/plateau.json';
import { Color, Vector3 } from 'three';
import { meadowHeight } from '../src/physics/MeadowReactions';
import { REGIONS, toWorld } from '../src/world/WorldRegistry';
import { CHUNK_SIZE, WORLD_CHUNKS, inShaft, riverX, roadDistance, terraceHeight, terrainGeometry, worldHeight } from '../src/world/WorldTerrain';

describe('the Whitecove plateau',()=>{
  it('covers exactly 7 × 6 contiguous cells with stable world coordinates',()=>{
    expect(CHUNK_SIZE).toBe(200);
    expect(WORLD_CHUNKS).toHaveLength(42);
    for(let x=-700;x<700;x+=200) for(let z=-600;z<600;z+=200)
      expect(WORLD_CHUNKS).toContainEqual({x,z});
    for(const {anchor:[x,,z]} of REGIONS) {
      expect(worldHeight(x,z)).toBe(0);
      expect(roadDistance(x,z)).toBe(0);
    }
  });

  it('samples the old bank triangles in both local frames, including negative coordinates',()=>{
    for(const id of ['frostlake','highlands'] as const) {
      for(let x=-50;x<=50;x+=3.25) for(let z=-50;z<=50;z+=6.75) {
        const p=toWorld(id,{x,z});
        expect(worldHeight(p.x,p.z)).toBeCloseTo(meadowHeight(x,z),7);
      }
    }
  });

  it('eases each terrace between level lips and preserves the survey datum',()=>{
    const step=plateau.terraceMetres;
    for(const level of [-1,0,1,2,3]) {
      const at=(f:number)=>terraceHeight((level+f)*step)/step-level;
      expect(at(0)).toBeCloseTo(0,10);
      expect(at(.18)).toBeCloseTo(0,10);
      expect(at(.34)).toBeCloseTo(.15625,10);
      expect(at(.5)).toBeCloseTo(.5,10);
      expect(at(.82)).toBeCloseTo(1,10);
      expect(at(1)).toBeCloseTo(1,10);
    }
  });

  it('paints gravel at the river and lake, retaining dry grass at the same elevation inland',()=>{
    const sample=(x:number,z:number)=>{
      const tile=WORLD_CHUNKS.find(t=>x>=t.x && z>=t.z && x<t.x+CHUNK_SIZE && z<t.z+CHUNK_SIZE)!;
      const g=terrainGeometry(tile,true);
      const {position:p,color:c}=g.attributes;
      try {
        for(let i=0;i<p.count;i++) if(tile.x+p.getX(i)===x && tile.z+p.getZ(i)===z) {
          expect(p.getY(i)).toBe(0);
          return '#'+new Color().fromBufferAttribute(c,i).getHexString();
        }
        throw Error('Expected a survey vertex');
      } finally { g.dispose(); }
    };
    expect(sample(140,0)).toBe(plateau.palette.gravel);
    expect(sample(-412,-124)).toBe(plateau.palette.gravel);
    expect(sample(-412,218)).toBe(plateau.palette.meadow);
  });

  it('keeps the river shallow and the open hills traversable',()=>{
    for(let z=-600;z<=600;z+=5) expect(worldHeight(riverX(z),z)).toBeCloseTo(0);
    let lowest=1, max=0, outcrops=0, benches=0;
    const a=new Vector3(), b=new Vector3(), c=new Vector3();
    for(const cell of WORLD_CHUNKS) {
      const geo=terrainGeometry(cell,true);
      const {position:p,normal:n,color:paint}=geo.attributes, idx=geo.index!;
      for(let i=0;i<p.count;i++) {
        if(p.getY(i)<4) continue;
        if(n.getY(i)<=.9 && paint.getZ(i)>paint.getX(i)) outcrops++;
        if(n.getY(i)===1 && paint.getY(i)>paint.getZ(i)) benches++;
      }
      for(let i=0;i<idx.count;i+=3) {
        a.fromBufferAttribute(p,idx.getX(i));
        b.fromBufferAttribute(p,idx.getX(i+1));
        c.fromBufferAttribute(p,idx.getX(i+2));
        max=Math.max(max,a.y);
        lowest=Math.min(lowest,b.sub(a).cross(c.sub(a)).normalize().y);
      }
      geo.dispose();
    }
    expect(benches).toBeGreaterThan(1000);
    expect(outcrops).toBeGreaterThan(0);
    expect(max).toBeGreaterThan(10);
    expect(lowest).toBeGreaterThan(.68);
  });

  it('matches fine and coarse perimeter vertices at the meadow and river seams',()=>{
    for(const [x,z] of [[-500,-200],[100,-400],[-100,0]]) {
      const near=terrainGeometry({x,z},true);
      const mid=terrainGeometry({x:x+200,z},false);
      const edge=(geo:typeof near, u:number)=>{
        const {position:p,normal:n,color:c}=geo.attributes, list=[];
        for(let i=0;i<p.count;i++) if(p.getX(i)===u) list.push([p.getZ(i),p.getY(i),n.getX(i),n.getY(i),n.getZ(i),c.getX(i),c.getY(i),c.getZ(i)]);
        return list.sort((a,b)=>a[0]-b[0]);
      };
      expect(edge(near,200)).toEqual(edge(mid,0));
      near.dispose();
      mid.dispose();
    }
  });

  it('cuts the two 6 × 12 metre shafts and keeps their edges intact at either LOD',()=>{
    for(const id of ['quarry04','outpost07'] as const) {
      const p=toWorld(id,{x:53,z:-10});
      expect(inShaft(p.x,p.z)).toBe(true);
      expect(inShaft(p.x+3,p.z)).toBe(false);
      for(const near of [false,true]) {
        const tile=WORLD_CHUNKS.find(t=>p.x>=t.x&&p.x<t.x+200&&p.z>=t.z&&p.z<t.z+200)!;
        const mesh=terrainGeometry(tile,near);
        const points=mesh.attributes.position, idx=mesh.index!;
        let area=0;
        for(let i=0;i<idx.count;i+=3) {
          const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
          area+=((points.getZ(b)-points.getZ(a))*(points.getX(c)-points.getX(a))
            -(points.getX(b)-points.getX(a))*(points.getZ(c)-points.getZ(a)))/2;
        }
        expect(area).toBe(200*200-6*12);
        mesh.dispose();
      }
    }
  });
});
