import { ImpactArt } from './ImpactArt';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { ArtsVfx } from './ArtsVfx';
import { CastFlash } from './CastFlash';
import { CastPreview } from './CastPreview';
import { GroundDecals } from './GroundDecals';

/** Cast indicators and strikes have no work in a title vista. Keep their
 * buffers and shaders out of the first scene, and reuse them across retries. */
export class FieldEffects {
  readonly art: ImpactArt;
  readonly arts: ArtsVfx;
  readonly marks: GroundDecals;
  readonly flashes: CastFlash;
  readonly preview: CastPreview;

  constructor(physics: PhysicsWorld) {
    this.art = new ImpactArt(physics.scene,physics);
    this.flashes = new CastFlash(physics.scene);
    this.preview = new CastPreview(physics.scene,physics);
    this.arts = new ArtsVfx(physics);
    this.marks = new GroundDecals(physics);
  }

  setQuality(high: boolean) {
    this.art.setQuality(high);
    this.arts.setQuality(high);
    this.marks.setQuality(high);
  }

  reset() {
    this.art.reset();
    this.flashes.reset();
    this.marks.reset();
  }
}
