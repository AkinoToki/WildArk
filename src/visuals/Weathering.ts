import * as THREE from 'three';
import { fieldHorizon } from './WeatherGround';
import { getBrushField } from './BrushField';

export const enum SurfacePaint {
  Growth,
  Slate,
  Concrete,
  MossySlate,
  Steel,
  Enamel,
}

// Paint the mixed ruin batch and the exposed slate with the same brush field.
// Each batch uses its own north-facing frame for the bedding plane.
export function weatherSurface(mat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial, paint: SurfacePaint | 'mixed'): void {
  mat.customProgramCacheKey = () => `weathering-${paint}`;
  mat.onBeforeCompile = shader => {
    shader.uniforms.waRockSky = fieldHorizon;
    shader.uniforms.uPigment = { value: getBrushField() };
    shader.vertexShader = `
      varying vec3 vWeatherPosition;
      varying vec3 vWeatherNormal;
      ${paint === 'mixed' ? 'attribute float surfacePaint; varying float vSurfacePaint;' : ''}
      ${shader.vertexShader}
    `.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vWeatherPosition = position;
      vWeatherNormal = normal;
      ${paint === 'mixed' ? 'vSurfacePaint = surfacePaint;' : ''}
    `);
    shader.fragmentShader = `
      uniform vec3 waRockSky;
      uniform sampler2D uPigment;
      varying vec3 vWeatherPosition;
      varying vec3 vWeatherNormal;
      ${paint === 'mixed' ? 'varying float vSurfacePaint;' : `const float vSurfacePaint = ${paint}.0;`}
      ${shader.fragmentShader}
    `.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = vWeatherPosition;
      float shelf = smoothstep(.28, .88, abs(normalize(vWeatherNormal).y));
      float along = p.x + .69 * p.z;
      vec2 bedding = vec2(along, p.y + .53 * p.x + .38 * p.z);
      vec4 site = texture2D(uPigment, p.xz / 33. + vec2(.43, .17));

      if (vSurfacePaint < .5) {
        vec4 brush = texture2D(uPigment, vec2(along, p.y - .25 * p.z) / 24.);
        float canopy = mix(brush.r, site.r, shelf) + (brush.g - .5) * .23;
        float lightTip = smoothstep(.53, .75, canopy);
        // A little transmitted skylight keeps overlapping leaves readable
        // in the shadow of a deck. It cools and fades with the actual sky.
        totalEmissiveRadiance += waRockSky*diffuseColor.rgb*vec3(.22,.16,.19);
        diffuseColor.rgb *= .73 + .46 * smoothstep(.28, .70, canopy) + .14 * (brush.b - .5);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.40, 1.29, .77), lightTip);
      } else if (vSurfacePaint < 1.5 || (vSurfacePaint > 2.5 && vSurfacePaint < 3.5)) {
        // A few large passes establish the rock planes. Dry chalk gathers
        // along the edges of broken strokes embedded in those planes.
        vec4 brush = texture2D(uPigment, bedding * vec2(.024, .067));
        vec2 dip = bedding * vec2(.019, .034) + vec2(.31, .62);
        vec4 pass = texture2D(uPigment, dip);
        float slab = .71 * pass.r + .29 * brush.r + (brush.g - .5) * .18;
        float shade = smoothstep(.40, .55, slab);
        float ridge = smoothstep(.50, .68, slab + .09 * (brush.b - .5));
        diffuseColor.rgb *= .55 + .51 * shade + .18 * ridge + .16 * (brush.g - .5);
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(.82, .94, 1.13), diffuseColor.rgb, shade);
        float chalk = smoothstep(.08, .36, brush.a) * smoothstep(.43, .65, slab);
        diffuseColor.rgb += vec3(.008, .011, .016) + chalk * vec3(.051, .064, .078) * (1. - shelf * .6);
        // Cool light scattered back into the broken faces under the trees.
        // Only rock receives this fill, leaving the deep window recesses intact.
        totalEmissiveRadiance += waRockSky * vec3(.017,.027,.034)
            * (.53+.51*shade+.44*ridge) * (1.-.52*shelf);
        float mossBias = step(2.5, vSurfacePaint);
        float bank = site.r + (site.g - .5) * .24 + (brush.r - .5) * .17;
        float moss = shelf * smoothstep(.55,.71,bank+mossBias*.25);
        // Rain streaks and pale lichens descend from fractured upper lips.
        // Keep the broad dry centre of each lower slab intact.
        float drip = smoothstep(.45,.73,site.r+.39*(site.g-.5)+.32*(brush.r-.5));
        float seam = mossBias*(1.-shelf)*drip;
        vec3 patina = mix(vec3(.044,.096,.071),vec3(.235,.288,.106),min(1.,moss+.21*ridge+.26*drip));
        diffuseColor.rgb = mix(diffuseColor.rgb, patina*(.71+site.g*.55),max(moss*.86,seam*.61));
        totalEmissiveRadiance += waRockSky*patina*seam*.104;
      } else if (vSurfacePaint < 3.5) {
        // Thin vertical run-off, broad damp patches and a few mineral flecks.
        // A vertical streak collapses to a line on a horizontal slab.
        vec2 runUV = mix(vec2(along * .095, p.y * .022), p.xz * .087, shelf);
        vec4 wash = texture2D(uPigment, runUV + vec2(.11, .45));
        vec4 brush = texture2D(uPigment, mix(vec2(along, p.y + .10 * p.z), p.zx, shelf) / 28.);
        float damp = smoothstep(.39, .64, .59 * wash.r + .41 * brush.r + (wash.g - .5) * .25);
        float lichen = smoothstep(.64, .79, site.r + (site.g - .5) * .18) * (.36 + .64 * shelf);
        diffuseColor.rgb *= mix(vec3(.54, .64, .70), vec3(1.04, 1.025, .97), damp);
        diffuseColor.rgb *= .90 + .19 * brush.g + .13 * brush.b;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.82, .92, .49), lichen);
        diffuseColor.rgb += vec3(.032, .033, .026) * smoothstep(.10, .36, brush.a);
      }
    `);
  };
}
