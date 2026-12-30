import { sampleWorldHeight } from '../world/WorldTerrain';
import {
  canLink, connectGrid, gridIron, MAX_SPAN_M, placeGrid, previewGrid, removeGrid,
  type Point3, type PowerGrid, type PowerNode,
} from './PowerGridSim';

type TowerKind = 'relayTower' | 'subPylon';
export interface WirePullState {
  active: boolean;
  sourceNodeId: string | null;
  currentLengthM: number;
  maxLengthM: number;
  snapTargetNodeId: string | null;
  previewPos: Point3 | null;
  previewValid: boolean;
  newlyPoweredPreviewIds: string[];
  kind: TowerKind;
  nearId: string | null;
  reclaim: number;
  hint: string;
}
export interface WireInput {
  feet: Point3;
  forward: [number,number];
  validSite: (pos:Point3,kind:TowerKind) => boolean;
  start: boolean;
  place: boolean;
  snap: boolean;
  cancel: boolean;
  reclaim: boolean;
  grounded: boolean;
}
export type WireEvent = 'start'|'place'|'connect'|'remove'|'cancel'|'invalid'|'break'|'switch';

export const REEL_LIMIT_M = 85;
const reach = (node:PowerNode) => node.kind === 'protocolCore' ? 5.5 : 5;
const tower = (node:PowerNode) => node.kind === 'relayTower' || node.kind === 'subPylon';
const live = (node:PowerNode) => node.powered && (tower(node) || node.kind === 'protocolCore');
const distance = (a:Point3,b:Point3) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

export function aimedTower(node:PowerNode,feet:Point3,forward:[number,number]) {
  if (!tower(node) || distance(node.pos,feet)>reach(node)) return false;
  const x=node.pos[0]-feet[0], z=node.pos[2]-feet[2];
  return (x!==0 || z!==0) && x*forward[0]+z*forward[1] >= .8*Math.hypot(x,z);
}

function nearest(grid:PowerGrid,feet:Point3,eligible:(n:PowerNode)=>boolean) {
  let closest:PowerNode | undefined, best=Infinity;
  for (const n of grid.nodes) {
    const d=distance(feet,n.pos);
    if (d<=reach(n) && d<best && eligible(n)) {
      closest=n;
      best=d;
    }
  }
  return closest;
}

function idle():WirePullState {
  return {
    active:false, sourceNodeId:null, currentLengthM:0, maxLengthM:MAX_SPAN_M,
    snapTargetNodeId:null, previewPos:null, previewValid:false, newlyPoweredPreviewIds:[],
    kind:'relayTower', nearId:null, reclaim:0, hint:'',
  };
}

/** World-space only. A held cable never owns player movement or camera input. */
export class WirePullController {
  readonly state=idle();
  private holdId?: string;
  private waitForRelease=false;

  cancel() {
    Object.assign(this.state,idle());
    this.holdId=undefined;
    this.waitForRelease=false;
  }

  private finish(event:WireEvent) {
    this.cancel();
    return event;
  }

  update(grid:PowerGrid,dt:number,input:WireInput):WireEvent|undefined {
    const s=this.state, {feet,forward,grounded}=input;
    if (input.cancel && (s.active || s.reclaim>0)) return this.finish('cancel');

    const aimed=grounded && nearest(grid,feet,n=>aimedTower(n,feet,forward));
    const near=aimed || nearest(grid,feet,live) || nearest(grid,feet,()=>true);
    s.nearId=near?.id ?? null;
    if (!input.reclaim) this.waitForRelease=false;
    const holding=aimed && input.reclaim && !this.waitForRelease;
    if (!holding || this.holdId!==aimed.id) s.reclaim=0;
    this.holdId=holding ? aimed.id : undefined;
    if (holding) {
      // One second on the same tower. Release X before dismantling another.
      s.reclaim+=Math.max(0,dt);
      if (s.reclaim>=1-1e-8) {
        const removed=removeGrid(grid,aimed.id);
        this.cancel();
        this.waitForRelease=true;
        if (!removed) s.hint='无法回收 · 请检查背包容量';
        return removed ? 'remove' : 'invalid';
      }
    }
    if (!s.active) {
      s.hint='';
      if (!input.start || holding || !near || !live(near)) return;
      if (!grounded) {
        s.hint='落地后再牵引';
        return 'invalid';
      }
      s.active=true;
      s.sourceNodeId=near.id;
      this.preview(grid,input,near);
      return 'start';
    }

    const source=grid.nodes.find(n=>n.id===s.sourceNodeId);
    if (!source || !live(source) || distance(source.pos,feet)>REEL_LIMIT_M) return this.finish('break');
    if (!holding && input.start) s.kind=s.kind==='relayTower' ? 'subPylon' : 'relayTower';
    this.preview(grid,input,source);
    if (holding) return;
    if (input.start) return 'switch';
    if (!input.place && !input.snap) return;
    if (!input.place && !s.snapTargetNodeId) {
      s.hint='靠近接口再接线';
      return 'invalid';
    }
    if (!s.previewValid || !s.previewPos) return 'invalid';
    if (s.snapTargetNodeId) {
      return connectGrid(grid,source.id,s.snapTargetNodeId) ? this.finish('connect') : 'invalid';
    }
    const next=placeGrid(grid,source.id,s.kind,s.previewPos);
    if (!next) return 'invalid';
    s.sourceNodeId=next.id;
    s.nearId=next.id;
    // Rebase in the same frame so neither the ghost nor the live cable trails
    // back to the previous tower for a frame after a continuous placement.
    this.preview(grid,input,next);
    return 'place';
  }

  private preview(grid:PowerGrid,input:WireInput,source:PowerNode) {
    const s=this.state, {feet,forward}=input;
    s.currentLengthM=distance(source.pos,feet);
    // Ignore the previous leg while walking out of a freshly built tower.
    const snap=nearest(grid,feet,n=>n!==source && !grid.links.some(l=>
      (l.fromId===source.id && l.toId===n.id) || (l.toId===source.id && l.fromId===n.id)));
    // Keep the footprint to the left of a straight run to the receiver.
    const x=feet[0]+forward[0]*3.6+forward[1]*1.8;
    const z=feet[2]+forward[1]*3.6-forward[0]*1.8;
    const pos:Point3=snap?.pos ?? [x,sampleWorldHeight(x,z),z];
    s.snapTargetNodeId=snap?.id ?? null;
    s.previewPos=pos;
    // Tension follows the reel at the player's feet. The prospective span is
    // measured separately between foundations, including height on a slope.
    s.hint=s.currentLengthM>MAX_SPAN_M ? '张力过高 · 向回走' :
      !input.grounded ? '落地后接线' :
      distance(source.pos,pos)>MAX_SPAN_M ? '落点超距 · 后退几步' :
      !snap && distance(source.pos,pos)<3 ? '向前移动再落桩' :
      !snap && !grid.kits && !gridIron(grid) ? '缺少材料 · 面向旧塔长按 X 回收' :
      !canLink(grid,source.id,s.snapTargetNodeId,s.kind,pos) ? '接口已满或间距不足' :
      !snap && !input.validSite(pos,s.kind) ? '落点受阻 · 换一处空地' : '';
    s.previewValid=!s.hint;
    s.newlyPoweredPreviewIds=s.previewValid && (snap || s.kind==='subPylon')
      ? previewGrid(grid,source.id,s.snapTargetNodeId,s.kind,pos) : [];
  }
}
