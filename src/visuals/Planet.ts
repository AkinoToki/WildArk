import { Vector4, MathUtils } from 'three';

// One bearing for the sky, stars and lake, including off-axis mirror cameras.
// XYZ is the unit sightline, W is the cosine of the angular radius.
const bearing = MathUtils.degToRad(-84);
const altitude = MathUtils.degToRad(25);
export const planet = { value: new Vector4(
  Math.sin(bearing)*Math.cos(altitude), Math.sin(altitude),
  -Math.cos(bearing)*Math.cos(altitude), Math.cos(MathUtils.degToRad(16.5)),
) };
