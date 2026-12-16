import type { Material, IUniform } from 'three';

// A common high-altitude cloud field across otherwise separate blade and ground draws.
export const meadowShade = `
  float meadowShadow(vec2 p, float time) {
    p += vec2(-.54,.32) * time;
    float n = sin(dot(p, vec2(.19,.27)) + .96 * sin(p.x * .22 - p.y * .07));
    n += .51 * sin(dot(p, vec2(-.12,.16))) + .19 * sin(p.y * .52 + p.x * .43);
    return smoothstep(.23,.72,n);
  }
`;

export function shadeGround(mat: Material, time: IUniform<number>): void {
  mat.onBeforeCompile = shader => {
    shader.uniforms.uWindTime = time;
    shader.vertexShader = 'varying vec2 meadowXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      meadowXZ = (modelMatrix * vec4(position, 1.)).xz;
    `);
    shader.fragmentShader = meadowShade + 'varying vec2 meadowXZ; uniform float uWindTime;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        outgoingLight *= mix(vec3(1.), vec3(.28,.48,.66), meadowShadow(meadowXZ, uWindTime));
        #include <opaque_fragment>
      `);
  };
}
