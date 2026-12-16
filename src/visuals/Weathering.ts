import * as THREE from 'three';

// Keep construction joints and exposed bedrock on the same world-space grain.
export function weatherSurface(mat: THREE.MeshLambertMaterial, strata = false): void {
  if (strata) mat.defines = { ...mat.defines, STRATA: 1 };
  mat.onBeforeCompile = shader => {
    shader.vertexShader = `varying vec3 vRuinPosition;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvRuinPosition = (modelMatrix * vec4(position,1.)).xyz;',
    );
    shader.fragmentShader = `
      varying vec3 vRuinPosition;
      float quarryHash(vec2 p) {
        vec3 a = fract(vec3(p.xyx) * 0.1031);
        a += dot(a, a.yzx + 33.33);
        return fract((a.x + a.y) * a.z);
      }
      float quarryNoise(vec2 p) {
        vec2 whole = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(quarryHash(whole), quarryHash(whole + vec2(1, 0)), f.x),
          mix(quarryHash(whole + vec2(0, 1)), quarryHash(whole + vec2(1, 1)), f.x), f.y);
      }
      ${shader.fragmentShader}`.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 quarry = vec2(vRuinPosition.x + vRuinPosition.z * 0.71,
          vRuinPosition.y - vRuinPosition.z * 0.18);
        float worn = quarryNoise(quarry * vec2(2.1, 0.53));
        float grit = quarryNoise(quarry * vec2(8.4, 7.1));
        diffuseColor.rgb *= .75 + .32 * smoothstep(.19,.77,worn) + .19 * grit;
        // Dark mineral seams follow a shared bedding plane on fractured rock.
        #ifdef STRATA
          float vein = quarry.y*.85 + quarry.x*.17 + .23*worn + .057*grit;
          float seam = abs(fract(vein)-.5);
          float bands = smoothstep(.07,.68,fract(vein*.33));
          float ao = .60 + .4*smoothstep(2.4,6.8,vRuinPosition.y);
          diffuseColor.rgb *= ao*(.88+.21*bands-.28*(1.-smoothstep(.015,.05,seam)));
          float moss = smoothstep(.55,.80,worn+.09*grit) * smoothstep(4.,7.,vRuinPosition.y);
          diffuseColor.rgb *= mix(vec3(1.), vec3(1.11,1.25,.63),moss);
        #endif
      `);
  };
}
