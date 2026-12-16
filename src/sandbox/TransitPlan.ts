// Along-track metres (u) and across-track metres (v), positive v faces spawn.
// One list supplies the visible massing, Rapier solids and the meadow fuel mask.
export const bearing = Math.atan(.205);
const c = Math.cos(bearing), s = Math.sin(bearing), originZ = 12.5;
export function transitXZ(u: number, v: number): [number, number] {
  return [c * u - s * v, originZ + s * u + c * v];
}

export type Solid = {
  u: number; y: number; v: number; w: number; h: number; d: number; tint: number;
};

const shell = 0xbfc3b2, chalk = 0xd6d6c5, grey = 0x818e8b, dark = 0x495a61;
export const spans: Solid[][] = [[], [], []];
function mass(part: number, left: number, right: number, bottom: number, top: number,
  back: number, front: number, tint: number): void {
  spans[part].push({
    u: (left+right)/2, y: (bottom+top)/2, v: (back+front)/2,
    w: right-left, h: top-bottom, d: front-back, tint,
  });
}

// Both piers meet the south lip flush so the player can mantle the deck.
// The three uneven fingers of each break are solid all the way to the cut.
export const decks = [
  { low: -19, high: -4.6, pillar: -9.1, top: 8.15, sign: 1 },
  { low: 5.9, high: 33.4, pillar: 16.55, top: 9.35, sign: -1 },
];
export const teeth = [[-2.9,-1.37,.62],[-1.37,.93,1.65],[.93,2.9,.21]];
export const masts = [11.6,22.8];
decks.forEach(({low,high,pillar,top,sign}, part) => {
  mass(part,low,high,top-1.43,top,-2.9,2.9,shell);
  mass(part,pillar-1.16,pillar+1.16,-.12,top-1.43,-2.9,2.9,chalk);
  for (const [a,b,reach] of teeth) {
    const start = sign > 0 ? high : low;
    const end = start + sign * reach;
    mass(part,Math.min(start,end),Math.max(start,end),top-1.43,top,a,b,grey);
  }
});

// Put the last two catenary brackets on the north edge, clear of the climb.
for (const x of masts) {
  const y = decks[1].top;
  mass(1,x-.15,x+.15,y,y+4.58,-2.79,-2.47,dark);
  mass(1,x-.12,x+.12,y+4.17,y+4.38,-2.47,.71,grey);
}

// A through hall and two galleries wrapping an open light well. Leave a
// continuous north/south passage under the tracks, and daylight above it.
mass(2,33.4,35.4,-.12,16.8,-4.6,4.95,shell);
mass(2,31.2,33.4,-.12,7.92,-2.9,2.9,dark);
mass(2,23.2,24.8,-.12,7.92,-2.9,-1.3,grey);
mass(2,23.2,24.8,-.12,7.92,1.3,2.9,grey);
mass(2,25.1,26.6,-.12,13.15,5.5,6.85,chalk);
mass(2,32.4,33.4,-.12,13.15,5.5,6.85,grey);
mass(2,23.55,33.4,4.1,4.72,2.9,5.5,grey);
mass(2,24.8,33.4,8.65,9.35,2.9,5.5,shell);
mass(2,30.4,33.4,9.35,13.15,4.58,5.5,dark);
mass(2,23.85,35.4,13.15,13.91,1.27,6.85,chalk);
mass(2,26.7,28.1,-.12,12.35,-6.1,-4.8,shell);
mass(2,24.9,33.4,8.65,9.35,-4.8,-2.9,grey);
mass(2,28.1,33.4,11.95,12.35,-4.8,-2.19,dark);
mass(2,33.4,34.25,16.8,18.97,-4.6,-1.2,grey);
mass(2,33.4,35.4,16.8,17.56,-1.2,.63,shell);

// Fragments of a collapsed service wing beyond the arcade.
mass(2,28.7,35.4,-.12,1.98,13.1,14.6,grey);
mass(2,31.8,35.4,1.98,3.48,13.1,14.6,shell);
mass(2,35.4,37.2,-.12,5.76,10.22,14.6,grey);

const footings = spans.flat().filter(p => p.y < p.h/2);
export function insideFooting(x: number, z: number): boolean {
  if (z < 6 || z > 36 || x < -12 || x > 40) return false;
  const u = c*x + s*(z-originZ), v = -s*x + c*(z-originZ);
  return footings.some(p => Math.abs(u-p.u) <= p.w/2 && Math.abs(v-p.v) <= p.d/2);
}
