import { Vector3 } from 'three';
import rules from '../../data/chemistry_rules.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import './contextHint.css';

const hints = {
  well: '松开 <kbd>Z</kbd>投放　·　吸入爆裂源石簇可过载',
  climb: '<kbd>W</kbd>迎墙攀爬　·　<kbd>Space</kbd>蹬墙跳',
  passage: '<kbd>C</kbd>蹲行　·　<kbd>V</kbd>翻滚穿过',
  glide: '<kbd>Space</kbd>展开滑翔翼，借热气流升空',
  stasis: '<kbd>LMB</kbd>连续敲击，蓄满动能箭头',
  fissure: '<kbd>2</kbd> 凝霜使岩石脆化　·　也能借力撞碎',
  chilled: '霜纹已亮　·　<kbd>3</kbd> 动能杖击',
};
type Actor = Pick<PlayerController, 'position' | 'yaw' | 'hp' | 'locomotion' | 'activePhase' | 'lockedTarget'>;
const up = new Vector3(0, 1, 0);

function inThermal(physics: PhysicsWorld, feet: Vector3): boolean {
  if (physics.meadow.hasUpdraft(feet) || physics.climate.hasSteam(feet)) return true;
  const { updraftHeight, updraftRadius } = rules.sandbox;
  return physics.patches.some(({ hasUpdraft, position: p }) => hasUpdraft &&
    feet.y >= p.y - .5 && feet.y <= p.y + updraftHeight &&
    Math.hypot(feet.x - p.x, feet.z - p.z) <= updraftRadius);
}

/** Read-only probes. Never invoke traversal.grab(), cast arts or alter trial progress. */
export function contextAction(physics: PhysicsWorld, player: Actor): keyof typeof hints | null {
  const { position: feet, locomotion, yaw } = player;
  if (player.hp <= 0 || player.lockedTarget || physics.pendingTetherTarget ||
      (locomotion !== 'grounded' && locomotion !== 'airborne')) return null;
  if (locomotion === 'airborne' && inThermal(physics, feet)) return 'glide';

  const forward = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const origin = feet.clone().add(up);
  // Same reach and arc as a tap in performMelee. Fixed units cannot store impulse.
  for (const body of physics.bodies) {
    if (!body.isDynamic || !body.state.isStasis || body.state.destroyed ||
        body.stasisStoredPower >= rules.sandbox.stasisMaxImpulse ||
        (body.isIceFloe && player.activePhase === 'cryo')) continue;
    const delta = physics.getBodyPos(body).sub(origin);
    const distance = delta.length();
    if (distance > 3.4 || (distance > 1.2 && delta.dot(forward) < .15 * distance)) continue;
    if (distance < .001 || physics.raycast(origin, delta.normalize(), distance)?.body === body) return 'stasis';
  }

  // W follows view yaw, even if the idle character model faces another direction.
  const wall = physics.raycast(origin.setY(feet.y + .96), forward, 3.4);
  if (wall?.body?.state.traits.has('BrittleRock') &&
    !wall.body.state.destroyed && physics.getBodyPos(wall.body).distanceTo(origin) <= 3.4)
    return wall.body.state.temperature <= rules.thermal.chillThreshold ? 'chilled' : 'fissure';
  if (wall && wall.distance <= 1.6) {
    const body = wall.body;
    if (body && !body.isDynamic && !body.state.destroyed && wall.distance < 1.6 &&
        (!body.state.traits.size || body.state.traits.has('ClimbableWall')) &&
        Math.abs(wall.normal.y) <= .26 && wall.normal.dot(forward) <= -.56) return 'climb';
    return null;
  }
  if (locomotion !== 'grounded') return null;

  // A clear chest ray and a low soffit distinguish both mouths of the service
  // passage from the adjacent piers. Measure clearance from the actual floor.
  const lintel = physics.raycast(origin.setY(feet.y + 1.8), forward, 2.4);
  if (!lintel?.body || lintel.body.isDynamic || lintel.body.state.destroyed || lintel.normal.dot(forward) > -.56) return null;
  const inside = lintel.point.addScaledVector(forward, .45).setY(feet.y + .1);
  const ceiling = physics.raycast(inside, up, 1.92);
  return ceiling?.body === lintel.body && ceiling.normal.y < -.9 && ceiling.distance >= 1.26 ? 'passage' : null;
}

export class ContextHint {
  private readonly slot = document.createElement('div');
  private current: keyof typeof hints | null = null;

  constructor(app: HTMLElement, private readonly physics: PhysicsWorld) {
    this.slot.className = 'wa-activate wa-context-hint';
    this.slot.hidden = true;
    this.slot.setAttribute('role', 'status');
    app.querySelector('#wa-hud')!.append(this.slot);
  }

  update(player: PlayerController, canShow: boolean, placingWell = false): void {
    const action = !canShow ? null : placingWell ? 'well' : contextAction(this.physics, player);
    if (this.current === action) return;
    this.current = action;
    this.slot.hidden = !action;
    this.slot.innerHTML = action ? hints[action] : '';
  }
}
