import { mineLamps, mineLight } from './MineLighting';
import type { FieldLights } from './FieldLights';
import { cloudLight, cloudUniforms } from './CloudLight';
import { getBrushField } from './BrushField';
import * as THREE from 'three';

export interface OperatorLights {
  sun: THREE.DirectionalLight;
  flash: THREE.PointLight;
  lights?: FieldLights;
}

/** The imported atlas includes shadows and facial highlights. Modulate that
 * painting with broad light shapes, keeping the original skinned draw call. */
export function lightOperator(
  atlas: THREE.MeshBasicMaterial,
  sun: THREE.DirectionalLight,
  flash: THREE.PointLight,
  getHit?: () => number,
  lights?: FieldLights,
  crystalWings = false,
): void {
  const uniforms = {
    ...cloudUniforms,
    ...mineLamps,
    waCloudField: { value: getBrushField() },
    waHit: { value: 0 },
    waDirect: { value: new THREE.Vector3() },
    waTint: { value: sun.color },
    waShadow: { value: null as THREE.Texture | null },
    waMatrix: { value: sun.shadow.matrix },
    waTexel: { value: 1 / sun.shadow.mapSize.x },
    waFlash: { value: flash.position },
    waSpill: { value: new THREE.Color() },
    waFieldPos: { value: lights?.field.position ?? new THREE.Vector3() },
    waWellPos: { value: lights?.well.position ?? new THREE.Vector3() },
    waField: { value: new THREE.Vector4(0,0,0,1) },
    waWell: { value: new THREE.Vector4(0,0,0,1) },
  };
  const pack = (v: THREE.Vector4, light: THREE.PointLight) => {
    const {r,g,b} = light.color, k = light.intensity * .125;
    v.set(r*k,g*k,b*k,1 / (light.distance * light.distance));
  };
  // The first shadow map may be allocated after the GLB finishes loading.
  atlas.onBeforeRender = () => {
    uniforms.waDirect.value.subVectors(sun.position,sun.target.position);
    uniforms.waHit.value = getHit?.() ?? 0;
    if (lights) {
      pack(uniforms.waField.value,lights.field);
      pack(uniforms.waWell.value,lights.well);
    }
    uniforms.waShadow.value = sun.shadow.map?.texture ?? null;
    uniforms.waSpill.value.copy(flash.color).multiplyScalar(flash.intensity * .13);
  };
  atlas.customProgramCacheKey = () => crystalWings ? 'field-operator-crystal' : 'field-operator-light';
  atlas.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    const varyings = 'varying vec3 waNormal, waWorld;\n' + (crystalWings ? 'varying float vCrystal;\n' : '');
    shader.vertexShader = varyings + (crystalWings ? 'attribute float aCrystal;\n' : '') + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      ${crystalWings ? 'vCrystal = aCrystal;' : ''}
      waNormal = inverseTransformDirection(transformedNormal,viewMatrix);
      waWorld = (modelMatrix * vec4(transformed, 1.)).xyz;
    `);
    shader.fragmentShader = varyings + `
      #include <packing>
      ${cloudLight}
      ${mineLight}
      uniform sampler2D waCloudField;
      uniform float waHit;
      uniform vec3 waDirect, waTint, waFlash, waSpill;
      uniform vec3 waFieldPos, waWellPos;
      uniform vec4 waField, waWell;
      vec3 localRim(vec3 d, vec4 glow, vec3 n, float edge) {
        float r2 = dot(d,d);
        float fade = max(0.,1.-r2*glow.a);
        float lit = smoothstep(-.22,.79,dot(d,n)*inversesqrt(.01+r2));
        return glow.rgb * fade*fade * (.07 + lit*(.25+.74*edge))/(2.8+r2);
      }
      uniform mat4 waMatrix;
      uniform sampler2D waShadow;
      uniform float waTexel;
      float sunlight(vec3 pos, vec2 offset) {
        float depth = unpackRGBAToDepth(texture2D(waShadow, pos.xy + offset * waTexel));
        return smoothstep(pos.z-.00084,pos.z-.00024,depth);
      }
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 normalWS = normalize(waNormal);
      vec3 V = normalize(cameraPosition - waWorld);
      vec3 L = normalize(waDirect);
      // Catch the light across the tips of ears, hair, cloak and boot edges.
      vec3 coord = (waMatrix * vec4(waWorld + normalWS*.025,1.)).xyz;
      vec2 d = vec2(.46,.22);
      float visibility = .25*(sunlight(coord,d)+sunlight(coord,-d)
                         +sunlight(coord,vec2(-d.y,d.x))+sunlight(coord,vec2(d.y,-d.x)));
      float opening = cloudVisibility(waCloudField, waWorld);
      float moon = waDeck.w;
      float shade = (1.-opening) * (1.-moon);
      // A cool skylight fill keeps the painted face legible under the clouds.
      visibility *= 1. - .68 * shade;
      float lambert = dot(normalWS,L);
      float band = smoothstep(-.15,.11,lambert)*visibility;
      float facing = abs(dot(normalWS,V));
      float edge = 1.-smoothstep(.12,.54,facing);
      float rim = edge * smoothstep(-.28,.55,lambert) * (.20+.8*visibility);
      // Preserve the daylight atlas and give the night silhouette a cooler edge.
      vec3 fill = mix(vec3(.80,.89,1.04),vec3(.52,.65,.85),moon);
      vec3 key = mix(fill,vec3(1.31,1.25,1.12),band);
      outgoingLight *= key * mix(vec3(1.),vec3(.85,.92,1.),shade);
      outgoingLight += waTint * rim * (.17+.26*edge) + vec3(.014,.033,.06)*edge;
      outgoingLight += vec3(.047,.20,.30) * moon * rim;
      // Backlit figures pick up the sky on their outline, while their
      // painted clothing stays readable in the shadow facing the camera.
      float back = smoothstep(.18,.80,-dot(L,V))*(1.-moon);
      outgoingLight *= mix(vec3(1.), vec3(.35,.43,.55), back*(1.-.8*band));
      // Soft reflected skylight on the upper silhouette in the shade of
      // the overpass. Re-use the existing normal, visibility and cloud map.
      float skylit = smoothstep(-.42,.63,normalWS.y)*(1.-band);
      outgoingLight += vec3(.036,.075,.11)*skylit*edge*(.8+.2*opening);
      // A trace of reflected cool sky on the unlit edge separates
      // dark cloth from the grass, even within a passing cloud shadow.
      outgoingLight += waTint*back*edge*(.075+.23*visibility);
      ${crystalWings ? `
        // The clasp and silver trim share the same bones. Restrict the
        // transmitted colour to blue facets in the original untinted atlas.
        vec3 stone = diffuseColor.rgb / max(diffuse,vec3(.15));
        float blue = smoothstep(.038,.22,stone.b-max(stone.r,stone.g));
        float through = smoothstep(-.3,.84,-lambert)*smoothstep(.04,.96,-dot(L,V));
        float light = (.34+.66*opening)*(.24+.76*visibility)*(1.-.68*moon);
        outgoingLight += vec3(.084,.211,.39)*vCrystal*blue*through*light*(.49+.7*edge);
      ` : ''}
      // The mine is shielded from weather. Fade from daylight to the
      // hanging work lamps, and from lamp light to transmitted quartz light.
      if (waWorld.y < .3 && abs(waWorld.x-53.) < 8.1 && waWorld.z < -4. && waWorld.z > -46.) {
        float underground = 1.-smoothstep(-1.68,.3,waWorld.y);
        float chamber = 1.-smoothstep(-30.,-23.,waWorld.z);
        vec3 spill = vec3(.0);
        for (int i=0; i<bulbCount; i++) {
          vec3 d = minePositions[i]-waWorld;
          float d2 = dot(d,d);
          float lit = smoothstep(-.29,.78,dot(normalWS,d)*inversesqrt(.001+d2));
          spill += mineFalloff(i,d2) * (.04+.64*lit);
        }
        float bounced = smoothstep(-.24,.65,dot(normalWS,normalize(vec3(-.59,.42,-.64))));
        vec3 jade = vec3(.76,.98,.95)*bounced;
        // The rigs tint the atlas by the outdoor sun in their material.
        // Recover its painted albedo for the interior, independent of time.
        vec3 albedo = diffuseColor.rgb / max(diffuse,vec3(.15));
        vec3 under = albedo * (vec3(.25,.315,.36)+spill+.56*jade*chamber);
        under += edge * (vec3(.035,.064,.076)+.32*spill+.54*jade*chamber);
        outgoingLight = mix(outgoingLight,shaftAir(under,waWorld),underground);
      }
      if (waWorld.x>60.8 && waWorld.y < -1. && waWorld.z > -46. && waWorld.z<21.) {
        float rim=smoothstep(-.4,.9,dot(normalWS,normalize(vec3(.65,.75,-.3))));
        vec3 paint=diffuseColor.rgb/max(diffuse,vec3(.15));
        outgoingLight=paint*(vec3(.38,.47,.55)+rim*vec3(.72,.84,.86))
          +edge*vec3(.16,.26,.31)+vec3(.31,.15,.05)*max(0.,-normalWS.x)*paint;
      }
      // A short, local accent on the side facing an arts impact.
      vec3 delta = waFlash - waWorld;
      float r2 = dot(delta,delta);
      float wrap = smoothstep(-.22,.82,dot(delta, normalWS)*inversesqrt(.01+r2));
      outgoingLight += waSpill * (wrap*.36+edge*.13)/(1.8+r2);
      outgoingLight += localRim(waFieldPos-waWorld,waField,normalWS,edge)
                     + localRim(waWellPos-waWorld,waWell,normalWS,edge);
      outgoingLight += vec3(1.55,.18,.06) * waHit * (.34+.85*edge);
      #include <opaque_fragment>
    `);
  };
}
