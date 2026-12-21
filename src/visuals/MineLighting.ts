import { Vector3 } from 'three';

// Physical bulbs, reflected ribbons in the river, and the light that reaches
// the visitor use the same coordinates. These are local to the shaft.
export const workLights = [
  new Vector3(51.03, -.36, -11.24),
  new Vector3(50.94, -1.86, -16.94),
  new Vector3(51.01, -2.64, -21.45),
  new Vector3(50.83, -4.02, -25.38),
];
export const wallLights = [
  new Vector3(55.78, -.88, -14.34),
  new Vector3(55.78, -2.51, -19.72),
  new Vector3(55.74, -4.31, -24.24),
];
export const mineBulbs = [...workLights, ...wallLights];
const sodium = new Vector3(1, .416, .127);
const opal = new Vector3(.29, .64, .62);
export const bulbColors = [sodium, sodium, opal, sodium, opal, sodium, opal];

export const mineLamps = {
  minePositions: { value: mineBulbs },
  mineColors: { value: bulbColors },
};

export const mineLight = `
  const int bulbCount = ${mineBulbs.length};
  uniform vec3 minePositions[bulbCount], mineColors[bulbCount];
  // Finite source, a short shoulder at the emitter and a soft cutoff.
  vec3 mineFalloff(int i, float d2) {
    return mineColors[i] * 8.4 * exp(-.082*d2)/(.77 + d2);
  }
  // Dustier in the open cut, milky suspended moisture at the plunge pool.
  vec3 shaftAir(vec3 color, vec3 point) {
    float range = distance(point,cameraPosition);
    float chamber = 1. - smoothstep(-32.,-24.,point.z);
    vec3 haze = mix(vec3(.10,.185,.184),vec3(.43,.49,.48),chamber);
    float depth = max(0., range - 2.1);
    float fog = 1. - exp(-depth*depth*.0016);
    return mix(color,haze,fog * mix(.74,.56,chamber));
  }
`;
