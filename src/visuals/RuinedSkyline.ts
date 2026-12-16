import * as THREE from 'three';
import ruinsUrl from '../assets/HighriseRuins.webp?inline';
import { reflectInLake } from './LakeReflection';

// Bearing from north, distance, height, atlas tile, depth layer.
// The first two buildings flank the lake and are reflected in its surface.
const districts = [
  [-31.5, 101, 66, 0, 0], [-48, 135, 71, 1, 1], [-6, 142, 57, 1, 1],
  [37, 136, 80, 2, .85], [58, 104, 51, 1, .15],
  [107, 110, 62, 0, .15], [135, 143, 81, 1, 1],
  [190, 119, 68, 2, .45], [217, 137, 63, 1, .9], [271, 126, 60, 2, .6],
] as const;

export interface SkylineReflection {
  texture: THREE.Texture;
  planes: THREE.Vector4[];
}

// Depth in metres behind the nearest facade. Trace the painted corners
// in atlas space so the broken roof, slab faces and lower terraces stay
// connected when the player flies past. The left satellite is set back.
function relief(tile: number, u: number, v: number): number {
  const step = THREE.MathUtils.smoothstep;
  const plinth = step(v, .08, .24);
  if (tile === 0) {
    const seam = u - (.39 + .38 * v);
    const flank = THREE.MathUtils.clamp(-seam * 33, 0, 8);
    const openFloors = step(seam, -.02, .05) * 2.5 + Math.max(0, seam) * 16;
    const satellite = 8 * (1 - step(u - v * .29, .08, .19));
    return (flank + openFloors + satellite) * plinth + 4 * step(v, .88, 1);
  }
  if (tile === 1) {
    const bridge = step(u, .40, .58) * (1 - step(u, .7, .9));
    return (Math.min(9, 32 * Math.abs(u - .21)) + 4 * bridge) * plinth;
  }
  const edge = Math.min(Math.abs(u - .37 + v * .15), Math.abs(u - .72 - v * .07));
  return (Math.min(8, edge * 32) + 4 * step(v, .25, .55)) * plinth;
}

// Project the original art from the centre of the map onto fixed relief
// billboards. There is no camera-facing rotation or second texture set.
export function buildSkylineGeometry(): THREE.BufferGeometry {
  const positions: number[] = [], uv: number[] = [], layers: number[] = [], index: number[] = [];
  for (const [bearing, radius, height, tile, layer] of districts) {
    const a = THREE.MathUtils.degToRad(bearing);
    const cols = layer > .5 ? 12 : 30, rows = layer > .5 ? 8 : 20;
    const stride = cols + 1;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const u = i / cols, v = j / rows, k = layers.length;
      const depth = relief(tile, u, v);
      const r = radius + depth - 4, scale = r / radius;
      const offset = (u - .5) * height * .95 * scale;
      positions.push(r * Math.sin(a) + offset * Math.cos(a),
        (-6 + height * v) * scale, -r * Math.cos(a) + offset * Math.sin(a));
      uv.push((tile + .002 + .996 * u) / 3, .012 + .988 * v);
      layers.push(layer + depth * .018);
      if (i < cols && j < rows) index.push(k, k+1, k+stride, k+stride, k+1, k+stride+1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('distanceLayer', new THREE.Float32BufferAttribute(layers, 1));
  geo.setIndex(index);
  return geo;
}

export function addRuinedSkyline(scene: THREE.Scene, lighting: Record<string, THREE.IUniform>): SkylineReflection {
  const texture = new THREE.TextureLoader().load(ruinsUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  const material = new THREE.ShaderMaterial({
    uniforms: { ...lighting, uAtlas: { value: texture } },
    vertexShader: `
      attribute float distanceLayer;
      varying float vLayer;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vLayer = distanceLayer;
        vUv = uv;
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D uAtlas, uNoise;
      uniform vec3 uZenith, uHorizon, uSunColor, uSunDir;
      uniform float uTime, uDusk, uNight;
      varying float vLayer;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vec4 paint = texture2D(uAtlas, vUv);
        if (paint.a < .48) discard;
        vec3 ray = vWorld - cameraPosition;
        float distanceToEye = length(ray);
        float phase = pow(max(0.,dot(normalize(ray),uSunDir)), 9.);
        float height = max(vWorld.y,0.);
        vec2 flow = (vWorld.xz + vec2(.77,1.27)*height)*.008;
        float cloud = texture2D(uNoise, flow - vec2(.004*uTime,0.)).r;
        float valley = exp(-.108 * max(0., height - 4. - 11.*cloud));
        float air = 1. - exp(-distanceToEye * (.00077 + .00138*vLayer + .011*valley));
        float sun = smoothstep(.06,.66,dot(paint.rgb,vec3(.26,.64,.10)));
        vec3 shade = mix(vec3(.70,.86,1.04), vec3(.69,.38,.52), uDusk);
        vec3 facade = paint.rgb * mix(shade, 1.35*uSunColor, sun);
        facade = mix(facade, paint.rgb*vec3(.052,.107,.215), uNight);
        vec3 haze = mix(uHorizon,uZenith,.38+.13*uDusk);
        float glow = exp(-.089*abs(height - 15.)) * (.08+.19*cloud);
        haze += glow * uSunColor * (1.-uNight);
        vec3 color = mix(facade, haze, air) + uSunColor*phase*.19*(1.-uNight);
        // A few remaining amber service lights follow the leaning floor slabs.
        if (uNight + uDusk > .05 && vUv.x < .3333) {
          vec2 tile = vec2(vUv.x*3.,vUv.y);
          vec2 local = tile - vec2(.658,.614);
          vec2 bay = vec2(local.x-.376*local.y,local.y+.304*local.x);
          vec2 floorCell = bay * vec2(43.,24.);
          vec2 f = abs(fract(floorCell)-.5);
          float seed = fract(sin(dot(floor(floorCell),vec2(17.8,78.1)))*512.);
          if (bay.x>-.06 && bay.x<.127 && abs(bay.y)<.23 && seed>.86) {
            float slit = (1.-smoothstep(.22,.39,f.x)) * (1.-smoothstep(.04,.19,f.y));
            color += vec3(2.5,1.04,.29)*slit*(uNight+.21*uDusk)*(1.-air);
          }
        }
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const skyline = new THREE.Mesh(buildSkylineGeometry(), material);
  reflectInLake(skyline);
  scene.add(skyline);
  const planes = districts.slice(0, 2).map(([bearing, radius, height]) => {
    const a = THREE.MathUtils.degToRad(bearing);
    return new THREE.Vector4(Math.sin(a), -Math.cos(a), radius, height);
  });
  return { texture, planes };
}
