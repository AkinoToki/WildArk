import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { GroundDecals } from '../src/visuals/GroundDecals';
import { buildMeadow, meadowHeight } from '../src/visuals/HighlandTerrain';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';
import { vfxMasks } from '../src/visuals/VfxMasks';
import type { ImpactEvent } from '../src/core/ImpactEvent';
import { ChunkStreamer } from '../src/world/ChunkStreamer';
import { WorldFrame } from '../src/world/WorldFrame';
import { toLocal, toWorld } from '../src/world/WorldRegistry';
import { worldHeight } from '../src/world/WorldTerrain';

const V = THREE.Vector3;
let physics: PhysicsWorld;
let decals: GroundDecals;
let mesh: THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;

beforeEach(async () => {
  physics = new PhysicsWorld(new THREE.Scene(), {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  decals = new GroundDecals(physics);
  mesh = physics.scene.getObjectByName('Arts · Ground traces') as typeof mesh;
});

afterEach(() => physics.world.free());

function cast(position: THREE.Vector3, phase: ImpactEvent['phase']='thermal'): ImpactEvent {
  return { kind:'cast', phase, position, strength:1, radius:2, direction:new V(0,-1,0) };
}

function floor() {
  physics.addStaticBox(new V(0,-.5,0),new V(40,.5,40),new THREE.Group(),'floor');
  physics.world.updateSceneQueries();
}

describe('ground traces', () => {
  it('crops at the real lip of a sloped platform and keeps the undistorted footprint', () => {
    const rotation = new THREE.Quaternion().setFromAxisAngle(new V(1,0,0),.32);
    const position = new V(5,4,7);
    physics.addStaticBox(position,new V(2,.4,4),new THREE.Group(),'ramp',[],rotation);
    physics.world.updateSceneQueries();
    const local = new V(1.95,.4,1);
    const mark = local.clone().applyQuaternion(rotation).add(position);
    decals.emit(cast(mark));
    mark.setScalar(200);
    decals.update(.1);
    const { position: xyz, uv } = mesh.geometry.attributes;
    expect(mesh.geometry.drawRange.count).toBe(6);
    for (let i=0; i<6; i++) {
      const v = new V().fromBufferAttribute(xyz,i);
      v.y -= .014;
      v.sub(position).applyQuaternion(rotation.clone().invert());
      expect(v.y).toBeCloseTo(.4,5);
      expect(v.x).toBeLessThanOrEqual(2.00001);
      expect(v.x-local.x).toBeCloseTo(uv.getX(i)*1.12,5);
    }
  });

  it('drapes one stamp across the real meadow triangles, even over a ridge', () => {
    buildMeadow(physics,{meadowGround:new THREE.MeshLambertMaterial()} as ProceduralMaterialSet);
    physics.world.updateSceneQueries();
    const origin = new V(-6,meadowHeight(-6,-2),-2);
    decals.star(origin,3);
    decals.update(.1);
    const { position } = mesh.geometry.attributes;
    expect(mesh.geometry.drawRange.count).toBeGreaterThan(6);
    for (let i=0; i<mesh.geometry.drawRange.count; i+=3) {
      const mid = new V();
      for (let j=0; j<3; j++) mid.add(new V().fromBufferAttribute(position,i+j));
      mid.divideScalar(3);
      expect(mid.y).toBeCloseTo(meadowHeight(mid.x,mid.z)+.014,5);
    }
  });

  it('keeps streamed marks on the same triangles after a rebase and clips at the open shaft', () => {
    const chunks=new ChunkStreamer(physics.scene,physics);
    const frame=new WorldFrame(physics,(p,o)=>chunks.update(p,o));
    try {
      const ridge=new V(-6,meadowHeight(-6,-2),-2);
      const global=toWorld('highlands',ridge);
      frame.enter('highlands',ridge);
      decals.star(ridge,3);
      for (const id of ['highlands','frostlake'] as const) {
        frame.enter(id,toLocal(id,global));
        decals.update(.1);
        const { position, uv }=mesh.geometry.attributes;
        expect(mesh.geometry.drawRange.count).toBeGreaterThan(6);
        for(let i=0;i<mesh.geometry.drawRange.count;i++) {
          const v=toWorld(id,new V().fromBufferAttribute(position,i));
          expect(v.y).toBeCloseTo(worldHeight(v.x,v.z)+.014,5);
          expect(v.x-global.x).toBeCloseTo(uv.getX(i)*3,5);
          expect(v.z-global.z).toBeCloseTo(uv.getY(i)*3,5);
        }
      }
      decals.reset();
      const lip=new V(49.99,0,-10);
      frame.enter('quarry04',lip);
      decals.emit(cast(lip));
      decals.update(.1);
      const {position}=mesh.geometry.attributes;
      expect(mesh.geometry.drawRange.count).toBeGreaterThan(0);
      for(let i=0;i<mesh.geometry.drawRange.count;i++) expect(position.getX(i)).toBeLessThanOrEqual(50);
    } finally { chunks.dispose(); }
  }, 30000);

  it('skips empty space, water, walls, airborne hits, soft landings and unrelated events', () => {
    floor();
    const roll = new THREE.Quaternion().setFromAxisAngle(new V(0,0,1),Math.PI/2);
    physics.addStaticBox(new V(9,1,1),new V(1,.2,2),new THREE.Group(),'wall',[],roll);
    physics.world.updateSceneQueries();
    decals.emit(cast(new V(9,2,1)));
    decals.emit(cast(new V(43,0,1)));
    decals.emit(cast(new V(-20,0,1)));
    decals.emit({...cast(new V()),direction:new V(1,0,0)});
    decals.emit(cast(new V(4,1,0)));
    decals.emit({...cast(new V()),kind:'land',strength:.4});
    decals.emit({...cast(new V()),kind:'reflect'});
    decals.star(new V(7,3,1),2);
    decals.update(.1);
    expect(mesh.geometry.drawRange.count).toBe(0);
    expect(mesh.visible).toBe(false);
    decals.star(new V(7,1.55,1),2);
    decals.update(.1);
    expect(mesh.geometry.drawRange.count).toBe(6);
    expect(mesh.geometry.attributes.stamp.getX(0)).toBe(4);
  });

  it('shares masks in a fixed draw, expires by world time and never re-queries idle marks', () => {
    floor();
    const query = vi.spyOn(physics.world,'castRayAndGetNormal');
    for (const phase of ['thermal','cryo','kinetic','bio'] as const) decals.emit(cast(new V(),phase));
    decals.update(.1);
    expect(mesh.material.uniforms.uFbm).toBe(vfxMasks.uFbm);
    expect(mesh.material.uniforms.uVoronoi).toBe(vfxMasks.uVoronoi);
    expect(mesh.material.depthWrite).toBe(false);
    expect(mesh.material.polygonOffset).toBe(true);
    const { stamp } = mesh.geometry.attributes;
    const stream = (stamp as THREE.InterleavedBufferAttribute).data;
    const version = stream.version;
    expect([0,6,12,18].map(i=>stamp.getX(i))).toEqual([0,1,2,3]);
    decals.update(2);
    expect(stream.version).toBe(version);
    decals.update(2);
    expect(mesh.geometry.drawRange.count).toBe(18);
    decals.update(4);
    expect(mesh.visible).toBe(false);
    expect(query).toHaveBeenCalledTimes(4);
    expect(physics.callbacks.onSound).not.toHaveBeenCalled();
  });

  it('limits the pool under heavy fire and clears it on retry and arena reset', () => {
    floor();
    const storage = mesh.geometry.attributes.position.array;
    for (let i=0; i<28; i++) decals.emit(cast(new V(i,0,0)));
    decals.update(.1);
    expect(mesh.geometry.drawRange.count).toBe(20*6);
    decals.setQuality(false);
    decals.update(.1);
    expect(mesh.geometry.drawRange.count).toBe(8*6);
    expect(mesh.geometry.attributes.position.getX(0)).toBeCloseTo(20-1.12);
    decals.reset();
    expect(mesh.visible).toBe(false);
    decals.star(new V(),2);
    decals.update(.1);
    expect(mesh.visible).toBe(true);
    physics.clearDynamicWorld();
    decals.update(.1);
    expect(mesh.geometry.drawRange.count).toBe(0);
    expect(mesh.geometry.attributes.position.array).toBe(storage);
  });
});
