// Broken wing walls of the old approach. Runs are laid left to right in
// local metres. Each pair gives a panel length and its height above datum.
export interface Spur {
  x: number; z: number; yaw: number; depth: number; length: number;
  runs: [number,number][];
}

function spur(x: number, z: number, yaw: number, depth: number, runs: [number,number][]): Spur {
  return {x, z, yaw, depth, runs, length: runs.reduce((width,[w]) => width+w, 0)};
}

export const spurs = [
  spur(-14.85, 15.29, .046, .94, [[.98,1.06],[2.31,2.8],[1.18,3.27],[1.07,1.68]]),
  spur(-5.25, -.9, -.36, 1.28, [[1.37,1.9],[2.79,3.88],[2.03,3.34],[1.82,2.12]]),
  spur(10.28, .44, -.83, 1.61, [[1.86,2.58],[2.56,4.58],[1.44,6.21],[1.5,3.97]]),
];

export function insideSpur(x: number, z: number): boolean {
  if (z < -4 || z > 16 || x < -20 || x > 15) return false;
  for (const wall of spurs) {
    const u = x-wall.x, v = z-wall.z;
    const c = Math.cos(wall.yaw), s = Math.sin(wall.yaw);
    if (Math.abs(u*c-v*s) <= wall.length/2 && Math.abs(v*c+u*s) <= wall.depth/2) return true;
  }
  return false;
}
