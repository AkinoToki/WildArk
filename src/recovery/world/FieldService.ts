import { branchAction, flowing, outlets, stages } from '../sim/branchService';
import { clearPath, neighbours, readCell } from '../sim/floorWater';
import { lineBox, type Point } from '../sim/floorPlan';
import { atriums } from '../sim/upperPlan';
import { footprint, crossesFurniture, gapSquared } from '../sim/furniturePose';
import { service, spare } from '../sim/furnitureCare';
import { breaker } from '../sim/homePower';
import type { HomesteadState } from '../sim/homestead';
import { circuits, wire } from '../sim/houseWiring';
import { isolated, manifold, servicePipe, valve } from '../sim/pipeGuard';
import { layPipe } from '../sim/pipePlan';
import { furniture, type Furnishing, type StudioHouse } from '../sim/studio';
import { branchKey, laySupply, media, network, pipeMedia } from '../sim/supplyPlan';

export const layers = [...pipeMedia, 'drain', 'power'] as const;
export type Layer = typeof layers[number];
export const names = { ...media, drain: '排水', power: '配电' };
export const tint = { cold: 0x48dcff, hot: 0xff9357, grey: 0xabbcf9, loop: 0xff8bb5, drain: 0x45e7ad, power: 0xffda58 };
type Cell = NonNullable<ReturnType<typeof readCell>>;
type Node = { p: Cell; part: string; linked: boolean };
type Plan = { home: StudioHouse; layer: Layer; level: number; manual: boolean; nodes: Node[]; edges: [Node,Node][] };
const layouts = new WeakMap<StudioHouse, { design: unknown; source: unknown; plan: Plan }>();

// Use the simulation's exact neighbours. A pipe crossing a partition on the drawing
// must not appear joined unless the two cells can actually exchange water.
export function tracePlan(s: StudioHouse, level: number, layer: Layer): Plan {
  const r = s.rain, d = s.design;
  const source = layer === 'power' ? r?.wiring : layer === 'drain' ? r?.pipes : r?.supply;
  const old = layouts.get(s);
  if (old && old.source === source && old.design === d && old.plan.level === level && old.plan.layer === layer)
    return old.plan;
  const plan: Plan = { home: s, layer, level, manual: !!source?.manual[level], nodes: [], edges: [] };
  layouts.set(s, { source, design: d, plan });
  if (!plan.manual) return plan;
  const tiles = layer === 'power' ? r?.wiring?.tiles : layer === 'drain' ? r?.pipes?.tiles : r?.supply?.[layer];
  if (!tiles) return plan;
  const live = layer === 'power' ? circuits(d, r!.wiring!).hot : layer === 'drain' ? new Set<string>() :
    network(d, r!.supply![layer]!, r!.supply!.manual[0]).live;
  if (layer === 'drain') {
    // Multi-source flood from every stack, ignoring temporary per-tick saturation.
    for (const [k,v] of Object.entries(tiles)) if (v === 'stack' && +k[0] === level) live.add(k);
    for (const k of live) for (const q of neighbours(d, readCell(d,k)!))
      if (tiles[q.key] && tiles[q.key] !== 'closed') live.add(q.key);
  }
  const seen = new Map<string, Node>();
  for (const [k,part] of Object.entries(tiles)) {
    if (+k[0] !== level) continue;
    const p = readCell(d,k)!;
    const node = { p, part, linked: live.has(k) };
    plan.nodes.push(node);
    for (const q of neighbours(d,p)) {
      const other = seen.get(q.key);
      if (other) plan.edges.push([other,node]);
    }
    seen.set(k,node);
  }
  return plan;
}

type Action = { title: string; confirm?: boolean; run: () => string };
export type Site = Point & {
  id: string; name: string; detail: string; closed: boolean; fault: number;
  spray: boolean; actions: Action[]; item?: Furnishing; height: number;
};
export function fieldSites(h: HomesteadState, plan: Plan) {
  const {home:s, level, layer} = plan, r = s.rain;
  const sites: Site[] = [];
  const add = (id:string, p:Point, name:string, closed=false, item?:Furnishing) => {
    const site: Site = {id,x:p.x,z:p.z,name,closed,item,detail:'',fault:0,spray:false,actions:[],height:0.31};
    sites.push(site);
    return site;
  };
  for (const {p,part,linked} of plan.nodes) {
    const k = p.key;
    if (layer === 'power') {
      if (part === 'switch' || part === 'open') {
        const off = part === 'open';
        const t = add('switch'+k,p,'电路开关',off);
        t.detail = off ? '已断开' : linked ? '接至配电箱' : '上游断线';
        t.actions.push({title: off?'接通':'断开', run:()=>wire(s,k,'switch')});
      }
    } else if (part === 'valve' || part === 'closed') {
      const off = part === 'closed';
      const t = add(layer+k,p,names[layer]+'管阀',off);
      t.detail = off ? '已关闭' : linked ? '接至立管' : '管道断开';
      t.actions.push({title:off?'开阀':'关阀', run:()=>layer==='drain'?layPipe(s,k,'valve'):laySupply(s,layer,k,'valve')});
    }
  }
  if (layer==='power') {
    const panels = plan.nodes.filter(n=>n.part==='panel').map(n=>n.p);
    if (!level && !panels.length && r?.board) panels.push(readCell(s.design,'0:0:0')!);
    for (const p of panels) if(p) {
      const t = add('box'+p.key,p,'住宅总闸',!r?.board?.main || r?.plant?.trip);
      t.fault = r?.plant?.trip ? 3 : 0;
      t.detail = t.fault?'过载保护':t.closed?'断开':'已合闸';
      t.actions.push({title:t.fault?'复位':t.closed?'合闸':'断开',run:()=>breaker(s)});
    }
  }
  if (layer==='cold') {
    if (!level && (r?.guard || r?.bath || r?.supply)) {
      const g = r.guard, p = manifold(s);
      const t = add('main',p,'供水总阀',isolated(s),'kind' in p ? p : undefined);
      t.height = 0.97;
      t.fault = g?.fault ?? 0;
      t.spray = t.fault===1 && !t.closed && !!r.bath?.clean;
      t.detail = t.fault===2?'滤网堵塞':t.spray?'正在漏水':t.closed?'已隔离':t.fault?'失水':'主管正常';
      if (g && (g.fault || g.wear || g.work) && (g.fault!==1 || t.closed))
        t.actions.push({title:'检修主管',run:()=>servicePipe(s)});
      if (!g?.fault || !t.closed) t.actions.push({title:g?.closed?'开总阀':'关总阀',run:()=>valve(s)});
    }
    for (const k of outlets(s)) {
      if (+k[0]!==level) continue;
      const p = readCell(s.design,k)!;
      const f = s.items.find(v=>v.level===level && branchKey(s,v)===k);
      const q = r?.service?.sites[k], shut = !!q?.closed || q?.delay===3;
      const t = add('branch'+k,p,(f?furniture[f.kind].name:'末端')+'支路',shut,f);
      t.height = 0.62;
      t.fault = q?.fault ?? 0;
      const feed = !isolated(s) && flowing(s,k);
      t.spray = t.fault===1 && !shut && feed && !!r?.bath?.clean;
      t.detail = (t.fault===2?'堵塞 · ':t.spray?'漏水 · ':t.fault?'漏点 · ':'') +
        (q?.closed?'手动关闭':shut?'保护隔离':!feed?'上游断开':'阀开');
      if (q && (q.fault || q.wear || q.work) && shut) {
        const i = Math.floor(q.work/10);
        t.actions.push({title:(i===1 && q.fault===2?'清理滤网':stages[i])+' '+(i+1)+'/3',run:()=>branchAction(s,k,'repair')});
      }
      if (!q?.fault || !shut) t.actions.push({title:q?.closed?'开支阀':'关支阀',run:()=>branchAction(s,k,'valve')});
      if (!q?.fault && !shut && !q?.work && feed && r?.bath?.clean)
        t.actions.push({title:'试漏演练 · 最多消耗 15 mL',confirm:true,run:()=>branchAction(s,k,'leak')});
    }
  }
  for (const [idx,c] of Object.entries(r?.care ?? {})) {
    const f = s.items[+idx];
    if (f?.level!==level || !(c.damp || c.stain || c.wear)) continue;
    const t = add('item'+idx,f,furniture[f.kind].name,false,f);
    t.fault=3;
    t.height=1.24;
    t.detail='受潮 '+c.damp+'% · 磨损 '+c.wear+'%';
    t.actions.push({title:c.damp||c.stain?'擦干清洁':'维修 · '+(spare(f)==='metal'?'铁件':'木料')+' ×1',run:()=>service(h,s,+idx)});
  }
  return sites;
}

// Only the current frame's choices are executable. Do not keep closures across
// a floor change, a rewire, an automatic repair or a slot switch.
export function nearSites(plan:Plan, sites:Site[], p:Point) {
  const s=plan.home, l=plan.level;
  const result: {site:Site; action:Action; id:string; dist:number}[]=[];
  for (const t of sites) {
    const dist = Math.hypot(t.x-p.x,t.z-p.z);
    if (dist>1.48 && (!t.id.startsWith('item') || !t.item || gapSquared(footprint(t.item),p.x,p.z)>1)) continue;
    if (!clearPath(s.design,l,p,t) ||
        (l && atriums(s.design).some(v=>lineBox(p,t,v.x,v.z,v.w/2+.04,v.d/2+.04)))) continue;
    if (s.items.some(f=>f!==t.item && f.level===l && f.kind!=='rug' && crossesFurniture(footprint(f),p,t))) continue;
    t.actions.forEach((action,i)=>result.push({site:t,action,id:t.id+'#'+i,dist}));
  }
  return result.sort((a,b)=>Number(!!b.site.fault)-Number(!!a.site.fault)||a.dist-b.dist);
}
