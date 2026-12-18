import {describe,expect,it} from 'vitest';
import {Group,Mesh,Raycaster,Vector3} from 'three';
import {CanyonBatch} from '../src/east/CanyonBatch';
import {courtMachinery} from '../src/east/CourtMachinery';

function equipment() {
  const shell=new CanyonBatch(),detail=new CanyonBatch(),group=new Group();
  courtMachinery(shell,detail);
  shell.finish(group,'main',true);
  detail.finish(group,'fine',false);
  return group.children as Mesh[];
}

describe('pump house on the street tower',()=>{
  it('keeps the spillway clear and the intake gratings flush with the walkable roof',()=>{
    const meshes=equipment();
    let triangles=0,highest=0;
    for(const mesh of meshes){
      const p=mesh.geometry.getAttribute('position');
      triangles+=p.count/3;
      for(let i=0;i<p.count;i++) highest=Math.max(p.getY(i),highest);
    }
    expect(triangles).toBeLessThan(5000);
    expect(highest).toBeLessThan(51.23);
    for(const x of [115.15,116.6,118.05]){
      const ray=new Raycaster(new Vector3(x,57,30.31),new Vector3(0,-1,0));
      expect(ray.intersectObjects(meshes)).toHaveLength(0);
    }
  });
  it('leaves the three dark fan discs and bevels readable after dropping the blades at distance',()=>{
    const [shell]=equipment();
    const front=(x:number)=>new Raycaster(new Vector3(x,44.56,25),new Vector3(0,0,1))
      .intersectObject(shell)[0].point.z;
    for(const x of [120,122.19,124.38]){
      expect(front(x+.83)).toBeLessThan(front(x)-.08);
    }
  });
});
