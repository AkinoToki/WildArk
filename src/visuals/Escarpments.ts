import { EAST_SHIFT } from '../east/Horizon';
import { shelter } from './Treeline';
import * as THREE from 'three';

// Broken shelves between the playable rim and the snowy horizon. Bearing,
// radius, half-width, left and right lip elevations, and rise to the crest.
const shelves = [
  [-74, 100, 45, 35, 12, 8],
  [-77, 83, 29, 14, 16, 4],
  [ -3, 97, 38, 14, 23, 7],
  [ 14, 80, 27, 10, 14, 5],
  [ 68, 94, 39, 24, 13, 6],
  [ 88, 81, 30, 10, 17, 4],
  [154, 99, 47, 16, 35, 9],
  [169, 82, 32, 17, 11, 5],
  [239, 96, 36, 31, 14, 7],
] as const;

export function buildEscarpments(): THREE.BufferGeometry {
  const positions: number[] = [], levels: number[] = [], cover: number[] = [], indices: number[] = [];
  let seed = 812;
  const jitter = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  for (const [bearing, distance, width, left, right, rise] of shelves) {
    const a = THREE.MathUtils.degToRad(bearing);
    const c = Math.cos(a), s = Math.sin(a);
    const point = (x: number, y: number, depth: number, top: number) => {
      const east = bearing === 68 || bearing === 88;
      const px = x*c + depth*s + (east ? EAST_SHIFT : 0);
      const pz = x*s - depth*c;
      positions.push(px, y, pz);
      levels.push(top);
      cover.push(shelter(px, pz));
    };
    const count = Math.ceil(width * 1.7);
    for (let i = 0; i <= count; i++) {
      const t = i / count, x = (2*t-1) * width;
      const roll = Math.sin(x*.17+a)*1.33 + Math.cos(x*.33-a)*.53;
      const edge = THREE.MathUtils.smoothstep(Math.abs(2*t-1),.70,1);
      const y = THREE.MathUtils.lerp(left,right,t) + roll + .46*jitter() - edge*7;
      const z = distance + Math.sin(x*.14)*1.86 + .51*jitter();
      const start = levels.length;
      point(x*.91,-12,z+3,0);
      point(x*.98, y-1.3+jitter(),z+.7,0);
      point(x, y,z,.03);
      point(x, y+rise*.28+jitter()*.3,z+2,1);
      point(x*.97, y+rise+Math.sin(x*.21)*1.4+jitter()*.6,z+11,1);
      point(x*.86,-14,z+18,0);
      if (i) {
        for (let j=0; j<5; j++) {
          const k = start+j;
          indices.push(k-6,k,k+1,k-6,k+1,k-5);
        }
      }
      if (i === 0 || i === count) {
        for (let j=1; j<5; j++) indices.push(start,start+j,start+j+1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('turf', new THREE.Float32BufferAttribute(levels, 1));
  geo.setAttribute('shelter', new THREE.Float32BufferAttribute(cover, 1));
  geo.setIndex(indices);
  return geo;
}

export const escarpmentFragment = `
  varying vec3 vWorld;
  varying float vTurf, vShelter;
  void main() {
    // The two scales of paint stay attached to the sloping shelves. Only
    // the broad light mask moves as the cloud cover changes.
    vec2 stone = vec2(vWorld.x+.76*vWorld.z, vWorld.y+.23*vWorld.x);
    vec2 ledge = mix(stone, vWorld.xz, smoothstep(.15,.82,vTurf));
    vec4 drag = texture2D(uPigment, ledge * vec2(.017,.036));
    vec4 chip = texture2D(uPigment, stone.yx * vec2(.053,.077));
    float wash = cloudVisibility(uPigment,vWorld);
    float broken = .35*drag.r + .4*drag.g + .25*chip.g;
    float cap = smoothstep(.20,.43, vTurf + (broken-.5)*1.37);
    float sun = smoothstep(.12,.88,wash+.42*(broken-.5)+.21*chip.a);
    vec3 cliff = vec3(.024,.032,.053)*(.53+broken*1.03+chip.a*.8);
    vec3 turf = mix(vec3(.042,.069,.064),vec3(.49,.68,.182),sun);
    float green = smoothstep(.17,.82,vShelter + .54*(broken-.5));
    turf = mix(turf,mix(vec3(.022,.066,.063),vec3(.097,.205,.071),sun),green);
    turf *= .53 + .58*drag.g + .31*chip.a;
    float vines = smoothstep(.3,.78,vShelter+1.8*(drag.r-.5)) * smoothstep(.003,.03,vTurf);
    cliff = mix(cliff,turf*.4,vines*.83);
    vec3 face = mix(cliff, turf, cap);
    face += .11*drag.a*sun*vec3(.8,.85,.61);
    face *= mix(vec3(1.),vec3(.83,.38,.24),uDusk);
    face *= mix(vec3(1.),vec3(.03,.063,.16),uNight);
    gl_FragColor = vec4(throughValley(face, vWorld, .14), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
