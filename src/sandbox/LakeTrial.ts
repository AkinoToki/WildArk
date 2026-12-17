import rules from '../../data/chemistry_rules.json';
import type { Vector3 } from 'three';
import type { SandboxBody } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { LAKE } from './LakePlan';

export const stations = [
  { ...LAKE.ring,  number: 'I',   name: '浮环', hint: '2 右键瞄准环内，左键结冰', help: '按 2，右键瞄环内水面，点左键结冰。也可用 3 挥杖推箱入环' },
  { ...LAKE.wheel, number: 'II',  name: '水轮', hint: '让转动的叶轮停下来', help: '用 2 冻住水轮，或用 4 缠住叶轮' },
  { ...LAKE.tower, number: 'III', name: '泵塔', hint: '压住塔顶的圆形踏板', help: '迎墙按 W 攀爬登顶，也可用 2 蓄力在塔顶造冰' },
] as const;
export type Solution = '浮冰' | '木箱' | '凝霜' | '藤蔓' | '登顶' | '冰块';
type Actor = Pick<PlayerController,'position'|'locomotion'|'hp'>;
const seconds = [.45, .35, .48];

function near(p: Pick<Vector3,'x'|'z'>, q: {x:number; z:number}, radius: number) {
  return (p.x-q.x)**2 + (p.z-q.z)**2 <= radius*radius;
}

const standing = (actor: Actor) => actor.hp > 0 &&
  (actor.locomotion === 'grounded' || actor.locomotion === 'crouching');

/** Latched, independent relays. Only physical conditions charge them, never
 * an input event, a preview, or proximity to the corresponding mesh. */
export class LakeTrial {
  readonly solutions: (Solution | null)[] = [null, null, null];
  readonly levels = [0,0,0];
  private readonly contacts: (string | null)[] = [null,null,null];
  private wheel!: SandboxBody;
  count = 0;
  online = false;
  restored = 0;
  atConsole = false;
  nearLake = false;

  reset(wheel: SandboxBody) {
    this.wheel = wheel;
    this.solutions.fill(null);
    this.levels.fill(0);
    this.contacts.fill(null);
    this.count = this.restored = 0;
    this.online = this.atConsole = this.nearLake = false;
  }

  private weigh(index: number, solution: Solution | null, contact: string | null, dt: number) {
    if (this.solutions[index]) return;
    if (this.contacts[index] !== contact) {
      this.levels[index] = 0;
      this.contacts[index] = contact;
    }
    if (!contact || !solution) return;
    this.levels[index] = Math.min(1, this.levels[index] + dt / seconds[index]);
    if (this.levels[index] >= 1) {
      this.solutions[index] = solution;
      this.count++;
    }
  }

  update(dt: number, actor: Actor, bodies: readonly SandboxBody[], interact: boolean): void {
    const feet = actor.position;
    const { hub, ring, tower } = LAKE;
    const margin = this.nearLake ? 2 : 0;
    this.nearLake = feet.x < -9 + margin && feet.x > -45 - margin &&
      feet.z < 18 + margin && feet.z > -23 - margin && feet.y < 22 + margin;
    this.atConsole = standing(actor) && Math.abs(feet.y-hub.y) < .24 && near(feet,hub,3.05);
    if (this.online) {
      this.restored = Math.min(1, this.restored + dt/3);
      return;
    }

    let float: SandboxBody | undefined;
    let load: SandboxBody | undefined;
    if (!this.solutions[0] || !this.solutions[2]) {
      for (const item of bodies) {
        if (!item.isDynamic || item.state.destroyed || item.state.isStasis ||
            !item.state.traits.has('Buoyant')) continue;
        const at = item.body.translation();
        const inRing = near(at, ring, ring.radius-.33);
        const onPlate = near(at, tower, 1.35);
        if (!inRing && !onPlate) continue;
        const base = at.y - item.collider.halfExtents().y;
        // Check the bottom of a load, not just its map coordinates.
        if (base < -.18 || base > tower.y+.15) continue;
        const speed = item.body.linvel();
        if (speed.x**2 + speed.y**2 + speed.z**2 > 1.5**2) continue;
        if (onPlate && Math.abs(base-tower.y) < .15) load = item;
        if (inRing && base < ring.y+.30) float = item;
      }
    }
    const onTop = standing(actor) && near(feet,tower,1.35) && Math.abs(feet.y-tower.y) < .15;
    const rotor = this.wheel.state;
    const stop = rotor.isJammed ? '藤蔓' : rotor.temperature <= rules.thermal.freezeThreshold ? '凝霜' : null;
    this.weigh(0, float?.isIceConstruct ? '浮冰' : '木箱', float?.id ?? null, dt);
    this.weigh(1, stop, stop, dt);
    this.weigh(2, onTop ? '登顶' : load?.isIceConstruct ? '冰块' : '木箱', onTop ? 'actor' : load?.id ?? null, dt);
    if (this.count === 3 && this.atConsole && interact) this.online = true;
  }
}
