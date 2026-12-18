import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BackSide, type BufferGeometry, Group, Mesh, InstancedMesh, PerspectiveCamera, Matrix4, Vector3, type MeshLambertMaterial, Scene } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { vistas } from '../src/visuals/VistaCamera';
import { tuft } from '../src/visuals/MeadowPlants';
import { buildCloudSteps } from '../src/east/CloudSteps';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

describe('逐云台地 · 白崖和草甸',()=>{
  const noop=()=>{};
  const world=new PhysicsWorld(new Scene(),{
    onReactionLog:noop,onSound:noop,onSpRefill:noop,onFloatingNumber:noop
  });
  const steps=new Group();
  const geometry=(suffix:string)=>(steps.getObjectByName('逐云台地 · '+suffix) as Mesh).geometry;
  beforeAll(async()=>{
    await world.init();
    buildCloudSteps(steps,world,{} as ProceduralMaterialSet);
    world.world.updateSceneQueries();
  });
  afterAll(()=>world.world.free());

  it('keeps the rock flakes out of Rapier and the terrain aligned to the welded shell',()=>{
    const body=world.bodies.find(b=>b.state.label==='逐云台地')!.body;
    const collision=body.collider(1), origin=collision.translation();
    const positions=collision.vertices(), indices=collision.indices()!;
    const cap=geometry('草甸与悬崖');
    const visual=cap.getAttribute('position'), phase=cap.getAttribute('liftPhase');
    let error=0;
    for(let i=0;i<indices.length;i++){
      const v=indices[i]*3;
      error=Math.max(error,Math.abs(visual.getX(i)-origin.x-positions[v]),
        Math.abs(visual.getY(i)-origin.y-positions[v+1]),Math.abs(visual.getZ(i)-origin.z-positions[v+2]));
    }
    expect(error).toBeLessThan(.0001);
    expect(phase.array.every(p=>p===0)).toBe(true);
    const accents=(visual.count-indices.length)/3;
    expect(geometry('断环群峰').getAttribute('position').count/3).toBeLessThan(9000);
    expect(accents).toBeGreaterThan(0);
    expect(accents).toBeLessThan(1800);
    expect(steps.children.length).toBe(5);
  });

  it('casts the cliff from its reverse faces to prevent striping across lit slopes',()=>{
    const terrain=steps.getObjectByName('逐云台地 · 草甸与悬崖') as Mesh<BufferGeometry,MeshLambertMaterial>;
    expect(terrain.castShadow && terrain.receiveShadow).toBe(true);
    expect(terrain.material.shadowSide).toBe(BackSide);
  });

  it('keeps tall meadow tufts beside the path and out of both walking lanes',()=>{
    const turf=steps.getObjectByName('逐云台地 · 风草') as InstancedMesh;
    const matrix=new Matrix4();
    const lane:number[]=[], meadow:number[]=[];
    for(let i=0;i<turf.count;i++) {
      turf.getMatrixAt(i,matrix);
      const x=matrix.elements[12],z=matrix.elements[14],h=matrix.elements[5];
      if(x<163 || x>179 || z< -32 || z> -16)continue;
      const track=Math.min(Math.abs(x-170+.95*Math.sin(z*.31)),Math.abs(z+24+.62*Math.sin(x*.63)));
      // The vertical scale is the height before the wind bends the tips.
      if(track<.5)lane.push(h);
      if(track>2.5)meadow.push(h);
    }
    expect(lane.length).toBeGreaterThan(100);
    expect(Math.max(...lane)).toBeLessThan(.12);
    expect(meadow.filter(x=>x>.28).length).toBeGreaterThan(100);
  });

  it('uses the shared bent cards and flowers within the old terrace triangle budget',()=>{
    const grass=steps.getObjectByName('逐云台地 · 风草') as InstancedMesh;
    const flowers=steps.getObjectByName('逐云台地 · 风花') as InstancedMesh;
    expect(grass.geometry).toBe(tuft(false));
    expect(flowers.geometry).toBe(tuft(true));
    expect(flowers.material).toBe(grass.material);
    expect(flowers.count).toBeGreaterThan(60);
    expect([grass,flowers].reduce((n,m)=>n+m.count*m.geometry.index!.count/3,0)).toBeLessThan(32000);
  });

  it('roots the wide card axes in the welded sloping faces and keeps the stems vertical',()=>{
    const grass=steps.getObjectByName('逐云台地 · 风草') as InstancedMesh;
    const matrix=new Matrix4(), root=new Vector3(), normal=new Vector3();
    const a=new Vector3(), up=new Vector3(), c=new Vector3();
    let slopes=0;
    for(let i=0;i<grass.count;i+=13){
      grass.getMatrixAt(i,matrix);
      root.setFromMatrixPosition(matrix);
      matrix.extractBasis(a,up,c);
      normal.crossVectors(c,a).normalize();
      if(normal.y>.995) continue;
      root.y+=.129;
      const hit=world.raycast(root,new Vector3(0,-1,0),.15);
      expect(hit?.distance).toBeCloseTo(.1,3);
      expect(hit?.normal.dot(normal)).toBeCloseTo(1,4);
      expect(up.x).toBeCloseTo(0,6);
      expect(up.z).toBeCloseTo(0,6);
      slopes++;
    }
    expect(slopes).toBeGreaterThan(40);
  });

  it('skips both instance batches at the station and restores them on return to the bay',()=>{
    const camera=new PerspectiveCamera();
    for(const suffix of ['风草','风花']){
      const batch=steps.getObjectByName('逐云台地 · '+suffix) as InstancedMesh;
      const count=batch.count;
      const range={...batch.geometry.drawRange};
      for(const index of [3,7]){
        camera.position.fromArray(vistas[index].near.position);
        batch.onBeforeRender(...[null,null,camera] as unknown as Parameters<typeof batch.onBeforeRender>);
        expect(batch.count).toBe(index===3 ? 0 : count);
        expect(batch.geometry.drawRange).toEqual(range);
      }
    }
  });
});
