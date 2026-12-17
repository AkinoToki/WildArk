import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImpactEvent } from '../src/core/ImpactEvent';
import { PHASE_CONFIGS } from '../src/arts/EnergyCircuit';
import { PhysicsWorld, type SandboxBody } from '../src/physics/PhysicsWorld';
import { FieldEffects } from '../src/visuals/FieldEffects';
import { AstraDuel } from '../src/combat/AstraDuel';

const V = THREE.Vector3, down = new V(0,-1,0);
let physics: PhysicsWorld, field: FieldEffects;
const shoots = (kind = 'Shoots') => physics.scene.getObjectByName('Bio · ' + kind) as THREE.InstancedMesh;
const bindings = () => shoots('Bindings');
const update = (dt:number) => field.art.update(dt,dt);
const hit = (point:THREE.Vector3, dir = down):ImpactEvent =>
  ({kind:'cast', phase:'bio', position:point, direction:dir, strength:1, radius:3.3});
function cast(target: SandboxBody, phase: 'bio'|'thermal'='bio') {
  physics.applyStimulusToBody(target,{ ...PHASE_CONFIGS[phase].t1, phase, tier:'t1' },new V(0,0,-1));
}
function pose(mesh:THREE.InstancedMesh, i = 0) {
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(i,matrix);
  return matrix;
}
function growth(mesh:THREE.InstancedMesh) { return mesh.geometry.getAttribute('bud').getX(0); }

beforeEach(async () => {
  physics = new PhysicsWorld(new THREE.Scene(), {
    onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(),
  });
  await physics.init();
  field = new FieldEffects(physics);
});
afterEach(() => physics.world.free());

describe('living bio shoots', () => {
  it('orients a cast to the impacted wall and unfurls and withdraws in simulation time', () => {
    physics.addStaticBox(new V(),new V(2,2,.25),new THREE.Group(),'wall',['ClimbableWall']);
    physics.world.updateSceneQueries();
    const point = new V(0,.34,.25);
    field.art.emit(hit(point,new V(0,0,-1)));
    point.setScalar(123);
    update(.05);
    const mesh = shoots(), matrix = pose(mesh);
    expect(mesh.count).toBe(1);
    expect(new V().setFromMatrixPosition(matrix).z).toBeCloseTo(.25);
    expect(new V(0,1,0).transformDirection(matrix).z).toBeCloseTo(1);
    const start = growth(mesh);
    field.art.update(0,.68);
    expect(growth(mesh)).toBe(start);
    update(.4);
    expect(growth(mesh)).toBeGreaterThan(1);
    update(.52);
    expect(growth(mesh)).toBeLessThan(1);
    update(.2);
    expect(mesh.visible).toBe(false);
    expect(physics.ladders).toHaveLength(0);
  });

  it('roots a contact on the moving face of a crate and loses it on destruction', () => {
    const box = physics.addDynamicBox(new V(),new V(.5,.5,.5),new THREE.Group(),
      'box',['MovableBody'],3,1);
    physics.world.updateSceneQueries();
    field.art.emit(hit(new V(0,.5,0)));
    box.mesh.position.set(1,2,3);
    box.mesh.rotation.z = Math.PI/2;
    update(.1);
    const root = new V().setFromMatrixPosition(pose(shoots()));
    expect(root.distanceTo(new V(.5,2,3))).toBeLessThan(.0001);
    physics.destroyBody(box);
    update(.01);
    expect(shoots().visible).toBe(false);
  });

  it('batches contacts, drops a runner in light mode and reuses geometry across restarts', () => {
    field.art.emit({...hit(new V()),phase:'thermal'});
    update(.1);
    expect(shoots()).toBeUndefined();
    for (let i=0; i<24; i++) field.art.emit(hit(new V(i,0,0)));
    update(.3);
    const mesh = shoots(), geo = mesh.geometry;
    expect(mesh.count).toBe(4);
    const full = geo.drawRange.count;
    expect(full).toBe(geo.index!.count);
    for (const key of ['position','growth','color','normal']) {
      expect(geo.getAttribute(key).array.every(Number.isFinite)).toBe(true);
    }
    field.setQuality(false);
    update(0);
    expect(geo.drawRange.count).toBeLessThan(full);
    field.reset();
    expect(mesh.visible).toBe(false);
    field.art.emit(hit(new V()));
    update(.4);
    expect(shoots().geometry).toBe(geo);
    expect(mesh.count).toBe(1);
  });

  it('follows controlled units, and clears immediately on death or Astra control resistance', () => {
    const slug = physics.addDynamicBox(new V(3,.47,0),new V(.52,.47,.58),new THREE.Group(),
      'slug',['CombatUnit','MovableBody'],1.8,1);
    const boss = physics.addKinematicUnit(new V(0,1.4,0),new V(.53,.88,.44),new THREE.Group(),'Astra',900);
    const duel = new AstraDuel();
    cast(slug);
    cast(boss);
    duel.sync(boss.state,.1);
    update(.25);
    const mesh = bindings();
    expect(mesh.count).toBe(2);
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox!;
    expect(bounds.max.y).toBeGreaterThan(.25);
    expect(bounds.max.y).toBeLessThan(.55); // stay below the face even at full growth
    expect(bounds.min.y).toBeLessThan(-1);
    const half = new V().setFromMatrixScale(pose(mesh));
    expect(half.y).toBeCloseTo(.47);
    expect(half.x).toBeCloseTo(.58);
    slug.mesh.position.x += 1;
    update(.1);
    expect(new V().setFromMatrixPosition(pose(mesh)).x).toBeCloseTo(4);
    physics.destroyBody(slug);
    update(.01);
    expect(mesh.count).toBe(1);
    duel.sync(boss.state,2.1);
    expect(boss.state.resistsControl).toBe(true);
    cast(boss);
    update(.1);
    expect(mesh.visible).toBe(false);
    expect(mesh.count).toBe(0);
  });

  it('wraps the axle of a physically jammed mill and disappears when burned free', () => {
    const rotor = physics.addStaticBox(new V(2,3,4),new V(3.2,3.2,.5),new THREE.Group(),
      'mill',['Mechanical','Freezable']);
    rotor.isWindmill = true;
    cast(rotor);
    update(.31);
    const mesh = bindings();
    expect(mesh.visible).toBe(true);
    expect(new V(0,1,0).transformDirection(pose(mesh)).z).toBeCloseTo(1);
    expect(new V().setFromMatrixPosition(pose(mesh)).z).toBeGreaterThan(4);
    cast(rotor,'thermal');
    update(.01);
    expect(rotor.state.isJammed).toBe(false);
    expect(mesh.visible).toBe(false);
  });
});
