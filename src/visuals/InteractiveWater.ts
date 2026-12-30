import shoreWash from './ShoreWash.glsl?raw';
import { planet } from './Planet';
import skyRadiance from './SkyRadiance.glsl?raw';
import { shoreDistanceGrid } from './LakeBank';
import { cloudLight, cloudUniforms } from './CloudLight';
import { getBrushField } from './BrushField';
import { highlandWind } from './HighlandWind';
import * as THREE from 'three';
import type { SkylineReflection } from './RuinedSkyline';
import type { SandboxBody } from '../physics/PhysicsWorld';
import type { WeatherState } from '../core/Weather';
import { LakeReflection, reflectInLake } from './LakeReflection';

const MAX_RIPPLES = 8;
const MAX_CONTACTS = 6; // Three lake crates and up to three ice constructs.
const SPLASH_THRESHOLD = 1.16; // Wading footsteps reach 1.15.
const SPLASH_LIFETIME = 0.85;

// Identical displacements keep the floating leaves attached through impacts.
const WAVE_GLSL = `
  uniform float uTime;
  uniform vec2 uSwell;
  uniform vec4 uRipples[${MAX_RIPPLES}];
  uniform int uContactCount;
  uniform mat4 uToBox[${MAX_CONTACTS}];
  uniform vec4 uFrost[${MAX_CONTACTS}];
  uniform float uSurfaceY;
  float waveHeight(vec2 p, out vec2 vSlope, out float crest, out float iceEdge) {
    // Travel along the same prevailing wind as the grass. The integrated
    // phase accelerates continuously, without ageing the impact rings.
    vec2 axis = vec2(.8,-.6);
    vec2 crossDir = vec2(.24,-1.45);
    vec2 phase = vec2(dot(p,axis),dot(p,crossDir)) - uSwell.y*vec2(1.34,1.81);
    vec2 amplitude = vec2(.012,.005) + uSwell.x*vec2(.012,.007);
    float height = dot(sin(phase),amplitude);
    vec2 slopeWave = cos(phase)*amplitude;
    vSlope = slopeWave.x*axis + slopeWave.y*crossDir;
    crest = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (age >= 0.0 && age < 2.8 && r.w > 0.0) {
        vec2 radial = p - r.xy;
        float dist = length(radial);
        float delta = dist - age * 4.6;
        if (abs(delta) < 2.5) {
          float envelope = exp(-delta * delta * 0.98) * r.w * (1.0 - age / 2.8);
          float wave = cos(delta * 5.2) * envelope;
          height += 0.065 * wave;
          // Derivative of the modulated wave tilts both glints and sky reflection.
          float slope = -5.2 * sin(delta * 5.2) * envelope - 1.96 * delta * wave;
          vSlope += 0.065 * slope * radial / max(dist, 0.01);
          // A linear tent survives grid interpolation better than a
          // clipped cosine, keeping silhouettes circular at low angles.
          float peak = max(0.0, 1.0 - abs(delta) * 2.48)
                     + .46*max(0.,1.-abs(delta+.77)*3.4);
          crest += peak * envelope;
        }
      }
    }
    // Measure the advancing frost line in metres on the calm water plane.
    // Inverting the oriented box first keeps the edge attached to tilted ice.
    iceEdge = 2.;
    for (int i = 0; i < ${MAX_CONTACTS}; i++) {
      if (i >= uContactCount) break;
      vec4 ice = uFrost[i];
      if (ice.w <= 0.) continue;
      vec3 relative = (uToBox[i] * vec4(p.x,uSurfaceY,p.y,1.)).xyz;
      vec3 q = (abs(relative)-1.) * ice.xyz;
      float edge = length(max(q,0.)) + min(max(q.x,max(q.y,q.z)),0.);
      iceEdge = min(iceEdge, edge - ice.w);
    }
    float liquid = smoothstep(-.06,.26,iceEdge);
    vSlope *= liquid;
    crest *= liquid;
    return clamp(height, -0.06, 0.14) * liquid;
  }
`;

export interface WaterBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surfaceY: number;
}

/** The wave ring buffer also drives a short crown and a fan of falling drops.
 *  All simultaneous impacts share one mesh, hidden between splashes. */
function makeSpray(surface: THREE.ShaderMaterial, bounds: WaterBounds): THREE.Mesh {
  const strips = 24; // 8 curved sheets and 16 droplets per impact
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -1,0,0, 1,0,0, -1,.36,0, 1,.36,0, -1,.74,0, 1,.74,0, -1,1,0, 1,1,0,
  ], 3));
  geo.setIndex([0,1,2, 2,1,3, 2,3,4, 4,3,5, 4,5,6, 6,5,7]);
  geo.instanceCount = MAX_RIPPLES * strips;
  const { minX, maxX, minZ, maxZ, surfaceY } = bounds;
  geo.boundingSphere = new THREE.Sphere(
    new THREE.Vector3((minX+maxX)/2, surfaceY, (minZ+maxZ)/2),
    .5 * Math.hypot(maxX-minX, maxZ-minZ) + 4
  );
  const { uRipples, uTime, uSunColor, uSkyHorizon } = surface.uniforms;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uRipples, uTime, uSunColor, uSkyHorizon, uLevel: { value: surfaceY } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      uniform vec4 uRipples[${MAX_RIPPLES}];
      uniform float uTime, uLevel;
      varying vec2 vFoam;
      void main() {
        vec4 hit = uRipples[gl_InstanceID / ${strips}];
        float t = uTime - hit.z;
        if (hit.w <= ${SPLASH_THRESHOLD} || t < 0. || t >= ${SPLASH_LIFETIME}) {
          gl_Position = vec4(2., 2., 2., 1.);
          return;
        }
        float i = float(gl_InstanceID % ${strips});
        float seed = fract(sin(i*17.16 + hit.z) * 541.29);
        float force = smoothstep(${SPLASH_THRESHOLD}, 1.8, hit.w);
        float a = i*2.39996 + hit.z;
        float h = position.y;
        vec3 center = vec3(hit.x, uLevel, hit.y);
        if (i < 8.) {
          float u = min(1., t / (.29 + .11*seed));
          float height = 4.*u*(1.-u) * (.24+.40*seed) * (.56+.44*force);
          float theta = i*.7854 + hit.z + h*(seed-.5)*.32
                      + position.x * mix(.44,.012,h*(2.-h));
          vec2 dir = vec2(cos(theta),sin(theta));
          center.xz += dir * (.21 + 3.1*t + h*h*.28);
          center.y += h * height - .04;
          vFoam = vec2(h, (.38 + .55*h) * (1.-smoothstep(.48,1.,u)));
          gl_Position = projectionMatrix * viewMatrix * vec4(center,1.);
        } else {
          vec2 velocity = vec2(cos(a),sin(a)) * (1.52 + 2.02*fract(seed*5.7));
          float launch = (2.35 + 1.72*seed) * (.69 + .31*force);
          float height = t*(launch - 4.905*t);
          center.xz += velocity * (t+.09);
          center.y += height;
          vec4 mv = viewMatrix * vec4(center,1.);
          vec3 speed = vec3(velocity.x, launch - 9.81*t, velocity.y);
          vec2 axis = normalize((mat3(viewMatrix)*speed).xy + .0001);
          float size = (.022 + .027*seed) * (.68+.32*force);
          float width = 4.*h*(1.-h);
          mv.xy += size * (axis*(h-.5)*3.8 + vec2(-axis.y,axis.x)*position.x*width);
          vFoam = vec2(.62 + .38*h, smoothstep(0.,.105,height));
          gl_Position = projectionMatrix * mv;
        }
      }
    `,
    fragmentShader: `
      uniform vec3 uSunColor, uSkyHorizon;
      varying vec2 vFoam;
      void main() {
        vec3 light = .35*uSunColor + .65*uSkyHorizon;
        gl_FragColor = vec4(mix(vec3(.13,.67,.8),vec3(1.5,1.7,1.8),vFoam.x)*light,vFoam.y);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  mat.forceSinglePass = true;
  const spray = new THREE.Mesh(geo, mat);
  spray.name = 'Lake impact spray';
  spray.visible = false;
  spray.renderOrder = 1;
  return spray;
}

// Keep the gravel colour on the same XZ grid as the waves. Wave height
// never changes the footprint and no tessellated second floor is needed.
// Normalized bytes encode linear colours, just for the refracted component.
function sediment(grid: THREE.PlaneGeometry, shore: THREE.BufferAttribute) {
  const p = grid.getAttribute('position');
  const colors = new THREE.BufferAttribute(new Uint8Array(p.count*3),3,true);
  const peat = new THREE.Color(0x254747), jade = new THREE.Color(0x38aca1);
  const sand = new THREE.Color(0xfad68c), deep = new THREE.Color(0x205372);
  const c = new THREE.Color();
  for (let i=0; i<p.count; i++) {
    const edge = shore.getX(i);
    if (edge < 3.4) {
      const x = p.getX(i), z = p.getZ(i);
      const bar = .5+.5*Math.sin(x*1.3+z*.73+1.7*Math.sin(z*1.5-x*.64));
      c.lerpColors(jade,sand,bar*bar)
        .lerp(peat,1-THREE.MathUtils.smoothstep(edge,.1,.82))
        .lerp(deep,THREE.MathUtils.smoothstep(edge,.75+bar,2.35+bar));
    } else c.copy(deep);
    colors.setXYZ(i,c.r,c.g,c.b);
  }
  return colors;
}

/** Optically deep glacial water over the sandbox's flat wading floor. */
export class InteractiveWater {
  public readonly group = new THREE.Group();
  readonly reflection: LakeReflection;
  private readonly mat: THREE.ShaderMaterial;
  private readonly spray: THREE.Mesh;
  private sprayUntil = 0;
  private readonly ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, 0, 0));
  private readonly toBox = Array.from({ length: MAX_CONTACTS }, () => new THREE.Matrix4());
  private readonly frost = Array.from({ length: MAX_CONTACTS }, () => new THREE.Vector4(0,0,0,0));
  private contactState = new WeakMap<SandboxBody, { halfSize: THREE.Vector3; wetSince: number }>();
  private rippleCursor = 0;
  private elapsed = 0;

  constructor(private readonly bounds: WaterBounds, skyline?: SkylineReflection,
              optics = new THREE.Vector4(0,0,1,0)) {
    this.reflection = new LakeReflection(bounds);
    const w = bounds.maxX - bounds.minX;
    const d = bounds.maxZ - bounds.minZ;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;

    // The meadow reaches y=0 here. Keep the visible bed just above it so
    // the shore shows through, without moving the ground or the collider.
    const bed = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: 0x538881, roughness: 0.85 })
    );
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(cx, 0.008, cz);
    bed.receiveShadow = true;
    this.group.add(bed);
    this.addPebbles(w, d, cx, cz);

    // ~5 samples across a 1.2 m ripple wavelength. Evaluate waves and box
    // contacts per vertex; their cost stays bounded even at water level.
    const nx = Math.ceil(w*4), nz = Math.ceil(d*4);
    const geo = new THREE.PlaneGeometry(w, d, nx, nz);
    geo.rotateX(-Math.PI / 2);
    const shore = shoreDistanceGrid(w,d,nx,nz);
    geo.setAttribute('aShore',shore);
    geo.setAttribute('aBed',sediment(geo,shore));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        ...this.reflection.uniforms,
        ...cloudUniforms,
        uTime: { value: 0 },
        uCloudField: { value: getBrushField() },
        uTowers: { value: skyline?.texture ?? null },
        uPlanes: { value: skyline?.planes ?? [new THREE.Vector4(), new THREE.Vector4()] },
        uSkyHorizon: { value: new THREE.Color('#e8f2fc') },
        uSkyZenith: { value: new THREE.Color('#6db3f2') },
        uSunColor: { value: new THREE.Color('#fff9eb') },
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, -0.4).normalize() },
        uSkyOptics: { value: optics },
        uPlanet: planet,
        uSwell: { value: new THREE.Vector2() },
        uIslandCenter: { value: new THREE.Vector2(cx, cz) },
        uRipples: { value: this.ripples },
        uContactCount: { value: 0 },
        uToBox: { value: this.toBox },
        uFrost: { value: this.frost },
        uSurfaceY: { value: bounds.surfaceY },
        uRain: { value: 0 },
      },
      vertexShader: `
        attribute float aShore;
        attribute vec3 aBed;
        ${WAVE_GLSL}
        ${cloudLight}
        uniform sampler2D uCloudField;
        uniform float uMirrorWeight;
        uniform vec2 uIslandCenter;
        varying float vIceEdge, vShore;
        varying vec3 vBed;
        varying vec3 vWorldPos;
        varying vec2 vSlope;
        varying float vRippleCrest;
        varying float vBoxEdge;
        varying float vReflection;
        varying float vOpening, vCloudCover;

        // Coarse mirrored silhouettes without a second scene render.
        float hitsBox(vec3 origin, vec3 ray, vec3 halfSize) {
          vec3 inv = 1.0 / (ray + vec3(0.00001));
          vec3 mid = -origin * inv;
          vec3 span = halfSize * abs(inv);
          vec3 entry = mid - span;
          vec3 exitPt = mid + span;
          float nearHit = max(max(entry.x, entry.y), max(entry.z, 0.0));
          float farHit = min(min(exitPt.x, exitPt.y), exitPt.z);
          return smoothstep(0.0, 0.16, farHit - nearHit);
        }

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float crest;
          wp.y += waveHeight(wp.xz, vSlope, crest, vIceEdge);
          vShore = aShore;
          vBed = aBed;
          vWorldPos = wp.xyz;
          vOpening = cloudVisibility(uCloudField, wp.xyz);
          vRippleCrest = min(crest, 1.0);

          // Evaluate the surface in each floating box's local unit cube.
          // A tumbling ice block leaves a moving, angled waterline.
          vec3 N = normalize(vec3(-vSlope.x, 1.0, -vSlope.y));
          vec3 ray = reflect(normalize(wp.xyz - cameraPosition), N);
          // Trace the reflected sky separately from sunlight reaching the bed.
          // The full planar mirror already contains those same clouds.
          vCloudCover = 0.;
          if (uMirrorWeight < 1. && ray.y > .08) {
            float gap = cloudSkyGap(uCloudField, wp.xyz, ray);
            vCloudCover = (1. - gap) * smoothstep(.08, .34, ray.y);
          }
          vec3 local = wp.xyz - vec3(uIslandCenter.x, 0.0, uIslandCenter.y);
          vReflection = hitsBox(local - vec3(0.0, 0.8, 0.0), ray, vec3(3.5, 0.8, 3.5));
          float post = hitsBox(local - vec3(-2.6, 2.8, -2.6), ray, vec3(0.13, 1.3, 0.13));
          vReflection = max(vReflection, post);
          vBoxEdge = 2.0;
          for (int i = 0; i < ${MAX_CONTACTS}; i++) {
            if (i >= uContactCount) break;
            vec3 boxPos = (uToBox[i] * wp).xyz;
            vec3 q = abs(boxPos) - 1.0;
            if (dot(boxPos, boxPos) < 144.0) {
              vReflection = max(vReflection, hitsBox(boxPos, mat3(uToBox[i]) * ray, vec3(1.0)));
            }
            vBoxEdge = min(vBoxEdge, length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0));
          }
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        ${skyRadiance}
        ${shoreWash}
        uniform float uSurfaceY;
        ${highlandWind}
        uniform float uTime;
        uniform float uRain;
        uniform sampler2D uMirror;
        uniform mat4 uMirrorVP;
        uniform float uMirrorWeight;
        uniform sampler2D uTowers;
        uniform vec4 uPlanes[2];
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform vec2 uSwell;
        uniform sampler2D uCloudField;
        uniform vec2 uIslandCenter;

        varying float vIceEdge, vShore;
        varying vec3 vBed;
        varying vec3 vWorldPos;
        varying vec2 vSlope;
        varying float vRippleCrest;
        varying float vBoxEdge;
        varying float vReflection;
        varying float vOpening, vCloudCover;

        // A small number of angular cuts. Only evaluate inside the collar.
        // Each plate ends on one straight cut, the two nearest meet at a crack.
        vec3 crystals(vec2 p) {
          vec2 origin = floor(p), local = fract(p);
          float d = 4., nextD = 4., shade = 0., cut = 0.;
          for (int j=-1; j<=1; ++j) for (int i=-1; i<=1; ++i) {
            vec2 cell = vec2(i,j);
            vec2 seed = fract((cell+origin)*vec2(.2187,.3569));
            seed += dot(seed,seed.yx+19.7);
            vec2 offset = fract(seed*seed.x + seed.yx);
            vec2 delta = cell + .16 + .68*offset - local;
            float r = dot(delta,delta);
            if (r < d) {
              nextD = d;
              d = r;
              shade = offset.x;
              cut = dot(delta, offset-.5);
            } else nextD = min(nextD,r);
          }
          return vec3(cut,nextD-d,shade);
        }

        // Separate, world-locked capillary waves. A fresh centre each cycle,
        // with the entire ring kept inside its cell to avoid visible seams.
        vec3 rainRing(vec2 p, float clock, float pixel) {
          vec2 tile = floor(p);
          float phase = fract(dot(tile,vec2(.618,.413)));
          float tick = clock + phase;
          vec2 seed = fract((tile + floor(tick)*vec2(.7,-1.3)) * vec2(.127,.683));
          seed += dot(seed,seed.yx+15.9);
          vec2 d = fract(p)-.25-.5*fract(seed*seed.x+seed.yx);
          float r = length(d);
          float age = fract(tick);
          float wave = r-.018-(.158+.055*fract(seed.x))*age;
          float w = .018+min(.065,pixel*.35);
          float crest = 1.-smoothstep(0.,w,abs(wave));
          float trough = 1.-smoothstep(0.,w,abs(wave+.032));
          float fade = smoothstep(.0,.08,age) * (1.-smoothstep(.24,.93,age));
          vec2 dir = d/max(.004,r);
          float glint = .66 + .31*dot(dir,vec2(-.6,.8));
          return vec3(dir*.058,glint) * ((crest-.57*trough)*fade);
        }

        void main() {
          vec2 p = vWorldPos.xz;
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Wind streaks cross the reflection in world space. Filter the
          // fine ripples independently from the large waves and impacts.
          float footprint = length(fwidth(p));
          float resolved = 1.-smoothstep(.065,.41,footprint);
          float liquid = smoothstep(.08,.35,vIceEdge);
          float wind = uSwell.x, phase = uSwell.y;
          vec2 fetch = vec2(dot(p,vec2(.8,-.6)),dot(p,vec2(.6,.8)));
          vec2 warp = sin(p*vec2(1.6,1.9)+vec2(-1.1,1.2)*phase);
          vec2 crossWave = sin(vec2(5.,7.9)*p.yx+p*3.7-phase*1.5);
          vec2 capillary = sin(vec2(dot(fetch,vec2(11.,2.8)),dot(fetch,vec2(16.7,-5.4)))
                            - phase*vec2(3.8,4.2) + warp*2.2 + crossWave*1.26 + vSlope*12.);
          float gust = .5+.5*sin(gustLane(p,uTime) + warp.x*.35);
          vec2 brush = texture2D(uCloudField,(fetch-vec2(phase*.51,0.))*vec2(.067,.019)).rg-.5;
          capillary = (capillary + brush.yx * 1.23) * resolved * liquid;
          vec2 slope = vSlope + capillary * mix(.004,.017+.019*wind,gust);
          slope += vec2(.8,-.6)*brush.x*(.026+.034*wind)*liquid;
          float rain = uRain * smoothstep(.26,.46,vIceEdge) * (1.-smoothstep(.041,.19,footprint));
          float drops = 0.;
          if (rain > .001) {
            vec3 impact = rainRing(p*1.12,uTime*1.72,footprint);
            mat2 grid = mat2(.8,.6,-.6,.8);
            vec3 fine = rainRing(grid*p*1.63,uTime*2.31,footprint);
            impact += .67*vec3(fine.xy*grid,fine.z);
            slope += impact.xy * rain;
            drops = impact.z * rain;
          }
          // Short, irregular slashes ride on two longer swells. Both scales
          // are in lake space so the glints hold still during a camera pan.
          vec2 stria = mat2(.914,.406,-.406,.914)*p;
          vec4 comb = texture2D(uCloudField, stria*vec2(.112,.412) +
                          vec2(phase*.019,-phase*.108)+.024*warp);
          vec4 wash = texture2D(uCloudField, vec2(fetch.x*.030,fetch.y*.119)
                        -.019*phase+.021*crossWave);
          float riffle = (.84*comb.g+.31*wash.r-.54)*resolved*liquid;
          slope += vec2(.36,.86)*riffle*(.072+.087*wind)
                 + vec2(.86,-.36)*(wash.g-.5)*liquid*(.038+.065*wind);
          vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
          float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.6);

          // Distance to the rendered bank, including each little headland.
          // The island keeps its own square apron. Physics stays level.
          float island = length(max(abs(p - uIslandCenter) - 3.5, 0.0));
          float edge = min(vShore,island);
          float agitation = dot(capillary,vec2(.029,.021)) + vSlope.x*.68;
          float bed = max(0.,edge+agitation+.18*warp.x+.11*warp.y);
          // The gravel toe descends to the surveyed .008 m bed, then
          // absorption tends to cold blue towards the centre of the lake.
          float floorY=mix(uSurfaceY,.008,smoothstep(0.,2.25,bed));
          float column=waDepth(uSurfaceY,floorY);
          float depth = .58*smoothstep(.06,4.2,bed)+.42*smoothstep(.006,.14,column);
          float dusk = uSkyOptics.x, night = uSkyOptics.y;
          float light = 1.-night, day = max(0.,light-dusk);
          vec3 tint = mix(vec3(.115,.235,.41),vec3(1.),light);
          vec3 shallows = mix(vec3(.082,.213,.172), vec3(.046,.354,.267), day);
          // Dim refracted light, not the reflection of the sky or shore.
          float sunPatch = mix(1.,vOpening,light);
          float sparkle = mix(.20,1.25,sunPatch);
          vec3 water = mix(shallows, vec3(.013,.078,.132), depth) * tint;
          // Let shallow sand show in gaps between reflected clouds. The
          // glancing-angle reflection and the moving ice front stay on top.
          float shelf = (1.-smoothstep(.65,3.28,vShore)) * liquid;
          water = mix(water,vBed * tint * vec3(.81,1.,.86),shelf*(.31+.53*light));
          water += vec3(.002,.023,.025) * day * smoothstep(.36,.53,gust);

          // Submerged mineral shelves go from deep petrol to a luminous
          // green-blue where the bed slopes up. Keep cool cloud shadow.
          float sunlit=day*(1.-.76*uRain)*(.15+.85*sunPatch)*liquid;
          float sandBar=smoothstep(.26,.69,wash.r+.13*warp.x);
          vec3 reef=mix(vec3(.014,.24,.27),vec3(.036,.61,.487),sandBar);
          water=mix(water,reef,sunlit*(1.-.82*depth)*(.28+.26*wash.g));
          water+=sunlit*vec3(.008,.085,.091)*(.38+.87*wash.g)*(1.-shelf*.79);
          water *= mix(vec3(.38,.63,.81),vec3(1.12,1.09,1.02),sunPatch);

          // Two folded wave fronts form a moving net on the gravel. The
          // length of the underwater path separates jade shelves from deep blue.
          vec2 floorUV = p + slope*(.45+depth) + .065*uSunDir.xz*bed;
          vec2 grain = texture2D(uCloudField,floorUV*vec2(.23,.34)).rg-.5;
          water *= 1. + shelf * resolved * (.32*grain.x+.46*grain.y);
          vec2 fold = sin(floorUV*4.8 + warp.yx*1.57 + .41*crossWave);
          float caustic = 1.-smoothstep(.01,.25,abs(fold.x+fold.y+.27*warp.x));
          caustic *= (.53+.47*fold.x*fold.x) * resolved * liquid;
          water += uSunColor * sparkle * caustic * (.008+.155*light)*(1.-depth)*uSkyOptics.z;
          water *= 1. - vec3(.43,.18,.038)*depth*(.48+.52*fresnel);

          vec3 ray = reflect(-V,N);
          float reflectedY = clamp(ray.y,0.,1.);
          vec3 sky = vec3(0.);
          if (uMirrorWeight < 1.) {
            // Use the sky's continuous optical weights even during a spell
            // or an interrupted time change. A full mirror already has it.
            sky = skyRadiance(reflectedY,clamp(dot(ray,uSunDir),-1.,1.),
                              uSkyHorizon,uSkyZenith,uSunColor);
            sky = giant(sky,ray,uSunDir,uCloudField,3.);
            sky *= mix(vec3(1.),vec3(.52,.79,.93),day);
            vec3 bank = mix(uSkyHorizon,uSunColor,.35)*(.32+.64*light);
            sky = mix(sky,bank,.72*vCloudCover);
          }
          // Analytic fallback reuses the painted atlas on the light path.
          if (uMirrorWeight < 1.) for (int i = 1; i >= 0; --i) {
            vec4 plane = uPlanes[i];
            float alignment = dot(ray.xz,plane.xy);
            if (alignment < .25 || reflectedY <= .025) continue;
            float distanceToCard = (plane.z-dot(p,plane.xy))/alignment;
            vec3 hit = vWorldPos+distanceToCard*ray;
            vec2 q = vec2(.5 + dot(hit.xz,vec2(-plane.y,plane.x))/(.95*plane.w), (hit.y+6.)/plane.w);
            if (q.x < 0. || q.x > 1. || q.y > 1.) continue;
            float lod = 2. + 1.6 * smoothstep(.06, .42, footprint);
            vec4 paint = textureLod(uTowers, vec2((float(i)+.002+.996*q.x)/3., .012+.988*q.y), lod);
            vec3 tower = paint.rgb * uSunColor * .57 + vec3(.023,.06,.085)*tint;
            float veil = smoothstep(.04,.41,q.y) * exp(-distanceToCard * (i == 0 ? .002 : .004));
            veil *= smoothstep(.25,.37,alignment)*smoothstep(0.,.045,min(q.x,1.-q.x));
            sky = mix(sky,tower,veil*paint.a);
          }
          float reflection = smoothstep(0.2, 0.8, vReflection + agitation * 1.8);
          if (uMirrorWeight > 0.) {
            vec4 clip = uMirrorVP * vec4(vWorldPos, 1.);
            vec2 q = .5 + .5 * clip.xy / max(.001,clip.w);
            vec2 d = min(q,1.-q);
            // Project the difference between the perturbed and calm rays
            // through the mirror camera. Turning around reverses the shear.
            vec3 shift = ray - vec3(-V.x,V.y,-V.z);
            vec4 bend = uMirrorVP * vec4(shift,0.);
            vec2 distortion = clamp((bend.xy-(2.*q-1.)*bend.w)*.21,-.042,.042);
            vec3 mirror = texture2D(uMirror, q + distortion * smoothstep(.0,.05,min(d.x,d.y))).rgb;
            sky = mix(sky, mirror, uMirrorWeight);
            reflection *= 1. - .89*uMirrorWeight;
          }
          float glossWeight = .061+.72*fresnel+.12*uMirrorWeight;
          vec3 col = mix(water,sky,glossWeight);
          col = mix(col, vec3(0.015, 0.024, 0.031) * tint, reflection * 0.86);

          // A narrow broken trail on axis, broadening under low sun.
          // The planar mirror carries the disc; only the unresolved
          // glints survive at full mirror weight.
          vec2 sun = normalize(uSunDir.xz+vec2(.00001));
          float alignment = clamp(dot(-normalize(V.xz+vec2(.00001)),sun),0.,1.);
          float gold = dusk*pow(alignment,25.)*(1.-smoothstep(.35,.89,V.y));
          float gloss = clamp(dot(normalize(uSunDir+V),N),0.,1.);
          float streak = cos(dot(p,sun)*31.+1.85*warp.y+.6*crossWave.y-phase*4.1+vSlope.x*15.);
          float breakup = 1.13*streak+.35*capillary.x+.31*capillary.y+1.32*brush.y+.34*gust;
          float flecks = smoothstep(1.66,2.25,breakup)*liquid
                       * (1.-smoothstep(.04,.23,footprint));
          float path = pow(gloss, mix(930.,410.,wind));
          float glints = path*(.48+1.98*smoothstep(.12,1.62,breakup)*resolved)*(1.-.69*uMirrorWeight)
                       + pow(gloss,64.)*mix(.19,.074,day)+.12*gold;
          float reach = 1.-smoothstep(.16,.5,abs(V.y-uSunDir.y));
          glints += flecks*(.016*day+pow(alignment,13.)*(.16+.74*reach+.75*dusk+.27*wind));
          col += uSunColor * glints * (.55+.68*light) * sparkle
               * (1.-.96*reflection) * uSkyOptics.z;
          // Break the pale sky into long glancing strokes at a low angle.
          // The second, tighter crest sits on the sunward edge of a wave,
          // and drops out quickly at distance and under structures.
          float pale=smoothstep(.26,.82,comb.g+.22*wash.g-.14*crossWave.x);
          float slash=smoothstep(.63,.97,.77*comb.r+.21*pale+.42*comb.a);
          float teeth=smoothstep(-.21,.17,capillary.y)*smoothstep(.57,.95,.6*comb.g+.26*wash.g+.49*comb.a);
          float leafLight=liquid*resolved*(.31+.69*(1.-V.y))*(1.-reflection);
          float seaLane=.27+.68*smoothstep(.23,.64,wash.g+.31*brush.x);
          float flare=(slash*.59+teeth*.91)*seaLane*(.69+.61*gust);
          col += vec3(.74,1.,1.04)*flare*leafLight*(.08+.91*sunlit+.34*gold);
          col *= 1.+(.047*capillary.x+.096*(pale-.54))*leafLight;
          // Wet contact band, intermittent foam threads and bright ripple crests.
          col *= 0.52 + 0.48 * smoothstep(0.0, 0.47, edge);
          float surge = sin(phase*1.6+warp.x+.47*warp.y+edge*5.);
          float line = edge-.18-agitation-.083*warp.y+.077*surge;
          float laceEdge = 1.-smoothstep(.012,.063+.024*wind,abs(line));
          float backwash = 1.-smoothstep(.012,.045,abs(line-.135-.048*crossWave.x));
          // Fade the thin backwash first as the foam falls below a pixel.
          // Leave contact and impact rings independent.
          float shoreFoam = (.56*laceEdge+.24*backwash*resolved)*liquid
                          * smoothstep(-.26,.89,warp.y+.68*crossWave.x+brush.x+.38*wind)
                          * (.16+.84*resolved);
          float shore=waShoreWash(min(edge,vBoxEdge),column,phase*1.63+.98*warp.y,
            wash.g,footprint);
          shoreFoam=max(shoreFoam,.77*shore*liquid);
          float contact = 1.0 - smoothstep(0.05, 0.39, vBoxEdge + agitation * 1.5);
          float lace = smoothstep(-.75,1.,.77*crossWave.x+.62*warp.y+.47*capillary.y);
          float breaker = smoothstep(.36,.87,vRippleCrest + .17*lace + brush.y*.27);
          float rim = smoothstep(.13,.33,length(vSlope));
          float foam = clamp(shoreFoam + contact * (0.58 + capillary.y * 0.18)
                             + breaker * (.074+.35*lace+.26*rim)*(.73+.39*brush.y), 0., 1.);
          col = mix(col, vec3(0.86, 0.98, 1.0) * tint, foam);
          col *= 1. + .45*min(drops,0.);
          col += vec3(.27,.44,.56) * tint * max(drops,0.);
          float alpha = mix(.39,.98,clamp(depth+fresnel+foam+gold+reflection+.15*caustic+.19*shelf,0.,1.));
          if (vIceEdge < .26) {
            vec3 cell = crystals(p*1.46);
            float aa = clamp(.45*footprint,.009,.105);
            float front = vIceEdge + .45*cell.x + .14*(cell.z-.5);
            float frozen = 1.-smoothstep(-aa,aa,front);
            float crack = 1.-smoothstep(.004,.044+aa,cell.y);
            float lip = smoothstep(-.074-aa,-.024,front);
            vec3 ice = mix(vec3(.025,.27,.55),vec3(.18,.73,.91),cell.z);
            ice = mix(ice,vec3(1.06,1.35,1.47),max(lip,crack*.82));
            ice *= mix(vec3(.25,.42,.63),vec3(1.),light) * (.84+.16*sunPatch);
            col = mix(col,ice,frozen*.96);
            alpha = mix(alpha,.98,frozen);
          }
          // Keep wind crests from revealing the rectangular mesh on dry soil.
          gl_FragColor = vec4(col, alpha * smoothstep(-.11,.025,vShore));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    const waterMesh = new THREE.Mesh(geo, this.mat);
    waterMesh.position.set(cx, bounds.surfaceY, cz);
    this.group.add(waterMesh);
    this.addLilyPads(w, d, cx, cz);
    this.spray = makeSpray(this.mat, bounds);
    this.group.add(this.spray);
  }

  private addLilyPads(w: number, d: number, cx: number, cz: number): void {
    // A notch, an ochre center and a lifted, faceted lip catch the direct sun.
    const geo = new THREE.CircleGeometry(1, 14, 0.17, 5.94).rotateX(-Math.PI / 2);
    const rim = geo.attributes.position;
    const colors = [0.64, 0.52, 0.15];
    for (let i = 1; i < rim.count; i++) {
      rim.setY(i, 0.019 + Math.sin(i * 2.1) * 0.008);
      const tint = 0.9 + 0.1 * Math.sin(i * 2.1);
      colors.push(tint, tint, tint);
    }
    geo.computeVertexNormals();
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = shader => {
      for (const name of ['uTime','uSwell','uRipples','uContactCount','uToBox','uFrost','uSurfaceY']) {
        shader.uniforms[name] = this.mat.uniforms[name];
      }
      shader.vertexShader = WAVE_GLSL + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec2 slope;
        float crest, iceEdge;
        vec2 p = (instanceMatrix * vec4(position, 1.0)).xz;
        transformed.y += waveHeight(p, slope, crest, iceEdge);
      `);
    };
    const leaves = new THREE.InstancedMesh(geo, material, 192);
    const tint = new THREE.Color();
    const shade = new THREE.Color(0x86a450), sun = new THREE.Color(0xe6ee68);
    const pose = new THREE.Object3D();
    let seed = 279;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    leaves.count = 0;
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const count = 32 + Math.floor(random() * 16);
      const patch: { x: number; z: number; r: number }[] = [];
      for (let i = 0; i < 100 && patch.length < count; i++) {
        const r = 0.09 + random() * 0.22;
        const x = dx * (w / 2 - 0.4 - random() * 4.6);
        const z = dz * (d / 2 - 0.4 - random() * 3.8);
        if (patch.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + r) ** 2)) continue;
        patch.push({ x, z, r });
        pose.position.set(cx + x, this.bounds.surfaceY + 0.009 + 0.006 * random(), cz + z);
        pose.scale.set(r, 1, r * 0.86);
        pose.rotation.y = Math.PI * 2 * random();
        pose.updateMatrix();
        leaves.setMatrixAt(leaves.count, pose.matrix);
        tint.lerpColors(shade, sun, random() ** 2);
        leaves.setColorAt(leaves.count++, tint);
      }
    }
    leaves.receiveShadow = true;
    this.group.add(leaves);
  }

  private addPebbles(w: number, d: number, cx: number, cz: number): void {
    const pebbles = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.48 }),
      480
    );
    const pose = new THREE.Object3D();
    const tones = [0x647e83, 0x385c67, 0xa4afa7, 0xc2b091, 0x91a8a5].map(hex => new THREE.Color(hex));
    let seed = 1879;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < pebbles.count; i++) {
      const alongX = i % 2 === 0;
      const side = i % 4 < 2 ? 1 : -1;
      const offset = 0.28 + random() ** 2 * 3.1;
      const x = alongX ? (random() - 0.5) * (w - 0.6) : side * (w / 2 - offset);
      const z = alongX ? side * (d / 2 - offset) : (random() - 0.5) * (d - 0.6);
      const size = 0.055 + random() ** 2 * 0.18;
      pose.position.set(cx + x, 0.023, cz + z);
      pose.rotation.y = random() * Math.PI;
      pose.scale.set(size, size * 0.27, size * (0.5 + random() * 0.4));
      pose.updateMatrix();
      pebbles.setMatrixAt(i, pose.matrix);
      pebbles.setColorAt(i, tones[Math.floor(random() * tones.length)]);
    }
    this.group.add(pebbles);
  }

  public reset(): void {
    for (const ripple of this.ripples) ripple.w = 0;
    this.spray.visible = false;
    this.sprayUntil = 0;
    this.mat.uniforms.uContactCount.value = 0;
    this.contactState = new WeakMap();
    for (const edge of this.frost) edge.w = 0;
  }

  public setWeather(weather: WeatherState): void {
    this.mat.uniforms.uRain.value = weather.rain;
    this.mat.uniforms.uSwell.value.x = weather.wind;
  }

  /** Read only the rendered pose after physics synchronization; never alter buoyancy. */
  public syncContacts(bodies: readonly SandboxBody[]): void {
    let count = 0;
    const { minX, minZ, maxX, maxZ, surfaceY } = this.bounds;
    for (const body of bodies) {
      if (body.state.destroyed || !body.state.traits.has('Buoyant')) continue;
      const { position, quaternion } = body.mesh;
      let state = this.contactState.get(body);
      if (!state) {
        reflectInLake(body.mesh);
        const half = body.collider.halfExtents();
        state = { halfSize: new THREE.Vector3(half.x, half.y, half.z), wetSince: -1 };
        this.contactState.set(body, state);
      }
      const { x, y, z } = position;
      const transform = this.toBox[count].compose(position, quaternion, state.halfSize);
      const m = transform.elements;
      // Project all three oriented half-axes onto world Y for the true bottom.
      const radiusY = Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9]);
      const wet = x >= minX && x <= maxX && z >= minZ && z <= maxZ && Math.abs(y-surfaceY) <= radiusY;
      if (wet) {
        if (state.wetSince < 0) {
          state.wetSince = this.elapsed;
          this.addRipple(x, z, 0.72 + Math.abs(body.prevVel.y) * 0.13);
        }
        const half = state.halfSize;
        const width = body.isIceConstruct
          ? .08 + .33*THREE.MathUtils.smoothstep(this.elapsed-state.wetSince,0,.42) : 0;
        this.frost[count].set(half.x, half.y, half.z, width);
        transform.invert();
        count++;
      } else state.wetSince = -1;
      if (count === MAX_CONTACTS) break;
    }
    this.mat.uniforms.uContactCount.value = count;
  }

  public addRipple(worldX: number, worldZ: number, strength = 1.0): void {
    if (
      worldX < this.bounds.minX ||
      worldX > this.bounds.maxX ||
      worldZ < this.bounds.minZ ||
      worldZ > this.bounds.maxZ
    ) {
      return;
    }
    if (strength > SPLASH_THRESHOLD) {
      // A skill impact and its spawned ice can report the same entry.
      for (const r of this.ripples) {
        if (r.w > SPLASH_THRESHOLD && this.elapsed - r.z < .09 &&
            (r.x-worldX)**2 + (r.y-worldZ)**2 < .25) {
          r.w = Math.min(1.8, Math.max(r.w, strength));
          return;
        }
      }
      this.spray.visible = true;
      this.sprayUntil = this.elapsed + SPLASH_LIFETIME;
    }
    this.ripples[this.rippleCursor].set(worldX, worldZ, this.elapsed, Math.min(1.8, strength));
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
  }

  public update(
    dt: number,
    skyHorizon: THREE.Color,
    skyZenith: THREE.Color,
    sunColor: THREE.Color,
    sunDir: THREE.Vector3
  ): void {
    this.elapsed += dt;
    this.spray.visible = this.elapsed < this.sprayUntil;
    this.mat.uniforms.uTime.value = this.elapsed;
    const swell = this.mat.uniforms.uSwell.value as THREE.Vector2;
    swell.y += dt * (1 + .65*swell.x);
    this.mat.uniforms.uSkyHorizon.value.copy(skyHorizon);
    this.mat.uniforms.uSkyZenith.value.copy(skyZenith);
    this.mat.uniforms.uSunColor.value.copy(sunColor);
    this.mat.uniforms.uSunDir.value.copy(sunDir);
  }
}
