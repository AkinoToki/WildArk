import * as THREE from 'three';
import { getBrushField } from './BrushField';

// A broad opening and a slower bank underneath. Use the same filtered mip on
// turf, characters and water, even when one samples per vertex and another
// samples per fragment. The two washes move in the prevailing valley wind.
export const cloudLight = `
  float cloudWash(sampler2D tile, vec2 p, float time) {
    vec2 travel = time * vec2(.36, -.245);
    vec2 low = (p - travel) * (.60 / 32.) + vec2(.29, .64);
    vec2 high = mat2(.83,-.55,.55,.83) * (p - .57 * travel) * (.37 / 32.) + vec2(.57,.17);
    return .70 * textureLod(tile,low,2.).r + .30 * textureLod(tile,high,2.).r;
  }
  float cloudOpening(float wash) {
    return smoothstep(.395,.56,wash);
  }
  // Normalize out radiance, so a Three light and a color uniform agree.
  float moonWash(vec3 key) {
    return smoothstep(.1,.58,(key.b-key.r) / max(.001,max(key.r,key.b)));
  }
`;

// Mask only the shadow-casting sun. Preserve the other three lights, any
// emissive paint and the local illumination from a nearby spell.
const lit = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );', `
    getDirectionalLightInfo( directionalLight, directLight );
    #if UNROLLED_LOOP_INDEX == 0
      vec2 waXZ = waSurface.xz - waSurface.y * waLightDir.xz * .42;
      float waBreak = cloudOpening(cloudWash(waCloudField, waXZ, waCloudTime));
      float waShade = (1.-waBreak) * (1.-moonWash(directLight.color));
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
        shader.uniforms.waCloudTime = this.clock;
        const varying = 'varying vec3 waSurface;\n';
        shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          waSurface = (vec4(mvPosition.xyz,0.) * viewMatrix).xyz + cameraPosition;
        `);
        shader.fragmentShader = varying + cloudLight + `
          uniform vec3 waLightDir;
          uniform sampler2D waCloudField;
          uniform float waCloudTime;
        ` + shader.fragmentShader.replace('#include <lights_fragment_begin>',lit);
      };
      mat.needsUpdate = true;
    });
  }
}
