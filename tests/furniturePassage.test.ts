import RAPIER from '@dimforge/rapier3d-compat';
import { expect, it, vi } from 'vitest';
import { Scene, Group, Vector3, PerspectiveCamera } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import { PlayerController } from '../src/player/PlayerController';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { preset, type Furnishing, type StudioHouse } from '../src/recovery/sim/studio';
import { HomePassage, coversVisitor } from '../src/recovery/world/HomePassage';
import { HomeRest } from '../src/recovery/world/HomeRest';

it('matches Rapier capsules to placement guards on both levels after rotation in a turned house', async () => {
  const physics = new PhysicsWorld(new Scene(), {
    onFloatingNumber: vi.fn(),
    onReactionLog: vi.fn(),
    onSound: vi.fn(),
    onImpact: vi.fn(),
    onSpRefill: vi.fn(),
  });
  await physics.init();
  try {
    const shell = new Group();
    shell.position.set(17, 0, 34);
    shell.rotation.y = Math.PI / 2;
    const home: StudioHouse = {
      id: 1,
      at: { x: 17, y: 0, z: 34, turn: 1 },
      design: { ...preset(), floors: 2 },
      items: [],
    };
    const passage = new HomePassage(physics, home, shell);
    const capsule = new RAPIER.Capsule(0.48, 0.38);
    const point = (x: number, y: number, z: number) =>
      new Vector3(x, y, z).applyQuaternion(shell.quaternion).add(shell.position);
    for (const level of [0, 1]) {
      const base = level ? 3 : 0.11;
      const check = (angle: number, x: number, z: number, blocked: boolean) => {
        const seat: Furnishing = { kind: 'sofa', level, x: 0, z: 0, turn: 0, angle };
        passage.sync([seat]);
        physics.world.updateSceneQueries();
        expect(coversVisitor(home, [seat], point(x, base, z))).toBe(blocked);
        const collider = physics.world.intersectionWithShape(
          point(x, base + 0.88, z),
          { x: 0, y: 0, z: 0, w: 1 },
          capsule,
        );
        expect(!!collider).toBe(blocked);
      };
      check(45, 0.75, 0.75, false);
      check(45, 0.75, -0.75, true);
      // Only the remainder changes; the previous collider must be retired.
      check(5, 0.1, 1, false);
      check(85, 0.1, 1, true);
      check(5, 0.1, 1, false);
    }
    passage.dispose(true);
    const bed: Furnishing = { kind: 'bed', x: 0, z: 0, turn: 0, angle: 37, level: 0 };
    const yaw = (37 * Math.PI) / 180;
    home.items = [bed];
    const player = new PlayerController(
      physics.scene,
      new PerspectiveCamera(),
      physics,
      new EnergyCircuit(),
      new SoundSynth(),
    );
    const start = point(Math.sin(yaw) * 1.7, 0.11, Math.cos(yaw) * 1.7);
    player.position.copy(start);
    const rest = new HomeRest(home, bed, player, 0);
    rest.pose();
    expect(player.group.rotation.y).toBeCloseTo(1.5 * Math.PI + yaw);
    expect(
      player.group.position.distanceTo(point(Math.sin(yaw) * 0.69, 0.83, Math.cos(yaw) * 0.69)),
    ).toBeCloseTo(0);
    expect(player.position).toEqual(start);
    rest.release();
    expect(player.group.position).toEqual(start);
  } finally {
    physics.world.free();
  }
});
