import type { InputSnapshot } from '../core/InputManager';
import type { PlayerController } from '../player/PlayerController';
import { astraLanding, type AstraEncounter } from './AstraEncounter';
import type { AstraSupplies } from './AstraSupplies';

export function atAstraAnchor(player: PlayerController) {
  return player.hp > 0 && player.locomotion !== 'defeated' &&
    player.position.distanceToSquared(astraLanding) < 3.4 ** 2;
}

export function canRetryAstra(encounter: AstraEncounter, player: PlayerController, direct: boolean) {
  if (!encounter.unit || encounter.pending) return false;
  if (!direct && !encounter.inRange(player.position)) return false;
  if (player.hp <= 0) return true;
  return player.locomotion !== 'defeated' && encounter.unit.state.destroyed;
}

export function startAtAstra(encounter: AstraEncounter, player: PlayerController) {
  player.position.copy(astraLanding);
  player.yaw = player.group.rotation.y = 0;
  player.pitch = .20;
  player.camera.position.copy(astraLanding);
  player.camera.position.x += .35;
  player.camera.position.y += 4.1;
  player.camera.position.z += 7.64;
  player.camera.lookAt(astraLanding.x, 1.5, astraLanding.z - 2.7);
  void encounter.summon();
}

// Never rebuild the map on a rematch. The original mode still governs flight,
// and resetPosition refills SP without discarding either SKY upgrade.
export function retryAstra(encounter: AstraEncounter, supplies: AstraSupplies, player: PlayerController,
  direct: boolean, input: Pick<InputSnapshot, 'retryPressed' | 'interactPressed' | 'tabHeld' | 'resetPressed'>) {
  if (input.resetPressed || input.tabHeld || !(input.retryPressed || input.interactPressed)) return false;
  if (!canRetryAstra(encounter, player, direct)) return false;
  if (!input.retryPressed && !atAstraAnchor(player)) return false;
  encounter.clearForRetry();
  supplies.clearForRetry();
  player.physics.pendingTetherTarget = null;
  player.resetPosition();
  startAtAstra(encounter, player);
  return true;
}
