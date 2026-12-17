import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EnemyModel } from '../src/visuals/EnemyModels';

function joint(model: EnemyModel, name: string) {
  return model.root.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
}

describe.each(['slug','guard'] as const)('%s rig', kind => {
  it('stands on the collision plane, strides locally and reuses its geometry on reset', () => {
    const model = new EnemyModel(kind);
    const box = new THREE.Box3().setFromObject(model.root,true);
    const size = box.getSize(new THREE.Vector3());
    expect(box.min.y).toBeCloseTo(0,3);
    expect(size.y).toBeCloseTo(kind === 'guard' ? 2 : 1.02,1);
    expect(size.x).toBeCloseTo(kind === 'guard' ? 1.5 : 1.2,1);
    const left = joint(model,'left'), right = joint(model,'right');
    const rest = left.position.clone(), geometry = left.geometry;
    model.root.position.set(3,4,-2);
    model.root.rotation.y = .85;
    model.update(.12,'chase',0,1.2,false,true);
    expect(left.position.y).toBeGreaterThan(right.position.y);
    expect(left.position.z).toBeCloseTo(-right.position.z);
    model.reset();
    expect(left.geometry).toBe(geometry);
    expect(left.position).toEqual(rest);
    expect(model.root.position).toEqual(new THREE.Vector3(3,4,-2));
    expect(model.root.rotation.y).toBe(.85);
  });

  it('keeps warnings local and clears them on control, stop and respawn', () => {
    const model = new EnemyModel(kind), peer = new EnemyModel(kind);
    const warning = joint(model,'warning'), body = joint(model,'body');
    expect(body.geometry).toBe(joint(peer,'body').geometry);
    expect(body.material.vertexColors).toBe(true);
    for (const reason of ['control','stop','reset']) {
      model.update(.05,'telegraph',.65,0,false,true);
      expect(warning.visible).toBe(true);
      expect(body.material.emissive.r).toBeGreaterThan(0);
      expect(joint(peer,'body').material.emissive.r).toBe(0);
      if (reason === 'reset') model.reset();
      else model.update(.05,reason === 'control' ? 'telegraph' : 'stopped',.8,0,reason === 'control',false);
      expect(warning.visible).toBe(false);
      expect(body.material.emissive.r).toBe(0);
    }
  });
});

it('holds the low slug crouch until launch and tucks both tripods during the lunge', () => {
  const model = new EnemyModel('slug'), body = joint(model,'body');
  model.update(.6,'telegraph',.99,0,false,false);
  expect(body.scale.y).toBeLessThan(.8);
  model.update(.016,'strike',0,18,false,false);
  expect(joint(model,'warning').visible).toBe(false);
  expect(body.scale.z).toBeGreaterThan(1.1);
  expect(body.position.z).toBeGreaterThan(0);
  for (const foot of ['left','right']) expect(joint(model,foot).position.y).toBeGreaterThan(0);
  model.update(.9,'recover',1,0,false,false);
  expect(body.scale).toEqual(new THREE.Vector3(1,1,1));
});

it('winds up overhead, strikes on the first impact frame and exposes the guard during recovery', () => {
  const model = new EnemyModel('guard'), shield = joint(model,'shield');
  const hammer = joint(model,'hammer');
  const head = () => hammer.localToWorld(new THREE.Vector3(0,.72,0));
  model.update(.6,'telegraph',.65,0,false,true);
  expect(head().y).toBeGreaterThan(2.3);
  expect(shield.rotation.y).toBeLessThan(.1);
  model.update(.016,'strike',0,0,false,false);
  expect(head().y).toBeLessThan(.45);
  const face = new THREE.Box3().setFromObject(shield,true).max.z;
  expect(head().z).toBeGreaterThan(face);
  expect(new THREE.Box3().setFromObject(hammer,true).min.y).toBeGreaterThanOrEqual(0);
  model.update(.6,'recover',.6,0,false,false);
  expect(shield.rotation.y).toBeGreaterThan(1);
  model.reset();
  expect(shield.rotation.y).toBeLessThan(.1);
});
