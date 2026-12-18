import type { Color } from 'three';
import type { AstraOperator } from '../visuals/AstraOperator';
import type { PlayerController } from './PlayerController';

type Rig = Pick<AstraOperator, 'activate'|'deactivate'|'update'>;
type Actor = Pick<PlayerController, 'hp'|'locomotion'>;

/** Only swap presentation. The capsule, simulation clock, resources, active
 * phase and damage protection all stay on the existing player controller. */
export class OperatorSwitch {
  private rig?: Rig;
  private wanted = false;
  private loading?: Promise<void>;
  private failed = false;
  private current?: Rig;

  constructor(private readonly load: () => Promise<Rig>) {}

  private guide?: Rig;
  get asGuide() { return !!this.guide; }
  toggleGuide(rig: Rig) {
    if (this.pending) return;
    if (this.guide) {
      this.guide.deactivate();
      this.guide = undefined;
      this.current?.activate();
    } else {
      this.current?.deactivate();
      this.guide = rig;
      rig.activate();
    }
  }
  get asAstra() { return !!this.current && !this.guide; }
  get pending() { return this.wanted && !this.rig; }

  cancel() {
    this.wanted = !!this.current;
    this.failed = false;
  }

  toggle() {
    if (this.guide) return;
    this.wanted = !this.wanted;
    this.failed = false;
    if (this.wanted && !this.rig && !this.loading) {
      this.loading = this.load().then(rig => { this.rig = rig; })
        .catch(() => { this.failed = this.wanted; this.wanted = false; })
        .finally(() => { this.loading = undefined; });
    }
    return this.loading;
  }

  // A completed download is only applied on an active game frame.
  commit(player: Actor) {
    if (player.hp <= 0 || player.locomotion === 'defeated') {
      this.cancel();
      return;
    }
    if (this.failed) {
      this.failed = false;
      return 'failed';
    }
    if (this.guide || this.pending || this.wanted === this.asAstra) return;
    if (this.wanted) {
      this.rig!.activate();
      this.current = this.rig;
      return 'astra';
    }
    this.current!.deactivate();
    this.current = undefined;
    return 'rabbit';
  }

  update(dt: number, sun: Color, base: { update(dt:number, sun:Color):void }) {
    (this.guide ?? this.current ?? base).update(dt,sun);
  }
}
