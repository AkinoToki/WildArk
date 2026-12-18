import { EAST_WALL } from './Bounds';

// The old eastern skyline is now a semicircle around the far end of the
// plateau. Carry whole silhouettes to the new centre instead of stretching
// their windows, windbreaks and branches.
export const EAST_SHIFT = EAST_WALL - 48;
