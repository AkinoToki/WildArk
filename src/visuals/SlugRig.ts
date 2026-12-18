import * as THREE from 'three';
import type { EnemyAction } from '../combat/EnemyAI';

type Crawler = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

// Validate the whole replacement before retiring any of the field models.
// The authoring step bakes the FBX axes into the geometry, feet at zero.
export function slugTemplate(scene: THREE.Group): Crawler {
  const mesh = scene.getObjectByName('Crawler');
  if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial) ||
      !mesh.material.map || !mesh.material.normalMap || !mesh.material.roughnessMap || !mesh.material.metalnessMap ||
      !['WaveSin','WaveCos','Fold'].every(key => mesh.morphTargetDictionary?.[key] !== undefined)) {
    throw new Error('Incomplete slug mesh, PBR maps or pedal wave');
  }
  return mesh as Crawler;
}

export class SlugRig {
  readonly body: Crawler;
  constructor(source: Crawler) {
    const mesh = this.body = source.clone();
    mesh.name = 'body';
    mesh.castShadow = mesh.receiveShadow = true;
    // Share the atlas and vertex buffers. Combat tint and weights belong
    // to the individual fighter, including during overlapping wind-ups.
    const paint = mesh.material = source.material.clone();
    paint.customProgramCacheKey = () => 'slug-shell';
    paint.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec3 eye = normalize(vViewPosition);
        float grazing = 1. - abs(dot(normal, eye));
        float edge = grazing * grazing;
        // Keep the red tell brightest at the shell edge and amber fissures.
        totalEmissiveRadiance *= .22 + 1.6*edge + .36*roughnessFactor;
        float amber = smoothstep(.34,.83,diffuseColor.r - diffuseColor.b);
        totalEmissiveRadiance += amber * diffuseColor.rgb * (.72 + emissive.r);
        #if NUM_HEMI_LIGHTS > 0
          // A broad sky reflection on the lacquer, including in the shadow
          // of a wall. No environment bake and no extra texture fetches.
          float sky = smoothstep(-.4,.9,dot(reflect(-eye,normal),hemisphereLights[0].direction));
          vec3 fill = hemisphereLights[0].skyColor * (.24*diffuseColor.rgb +
            diffuse * (.013 + (.11*sky + .16*edge)*(1.-.77*roughnessFactor)));
          totalEmissiveRadiance += fill;
        #endif
        // Physics supplies a blue tint when frozen. A dark metallic shell
        // needs some scattered light to show it even on the unlit side.
        float frost = max(0.,diffuse.b-diffuse.r);
        totalEmissiveRadiance += diffuse * frost * (.074+.32*edge+.115*roughnessFactor);
      `);
    };
  }

  pose(action: EnemyAction, t: number, stride: number, time: number, pace: number, crouch: number) {
    const { body } = this;
    const weights = body.morphTargetInfluences!, ids = body.morphTargetDictionary!;
    // Forward travelling contraction. Its phase follows travel, not wall time.
    const phase = stride * .54;
    weights[ids.WaveSin] = pace * Math.cos(phase);
    weights[ids.WaveCos] = pace * Math.sin(phase);
    const lift = action === 'strike' ? 4*t*(1-t) : 0;
    const smooth = THREE.MathUtils.smoothstep;
    const compress = action === 'strike' ? 1-smooth(t,0,.23)+.52*smooth(t,.75,1) :
      action === 'recover' ? .52*(1-smooth(t,0,.68)) : crouch;
    const breathing = action === 'patrol' || action === 'chase' ? .08*(1-Math.cos(time*3)) : 0;
    weights[ids.Fold] = compress + breathing;
    body.position.set(0,.19*lift,.076*lift);
    body.rotation.x = .12*lift*(2*t-1);
  }
}
