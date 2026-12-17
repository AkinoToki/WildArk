import { cloudLight } from './CloudLight';
import * as THREE from 'three';
import { landscapeLod } from './LandscapeLod';
import ruinsUrl from '../assets/HighriseRuins.webp?url';
import { reflectInLake } from './LakeReflection';
import valleyAir from './ValleyAir.glsl?raw';

// Bearing from north, distance, height, atlas tile, depth layer.
// The first two buildings flank the lake and are reflected in its surface.
const districts = [
  [-29, 101, 79, 0, 0], [-52, 135, 74, 1, 1], [-6, 142, 48, 1, 1],
  [37, 136, 80, 2, .85], [62, 104, 39, 1, .15],
  [107, 110, 62, 0, .15], [135, 143, 64, 1, 1],
  [190, 119, 68, 2, .45], [217, 137, 52, 1, .9], [271, 126, 60, 2, .6],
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
  const plinth = step(v, .07, .22);
  if (tile === 0) {
    const seam = u - (.37 + .32 * v);
    const wall = Math.max(-seam * 18, seam * 21);
    const recess = step(seam, -.018, .06) * (1 - step(v, .75, .84));
    return (Math.min(8, wall) + 2.8 * recess) * plinth;
  }
  if (tile === 1) {
    const left = 21 * Math.abs(u - .34);
    const right = 25 * Math.abs(u - .73) + 2;
    const core = step(u, .48, .55) * (1 - step(u, .65, .73));
    return (Math.min(left, right) + core * (7 - 5 * step(v, .34, .41))) * plinth;
  }
  // A straight flat-roofed slab in front of a separate, leaning glass tower.
  const leaning = 4 + 19 * Math.abs(u - .17 - .21 * v);
  const upright = 18 * Math.abs(u - .90 + .02 * v);
  return Math.min(leaning, upright) * plinth;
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
      uniform sampler2D uAtlas, uNoise, uPigment;
      uniform vec3 uZenith, uHorizon, uSunColor, uSunDir;
      uniform float uTime, uDusk, uNight;
      varying float vLayer;
      varying vec2 vUv;
      varying vec3 vWorld;
      ${cloudLight}
      ${valleyAir}
      float windowDistance(vec2 offset) {
        vec2 d = abs(offset) / vec2(.012, .005);
        return max(d.x, d.y);
      }
      // Only the ochre-green paint in the atlas seeds plants. Desaturated
      // concrete and the cooler blue glazing should remain bare.
      float moss(vec4 paint) {
        return smoothstep(.006,.058,min(paint.g-paint.b,paint.g-paint.r+.014))*paint.a;
      }
      // Coverage, light across the fold, contact shade on supporting concrete.
      vec3 hangingVine(vec2 uv, float slope, float width, float fall) {
        float y = uv.y - slope*uv.x;
        float t = 1.-smoothstep(.13,1.,abs(uv.x)/width);
        float depth = min(y+fall*t,.028*t-y);
        float grow = smoothstep(-.007,.004,depth)*smoothstep(0.,.15,t);
        return vec3(grow, smoothstep(-.048,.032,y), t*smoothstep(-.034,.001,depth));
      }
      void main() {
        vec4 paint = texture2D(uAtlas, vUv);
        if (paint.a < .48) discard;
        float luma = dot(paint.rgb,vec3(.26,.64,.10));
        float sun = smoothstep(.06,.66,luma);
        vec3 shade = mix(vec3(.70,.86,1.04), vec3(.69,.38,.52), uDusk);
        vec3 facade = paint.rgb * mix(shade, 1.35*uSunColor, sun);
        // Keep entire wall planes in blue shadow. Expose the paper colour
        // only in broken patches along the slanted concrete and window bands.
        vec2 local = vec2(fract(vUv.x * 3.),vUv.y);
        vec2 sheet = vec2(local.x - (vUv.x < 1./3. ? .34 : .06)*local.y, local.y);
        vec4 knife = texture2D(uPigment, sheet*vec2(3.8,2.1));
        vec3 wash = texture2D(uPigment, sheet*vec2(1.6,1.1)+.42).rgb;
        float edge = .48*wash.r + .34*knife.r + .18*knife.g;
        float exposure = smoothstep(.32,.53,luma + .24*(edge-.5) + .04*(knife.b-.5));
        vec3 ink = vec3(.66,.76,1.) * (max(.009, .56*luma-.044)+.013*knife.g);
        vec3 chalk = mix(vec3(.24,.30,.34),vec3(.76,.78,.71), smoothstep(.25,.80,edge));
        vec3 panel = mix(ink, chalk, exposure);
        panel += vec3(.63,.66,.56) * knife.a * smoothstep(.35,.56,edge) * (.10+sun*.63);
        facade = mix(facade, panel, .91 * (1.-uDusk-uNight));
        // Follow each painted terrace. A short, broad crown catches
        // the sky, with cooler tendrils descending from the same edge.
        float vines = texture2D(uNoise,local*vec2(9.,1.8)).r;
        float trail = .007+.018*vines*vines;
        vec4 above = textureLod(uAtlas,vec2(vUv.x,min(.999,vUv.y+trail)),3.);
        float below = moss(textureLod(uAtlas,vec2(vUv.x,max(.001,vUv.y-.010)),3.));
        float overhead = moss(above);
        float growth = max(moss(paint),max(below,.95*overhead));
        float top = .36+.48*below-.4*overhead;
        if (vUv.x < 1./3.) {
          float fall = .021+.076*vines*vines+.012*knife.g;
          vec2 p = local + vec2(.008*(knife.g-.5),.022*(edge-.5)+.009*(knife.g-.5));
          // Roof and exposed floor occupy adjacent parts of the first tile.
          vec3 drape = p.x < .60
            ? hangingVine(p-vec2(.518,.945),.35,.082,.71*fall)
            : hangingVine(p-vec2(.72,.782),.27,.12,1.31*fall);
          facade *= 1.-.59*drape.z;
          growth = max(growth,drape.x);
          top = mix(top,drape.y,drape.x);
        }
        float light = smoothstep(.19,.96,.57*edge+.29*knife.g+.45*top);
        vec3 leaves = mix(vec3(.013,.064,.043),vec3(.249,.415,.091),light*light);
        leaves *= mix(vec3(1.),vec3(.90,.48,.33),uDusk);
        facade *= 1.-.4*max(0.,above.g-paint.g)*above.a;
        facade = mix(facade,leaves,growth);
        float sunbreak = cloudVisibility(uPigment,vWorld);
        facade *= mix(vec3(.56,.64,.78),vec3(1.07,1.04,1.),sunbreak);
        vec3 moon = vec3(.002,.006,.014) + leaves.g * vec3(.012,.037,.051);
        facade = mix(facade, mix(paint.rgb*vec3(.052,.107,.215),moon,growth),uNight);
        // Three warm slits tucked under the exposed slabs of the first tower.
        if (vUv.x < 1./3.) {
          vec2 bay = vec2(vUv.x * 3., vUv.y);
          bay.y += .22 * (bay.x - .65);
          float d = min(windowDistance(bay - vec2(.624,.533)), windowDistance(bay - vec2(.669,.533)));
          d = min(d, windowDistance(bay - vec2(.68,.639)));
          facade += vec3(1.7,.66,.18) * (1. - smoothstep(.4, 1., d)) * (uNight + .21*uDusk);
        }
        vec3 color = throughValley(facade, vWorld, vLayer);
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const skyline = new THREE.Mesh(buildSkylineGeometry(), material);
  landscapeLod(skyline);
  reflectInLake(skyline);
  scene.add(skyline);
  const planes = districts.slice(0, 2).map(([bearing, radius, height]) => {
    const a = THREE.MathUtils.degToRad(bearing);
    return new THREE.Vector4(Math.sin(a), -Math.cos(a), radius, height);
  });
  return { texture, planes };
}
