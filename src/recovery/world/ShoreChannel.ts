import * as T from 'three';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import { stairConflict } from '../sim/architecture';
import { studioConflict } from '../sim/studio';
import { halfSize, newHomestead, type HomesteadState } from '../sim/homestead';
import { ChannelView } from './ChannelView';
import { buildRangeStone } from '../../visuals/RangeStone';
import type { RecoverySnapshot } from '../sim/types';

const mouths = [
  { x: -5.95, z: 10.65 },
  { x: -5.7, z: 8.15 },
  { x: -6.28, z: 12.95 },
  // In old layouts that occupy the entire bank use the unbuildable intake.
  { x: -13.25, z: 5 },
];
export const shoreMouth = mouths[0];
export const shorePatrol = {x:shoreMouth.x,z:4.96};
const radius = .73;
const half = new T.Vector3(1.04, .94, .72);
type Site = { x: number; z: number };

// Do not change validation or reserve a new no-build rectangle. The live
// collider prevents new overlaps, while previously built homes get priority.
export function vacant(h: HomesteadState | undefined, at: Site, width: number, depth: number) {
  if (!h) return true;
  const intersects = (p: Site, x: number, z: number) =>
    Math.abs(p.x-at.x) < width+x+.12 && Math.abs(p.z-at.z) < depth+z+.12;
  if (stairConflict(h, {...at,y:0,turn:0}, {x:width+.12,z:depth+.12})) return false;
  // studioConflict already includes 8 cm between occupied areas.
  if (studioConflict(h, at, {x:width+.04,z:depth+.04})) return false;
  if (h.tiles?.some(t => intersects(t.at,1.75,1.75))) return false;
  return !h.pieces.some(p => {
    if (!p.at || p.at.y > 3.45) return false;
    const size = halfSize(p.kind,p.at.turn);
    return intersects(p.at,size.x,size.z);
  });
}

export class ShoreChannel {
  gate?: SandboxBody;
  weight?: SandboxBody;
  site = shoreMouth;
  patrolAvailable = false;
  private pending?: SandboxBody;
  readonly view = new ChannelView();
  private pebble = buildRangeStone(radius);

  constructor(private physics: PhysicsWorld) {
    physics.scene.add(this.view.bed);
  }

  mount(h?: HomesteadState) {
    for (const body of [this.gate,this.weight]) {
      if (body && this.physics.bodies.includes(body)) this.physics.retireBody(body);
    }
    this.pending = this.gate = this.weight = undefined;
    this.site = mouths.find(m => vacant(h,m,half.x,half.z)) ?? mouths[mouths.length-1];
    this.patrolAvailable = this.site===shoreMouth && vacant(h,shorePatrol,.73,1.12);
    this.view.reset(h,this.site);
    if (!h?.channelCleared) {
      const {x,z} = this.site;
      this.gate = this.physics.addStaticBox(new T.Vector3(x,half.y,z),half,this.view.rock.core,
        '引渠 · 霜裂岩',['BrittleRock']);
    }
    const site = [{x:-5.95,z:14.55},{x:-6.75,z:15.8},{x:-4.75,z:15.15}]
      .find(m => vacant(h,m,radius,radius));
    if (site) {
      this.pebble.quaternion.identity();
      this.weight = this.physics.addDynamicSphere(new T.Vector3(site.x,radius+.015,site.z),
        radius,this.pebble,'引渠 · 压闸石',['MovableBody'],3.6,2);
      this.weight.body.enableCcd(true);
    }
    this.physics.world.updateSceneQueries();
  }

  record(body: SandboxBody) {
    if (body === this.gate && body.fractured && !body.removedSilently) this.pending = body;
  }

  flush(snapshot: RecoverySnapshot) {
    const body = this.pending;
    this.pending = undefined;
    if (!body || body !== this.gate || !body.fractured || body.removedSilently ||
        !body.state.destroyed || snapshot.homestead?.channelCleared) return false;
    const home = (snapshot.homestead ??= newHomestead());
    home.channelCleared = true;
    snapshot.header.revision++;
    this.physics.retireBody(body);
    this.gate = undefined;
    return true;
  }
}
