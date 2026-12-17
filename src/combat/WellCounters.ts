import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { meadowHeight } from '../physics/MeadowReactions';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { WellStrand } from '../visuals/WellStrand';

export const majorRange = 14;
const maxReach = 14;
const poisePerSecond = 6;

/** A single horizon can support one player tether and one fire stream.
 * The well owns both effects, including the temporary T1 targeting hook. */
export class WellCounters {
  private center?: Vector3;
  private root?: SandboxBody;
  private readonly anchor = new Vector3();
  private length = 0;
  private vine?: WellStrand;
  private fire?: WellStrand;
  private readonly source = new Vector3();
  private loggedFire = false;

  constructor(private readonly physics: PhysicsWorld) {}

  start(center: Vector3) {
    this.center = center;
    this.physics.planGroundBrace = this.planBrace;
  }

  stop() {
    this.release();
    this.fire?.hide();
    this.center = undefined;
    this.loggedFire = false;
    if (this.physics.planGroundBrace === this.planBrace) this.physics.planGroundBrace = undefined;
  }

  release() {
    this.root = undefined;
    this.vine?.hide();
  }

  // Check the same ray on preview and release. Attaching is deferred until
  // the normal SP check has succeeded. Keep other T1 bio reactions available.
  private readonly planBrace: NonNullable<PhysicsWorld['planGroundBrace']> = (feet, hit, dodging) => {
    const center = this.center;
    if (!center) return;
    if (!hit) return { blocked: '瞄准身后地面' };
    const { point, normal, body } = hit;
    const state = body?.state;
    if (state && (state.traits.has('CombatUnit') || state.traits.has('Mechanical') || state.isScorched)) return;
    const x = point.x - feet.x, z = point.z - feet.z;
    const reach = Math.hypot(x, z);
    const outward = (feet.x - center.x) * x + (feet.z - center.z) * z;
    const radial = Math.hypot(feet.x - center.x, feet.z - center.z);
    const outside = radial ** 2 + (feet.y + .95 - center.y) ** 2 >= majorRange ** 2;
    if (dodging || !body || body.state.destroyed || !body.body.isFixed() || body.state.traits.has('Regrowable') ||
        normal.y < .65 || point.z < 16 || reach < .6 || feet.distanceToSquared(point) > maxReach ** 2 ||
        radial < .2 || outside || outward <= .25 * radial * reach) {
      if (this.physics.meadow.canRegrow(point, 3)) return;
      return { blocked: dodging ? '闪避后再锚定' : outside ? '引力范围外' :
        reach > maxReach ? '锚点超出 14 米' : '瞄准背离奇点的地面' };
    }
    return { attach: () => {
      this.root = body;
      this.anchor.copy(point);
      this.length = reach;
      this.physics.callbacks.onReactionLog('藤索锚定地面，绷紧时抵抗牵引 · 翻滚或闪避松开', 'bio');
    } };
  };

  resist(feet: Vector3, impulse: Vector3, age: number) {
    if (!this.root) return;
    if (this.root.state.destroyed || this.physics.planGroundBrace !== this.planBrace ||
        feet.distanceToSquared(this.anchor) > maxReach ** 2) {
      this.release();
      return;
    }
    const x = this.anchor.x - feet.x, z = this.anchor.z - feet.z;
    const distance = Math.hypot(x, z);
    // A taut vine absorbs only the pull along its length. Lateral motion,
    // ordinary movement, previous momentum and incoming damage stay intact.
    const tension = distance >= this.length - .04 ? Math.max(0, -(impulse.x * x + impulse.z * z)) : 0;
    if (tension > 0) {
      const scale = .9 * tension / (distance * distance);
      impulse.x += x * scale;
      impulse.z += z * scale;
    }
    this.vine ??= new WellStrand('vine');
    this.vine.tether(this.physics.scene, this.anchor, feet, age, tension > 0);
  }

  private burningSource(center: Vector3) {
    for (const patch of this.physics.patches) {
      if (patch.kind === 'burning_zone' && patch.hasUpdraft && patch.remainingSec > 0 &&
          patch.position.z >= 16 && patch.position.distanceToSquared(center) < majorRange ** 2) {
        return this.source.copy(patch.position);
      }
    }
    const meadow = this.physics.meadow;
    for (const i of meadow.burning) {
      const x = meadow.x(i), z = meadow.z(i);
      if (z < 16 || (x - center.x) ** 2 + (z - center.z) ** 2 >= majorRange ** 2) continue;
      this.source.set(x, meadowHeight(x, z), z);
      if (this.source.distanceToSquared(center) < majorRange ** 2) return this.source;
    }
  }

  drawFire(dt: number, age: number) {
    const center = this.center;
    const source = center && this.burningSource(center);
    if (!source || !center) {
      this.fire?.hide();
      return 0;
    }
    this.fire ??= new WellStrand('fire');
    this.fire.spiral(this.physics.scene, source, center, age);
    if (!this.loggedFire) {
      this.loggedFire = true;
      this.physics.callbacks.onReactionLog('草火卷入奇点，持续削减稳态', 'thermal');
    }
    return poisePerSecond * dt;
  }

  blocksWave(feet: Vector3, coreRadius: number) {
    const center = this.center;
    if (!center) return false;
    // Clip to the exposed part of the ground ray. Use the current Rapier
    // collider so a tilted cube, floating cube or melted block behaves correctly.
    const dir = new Vector3(feet.x - center.x, 0, feet.z - center.z);
    const length = dir.length() - coreRadius - .38;
    if (length <= 0) return false;
    const from = new Vector3(center.x, .32, center.z).addScaledVector(dir.normalize(), coreRadius);
    const hit = this.physics.world.castRay(new RAPIER.Ray(from, dir), length, true,
      undefined, undefined, undefined, undefined, collider => {
        const body = this.physics.bodyByHandle.get(collider.handle);
        return !!body?.isIceConstruct && !body.isIceFloe && !body.state.destroyed;
      });
    if (!hit) return false;
    this.physics.spawnBurst(from.addScaledVector(dir, hit.timeOfImpact), 0x8af7ff, 12);
    this.physics.callbacks.onReactionLog('冰立方挡住了引力波', 'cryo');
    return true;
  }
}
