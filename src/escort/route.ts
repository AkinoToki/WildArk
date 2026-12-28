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

export function departure(guard:boolean) {
  return {
    wave:1 as 1|2|3, lamps:3, threats:0, warning:null as Lane|'both'|null,
    striking:false, guard, guardRemaining:0, elapsed:0, awayRemaining:10,
    waiting:false, progress:0,
  };
}
export type EscortStatus = ReturnType<typeof departure>;

export function advance(s:EscortStatus, dt:number, distance:number) {
  s.elapsed += dt;
  s.waiting = distance > 10;
  s.awayRemaining = distance > 25 ? Math.max(0,s.awayRemaining-dt) : 10;
  if (!s.waiting) s.progress = Math.min(1,s.progress+dt/150);
  s.guardRemaining = Math.max(0,s.guardRemaining-dt);
  s.wave = s.elapsed < 45 ? 1 : s.elapsed < 105 ? 2 : 3;
  s.warning = s.elapsed < 2 ? 'bridge' : s.elapsed >= 45 && s.elapsed < 53 ? 'alley'
    : s.elapsed >= 97 && s.elapsed < 105 ? 'both' : null;
}

// Resolve only once the same frame's actual lamp strikes have been applied.
// Passing the line with a lamp is sufficient even with living pursuers.
export function result(s:EscortStatus, hp:number):EscortOutcome|undefined {
  if (hp<=0) return 'down';
  if (!s.lamps) return 'loss';
  if (s.progress>=1-1e-9 && s.elapsed>=timetable[timetable.length-1][0]) return 'success';
  if (s.awayRemaining<1e-9) return 'left';
  if (s.elapsed>=180-1e-9) return 'timeout';
}
