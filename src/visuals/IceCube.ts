import * as T from 'three';

export const ICE_SIZE=1.65;
let block:T.BoxGeometry|undefined;

/** The same edge width in local space on all six faces, with a clear core
 * through which a crouching attacker and its red warning remain visible. */
export function solidFrost() {
  const mat = new T.MeshStandardMaterial({
    color:0x64ccf8,emissive:0x00619b,emissiveIntensity:.26,
    roughness:.22,metalness:.06,transparent:true,opacity:.54,
  });
  mat.customProgramCacheKey=()=> 'solid-frost';
  mat.onBeforeCompile = shader => {
    shader.vertexShader='varying vec2 vSheet;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vSheet=uv;');
    shader.fragmentShader='varying vec2 vSheet;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec2 e=min(vSheet,1.-vSheet);
      float edge=min(e.x,e.y);
      float lip=1.-smoothstep(.009,.022,edge);
      float frost=1.-smoothstep(.025,.17,edge);
      float facet=dot(vSheet,vec2(.64,.82));
      float glint=smoothstep(.82,.84,facet)-smoothstep(.875,.89,facet);
      glint+=.57*(smoothstep(1.04,1.05,facet)-smoothstep(1.065,1.07,facet));
      float sideLight=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      totalEmissiveRadiance+=vec3(.42,.91,1.)*(1.65*lip+.28*frost+.17*glint+.27*sideLight);
      diffuseColor.a=min(1.,diffuseColor.a+.45*lip+.24*frost+.18*glint+.19*sideLight);
    `);
  };
  const cube = new T.Mesh(block ??= new T.BoxGeometry(ICE_SIZE,ICE_SIZE,ICE_SIZE),mat);
  cube.castShadow=cube.receiveShadow=true;
  return cube;
}
