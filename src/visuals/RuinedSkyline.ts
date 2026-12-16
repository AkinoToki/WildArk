import * as THREE from 'three';
import ruinsUrl from '../assets/HighriseRuins.webp?inline';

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

// Three independent, orthographic matte paintings share one RGBA atlas.
// Use world-fixed, inward-facing billboards. Rotation in place does not
// swivel an entire city, but changing altitude reveals the second ridge.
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
        float valley = exp(-.077 * max(0., height - 5. - 13.*cloud));
        float air = 1. - exp(-distanceToEye * (.00135 + .0013*vLayer + .009*valley));
        float sun = smoothstep(.06,.66,dot(paint.rgb,vec3(.26,.64,.10)));
        vec3 shade = mix(vec3(.70,.86,1.04), vec3(.69,.38,.52), uDusk);
        vec3 facade = paint.rgb * mix(shade, 1.35*uSunColor, sun);
        facade = mix(facade, paint.rgb*vec3(.052,.107,.215), uNight);
        vec3 haze = mix(uHorizon,uZenith,.20+.17*uDusk);
        float glow = exp(-.038*abs(height - 17.)) * (.18+.26*cloud);
        haze += glow * uSunColor * (1.-uNight);
        vec3 color = mix(facade, haze, air) + uSunColor*phase*.19*(1.-uNight);
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const positions: number[] = [], uv: number[] = [], layers: number[] = [], index: number[] = [];
  for (const [bearing, radius, height, tile, layer] of districts) {
    const a = bearing * Math.PI / 180, start = layers.length;
    for (let i = 0; i < 4; ++i) {
      const u = i % 2, v = i >> 1;
      const offset = (u - .5) * height * .95;
      positions.push(radius * Math.sin(a) + offset * Math.cos(a),
        -6 + height * v, -radius * Math.cos(a) + offset * Math.sin(a));
      // Half-texel guard for the three square paintings. Bury bases in the ridge.
      uv.push((tile + .002 + .996 * u) / 3, .012 + .988 * v);
      layers.push(layer);
    }
    index.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('distanceLayer', new THREE.Float32BufferAttribute(layers, 1));
  geo.setIndex(index);
  scene.add(new THREE.Mesh(geo, material));
  const planes = districts.slice(0, 2).map(([bearing, radius, height]) => {
    const a = THREE.MathUtils.degToRad(bearing);
    return new THREE.Vector4(Math.sin(a), -Math.cos(a), radius, height);
  });
  return { texture, planes };
}
