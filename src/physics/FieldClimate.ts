import { sampleWorldHeight } from '../world/WorldTerrain';
import { RainShelter } from './RainShelter';
import { inSpillway } from '../east/SpillwayPlan';
import { Vector3 } from 'three';
import { DRY, type WeatherState } from '../core/Weather';
import type { PhaseId } from '../arts/types';
import type { PhysicsWorld } from './PhysicsWorld';
import { meadowHeight } from './MeadowReactions';

export const STEAM_SECONDS = 3.2;

type Draft = { base: Vector3; time: number; radius: number };

/** Local responses to the live front. The four transient plumes are independent
 * of the player's constructed patches and don't use any of their slots. */
export class FieldClimate {
  private readonly plumes: Draft[] = [];
  private clock = 0;
  constructor(private readonly world: PhysicsWorld, readonly state: Readonly<WeatherState> = DRY) {}

  shelter = new RainShelter();
  rainAt(p:Vector3) { return this.state.rain && !this.shelter.protectedAt(p) ? this.state.rain : 0; }

  private runoff(point: Vector3) {
    return (!this.world.frame || this.world.frame.region==='whitecove') && inSpillway(point);
  }
  private floor(point: Vector3) {
    const origin = this.world.frame?.origin;
    return origin ? sampleWorldHeight(point.x+origin.x,point.z+origin.z) : meadowHeight(point.x,point.z);
  }

  get frostScale() { return 1 + .5*this.state.wet; }
  frostAt(point: Vector3) { return this.runoff(point) ? 1.5 : this.shelter.protectedAt(point) ? 1 : this.frostScale; }
  get padScale() { return 1 + .25*this.state.wind; }

  suspendSteam() {
    const drafts = this.plumes.splice(0);
    const start = this.clock;
    return () => {
      for (const plume of drafts) {
        plume.time += this.clock - start;
        this.plumes.push(plume);
      }
    };
  }

  reset() { this.shelter = new RainShelter(); this.plumes.length = 0; this.clock = 0; }
  step(dt: number) {
    this.clock += dt;
    for (let i=this.plumes.length-1; i>=0; --i) {
      if (this.plumes[i].time <= this.clock) this.plumes.splice(i,1);
    }
  }

  hasSteam(p: Vector3) {
    return this.plumes.some(({base,radius}) => p.y >= base.y-.4 && p.y <= base.y+8 &&
      (p.x-base.x)**2+(p.z-base.z)**2 <= radius*radius);
  }

  steam(point: Vector3, radius: number) {
    const base = point.clone();
    if (this.world.isInWater(base)) base.y = this.world.waterBounds.surfaceY;
    const nearby = this.plumes.find(p => p.base.distanceToSquared(base)<2.25);
    if (nearby) {
      // A fire burst that also melts ice should produce a single plume.
      if (nearby.time > this.clock+STEAM_SECONDS-.3) return;
      nearby.time = this.clock+STEAM_SECONDS;
      nearby.base.copy(base);
      nearby.radius = radius;
    } else {
      if (this.plumes.length === 4) this.plumes.shift();
      this.plumes.push({ base, time:this.clock+STEAM_SECONDS, radius });
    }
    this.world.callbacks.onWeatherEffect?.('thermal',base,radius);
    this.world.callbacks.onReactionLog('水汽升腾　展开滑翔翼借力上升','thermal','steam_lift');
  }

  canSteam(point: Vector3) {
    return this.world.isInWater(point) || this.runoff(point) || (!this.shelter.protectedAt(point) && (this.state.wet>.35 || this.state.rain>.45) &&
      Math.abs(point.y-this.floor(point))<=1.45);
  }

  surface(phase: PhaseId, point: Vector3, radius: number, changed: number) {
    const { rain, wet, wind } = this.state;
    const water = this.world.isInWater(point);
    const floor = this.floor(point);
    if (!water && Math.abs(floor-point.y) > 1.45) return;
    if (phase === 'thermal') {
      if (this.canSteam(point)) this.steam(point,Math.min(3.6,radius+1));
      return;
    }
    const runoff = this.runoff(point);
    if (!water && !runoff && this.shelter.protectedAt(point)) return;
    const visible = phase === 'bio' ? changed > 0 :
      phase === 'cryo' ? (wet > .25 || runoff) && !water : wind > .3 || rain>.25 || water || runoff;
    if (!visible) return;
    const base = point.clone().setY(water ? this.world.waterBounds.surfaceY : floor);
    this.world.callbacks.onWeatherEffect?.(phase,base,radius);
    if (phase === 'kinetic' && water) this.world.callbacks.onWaterRipple?.(base.x,base.z,1.6);
  }
}
