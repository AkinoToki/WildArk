import { canopyLight } from './CanopyLight';
import { treeline } from './Treeline';
import { cloudLight, cloudUniforms, moveClouds, setCloudLight } from './CloudLight';
import skyRadiance from './SkyRadiance.glsl?raw';
import cloudscape from './Cloudscape.glsl?raw';
import { DRY, type WeatherState } from '../core/Weather';
import { createWindbreak } from './Windbreak';
import * as THREE from 'three';
import { addRuinedSkyline, type SkylineReflection } from './RuinedSkyline';
import { reflectInLake } from './LakeReflection';
import valleyAir from './ValleyAir.glsl?raw';
import { getBrushField } from './BrushField';
import { buildEscarpments, escarpmentFragment } from './Escarpments';

export interface SkyPalette {
  zenith: THREE.Color;
  horizon: THREE.Color;
  groundBounce: THREE.Color;
  sunPos: THREE.Vector3;
  sunColor: THREE.Color;
  cloudTint: THREE.Color;
  dusk: number;
  night: number;
}

// Tileable value noise, baked once. The sky and two belts of mountain mist
// can drift at different rates without evaluating noise octaves per pixel.
function cloudNoise(): THREE.DataTexture {
  const side = 256;
  const density = new Float32Array(side * side);
  let seed = 472;
  for (let cells = 4; cells <= 128; cells *= 2) {
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      lattice[i] = seed / 4294967296 - 0.5;
    }
    const sample = (x: number, y: number) => lattice[(y % cells) * cells + x % cells];
    const fade = (n: number) => THREE.MathUtils.smoothstep(n % 1, 0, 1);
    const weight = 0.84 * Math.pow(4 / cells, 0.8);
    for (let i = 0; i < density.length; i++) {
      const u = i % side * cells / side;
      const v = Math.floor(i / side) * cells / side;
      const x = Math.floor(u), y = Math.floor(v);
      const a = THREE.MathUtils.lerp(sample(x, y), sample(x + 1, y), fade(u));
      const b = THREE.MathUtils.lerp(sample(x, y + 1), sample(x + 1, y + 1), fade(u));
      density[i] += THREE.MathUtils.lerp(a, b, fade(v)) * weight;
    }
  }
  const data = Uint8Array.from(density, n => THREE.MathUtils.clamp(127 + n * 255, 0, 255));
  const tex = new THREE.DataTexture(data, side, side, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Two continuous irregular ridgelines, seen from the inside. The first row
// intersects the underside of the rolling terrain beyond the playable area.
export function buildRidges(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const segments = 640;
  const rows = 8;
  for (const far of [false, true]) {
    const start = positions.length / 3;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      for (let i = 0; i < segments; i++) {
        const a = i * Math.PI * 2 / segments;
        const b = a + (far ? 0.74 : 0) + Math.sin(a * 9) * (1 - t) * 0.08;
        const foothill = Math.sin(b * 4 + 2) * 5 + Math.sin(b * 11) * 2;
        const crest = 1 - Math.abs(Math.sin(7 * b + 0.8 * Math.sin(b * 5 + 0.1)));
        const edge = Math.sin(b * 31 + t) * 3 + Math.sin(b * 65 + 2) * 1.5 + Math.sin(b * 117) + .79 * Math.sin(b * 211 + 2*t);
        // High spurs frame the northern pass. Keep the gap below the
        // descending sun open, with overlapping shoulders on either side.
        const spur = .5 + .5 * Math.cos(5*a - .55 + Math.sin(3*a)*.6);
        const ridge = (far ? 31 + 13*spur + crest*(16 + 9*spur) : 14 + crest*13 + 4*spur) + foothill + edge;
        const saddle = THREE.MathUtils.smoothstep(Math.cos(a + (far ? .61 : .48)),.946,.998);
        const y = ridge * (1 - .38*saddle);
        const r = (far ? 137 + t * 51 : 95 + t * 32) + (foothill + edge) * t;
        positions.push(r * Math.sin(a), THREE.MathUtils.lerp(-19, y, t), -r * Math.cos(a));
        if (j > 0) {
          const u = start + (j - 1) * segments + i;
          const v = start + (j - 1) * segments + (i + 1) % segments;
          indices.push(u, v, u + segments, v, v + segments, u + segments);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

const skyUniforms = `
  uniform sampler2D uNoise, uPigment;
  uniform float uTime, uDusk, uNight;
  uniform vec3 uHorizon, uZenith, uGround, uSunDir, uSunColor, uCloud;
`;

// The same weather vector is shared with ValleyAir.glsl, which is also
// compiled by the separate skyline material.
const weatherUniforms = skyUniforms + cloudLight + 'uniform vec4 uWeather;\n';
const skyFragment = weatherUniforms + skyRadiance + cloudscape;

const ridgesFragment = skyUniforms + cloudLight + valleyAir + `
  varying vec3 vWorld;
  void main() {
    vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float sun = clamp(0.50 + dot(normal, normalize(vec3(uSunDir.x, 0.55, uSunDir.z * 0.4))), 0.0, 1.0);
    sun *= .56 + .44*cloudVisibility(uPigment,vWorld);
    float farRidge = smoothstep(134.0, 158.0, length(vWorld.xz));
    float noise = texture2D(uNoise, vWorld.xz * 0.036).r;
    float ledge = texture2D(uNoise, vWorld.xz * .085 + .021*vWorld.y).r;
    float line = vWorld.y + normal.y * 8.0 + noise * 10.0 + ledge * 9.;
    float snow = smoothstep(55., 59., line) * farRidge;
    vec3 face = mix(vec3(.043,.064,.105), vec3(.107,.15,.219), farRidge);
    face *= mix(vec3(1.0), vec3(0.75,0.35,0.54), uDusk);
    face *= 1.0 - uNight * 0.91;
    // North faces retain blue rock between the warm exposed snowfields.
    vec3 cap = uCloud * (.18 + .59 * sun) + uZenith * .26;
    vec3 rock = mix(face * (0.65 + 0.6 * sun) + uSunColor * sun * 0.054, cap, snow);
    vec2 panel = vec2(dot(vWorld.xz,vec2(.61,.77)),vWorld.y-vWorld.z*.18);
    vec4 gouache = texture2D(uPigment, panel / vec2(55.,80.));
    rock *= .78 + .32*gouache.g + .14*gouache.b;
    rock += .19*uCloud * gouache.a * smoothstep(.48,.73,gouache.r);
    vec3 col = throughValley(rock, vWorld, 1.09 + 1.68 * farRidge);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const mistFragment = weatherUniforms + `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    float outer = step(120.0, length(vWorld.xz));
    vec2 uv = vUv * vec2(4.0 + outer, 1.15) + outer * vec2(0.22, 0.7);
    uv.x -= (uTime + 2.1*uWeather.w) * (0.005 - 0.002 * outer);
    float base = texture2D(uNoise, uv).r;
    float detail = texture2D(uNoise, uv * 3.0 + vec2(.002*uTime,0.)).r;
    float density = base + .31*(detail-.5);
    float layer = 12. + outer*5. + 2.4*sin(uv.x*6.28318) + 4.*(detail-.5);
    float low = 1. - smoothstep(.10, 1., abs(vWorld.y - layer) / 7.);
    // A second long, broken ribbon crosses the buildings at mid-height.
    float h = 25. + outer*6. + 3.*sin(uv.x*3.14159*2.) + (density-.5)*4.;
    float high = 1. - smoothstep(.0, 1., abs(vWorld.y-h)/(3.+4.*detail));
    float alpha = low*smoothstep(.23,.75,density) + high*smoothstep(.21,.77,density);
    float sun = pow(max(0.,dot(normalize(vWorld-cameraPosition),uSunDir)),7.);
    vec3 col = mix(uHorizon,uCloud,.51) * (.63 + .56*density);
    col += uSunColor * (.16+.39*uDusk) * sun * (1.-uNight);
    float day = 1. - uDusk - uNight;
    // Project the moving cloud field along the sun vector onto both banks.
    // The streaks stay aligned when the player flies above the treeline.
    float beam = cloudVisibility(uPigment,vWorld);
    col *= .69+.31*beam;
    float reach = smoothstep(0.,12.,vWorld.y)*(1.-smoothstep(38.,71.,vWorld.y));
    // At this distance the shaded valley floor carries the broad wash.
    // A second, higher-frequency opening picks out slanting shafts of light.
    vec2 cut = cloudColumn(vWorld) - cloudDrift();
    float slit = smoothstep(.39,.71,textureLod(uNoise, cut/57.,2.).r);
    float shafts = (day + .68*uDusk) * beam * reach * (.027+.13*sun+.21*slit*sun);
    shafts *= (1.-.77*uWeather.x) * (1.+.45*uWeather.y);
    alpha *= 1. + .40*uWeather.x + .32*uWeather.y;
    col += (uCloud+.42*uSunColor)*shafts;
    gl_FragColor = vec4(col, min(.86,alpha * (.58-.21*day) + shafts));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Thin banks of low drifting haze separate the cliff foot from the
// meadow. Fade by travel length, so flying through a shell has no hard cut.
const valleyFragment = weatherUniforms + `
  #include <packing>
  uniform sampler2D uSunDepth;
  uniform mat4 uWorldToSun;
  uniform float uHazeShadow;
  varying vec3 vWorld;

  float sunWindow(vec3 p) {
    float z = unpackRGBAToDepth(texture2D(uSunDepth,p.xy));
    return smoothstep(p.z-.015,p.z+.002,z);
  }
  // The piers cut the light in the vapour too. Approximate the visible
  // portion of a thin bank with three taps through the sun's shadow map.
  float pierLight(vec3 ray) {
    if (uHazeShadow <= 0.) return 1.;
    vec3 p = (uWorldToSun * vec4(vWorld,1.)).xyz;
    vec3 edge = abs(p*2.-1.);
    float fade = smoothstep(.82,.98,max(edge.x,max(edge.y,edge.z)));
    vec3 stepSun = mat3(uWorldToSun) * ray * 1.3;
    float vis = .5*sunWindow(p) + .25*(sunWindow(p+stepSun)+sunWindow(p-stepSun));
    return mix(1.,vis,(1.-fade)*.78*uHazeShadow);
  }
  void main() {
    vec3 v = vWorld - cameraPosition;
    vec3 dir = normalize(v);
    vec2 uv = (vWorld.xz + vWorld.y * vec2(1.6, 1.1)) * .009;
    uv -= vec2(uTime*.003,0.) + vec2(.009,-.006)*uWeather.w;
    float detail = texture2D(uNoise, uv*3.8).r;
    float density = texture2D(uNoise, uv).r + .17*detail;
    float h = vWorld.y / (7. + 11. * density);
    float fog = (1. - smoothstep(.08, 1., h)) * smoothstep(0., .85, density);
    float phase = pow(max(0., dot(dir, uSunDir)), 8.);
    vec3 mist = mix(uHorizon, uCloud, .34) + uSunColor * (.06 + .5 * phase) * (1. - uNight);
    // Narrow openings in the canopy pick out the upper mist. Project the
    // same moving light as the distant banks, fading before the shell ends.
    float light = cloudVisibility(uPigment,vWorld);
    mist *= mix(vec3(.76,.85,.99),vec3(1.09,1.07,1.),light);
    float beam = light * smoothstep(1.,7.,vWorld.y) * (1.-smoothstep(15.,24.,vWorld.y));
    vec2 cut = cloudColumn(vWorld) - cloudDrift();
    // A projected sample makes the vapour follow the moving breaks
    // above the ravine as the sun moves, independent of camera heading.
    float slit = smoothstep(.41,.70,textureLod(uNoise,cut/54.,2.).r);
    float windowLight = pierLight(dir);
    float shaft = beam * windowLight * (.29+.71*slit) * (1.-uNight) * (1.-.85*uWeather.x);
    mist += uSunColor * (.32+.96*phase) * shaft;
    float alpha = fog * (.12 + .18 * phase) + shaft * (.105 + .38*phase);
    vec2 band = vWorld.xz*.027 - uTime*vec2(.006,-.003);
    float drift = texture2D(uNoise,band).r;
    float bank = smoothstep(1.,4.,vWorld.y) * (1.-smoothstep(5.,15.,vWorld.y+6.*(drift-.5)));
    float backlit = smoothstep(.23,.92,dot(dir,uSunDir));
    float glade = (1.-uNight)*backlit*(1.-.75*uWeather.x);
    float low = bank * (.17+.31*density);
    float rim = shaft * .31*backlit;
    // The sun window travels with the clouds. A second, narrower stroke
    // catches the suspended mist along one edge of the same gap.
    float streak = smoothstep(.42,.93,slit) * backlit * shaft * (1.-uDusk);
    mist += vec3(.80,.58,.27)*streak;
    alpha += .17*streak;
    mist += uSunColor * glade * (.28+.72*light) * windowLight;
    mist *= mix(vec3(.51,.62,.79),vec3(1.),windowLight);
    alpha *= mix(.56,1.,windowLight);
    alpha += glade * (low + rim) * smoothstep(40.,62.,length(vWorld.xz));
    // A broken blanket of cooler mist lies below the moving sun shafts.
    // Keep the cloud tops distinct so tall structures emerge in silhouette.
    float altitude = 2. + 7.*density + 2.*detail;
    float cluster = smoothstep(.21,.81,density+.24*(detail-.5));
    float ribbon = 1.-smoothstep(.09,1.,abs(vWorld.y-altitude)/(2.7+4.3*cluster));
    float veil = uWeather.y * (.36*fog + .46*ribbon*cluster);
    mist += uCloud * beam * veil * (1.4-uNight);
    alpha += veil + uWeather.x * fog * .17;
    // Keep overlapping bright banks below the bloom threshold. Compress
    // only the peak, preserving the warm/cool balance at the edge of a shaft.
    float peak = max(mist.r,max(mist.g,mist.b));
    float excess = max(0.,peak-.84);
    mist *= 1.-excess*excess/((excess+.29)*max(peak,.001));
    // Offscreen GI+ composites in linear light before ACES. The same
    // opacity in display space would obscure the far side of the viaduct.
    #ifndef TONE_MAPPING
      alpha *= .63;
    #endif
    gl_FragColor = vec4(mist, min(alpha,.71) * smoothstep(7.,34.,length(v)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// A small flock crossing the far viaduct gives the towers a scale cue.
// The two wing sections fold independently between short gliding intervals.
function cliffSwifts(uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,.11, 0,0,-.2,
    -.28,.07,.065, -.33,.055,-.075, -.67,0,-.18,
     .28,.07,.065,  .33,.055,-.075,  .67,0,-.18,
  ],3));
  geometry.setIndex([0,1,2, 2,1,3, 2,3,4, 0,5,1, 5,6,1, 5,7,6]);
  geometry.instanceCount = 9;
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms,
    vertexShader: `
      uniform float uTime;
      void main() {
        float n = float(gl_InstanceID);
        float a = uTime*.134 + .088*n + .03*cos(n*17.);
        float flutter = .5+.5*sin(1.61*uTime+n);
        float flap = sin(11.*uTime+n*4.)*smoothstep(.2,.7,flutter);
        vec3 p = position;
        p.y += abs(p.x)*(.15+flap*.57) - smoothstep(.35,.64,abs(p.x))*.105*cos(11.*uTime+n*4.);
        p.y += p.x * .33 * sin(a*2.);
        vec3 offset = vec3(sin(n*7.4)*3., cos(n*5.)*1.5+sin(a*3.), cos(n*1.3)*2.2);
        vec3 dir = vec3(-sin(a),0.,cos(a));
        vec3 radial = vec3(dir.z,0.,-dir.x);
        vec3 world = vec3(-42.,22.,-49.) + offset + radial*(16.+p.x) + dir*p.z;
        world.y += p.y;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      uniform vec3 uHorizon;
      void main() {
        gl_FragColor = vec4(.13*uHorizon,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const flock = new THREE.Mesh(geometry, material);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-42,22,-49),22);
  return flock;
}

export class EnvironmentBackdrop {
  private readonly shafts: ReturnType<typeof canopyLight>;
  private readonly slopes = buildEscarpments();
  treeline(spring: THREE.BufferGeometry) {
    return treeline(this.slopes, spring, this.uniforms, skyUniforms + cloudLight + valleyAir);
  }
  readonly skyline: SkylineReflection;
  // Shared by reference, so a weather transition or a temporary dry PMREM
  // capture never leaves the visible lake on a different sky.
  readonly optics = new THREE.Vector4(0,0,1,0);
  readonly reflectionScene = new THREE.Scene();
  private readonly uniforms = {
    ...cloudUniforms,
    uFine: { value: true },
    uSkyOptics: { value: this.optics },
    uNoise: { value: cloudNoise() },
    uPigment: { value: getBrushField() },
    uTime: { value: 0 },
    uWeather: { value: new THREE.Vector4(0,0,0,0) },
    uDusk: { value: 0 },
    uNight: { value: 0 },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3() },
    uSunColor: { value: new THREE.Color() },
    uCloud: { value: new THREE.Color() },
  };

  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight) {
    this.skyline = addRuinedSkyline(scene, this.uniforms);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vRay;
        void main() {
          vRay = position;
          vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = clip.xyww;
        }
      `,
      fragmentShader: skyFragment,
    }));
    // Pin the sky at infinity. Rendering after opaque objects skips hidden sky pixels.
    sky.frustumCulled = false;
    sky.renderOrder = 999;
    reflectInLake(sky);
    scene.add(sky);
    this.reflectionScene.add(sky.clone());

    const vertexShader = `
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }
    `;
    const shelves = new THREE.Mesh(this.slopes, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute float turf, shelter;
        varying float vShelter;
        varying float vTurf;
        varying vec3 vWorld;
        void main() {
          vTurf = turf;
          vShelter = shelter;
          vWorld = position;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
        }`,
      fragmentShader: skyUniforms + cloudLight + valleyAir + escarpmentFragment,
    }));
    reflectInLake(shelves);
    const ridges = new THREE.Mesh(buildRidges(), new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader, fragmentShader: ridgesFragment, side: THREE.DoubleSide,
    }));
    reflectInLake(ridges);
    scene.add(ridges, shelves, cliffSwifts(this.uniforms), createWindbreak(this.uniforms));
    const mist = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader, fragmentShader: mistFragment,
      side: THREE.BackSide, transparent: true, depthWrite: false,
    });
    const valley = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uSunDepth:{ value:null }, uWorldToSun:{ value:sun.shadow.matrix },
        uHazeShadow:{ value:0 } },
      vertexShader, fragmentShader: valleyFragment,
      side: THREE.BackSide, transparent: true, depthWrite: false,
    });
    // Three allocates this target lazily during the first shadow pass.
    valley.onBeforeRender = () => {
      const map = sun.shadow.map?.texture;
      valley.uniforms.uSunDepth.value = map ?? null;
      valley.uniforms.uHazeShadow.value = map && this.uniforms.uFine.value
        ? (1 - this.uniforms.uNight.value) * (1 - this.uniforms.uWeather.value.x) : 0;
    };
    this.shafts = canopyLight(valley.uniforms);
    this.shafts.material.onBeforeRender = valley.onBeforeRender;
    scene.add(this.shafts);
    for (const radius of [151, 85, 64, 45]) {
      const height = radius > 80 ? 72 : 24;
      const bank = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 64, 1, true), radius > 80 ? mist : valley);
      bank.position.y = height / 2;
      bank.renderOrder = -radius;
      if (radius > 80) reflectInLake(bank);
      scene.add(bank);
    }
  }

  private updateShafts() {
    const u = this.uniforms;
    this.shafts.visible = u.uFine.value && u.uNight.value < .90 && u.uWeather.value.x < .99;
  }

  setCloudDetail(fine: boolean) {
    this.uniforms.uFine.value = fine;
    this.updateShafts();
  }

  setLight(p: SkyPalette, weather: Readonly<WeatherState> = DRY): void {
    const u = this.uniforms;
    u.uZenith.value.copy(p.zenith);
    u.uHorizon.value.copy(p.horizon);
    u.uGround.value.copy(p.groundBounce);
    u.uSunDir.value.copy(p.sunPos).normalize();
    u.uSunColor.value.copy(p.sunColor);
    setCloudLight(u.uSunDir.value, weather.rain, p.night);
    u.uCloud.value.copy(p.cloudTint);
    u.uDusk.value = p.dusk;
    u.uNight.value = p.night;
    const clear = (1-weather.rain) * (1-.33*weather.mist);
    // The wet field outlasts a shower. A bow needs returning sunlight as
    // well as droplets, so both steady rain and a dry bank suppress it.
    const bow = THREE.MathUtils.smoothstep(weather.wet - weather.rain, .05, .72) * clear * (1-p.night) ** 3;
    this.optics.set(p.dusk, p.night, clear, bow);
    u.uWeather.value.set(weather.rain, weather.mist, weather.wind, u.uWeather.value.w);
    this.updateShafts();
  }

  update(seconds: number): void {
    const { uWeather, uTime } = this.uniforms;
    uWeather.value.w += (seconds-uTime.value) * uWeather.value.z;
    uTime.value = seconds;
    moveClouds(seconds, uWeather.value.w);
  }
}
