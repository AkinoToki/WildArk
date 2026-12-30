import { trailGuide, WhaleTrail } from '../east/WhaleTrail';
import { landmarkRegion } from './Compass';
import { projectPoint, type RegionId } from '../world/WorldRegistry';
import { eastGuide, eastStart, Letters } from '../east/Letters';
import { beacons, type HighlandTrials } from '../sandbox/HighlandTrials';
import { stations, type LakeTrial } from '../sandbox/LakeTrial';
import { LAKE } from '../sandbox/LakePlan';
import type { CompassLandmark } from '../sandbox/SandboxArena';

type Point = Readonly<{x:number; y:number; z:number}>;
export const stops = {
  east:['E-01','东线旧城'], passage:['W-01','候鲸航线'],
  ember:['N-04','熔燃信标 · 借一阵南风'],
  relay:['04-B','冰岸回电'],
  window:['E-02','给旧城留一盏灯'],
  recovery:['R-01','首泵复苏'], garden:['R-02','枫蜜行粮'],
  lake:['Z-02','寒湖复航'], golf:['Z-01','裂谷爆破'], tower:['Z-04','观测风车'],
  slope:['Z-03','冰道保龄球'], combat:['Z-05','奇点遭遇'], sky:['SKY','浮空残骸'],
} as const;
export type Stop = keyof typeof stops;
export type Tracking = Stop | 'auto' | 'free';
export interface RouteState {
  regionId?: RegionId;
  activeStop?:Stop;
  trials: Pick<HighlandTrials,'rift'|'lake'|'tower'|'rotorStopped'|'wallBroken'|'riftReady'|'guardsLeft'|'atConsole'|'onRoof'>;
  lake: Pick<LakeTrial,'solutions'|'nearLake'|'atConsole'|'count'>;
  east?: Letters;
  trail?: WhaleTrail;
  recovery?: { point: Point; tip: string; done: boolean; stageLabel: string; waterMl: number; targetMl: number };
  ember?: {point:Point; tip:string; done:boolean};
  relay?: {point:Point; tip:string; done:boolean};
  window?: {local?:boolean; point:Point; tip:string; done:boolean};
  garden?: { point: Point; tip: string; done: boolean };
  core: HighlandTrials['world']['skyReward'];
  sky: Point;
  anchor:Point;
  slope:Point;
  bowling:{ hits:number; peakSpeed:number };
  rotor: Point;
  wall: Point;
  guard?: Point;
  bossWon: boolean;
  bossActive: boolean;
  flight: boolean;
}
export type Waypoint = { local?:boolean; stop: Stop; point:Point; tip:string; code:string; name:string; done:boolean };

function nearestRelay(state: RouteState['lake'], feet:Point) {
  let d = Infinity;
  let result: typeof stations[number] | undefined;
  for (let i=0;i<stations.length;i++) {
    const s=stations[i];
    const r = Math.hypot(feet.x-s.x,feet.y-s.y,feet.z-s.z);
    if (!state.solutions[i] && r<d) { d=r; result=s; }
  }
  return result;
}

/** Read only. The trial, physics and encounter decide completion independently of the route. */
export function waypoint(stop:Stop, state:RouteState, feet:Point): Waypoint {
  const result = localWaypoint(stop, state, feet);
  const current = state.regionId;
  if (!current || result.local || (result.done && result.point === feet)) return result;
  const owner = stop === 'garden' && !state.recovery?.done ? 'outpost07'
    : stop === 'recovery' && result.code === '04' ? 'quarry04'
    : landmarkRegion(stop, result.point);
  if (!owner || current === owner) return result;
  if (stop === 'east' || stop === 'passage') {
    return { ...result, point: projectPoint(eastStart, owner, current), tip: '先前往白汀湾旧城南路' };
  }
  return { ...result, point: projectPoint(result.point, owner, current) };
}

function localWaypoint(stop:Stop, state:RouteState, feet:Point): Waypoint {
  const {trials:t, lake} = state;
  const [code,name] = stops[stop];
  const target = (point:Point,tip:string,done=false,tag:string=code) => ({stop,point,tip,done,code:tag,name});
  switch(stop) {
    case 'passage': {
      const trail=state.trail??new WhaleTrail();
      return {stop,...trailGuide(trail,feet),done:trail.complete};
    }
    case 'east': {
      const book=state.east ?? new Letters();
      const step=eastGuide(book,feet);
      return {stop,...step,done:book.complete};
    }
    case 'ember':
    case 'relay': {
      const goal=state[stop];
      return goal?target(goal.point,goal.tip,goal.done):target(feet,'退出临时试玩后可追踪',true);
    }
    case 'window': {
      const goal=state.window;
      return goal ? {...target(goal.point,goal.tip,goal.done),local:goal.local}
        : target(feet,'退出临时试玩后可接取',true);
    }
    case 'garden': {
      const garden = state.garden;
      if (garden && state.recovery?.done) return target(garden.point, garden.tip, garden.done);
      return target(state.recovery?.point ?? { x: 52.5, y: 0, z: 12.2 }, '先给第一畦苗床通水');
    }
    case 'recovery': {
      const rec = state.recovery;
      if (!rec) return target({ x: 52.8, y: 0, z: 5.8 }, '前往 07 号站检修院与短矿硐');
      if((!state.regionId || state.regionId==='quarry04') && feet.x>60 && feet.y< -3) return {...target(rec.point,rec.tip,rec.done,'04'),name:rec.stageLabel};
      return target(rec.point, rec.tip, rec.done);
    }
    case 'lake': {
      if (t.lake) return target(LAKE.hub,'南岸栈桥已连通',true);
      const relay = nearestRelay(lake,state.regionId ? projectPoint(feet,state.regionId,'frostlake') : feet);
      return relay ? target(relay,lake.nearLake ? relay.hint : '前往南岸，试着冻住浮环内的水')
        : target(LAKE.hub,lake.atConsole ? '按 F 启动湖心信标' : '前往湖心信标旁落地');
    }
    case 'golf':
      if (t.rift) return target(beacons.rift,'裂谷信标已点亮',true);
      if (!t.wallBroken) return target(state.wall,'让巨石或爆裂源石击碎岩墙');
      if (!t.riftReady) return target(state.guard ?? beacons.rift,'击败或击飞巡逻源石虫 · 剩 '+t.guardsLeft);
      return target(beacons.rift,t.atConsole==='rift' ? '启动裂谷信标' : '在两座靶机之间的信标旁落地');
    case 'tower':
      if (t.tower) return target(beacons.tower,'观测信标已点亮',true);
      if (!t.rotorStopped) return target(state.rotor,'用凝霜或藤蔓制动风车 0.5 秒');
      return target(beacons.tower,t.atConsole==='tower' ? '启动观测信标' : t.onRoof ? '靠近塔顶信标' : '登上哨塔，在信标旁落地');
    case 'sky': {
      const plus = t.tower && t.rift && t.lake;
      const done = state.core === 'amplified' || (!plus && state.core === 'regular');
      return target(state.sky,done ? plus ? '已强化 · 高阶施术消耗 3 SP' : '已取得 · 点亮三座信标可再强化'
        : !state.flight ? '先启动寒湖信标解锁飞行' : '按 R 御杖，按住 Space 爬升',done,plus?'SKY+':'SKY');
    }
    case 'slope':
      return target(state.slope,'到坡顶，用重箱高速撞靶');
    case 'combat':
      return target(state.anchor,state.bossActive ? '返回战区继续挑战' : state.bossWon ? '回到蓝色晶体旁按 F 再战' : '靠近蓝色晶体，按 F 挑战 Astra');
  }
}

/** Only an explicit recovery route continues to the garden after irrigation. */
export function advanceTracking(mode:Tracking, state:RouteState, feet:Point): Tracking {
  if (mode==='auto' || mode==='free' || !waypoint(mode,state,feet).done) return mode;
  return mode==='recovery' && state.garden && !state.garden.done ? 'garden' : 'auto';
}

export function chooseRoute(mode:Tracking, region: Stop | null, state:RouteState, feet:Point) {
  const {trials:t} = state;
  if (mode==='free') return null;
  if (mode!=='auto') {
    const pinned = waypoint(mode,state,feet);
    if (!pinned.done) return pinned;
  }
  if ((!state.regionId || state.regionId==='whitecove') && feet.x>45 && state.east && !state.east.complete) return waypoint('east',state,feet);
  if (region) {
    const local = waypoint(region,state,feet);
    if (!local.done) return local;
  }
  const stop = !t.lake ? 'lake' : !t.rift ? 'golf' : !t.tower ? 'tower' :
    state.core !== 'amplified' ? 'sky' : state.east && !state.east.complete ? 'east' : !state.bossWon ? 'combat' : null;
  return stop ? waypoint(stop,state,feet) : null;
}

/** Bearings follow the camera, including across north. Above a deck the
 * horizontal bearing is ambiguous, so report height instead of a spinning arrow. */
export function routeReading(feet:Point, point:Point, yawDeg:number) {
  const dx=point.x-feet.x, dz=point.z-feet.z, dy=point.y-feet.y;
  const flat = Math.hypot(dx,dz);
  const bearing = Math.atan2(dx,-dz)*180/Math.PI;
  const angle = ((bearing-yawDeg)%360+540)%360-180;
  const above = flat < 3 && Math.abs(dy)>2;
  const distance = Math.round(Math.hypot(flat,dy));
  const direction = above ? dy>0 ? '上方' : '下方' : flat < 2.5 ? '附近' :
    Math.abs(angle)>155 ? '身后' : Math.abs(angle)<14 ? '前方' : angle>0 ? '向右' : '向左';
  return {distance,direction,angle,above};
}

export function routeMarker(target:Waypoint): CompassLandmark {
  return {id:target.stop,label:target.name,shortCode:target.code,position:target.point,color:'#ffec00'};
}
