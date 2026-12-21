import * as THREE from 'three';
import { getBrushField } from './BrushField';

// The mid-plane is above flight, the survey towers and the high fog bank.
// Receivers share a single atmospheric clock independent of game time scale.
export const cloudHeight = 80;
export const cloudUniforms = {
  waCloudTime: {value: 0},
  waDeck: {value: new THREE.Vector4()}, // sunlight slope in XZ, rain cover, night weight
};

export function setCloudLight(sun: THREE.Vector3, rain: number, night: number) {
  const y = Math.max(.04, sun.y);
  cloudUniforms.waDeck.value.set(sun.x / y, sun.z / y, rain, night);
}

export function moveClouds(elapsed: number, gustSeconds: number) {
  cloudUniforms.waCloudTime.value = elapsed + gustSeconds * 2.65;
}

// World metres, not screen UVs. Two filtered scales from the existing paint
// tile determine the cloud bodies. Higher octaves only erode the visible rim.
export const cloudLight = `
  uniform float waCloudTime;
  uniform vec4 waDeck;
  const float waCloudHeight = ${cloudHeight}.;
  vec2 cloudDrift() { return waCloudTime * vec2(1.32, -.99); }
  vec2 cloudColumn(vec3 p) { return p.xz + (waCloudHeight - p.y) * waDeck.xy; }
  float cloudMass(sampler2D tile, vec2 q) {
    vec2 a = q / 208. + vec2(.29,.64);
    vec2 b = mat2(.80,-.60,.60,.80) * q / 117. + vec2(.57,.17);
    float deck = .72 * textureLod(tile,a,3.).r + .28 * textureLod(tile,b,2.5).r;
    // Open a little more negative sky at the same offsets for the dome,
    // mountains, grass, buildings and the reflection in the lake.
    return deck + waDeck.z*.225 - .027*(1.-waDeck.w);
  }
  float cloudGap(sampler2D tile, vec2 q) {
    float m = cloudMass(tile, q - cloudDrift());
    return mix(.09,1.,1.-smoothstep(.483,.64,m));
  }
  float cloudVisibility(sampler2D tile, vec3 p) {
    return cloudGap(tile,cloudColumn(p));
  }
  float cloudSkyGap(sampler2D tile, vec3 p, vec3 ray) {
    vec2 q = p.xz + ray.xz * ((waCloudHeight - p.y) / max(.04,ray.y));
    return mix(1.,cloudGap(tile,q),smoothstep(.04,.20,ray.y));
  }
`;

// Mask only the shadow-casting sun. Preserve the other three lights, any
// emissive paint and the local illumination from a nearby spell.
const lit = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );', `
    getDirectionalLightInfo( directionalLight, directLight );
    #if UNROLLED_LOOP_INDEX == 0
      vec2 waXZ = waSurface.xz + (waCloudHeight - waSurface.y) * waLightDir.xz / max(.04,waLightDir.y);
      float waBreak = cloudGap(waCloudField,waXZ);
      float waShade = (1.-waBreak) * (1.-waDeck.w);
      directLight.color *= mix(vec3(1.),vec3(.33,.43,.61),waShade);
    #endif
  `);

/** Preserve warehouse cladding, moss and facade paint hooks. Rebuilding
 * the arena can re-use both materials and meshes, so wrap each only once. */
export class StructureLight {
  private readonly shaded = new WeakSet<THREE.Material>();

  constructor(private clock: THREE.IUniform<number>, private direction: THREE.Vector3) {}

  apply(root: THREE.Object3D): void {
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const mat = object.material;
      if (!(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshLambertMaterial)
          || mat.transparent || mat.emissive.getHex() || this.shaded.has(mat)) return;
      const key = mat.customProgramCacheKey();
      if (key === 'meadow' || key === 'path') return;
      this.shaded.add(mat);
      const paint = mat.onBeforeCompile;
      mat.customProgramCacheKey = () => key + '-clouds';
      mat.onBeforeCompile = (shader, renderer) => {
        paint.call(mat,shader,renderer);
        shader.uniforms.waCloudField = { value: getBrushField() };
        shader.uniforms.waLightDir = { value: this.direction };
        shader.uniforms.waDeck = cloudUniforms.waDeck;
        shader.uniforms.waCloudTime = this.clock;
        const varying = 'varying vec3 waSurface;\n';
        shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          waSurface = (vec4(mvPosition.xyz,0.) * viewMatrix).xyz + cameraPosition;
        `);
        shader.fragmentShader = varying + cloudLight + `
          uniform vec3 waLightDir;
          uniform sampler2D waCloudField;
        ` + shader.fragmentShader.replace('#include <lights_fragment_begin>',lit);
      };
      mat.needsUpdate = true;
    });
  }
}
