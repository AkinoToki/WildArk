import { expect, it } from 'vitest';
import { terrainCollider } from '../src/world/TerrainCollider';
import { CHUNK_SIZE, inShaft, terrainGeometry, worldHeight } from '../src/world/WorldTerrain';

it('simplifies the Rapier mesh without changing its banks, terrace faces, perimeter or shaft openings',()=>{
  // Legacy bank, both mine entrances, the river and an open upland.
  for(const [x,z,cut=0] of [[-500,-200],[-300,-400,72],[300,-200,72],[100,-400],[-700,-600]]) {
    const {vertices:v,indices:e}=terrainCollider({x,z});
    const near=terrainGeometry({x,z},true);
    const rim=(points:ArrayLike<number>)=>{
      const edge=[];
      for(let i=0;i<points.length;i+=3) {
        const u=points[i], w=points[i+2];
        if(u===0 || w===0 || u===CHUNK_SIZE || w===CHUNK_SIZE) edge.push(u,points[i+1],w);
      }
      return edge;
    };
    expect(v.length).toBeLessThan(near.attributes.position.array.length);
    expect(e.length).toBeLessThan(near.index!.count);
    expect(rim(v)).toEqual(rim(near.attributes.position.array));
    near.dispose();

    let area=0, maxError=0, smallest=Infinity;
    for(let i=0;i<e.length;i+=3) {
      const a=3*e[i], b=3*e[i+1], c=3*e[i+2];
      const size=((v[b+2]-v[a+2])*(v[c]-v[a])-(v[b]-v[a])*(v[c+2]-v[a+2]))/2;
      area+=size;
      smallest=Math.min(smallest,size);
      const u=x+(v[a]+v[b]+v[c])/3, w=z+(v[a+2]+v[b+2]+v[c+2])/3;
      if(inShaft(u,w)) throw new Error('Terrain closes a shaft at '+u+','+w);
      maxError=Math.max(maxError,Math.abs(worldHeight(u,w)-(v[a+1]+v[b+1]+v[c+1])/3));
    }
    expect(area).toBe(CHUNK_SIZE**2-cut);
    expect(smallest).toBeGreaterThan(0);
    expect(maxError).toBeLessThan(2e-6);
  }
});
