import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { VineSpray } from '../src/visuals/VineSpray';
import { VineCord } from '../src/visuals/VineCord';
import { WellStrand } from '../src/visuals/WellStrand';

const V = THREE.Vector3;
let world: PhysicsWorld | undefined;

async function field() {
  const sim = world = new PhysicsWorld(new THREE.Scene(),{
    onReactionLog:vi.fn(), onFloatingNumber:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(),
  });
  await sim.init();
  return sim;
}

afterEach(() => {
  world?.world.free();
  world = undefined;
});

function finite(geo: THREE.BufferGeometry) {
  for (const attr of Object.values(geo.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
  expect(geo.index!.array.every(i => i < geo.attributes.position.count)).toBe(true);
}

describe('Living bio constructs', () => {
  it('keeps lateral leaves, petioles and the primary shoot in one indexed growth surface', () => {
    const vine = new VineSpray();
    const tip = new V(0,2,0);
    vine.stem([new V(),new V(0,1,0),tip],.2,.06);
    const count = vine.indexCount;
    vine.leaf(tip,new V(0,1,0),.4,.8,0x66af61,.84,1);
    const geo = vine.geometry();
    finite(geo);
    expect(vine.indexCount).toBeGreaterThan(count);
    expect(geo.index!.count).toBe(vine.indexCount);
    const attr = geo.attributes.growth;
    for (const i of geo.index!.array.slice(count)) expect(attr.getX(i)).toBeGreaterThan(.839);
    expect(Math.max(...attr.array)).toBe(1);
  });

  it('uses branch arc length through bends and independent blade coordinates for leaf veins', () => {
    const spray = new VineSpray();
    const tip = new V(.4,.3,0);
    spray.stem([new V(),new V(0,.3,0),tip],.08,.04);
    spray.leaf(tip,new V(1,.3,.1),.32);
    const geo = spray.geometry();
    const fibre = geo.getAttribute('fibre');
    expect(fibre.count).toBe(geo.getAttribute('position').count);
    for (let i = 0; i < 18; i++) {
      expect(Math.hypot(fibre.getX(i),fibre.getY(i))).toBeCloseTo(1);
      expect(fibre.getZ(i)).toBeCloseTo([0,.3,.7][Math.floor(i/6)]);
    }
    expect(fibre.getZ(fibre.count-1)).toBeLessThan(0);
    expect(fibre.getY(fibre.count-1)).toBe(1);
  });

  it('grows the ladder from its foot without stretching leaves or altering the physical height', async () => {
    const sim = await field();
    sim.spawnVineLadder(new V(3,1,5),new V(1,0,0),10);
    const ladder = sim.ladders[0], view = ladder.mesh;
    expect(view.children).toHaveLength(1);
    const { geometry } = view.children[0] as THREE.Mesh;
    finite(geometry);
    expect(geometry.index!.count/3).toBeLessThan(16000);
    const index = geometry.index!.array, pos = geometry.attributes.position;
    expect(index.slice(0,geometry.drawRange.count).every(i => pos.getY(i)<2.2)).toBe(true);
    const first = geometry.drawRange.count;
    for (let i=0;i<10;i++) sim.step(.05);
    expect(geometry.drawRange.count).toBe(index.length);
    expect(first).toBeLessThan(index.length*.3);
    expect(view.scale.y).toBe(1);
    expect(ladder.height).toBe(10);
    expect(view.position).toEqual(ladder.basePos);
    expect(view.rotation.y).toBeCloseTo(Math.PI/2);
    expect(sim.world.colliders.len()).toBe(0);
    const dispose = vi.spyOn(geometry,'dispose');
    for (let i=0; i<3; i++) sim.spawnVineLadder(new V(i,1,0),new V(0,0,1));
    expect(sim.ladders).toHaveLength(3);
    expect(view.parent).toBeNull();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('drapes slack, lifts under tension and reuses the vertex buffers across vertical and coincident anchors', () => {
    const vine = new VineCord(), a = new V(0,2,0), b = new V(6,2,0);
    const geometry = vine.geometry;
    const positions = geometry.attributes.position.array;
    vine.follow(a,b,2,.1);
    const sag = vine.sample(.5,new V()).y;
    expect(sag).toBeLessThan(1.5);
    vine.follow(a,b,0,.2);
    expect(vine.sample(.5,new V()).y).toBeGreaterThan(sag);
    expect(vine.sample(0,new V())).toEqual(a);
    expect(vine.sample(1,new V()).distanceTo(b)).toBeLessThan(.001);
    for (const p of [new V(0,2,9),new V(0,12,0),new V(0,-1,0),new V(0,2,0)]) {
      vine.follow(a,p,0,1);
      finite(geometry);
      expect(vine.visible).toBe(!p.equals(a));
    }
    expect(geometry.attributes.position.array).toBe(positions);
    expect(geometry.index!.count/3).toBeLessThan(3000);
  });

  it('keeps the self-brace on the actual ground anchor and waist even when taut', () => {
    const scene = new THREE.Scene(), strand = new WellStrand('vine');
    const feet = new V(5,0,0);
    strand.tether(scene,new V(),feet,1,false);
    const vine = scene.getObjectByName('Astra · Ground tether') as VineCord;
    const relaxed = vine.sample(.5,new V()).y;
    strand.tether(scene,new V(),feet,1.1,true);
    expect(vine.sample(.5,new V()).y).toBeGreaterThan(relaxed);
    expect(vine.sample(1,new V()).y).toBeCloseTo(.85);
    expect(vine.sample(0,new V()).y).toBeCloseTo(.1);
    expect(scene.children).toEqual([vine]);
    strand.hide();
    expect(scene.children).toHaveLength(0);
  });

  it('tracks both endpoints after the spring impulse and releases expired and reset geometry', async () => {
    const sim = await field();
    const body = (x:number) => sim.addDynamicSphere(new V(x,2,0),.4,new THREE.Group(),
      'stone',['MovableBody'],2,1);
    const a = body(-3), b = body(3);
    const join = () => {
      sim.tryLinkBioTether(a);
      sim.tryLinkBioTether(b);
      return sim.tethers[0];
    };
    const link = join();
    const rope = link.mesh;
    const expired = vi.spyOn(rope.geometry,'dispose');
    sim.step(.05);
    expect(a.body.linvel().x).toBeGreaterThan(0);
    expect(b.body.linvel().x).toBeLessThan(0);
    expect(rope.sample(0,new V()).distanceTo(a.mesh.position)).toBeLessThan(.001);
    expect(rope.sample(1,new V()).distanceTo(b.mesh.position)).toBeLessThan(.001);
    link.remainingSec = .01;
    sim.step(.05);
    expect(rope.parent).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
    const next = join().mesh;
    const reset = vi.spyOn(next.material,'dispose');
    sim.clearDynamicWorld();
    expect(next.parent).toBeNull();
    expect(reset).toHaveBeenCalledOnce();
  });
});
