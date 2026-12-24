import { it, expect } from 'vitest';
import { Scene, PerspectiveCamera, Vector3 } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { outsideReach, nearEntrance } from '../src/recovery/world/HomePassage';
import { studioDoor } from '../src/recovery/sim/studio';
import { createHomeTrial } from '../src/recovery/world/StormContract';
import { opened, apertures } from '../src/recovery/sim/homeWater';
it('keeps all rotated thresholds live and completes door transitions after the player leaves', async () => {
  const h = createHomeTrial('home').homestead!,
    s = h.studios![0];
  for (let i = 0; i < 4; i++) {
    s.at.turn = i;
    const p = studioDoor(s, 2.4);
    expect(outsideReach(s, p)).toBe(false);
    expect(nearEntrance(s, p)).toBe(true);
  }
  const physics = new PhysicsWorld(new Scene(), {
    onReactionLog() {},
    onFloatingNumber() {},
    onSound() {},
    onSpRefill() {},
  });
  await physics.init();
  try {
    const scene = new HomesteadScene(physics);
    scene.sync(h);
    const player = {
      position: new Vector3().copy(studioDoor(s)),
      camera: new PerspectiveCamera(),
      yaw: 0,
      pitch: 0,
    };
    const frame = () => scene.homeFrame(player, 0.1);
    const door = apertures(s.design)[0];
    frame();
    frame();
    expect(opened(s, door)).toBe(true);
    player.position.set(130, 0, 130);
    expect(outsideReach(s, player.position)).toBe(true);
    for (let i = 0; i < 12; i++) frame();
    expect(opened(s, door)).toBe(false);
    s.rain!.modes.d0 = 'open';
    frame();
    frame();
    delete s.rain!.modes.d0;
    expect(opened(s, door)).toBe(true);
    frame();
    frame();
    expect(opened(s, door)).toBe(false);
  } finally {
    physics.world.free();
  }
});
