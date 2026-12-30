import { expect, it, vi } from 'vitest';
import { Group, InstancedMesh, Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { WorldFrame } from '../src/world/WorldFrame';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { FreightFlight } from '../src/recovery/world/FreightFlight';
import { dispatchFreight } from '../src/recovery/sim/freight';
import { portFeet } from '../src/recovery/world/RegionalSites';
import { toWorld } from '../src/world/WorldRegistry';
import { FieldDesk } from '../src/recovery/view/FieldDesk';
import { newHomestead, place } from '../src/recovery/sim/homestead';

it('loads actual camp collision before charging, and rolls back a blocked cross-region journey', async () => {
  const noop = () => {};
  const physics = new PhysicsWorld(new Scene(), {
    onReactionLog:noop, onFloatingNumber:noop, onSound:noop, onSpRefill:noop,
  });
  await physics.init();
  try {
    const frame = new WorldFrame(physics,noop);
    const blocker = frame.capture('whitecove', () => physics.addStaticBox(
      new Vector3(64,1,28),new Vector3(.4,1,.4),new Group(),'crate',
    ));
    const scene = new HomesteadScene(physics);
    const h = newHomestead();
    for (const x of [14,64]) {
      const at = {x,y:0,z:28,turn:0};
      expect(place(h,'shelter',at,{...at,z:32})).toBe('');
    }
    h.cargo.grain = 4;
    const position = new Vector3(14,0,28);
    frame.enter('highlands', position);
    scene.sync(h);
    const initial = physics.world.colliders.len();
    const player = {
      physics, position, locomotion:'grounded', velocity:new Vector3(),
      group:new Group(), camera:new PerspectiveCamera(),
    };
    const saveNow = vi.fn();
    const desk = Object.assign(Object.create(FieldDesk.prototype), {
      player, scene, flash:vi.fn(), close:noop,
      controller:{state:{homestead:h,header:{revision:0}},saveNow},
    });
    expect(scene.pick(h,64,28)).toBeUndefined();
    desk.travel(2);
    expect(frame.region).toBe('highlands');
    expect(position.x).toBe(14);
    expect(h.cargo.grain).toBe(4);
    expect(h.ledger.journeys).toBe(0);
    expect(saveNow).not.toHaveBeenCalled();
    expect(physics.world.colliders.len()).toBe(initial);

    physics.retireBody(blocker);
    desk.travel(2);
    expect(frame.region).toBe('whitecove');
    expect(scene.pick(h,14,28)).toBeUndefined();
    expect(scene.pick(h,64,28)?.id).toBe(2);
    expect(position.x).toBe(64);
    expect(h.cargo.grain).toBe(2);
    desk.travel(1);
    expect(frame.region).toBe('highlands');
    expect(position.x).toBe(14);
    expect(h.cargo.grain).toBe(0);
    expect(h.ledger.journeys).toBe(2);
    expect(saveNow).toHaveBeenCalledTimes(2);
    expect(physics.world.colliders.len()).toBe(initial-1);
  } finally {
    physics.world.free();
  }
});

it('rebases cargo and port proximity together without rewriting orders or advancing their clocks', async () => {
  const noop = () => {};
  const physics = new PhysicsWorld(new Scene(), {
    onReactionLog:noop, onFloatingNumber:noop, onSound:noop, onSpRefill:noop,
  });
  await physics.init();
  try {
    const frame = new WorldFrame(physics,noop);
    const flight = new FreightFlight(physics), h = newHomestead();
    const depot = { id:'depot', at: { x:53.48,y:0,z:1.32 } };
    expect(dispatchFreight(h,depot.at,'depot','timber').ok).toBe(true);
    expect(dispatchFreight(h,depot.at,'depot','brick').ok).toBe(true);
    const before = JSON.stringify(h);
    const global = toWorld('outpost07',depot.at);
    for (const owner of ['outpost07','quarry04','whitecove'] as const) {
      frame.enter(owner,depot.at);
      flight.update(h,0,depot.at);
      const aircraft = physics.scene.getObjectByName('freight_body') as InstancedMesh;
      aircraft.updateWorldMatrix(true,false);
      expect(aircraft.count).toBe(2);
      for (let i=0; i<aircraft.count; ++i) {
        const pose = new Matrix4();
        aircraft.getMatrixAt(i,pose);
        const point = new Vector3().setFromMatrixPosition(pose).applyMatrix4(aircraft.matrixWorld);
        const real = toWorld(owner,point);
        expect(real.x).toBeCloseTo(global.x,3);
        expect(real.z).toBeCloseTo(global.z,3);
      }
      const feet = portFeet(h,depot.at,owner)(depot);
      expect(Math.hypot(feet.x-depot.at.x,feet.z-depot.at.z)<5).toBe(owner==='outpost07');
    }
    expect(JSON.stringify(h)).toBe(before);
  } finally {
    physics.world.free();
  }
});
