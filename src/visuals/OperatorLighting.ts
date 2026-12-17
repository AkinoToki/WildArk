import { cloudLight, cloudUniforms } from './CloudLight';
import { getBrushField } from './BrushField';
import * as THREE from 'three';

/** The imported atlas includes shadows and facial highlights. Modulate that
 * painting with broad light shapes, keeping the original skinned draw call. */
export function lightOperator(
  atlas: THREE.MeshBasicMaterial,
  sun: THREE.DirectionalLight,
  flash: THREE.PointLight,
  getHit?: () => number,
): void {
  const uniforms = {
    ...cloudUniforms,
    waCloudField: { value: getBrushField() },
    waHit: { value: 0 },
    waDirect: { value: sun.position },
    waTint: { value: sun.color },
    waShadow: { value: null as THREE.Texture | null },
    waMatrix: { value: sun.shadow.matrix },
    waTexel: { value: 1 / sun.shadow.mapSize.x },
    waFlash: { value: flash.position },
    waSpill: { value: new THREE.Color() },
  };
  // The first shadow map may be allocated after the GLB finishes loading.
  atlas.onBeforeRender = () => {
    uniforms.waHit.value = getHit?.() ?? 0;
    uniforms.waShadow.value = sun.shadow.map?.texture ?? null;
    uniforms.waSpill.value.copy(flash.color).multiplyScalar(flash.intensity * .13);
  };
  atlas.customProgramCacheKey = () => 'field-operator-light';
  atlas.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    const varyings = 'varying vec3 waNormal, waWorld;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      waNormal = inverseTransformDirection(transformedNormal,viewMatrix);
      waWorld = (modelMatrix * vec4(transformed, 1.)).xyz;
    `);
    shader.fragmentShader = varyings + `
      #include <packing>
      ${cloudLight}
      uniform sampler2D waCloudField;
      uniform float waHit;
      uniform vec3 waDirect, waTint, waFlash, waSpill;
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
      vec3 fill = mix(vec3(.76,.84,.98),vec3(.58,.68,.84),moon);
      vec3 key = mix(fill,vec3(1.31,1.25,1.12),band);
      outgoingLight *= key * mix(vec3(1.),vec3(.85,.92,1.),shade);
      outgoingLight += waTint * rim * (.17+.26*edge) + vec3(.014,.033,.06)*edge;
      outgoingLight += vec3(.025,.12,.17) * moon * rim;
      // Backlit figures pick up the sky on their outline, while their
      // painted clothing stays readable in the shadow facing the camera.
      float back = smoothstep(.18,.80,-dot(L,V))*(1.-moon);
      outgoingLight *= mix(vec3(1.), vec3(.29,.35,.46), back*(1.-.8*band));
      outgoingLight += waTint*back*.24*edge*visibility;
      // A short, local accent on the side facing an arts impact.
      vec3 delta = waFlash - waWorld;
      float r2 = dot(delta,delta);
      float wrap = smoothstep(-.22,.82,dot(delta, normalWS)*inversesqrt(.01+r2));
      outgoingLight += waSpill * (wrap*.36+edge*.13)/(1.8+r2);
      outgoingLight += vec3(1.55,.18,.06) * waHit * (.34+.85*edge);
      #include <opaque_fragment>
    `);
  };
}
