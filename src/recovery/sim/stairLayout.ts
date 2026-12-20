// Metres in the cell's local frame. The stair faces +Z before the quarter turn.
// This profile is shared by the saved occupancy rules, terrain probes, treads
// and Rapier. The final 85 cm is reserved for the approach.
export const span = 3.5;
export const stairRise = 2.8;
export const levelHeight = 2.64;
export const landingDepth = 0.65;
export const stairRun = 4.5;
export const stairStart = span / 2 + landingDepth;
export const stairEnd = stairStart + stairRun;
export const approachEnd = stairEnd + 0.85;
export const stairHalfWidth = 0.94;

export function stairElevation(z: number) {
  return stairRise * Math.max(0, Math.min(1, (stairEnd - z) / stairRun));
}
