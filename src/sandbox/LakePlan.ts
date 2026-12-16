/** Shared world coordinates in metres. The hub and tower use deck heights. */
export const LAKE = {
  ring: { x: -21, y: .15, z: 8, radius: 2.25 },
  wheel: { x: -17, y: 2.1, z: -8, radius: 1.78 },
  tower: { x: -35, y: 4.6, z: -2, width: 3.8 },
  hub: { x: -26, y: 1.6, z: -2 },
} as const;
