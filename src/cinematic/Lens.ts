/** Vertical FOV for a 36 × 24 mm full-frame gate. Letterboxing is applied
 * separately, so changing the window aspect never changes the lens. */
const HALF_HEIGHT_MM = 12;
export const HERO_FOCAL_MM = 28;

export function focalLengthToFov(mm: number): number {
  if (!Number.isFinite(mm) || mm <= 0) throw new RangeError('Expected a positive focal length in mm');
  return Math.atan2(HALF_HEIGHT_MM, mm) * 360 / Math.PI;
}

export function fovToFocalLength(deg: number): number {
  if (!(deg > 0 && deg < 180)) throw new RangeError('Vertical FOV must be between 0 and 180 degrees');
  return HALF_HEIGHT_MM / Math.tan(deg * Math.PI / 360);
}
