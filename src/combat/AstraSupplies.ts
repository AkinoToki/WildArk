import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { buildRangeStone } from '../visuals/RangeStone';
import { buildVolatileCluster } from '../visuals/SurveyItems';

const stoneRadius = .95;
const crystalHalf = new Vector3(.75, .85, .75);
const crystalShape = new RAPIER.Cuboid(crystalHalf.x, crystalHalf.y, crystalHalf.z);
const stoneShape = new RAPIER.Ball(stoneRadius);
const upright = new Quaternion();

interface Slot {
  home: Vector3;
  crystal: boolean;
  delay: number;
  mesh?: ReturnType<typeof buildVolatileCluster>;
  body?: SandboxBody;
}

function slot(x: number, z: number, crystal: boolean): Slot {
  // A small gap keeps the clearance check off the ground collider.
  return { home: new Vector3(x, (crystal ? crystalHalf.y : stoneRadius) + .02, z), crystal, delay: 0 };
}

/** Deploy only for an active encounter. Leave the firing lane and the lake approach open. */
export class AstraSupplies {
  private readonly slots = [
    // Flat bases resist a central well until a player dislodges the geodes.
    // Keep a full swing behind the north pair before reaching the lake exit.
    slot(-27.5, 17.8, true), slot(-12.35, 17.6, true), slot(-26.9, 31.2, true),
    // Even a tiny force can start a sphere rolling. Park outside the 14 m pull.
    slot(-33.7, 18.7, false), slot(-5.8, 21.4, false),
    slot(-31.8, 32.8, false), slot(-8.2, 32.8, false),
  ];

  constructor(private readonly physics: PhysicsWorld) {}

  /** The arena has already removed the previous set of rigid bodies. */
  reset() {
    for (const item of this.slots) {
      item.body = undefined;
      item.delay = 0;
    }
  }

  clearForRetry() {
    for (const item of this.slots) {
      if (item.body) this.physics.retireBody(item.body);
    }
    this.reset();
    this.physics.world.updateSceneQueries();
  }

  update(dt: number, player?: Vector3) {
    for (const item of this.slots) {
      const { home, crystal, body } = item;
      if (body) {
        if (!body.state.destroyed || !crystal) continue;
        // PhysicsWorld retains destroyed entities for scripts. Don't accumulate
        // obsolete bodies across repeated harvests of the same geode.
        this.physics.retireBody(body);
        item.body = undefined;
        item.delay = 18;
      }
      item.delay = Math.max(0, item.delay - dt);
      if (item.delay > 1e-8) continue;
      if (player && Math.hypot(home.x - player.x, home.z - player.z) < 1.65 && player.y < 2.1) continue;
      if (this.physics.world.intersectionWithShape(home, upright, crystal ? crystalShape : stoneShape)) continue;

      const mesh = item.mesh ??= crystal ? buildVolatileCluster() : buildRangeStone(stoneRadius);
      mesh.quaternion.identity();
      mesh.material.color.setHex(0xffffff);
      item.body = crystal
        ? this.physics.addDynamicBox(home, crystalHalf, mesh, '活性爆裂源石簇',
          ['MovableBody', 'Flammable', 'VolatileOriginium'], 2, 1, .95)
        : this.physics.addDynamicSphere(home, stoneRadius, mesh, '定影巨石', ['MovableBody'], 5.5, 3);
    }
  }
}
