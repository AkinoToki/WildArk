import { readFileSync } from 'node:fs';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { it, expect, vi } from 'vitest';
import { buildOverpass } from '../src/east/Overpass';
import { fasciaMount, installViaduct } from '../src/east/Viaduct';

function street() {
  const root=new Group();
  const solids=[];
  buildOverpass(root,{addStaticBox:(...args)=>solids.push(args)},{});
  const road=solids.find(args=>args[3]==='倒悬高架');
  const [at,half]=road, bank=road[5];
  return {root,solids,at,half,bank,mount:root.getObjectByName(fasciaMount)};
}

it('banks the Blender fragment with the deck and leaves both walkable surfaces clear',async()=>{
  const {root,at,half,bank,mount}=street();
  const data=readFileSync('src/assets/environment/viaduct/Viaduct.glb');
  const loader=new GLTFLoader();
  const loadAsync=vi.fn(()=>loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),''));
  await installViaduct(root,{loadAsync});
  root.updateMatrixWorld();
  expect(loadAsync).toHaveBeenCalledOnce();
  expect(mount.quaternion.angleTo(bank)).toBeLessThan(1e-6);
  const top=at.clone().add(new Vector3(0,half.y,0).applyQuaternion(bank));
  const local=new Vector3(),world=new Vector3(),up=new Vector3(0,1,0).applyQuaternion(bank);
  const panels=mount.getObjectsByProperty('isMesh',true);
  expect(panels).toHaveLength(2);
  let low=Infinity,clearance=Infinity,triangles=0;
  for(const mesh of panels) {
    const {position,color,normal}=mesh.geometry.attributes;
    expect(mesh.material.vertexColors && mesh.castShadow && mesh.receiveShadow).toBe(true);
    expect(position.count).toBe(color.count);
    expect(normal.count).toBe(position.count);
    triangles+=mesh.geometry.index.count/3;
    for(let i=0;i<position.count;i++) {
      local.fromBufferAttribute(position,i);
      world.copy(local).applyMatrix4(mesh.matrixWorld);
      low=Math.min(low,world.y);
      if(Math.abs(local.x)<3.7)clearance=Math.min(clearance,-world.sub(top).dot(up));
    }
  }
  expect(low).toBeGreaterThan(3);
  expect(clearance).toBeGreaterThan(.4);
  expect(triangles).toBeGreaterThan(1000);
  expect(triangles).toBeLessThan(8000);
  const lod=mount.parent.parent;
  const camera=new PerspectiveCamera();
  camera.position.set(97.5,1.95,22.7);
  camera.updateMatrixWorld();
  lod.update(camera);
  expect(mount.parent.visible).toBe(true);
  camera.position.set(0,0,0);
  camera.updateMatrixWorld();
  lod.update(camera);
  expect(mount.parent.visible).toBe(false);
});

it('preserves the structural batch and the climbable plane if the fascia is unavailable',async()=>{
  const {root,mount,solids}=street();
  const road=root.getObjectByName('断环高架 · 主体');
  expect(road.geometry.attributes.position.count).toBeGreaterThan(0);
  const count=solids.length;
  const log=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try {
    await installViaduct(root,{loadAsync:async()=>{throw new Error('offline')}});
    expect(log).toHaveBeenCalledOnce();
    expect(mount.children).toHaveLength(0);
    expect(root.getObjectByName('断环高架 · 主体')).toBe(road);
    expect(solids).toHaveLength(count);
  } finally { log.mockRestore(); }
});
