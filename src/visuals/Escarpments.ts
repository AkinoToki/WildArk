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
  const positions: number[] = [], levels: number[] = [], indices: number[] = [];
  let seed = 812;
  const jitter = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  for (const [bearing, distance, width, left, right, rise] of shelves) {
    const a = THREE.MathUtils.degToRad(bearing);
    const c = Math.cos(a), s = Math.sin(a);
    const point = (x: number, y: number, depth: number, top: number) => {
      positions.push(x*c + depth*s, y, x*s - depth*c);
      levels.push(top);
    };
    const count = Math.ceil(width * 1.7);
    for (let i = 0; i <= count; i++) {
      const t = i / count, x = (2*t-1) * width;
      const y = THREE.MathUtils.lerp(left,right,t) + Math.sin(x*.21+a)*.71 + .36*jitter();
      const z = distance + Math.sin(x*.14)*1.86 + .51*jitter();
      const start = levels.length;
      point(x*.91,-12,z+3,0);
      point(x*.98, y-1.3+jitter(),z+.7,0);
      point(x, y,z,.03);
      point(x, y+rise*.28+jitter()*.3,z+2,1);
      point(x*.97, y+rise+jitter()*.34,z+11,1);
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
  geo.setIndex(indices);
  return geo;
}

export const escarpmentFragment = `
  varying vec3 vWorld;
  varying float vTurf;
  void main() {
    // The two scales of paint stay attached to the sloping shelves. Only
    // the broad light mask moves as the cloud cover changes.
    vec2 stone = vec2(vWorld.x+.76*vWorld.z, vWorld.y+.23*vWorld.x);
    vec2 ledge = mix(stone, vWorld.xz, smoothstep(.15,.82,vTurf));
    vec4 drag = texture2D(uPigment, ledge * vec2(.017,.036));
    vec4 chip = texture2D(uPigment, stone.yx * vec2(.053,.077));
    float wash = texture2D(uPigment, vWorld.xz*.014-vec2(.0013,-.0008)*uTime).r;
    float broken = .35*drag.r + .4*drag.g + .25*chip.g;
    float cap = smoothstep(.20,.43, vTurf + (broken-.5)*1.37);
    float sun = smoothstep(.45,.60, wash+.46*(broken-.5)+.21*chip.a);
    vec3 cliff = vec3(.024,.032,.053)*(.53+broken*1.03+chip.a*.8);
    vec3 turf = mix(vec3(.042,.069,.064),vec3(.84,.97,.32),sun);
    turf *= .65 + .58*drag.g + .32*chip.a;
    vec3 face = mix(cliff, turf, cap);
    face += .23*drag.a*sun*vec3(.8,.85,.61);
    face *= mix(vec3(1.),vec3(.83,.38,.24),uDusk);
    face *= mix(vec3(1.),vec3(.03,.063,.16),uNight);
    gl_FragColor = vec4(throughValley(face, vWorld, .14), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
