import * as THREE from 'three';
import { meadowHeight } from '../physics/MeadowReactions';
import type { PhysicsWorld, SurfacePatch } from '../physics/PhysicsWorld';

type Fields = Pick<PhysicsWorld,'meadow'|'patches'>;
export type WellGlow = { readonly center: THREE.Vector3; radius: number; age: number; collapse: number };
const { smoothstep, damp } = THREE.MathUtils;
const cobalt = new THREE.Color(0x326aff), gold = new THREE.Color(0xffeaba);

// The light and event horizon share this envelope. Keep the singularity
// geometry and shaders out of the always-present field lighting module.
export function collapseFlash(c: number) {
  return smoothstep(c, .19, .36) * (1 - smoothstep(c, .36, .62));
}

/** Two permanent companions to the contact flash. Reuse the closest active
 * surface and well without changing Three's light count or shadow passes. */
export class FieldLights {
  readonly field = new THREE.PointLight(0xff7229,0,6,2);
  readonly well = new THREE.PointLight(cobalt,0,10,2);
  private chosen?: SurfacePatch | number;
  private cell = new THREE.Vector3();
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.field.name = 'Arts · surface';
    this.well.name = 'Astra · well light';
    scene.add(this.field, this.well);
  }

  reset() {
    this.chosen = undefined;
    this.time = this.field.intensity = this.well.intensity = 0;
  }

  update(dt: number, player: THREE.Vector3, { patches, meadow }: Fields, source?: WellGlow) {
    this.time += dt;
    const { field, well } = this;
    // A small bias prevents rapid handovers at the boundary of two casts.
    let best = Infinity, selected: SurfacePatch | number | undefined;
    for (const p of patches) {
      if (p.kind === 'repulsion_pad' || p.remainingSec <= 0) continue;
      const score = player.distanceToSquared(p.position) * (this.chosen === p ? .78 : 1);
      if (score < best) { selected = p; best = score; }
    }
    for (const i of meadow.burning) {
      const x = meadow.x(i), z = meadow.z(i);
      const d = (player.x-x)**2 + (player.z-z)**2;
      if (d*.78 >= best) continue;
      const y = meadowHeight(x,z);
      const score = (d+(player.y-y)**2) * (this.chosen === i ? .78 : 1);
      if (score < best) {
        selected = i;
        this.cell.set(x,y,z);
        best = score;
      }
    }
    if (selected === undefined) {
      field.intensity = 0;
    } else {
      const patch = typeof selected === 'number' ? undefined : selected;
      const ice = patch?.kind === 'ice_slide';
      const point = patch?.position ?? this.cell;
      // Snap to a new area instead of illuminating the gap between fires.
      if (selected !== this.chosen && point.distanceToSquared(field.position) > 9) field.intensity = 0;
      field.position.copy(point);
      if (patch) field.position.addScaledVector(patch.normal,ice ? .76 : 1.14);
      else field.position.y += 1.04;
      field.distance = 4 + (patch?.radius ?? 1.5);
      field.color.setHex(ice ? 0x6eeaff : 0xff7428);
      const flicker = 1 + .11*Math.sin(14*this.time) + .064*Math.sin(23*this.time);
      const energy = ice ? 2.7 : (patch?.hasUpdraft ? 8.4 : 5.2)*flicker;
      field.intensity = damp(field.intensity,energy*smoothstep(patch?.remainingSec ?? 1,0,.5),18,dt);
    }
    this.chosen = selected;

    if (!source) { well.intensity = 0; return; }
    const { center, radius, age, collapse } = source;
    const flash = collapseFlash(collapse);
    well.position.copy(center);
    well.color.copy(cobalt).lerp(gold,flash);
    well.distance = 5.8 + 4*radius + 2*flash;
    const pulse = 1 + .11*Math.sin(age*5.4);
    well.intensity = (radius > 1 ? 28 : 6.4) * (pulse+flash*1.53) *
      (1-smoothstep(collapse,.43,.88)) * (collapse ? 1 : smoothstep(age,0,.20));
  }
}
