import type { EnemyKind } from '../combat/EnemyAI';

export const escortPost = { x:101.2, y:0, z:25.4 } as const;
export const street = { from:102, to:122, z:21.5, bridge:95, alley:132 } as const;
export const guardPoint = { x:99.7, y:1.42, z:19.9 } as const;
export type EscortOutcome = 'success'|'loss'|'left'|'timeout'|'down';
export type Lane = 'bridge'|'alley';

// The second bell gives eight seconds to turn from the tail to the head.
// A slow shield bearer starts the final wave so the two lanes converge.
export const timetable: ReadonlyArray<readonly [number,Lane,EnemyKind]> = [
  [2,'bridge','slug'], [14,'bridge','slug'], [28,'bridge','slug'],
  [53,'alley','slug'], [65,'alley','slug'], [81,'alley','slug'],
  [105,'bridge','guard'], [110,'alley','slug'], [121,'bridge','slug'], [125,'alley','slug'],
];

export const relayWaves:typeof timetable=[
  [2,'bridge','slug'],[11,'bridge','slug'],[21,'bridge','slug'],
  [37,'alley','slug'],[46,'alley','slug'],[55,'alley','slug'],
  [68,'bridge','guard'],[75,'alley','slug'],[81,'bridge','slug'],[88,'alley','slug'],
];
export const routes={
  classic:{duration:150,limit:180,radius:10,waves:timetable},
  bend:{duration:105,limit:135,radius:6.5,waves:relayWaves}
};
export type Pace=keyof typeof routes;
export const detour=(progress:number)=>street.z-2.2*Math.sin(Math.PI*progress)**2;
export const bendAngle=(progress:number)=>Math.atan(2.2*Math.PI*Math.sin(2*Math.PI*progress)/(street.to-street.from));
export function departure(guard:boolean,pace:Pace='classic') {
  return {
    pace, stopped:0,
    wave:1 as 1|2|3, lamps:3, threats:0, warning:null as Lane|'both'|null,
    striking:false, guard, guardRemaining:0, elapsed:0, awayRemaining:10,
    waiting:false, progress:0,
  };
}
export type EscortStatus = ReturnType<typeof departure>;

export function advance(s:EscortStatus, dt:number, distance:number) {
  s.elapsed += dt;
  const {radius,duration,waves}=routes[s.pace];
  s.waiting = distance > radius;
  if(s.waiting)s.stopped+=dt;
  s.awayRemaining = distance > 25 ? Math.max(0,s.awayRemaining-dt) : 10;
  if (!s.waiting) s.progress = Math.min(1,s.progress+dt/duration);
  s.guardRemaining = Math.max(0,s.guardRemaining-dt);
  const east=waves[3][0],both=waves[6][0];
  s.wave = s.elapsed < east-8 ? 1 : s.elapsed < both ? 2 : 3;
  s.warning = s.elapsed < waves[0][0] ? 'bridge' : s.elapsed >= east-8 && s.elapsed < east ? 'alley'
    : s.elapsed >= both-8 && s.elapsed < both ? 'both' : null;
}

export function stopBudget(s:EscortStatus) {
  const {limit,duration}=routes[s.pace];
  return limit-s.elapsed-duration*(1-s.progress);
}
export function warningSeconds(s:EscortStatus) {
  const {waves}=routes[s.pace];
  const i=s.warning==='bridge'?0:s.warning==='alley'?3:6;
  return s.warning?Math.max(0,Math.ceil(waves[i][0]-s.elapsed)):0;
}

// Resolve only once the same frame's actual lamp strikes have been applied.
// Passing the line with a lamp is sufficient even with living pursuers.
export function result(s:EscortStatus, hp:number):EscortOutcome|undefined {
  if (hp<=0) return 'down';
  if (!s.lamps) return 'loss';
  const {limit,waves}=routes[s.pace];
  if (s.progress>=1-1e-9 && s.elapsed>=waves[waves.length-1][0] && s.elapsed<=limit+1e-8) return 'success';
  if (s.awayRemaining<1e-9) return 'left';
  // In the preview route, end an unrecoverable delay as soon as the full
  // parking allowance is exceeded. The comparison run keeps its original clock.
  if (s.elapsed>=limit-1e-9 || (s.pace==='bend' && stopBudget(s)<-1e-7)) return 'timeout';
}
