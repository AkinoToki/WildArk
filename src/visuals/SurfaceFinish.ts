import * as THREE from 'three';
import { fieldWeather, fieldHorizon, rainAccess, rainRoof } from './WeatherGround';
import { getBrushField } from './BrushField';
import finish from './SurfaceFinish.glsl?raw';

const urls = import.meta.glob<string>('../assets/textures/pbr/*/*.webp', {
  eager: true, query: '?url', import: 'default',
});

const materials = {
  concrete: 'concrete_weathered',
  paving: 'stone_steps',
  slate: 'originium_cliff',
  steel: 'rusted_steel',
} as const;
type Tile = keyof typeof materials;
type Finish = Tile | 'transit';
const maps = ['albedo','normal','orm'] as const;
const uniform = () => ({ value: null as THREE.Texture | null });
function tile() {
  return { albedo: uniform(), normal: uniform(), orm: uniform(), amount: {value:0} };
}
const bank = { concrete:tile(), paving:tile(), slate:tile(), steel:tile() };
const tiles = Object.values(bank);
let loading: Promise<void> | undefined;

// The title only needs the painted base. Install each complete triplet in
// place, sharing the same uniforms across resets, the lake and the main view.
export function prepareSurfaces(): Promise<void> {
  if (loading) return loading;
  const loader = new THREE.TextureLoader();
  const load = async (key: Tile) => {
    const data = await Promise.allSettled(maps.map(async name => {
      const tex = await loader.loadAsync(urls[`../assets/textures/pbr/${materials[key]}/${name}.webp`]);
      tex.colorSpace = name === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 2;
      return tex;
    }));
    if (data.some(d => d.status === 'rejected')) {
      for (const d of data) if (d.status === 'fulfilled') d.value.dispose();
      console.warn('Using the base paint for', key);
      return;
    }
    data.forEach((d,i) => {
      if (d.status === 'fulfilled') bank[key][maps[i]].value = d.value;
    });
  };
  loading = Promise.all((Object.keys(bank) as Tile[]).map(load)).then(() => {});
  return loading;
}

export function updateSurfaces(dt: number) {
  if (!loading) return;
  for (const t of tiles) {
    if (t.albedo.value && t.amount.value < 1) t.amount.value = Math.min(1, t.amount.value + 3*dt);
  }
}

function bindings(key: Tile, prefix: string) {
  const t = bank[key];
  return {
    [prefix+'Ink']: t.albedo, [prefix+'N']: t.normal,
    [prefix+'Orm']: t.orm, [prefix+'Ready']: t.amount,
  };
}

/** Wrap local artwork first. StructureLight can still patch direct sunlight
 * afterwards. Surface type is constant per triangle in each transit batch. */
export function finishSurface(mat: THREE.MeshStandardMaterial, kind: Finish) {
  const paint = mat.onBeforeCompile, previous = mat.customProgramCacheKey();
  const transit = kind === 'transit', path = kind === 'paving';
  if (!path) mat.customProgramCacheKey = () => previous + '-finish-' + kind;
  mat.onBeforeCompile = (shader,renderer) => {
    paint.call(mat,shader,renderer);
    Object.assign(shader.uniforms, bindings(transit ? 'concrete' : kind, 'wf'),
      transit ? bindings('steel', 'wfRail') : {},
      {uRainRoof:rainRoof, wfWeather:fieldWeather, wfHorizon:fieldHorizon, wfTooth:{value:getBrushField()}});
    // Keep veins and tool marks attached to moving bodies and machinery.
    // The path and the viaduct need continuous paving across separate spans.
    const local = !path && !transit;
    if (local) {
      const varyings = 'varying vec3 wfLocal, wfAxis;\n';
      shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        wfLocal = position;
        wfAxis = normal;
      `);
      shader.fragmentShader = varyings + shader.fragmentShader;
    }
    const defines = '#define WF_' + kind.toUpperCase() + '\n';
    shader.fragmentShader = defines + (path ? '' : rainAccess) + finish + '\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 wfGeo = inverseTransformDirection(nonPerturbedNormal,viewMatrix);
        vec3 wfWorld = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
        vec3 wfP = ${local ? 'wfLocal' : 'wfWorld'};
        float wfWet = exposedWetness(wfWeather.y,wfWorld + wfGeo*.22);
        float wfId = ${transit ? 'vSurfacePaint' : kind === 'steel' ? '4.' : '2.'};
        WetCoat wf = coatSurface(wfP, ${local ? 'wfAxis' : 'wfGeo'}, wfGeo.y, wfWet, wfId, -vViewPosition,
          diffuseColor.rgb, normal, roughnessFactor, metalnessFactor);
      `)
      .replace('#include <aomap_fragment>', `
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse *= wf.occlusion;
      `)
      .replace('#include <opaque_fragment>', `
        ${path ? '' : 'outgoingLight = wetSky(outgoingLight, wf, normal, normalize(vViewPosition));'}
        #include <opaque_fragment>
      `);
  };
}
