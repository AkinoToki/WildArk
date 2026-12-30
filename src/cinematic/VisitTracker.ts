import { archive } from '../core/Playtest';
import type { PlayerController } from '../player/PlayerController';
import { REGIONS, regionAt, toWorld, type RegionId } from '../world/WorldRegistry';

export type VisitId = RegionId | 'skyPlus' | 'deepMine04';
export const VISIT_IDS: readonly VisitId[] = [...REGIONS.map(r=>r.id), 'skyPlus', 'deepMine04'];

// SandboxArena's deck top and RecoveryController's gallery stop. Compare in
// absolute metres so the shared 07/04 local mine coordinates cannot alias.
const deck=toWorld('highlands',{x:0,y:14,z:-6});
const gallery=toWorld('quarry04',{x:82,y:-12,z:-14});

export function visitAt(feet:{x:number; y:number; z:number}):VisitId | undefined {
  const region=regionAt(feet);
  if(region==='highlands' && Math.abs(feet.y-deck.y)<.35 &&
     Math.abs(feet.x-deck.x)<=5.5 && Math.abs(feet.z-deck.z)<=5.5) return 'skyPlus';
  if(region==='quarry04' && Math.abs(feet.y-gallery.y)<1.8 &&
     Math.hypot(feet.x-gallery.x,feet.z-gallery.z)<=4.15) return 'deepMine04';
  // Do not introduce a surface vista from inside either mine.
  if((region==='quarry04' || region==='outpost07') && feet.y< -3) return;
  return region;
}

type VisitPlayer = Pick<PlayerController,'hp'|'locomotion'|'seated'|'swinging'|'castTimer'|
  'chargeRatio'|'tacticalReflexTimer'|'lockedTarget'> & {damage:{immunity:number}};

/** Use the same gate before handing the camera to either a visit or a replay. */
export function isVisitSafe(player:VisitPlayer, gate:{combat:boolean; busy?:boolean; cableTaut?:boolean}) {
  return !gate.combat && !gate.busy && !gate.cableTaut && player.hp>0 && !player.seated &&
    (player.locomotion==='grounded' || player.locomotion==='crouching') &&
    !player.lockedTarget && !player.swinging && player.castTimer<=0 && player.chargeRatio<=0 &&
    player.tacticalReflexTimer<=0 && player.damage.immunity<=0;
}

const key='wildark.visits.v1';

/** Personal unlocks follow FieldRecords, including the temporary #try archive.
 * No pending shot, camera pose or player state is saved across sessions. */
export class VisitTracker {
  private readonly seen=new Set<VisitId>();
  private offered?:VisitId;

  constructor() { this.read(); }

  private read() {
    try {
      const saved=JSON.parse(archive().getItem(key)??'null');
      if(Array.isArray(saved?.visitedRegions)) {
        for(const id of saved.visitedRegions) if(VISIT_IDS.includes(id)) this.seen.add(id);
      }
    } catch { /* Missing or unreadable records leave existing unlocks intact. */ }
  }

  get visitedRegions():readonly VisitId[] { return [...this.seen]; }
  has(id:VisitId) { return this.seen.has(id); }

  /** Called with the current footprint every frame. An unsafe arrival remains
   * eligible on the first safe step there, but cannot follow us to a new site. */
  update(id:VisitId | undefined, safe:boolean):VisitId | undefined {
    this.offered=safe && id && !this.has(id) ? id : undefined;
    return this.offered;
  }

  /** Confirm only after camera takeover succeeds. Skipping the shot still
   * counts as a visit. Replays can neither unlock a location nor consume one. */
  start(id:VisitId, replay=false):boolean {
    if(replay) return this.has(id);
    if(this.offered!==id || !VISIT_IDS.includes(id)) return false;
    this.offered=undefined;
    this.read(); // Preserve unlocks written by another tab since startup.
    this.seen.add(id);
    try { archive().setItem(key,JSON.stringify({visitedRegions:this.visitedRegions})); }
    catch { /* Private browsing and file:// may only support session progress. */ }
    return true;
  }
}
