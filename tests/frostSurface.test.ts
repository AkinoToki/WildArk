import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { FLOE_DEPTH, FLOE_HALF } from '../src/physics/IcePlacement';
import { InteractiveWater } from '../src/visuals/InteractiveWater';

const V = THREE.Vector3;
const sky = new THREE.Color(0xffffff);
const sun = new V(0,1,0);
let world: PhysicsWorld, lake: InteractiveWater;
let contacts: THREE.IUniform<number>, toBox: THREE.Matrix4[], frost: THREE.Vector4[];

beforeEach(async () => {
  world = new PhysicsWorld(new THREE.Scene(), {
    onReactionLog: vi.fn(), onFloatingNumber: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  lake = new InteractiveWater(world.waterBounds);
  const surface = lake.group.children.find(m => m instanceof THREE.Mesh &&
    m.material.uniforms?.uFrost) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const u = surface.material.uniforms;
  contacts = u.uContactCount;
  frost = u.uFrost.value;
  toBox = u.uToBox.value;
});

afterEach(() => world.world.free());

function step(dt: number) {
  lake.update(dt,sky,sky,sky,sun);
  lake.syncContacts(world.bodies);
}

describe('Waterline frost', () => {
  it('grows a narrow collar per ice contact with real dimensions and never freezes cargo', () => {
    const slab = world.spawnIceFloe(new V(-21,FLOE_DEPTH/2,8));
    const cube = world.spawnIceCube(new V(-26,0,8));
    world.addDynamicBox(new V(-32,.75,8),new V(.75,.75,.75),new THREE.Group(),'cargo',['Buoyant'],3,1);
    step(0);
    const start = frost[0].w;
    expect(contacts.value).toBe(3);
    expect(frost[0].x).toBeCloseTo(FLOE_HALF);
    expect(frost[0].y).toBeCloseTo(FLOE_DEPTH/2);
    expect(frost[1].x).toBeCloseTo(.825);
    expect(start).toBeGreaterThan(0);
    step(.21);
    const mid = frost[0].w;
    expect(mid).toBeGreaterThan(start);
    step(.4);
    expect(frost[0].w).toBeGreaterThan(mid);
    expect(frost[0].w).toBeLessThan(.5);
    expect(frost[1].w).toBe(frost[0].w);
    expect(frost[2].w).toBe(0);
    // Render-pose changes must feed the new contact, never alter the rigid body.
    slab.mesh.position.x -= 2;
    slab.mesh.rotation.y = Math.PI/2;
    step(.02);
    expect(slab.mesh.position.clone().applyMatrix4(toBox[0]).length()).toBeCloseTo(0);
    expect(slab.body.translation().x).toBe(-21);
    world.destroyBody(slab);
    step(.02);
    expect(contacts.value).toBe(2);
    expect(cube.mesh.position.clone().applyMatrix4(toBox[0]).length()).toBeCloseTo(0);
    expect(frost[1].w).toBe(0);
  });

  it('clears the mask on exit and starts fresh after a splashdown or reset', () => {
    const ice = world.spawnIceFloe(new V(-19,FLOE_DEPTH/2,8));
    step(0);
    const start = frost[0].w;
    for (const [x,y] of [[-19,2],[-19,-2],[-4,FLOE_DEPTH/2]]) {
      step(.6);
      ice.mesh.position.set(x,y,8);
      step(.01);
      expect(contacts.value).toBe(0);
      ice.mesh.position.set(-19,FLOE_DEPTH/2,8);
      step(.02);
      expect(frost[0].w).toBe(start);
    }
    step(.5);
    lake.reset();
    expect(contacts.value).toBe(0);
    expect(frost.every(edge => edge.w === 0)).toBe(true);
    step(.1);
    expect(frost[0].w).toBe(start);
  });
});
