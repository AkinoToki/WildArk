import { Vector3 } from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { buildRangeMarker } from '../visuals/RangeMarkers';
import { buildVolatileCluster } from '../visuals/SurveyItems';

export function spawnVolatileCrystal(physics: PhysicsWorld, pos: Vector3, radius = .85) {
  const mesh = buildVolatileCluster();
  mesh.scale.setScalar(radius/.85);
  return physics.addDynamicSphere(pos, radius, mesh, '活性爆裂源石簇',
    ['MovableBody', 'Flammable', 'VolatileOriginium'], 2, 1);
}

export function spawnDummy(physics: PhysicsWorld, feet: Vector3, armored: boolean) {
  // The title does not advance Rapier. Stand directly on the support plane.
  const h = armored ? 2.1 : 1.35;
  const w = armored ? 1.25 : .95;
  return physics.addDynamicBox(
    feet.clone().setY(feet.y + h/2), new Vector3(w/2, h/2, w/2), buildRangeMarker(armored),
    armored ? '重装盾卫靶机' : '活性源石虫靶机',
    armored ? ['CombatUnit','MovableBody','Armored'] : ['CombatUnit','MovableBody'],
    armored ? 6.5 : 1.8, armored ? 4 : 1
  );
}
