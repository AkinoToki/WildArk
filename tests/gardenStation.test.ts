import { Group, LOD, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { gardenStation } from '../src/east/GardenStation';
import { windowDesk } from '../src/east/HousePlan';
import { vistas } from '../src/visuals/VistaCamera';

describe('The seed library',()=>{
  it('loads once behind a painted proxy, keeps collisions and the ending petal through an async swap',async()=>{
    const shell=new Group(),solid=vi.fn();
    const scene=new Group().add(new Mesh(undefined,new MeshStandardMaterial()));
    const loadAsync=vi.fn(async()=>({scene} as GLTF));
    const station=gardenStation({shell,solid},{loadAsync});
    const lod=shell.children[0] as LOD;
    const camera=new PerspectiveCamera();
    const shot=vistas[3].far;
    camera.position.fromArray(shot.position);
    camera.lookAt(new Vector3().fromArray(shot.target));
    camera.fov=shot.fov;
    camera.aspect=16/9;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const book=new Vector3(windowDesk.x,windowDesk.y+1.035,windowDesk.z).project(camera);
    expect(Math.abs(book.x)).toBeLessThan(.23);
    expect(Math.abs(book.y)).toBeLessThan(.2);
    expect(Math.abs(book.z)).toBeLessThan(1);
    shell.updateMatrixWorld();
    lod.update(camera);
    expect(lod.getCurrentLevel()).toBe(0);
    const dot=lod.getObjectByName('Tree House · next spring')!;
    expect(dot.visible).toBe(false);
    station.finish(true);
    await station.ready;
    expect(dot.visible && lod.getObjectById(scene.id)===scene).toBe(true);
    expect(solid.mock.calls.map(c=>c[6])).toEqual(['树庭 · 育种台','树庭 · 窗边的椅子']);
    expect(dot.getWorldPosition(new Vector3()).distanceTo(
      new Vector3(windowDesk.x-.14,.71,windowDesk.z-1.127))).toBeLessThan(.17);
    camera.position.set(168,16,-17);
    camera.updateMatrixWorld();
    lod.update(camera);
    expect(lod.getCurrentLevel()).toBe(2);
    station.finish(false);
    expect(dot.visible).toBe(false);
    expect(loadAsync).toHaveBeenCalledTimes(1);
  });

  it('keeps the near chair if a model fails to load',async()=>{
    const shell=new Group();
    const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
    try{
      const station=gardenStation({shell,solid:vi.fn()},{loadAsync:async()=>{throw Error('unavailable');}});
      await station.ready;
      const lod=shell.children[0] as LOD;
      expect(lod.levels[0].object.getObjectsByProperty('isMesh',true).length).toBe(2);
      expect(warn).toHaveBeenCalledOnce();
    }finally{warn.mockRestore();}
  });
});
