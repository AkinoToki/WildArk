import * as THREE from 'three';
import { finishSurface } from './SurfaceFinish';
import { getBrushField } from './BrushField';
import type { ProceduralMaterialSet } from './ProceduralMaterials';

// The original slab, ring and 48 division marks now share one surface. The
// radial seams and broken paint stay flush with it at grazing angles.
export function buildLandingPad(mats: ProceduralMaterialSet) {
  const group = new THREE.Group();
  group.position.z = 22;
  const concrete = mats.concretePanel.clone();
  concrete.onBeforeCompile = shader => {
    shader.uniforms.uPigment = { value: getBrushField() };
    shader.vertexShader = 'varying vec2 vDeck;\n'+shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vDeck = position.xz;
    `);
    shader.fragmentShader = 'varying vec2 vDeck; uniform sampler2D uPigment;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>', `
        #include <color_fragment>
        float r = length(vDeck);
        float aa = clamp(fwidth(r),.002,.062);
        float rev = atan(vDeck.x,-vDeck.y) / 6.2831853;
        vec4 brush = texture2D(uPigment, vDeck*.149);
        vec4 scrape = texture2D(uPigment, vDeck.yx*vec2(.18,.46));
        float band = smoothstep(3.79-aa,3.79+aa,r);
        float halo = 1.-smoothstep(.102-aa,.102+aa,abs(r-3.61)+.04*(scrape.g-.5));
        float radial = abs(fract(rev*12.+.5)-.5)*r;
        float seam = min(abs(r-2.31),mix(1.,radial*.52,step(2.31,r)));
        float ink = 1.-smoothstep(.004,.012+aa,seam);
        vec3 base = mix(vec3(.78,.76,.67),vec3(.19,.24,.25),band);
        diffuseColor.rgb *= base*(.76+.27*brush.r+.17*brush.g)*(1.-ink*.54);
        float tick = abs(fract(rev*48.+.5)-.5)*.53;
        float major = 1.-step(.033,abs(fract(rev*8.+.5)-.5));
        float mark = max(tick-mix(.016,.072,major),abs(r-4.13)-mix(.084,.20,major));
        float arrow = max(abs(vDeck.x)-.51,abs(vDeck.y+3.04-abs(vDeck.x)*.56)-.09);
        float lift = smoothstep(.28,.54,brush.r+.28*(scrape.g-.5));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.019,.36,.45),halo*(.58+.39*lift));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.77,.76,.59),1.-smoothstep(-aa,aa,mark));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.065,.108,.13),
          (1.-smoothstep(-aa,aa,arrow))*(.77+.19*lift));
      `);
  };
  finishSurface(concrete, 'concrete');
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(4.8,5,.08,64),concrete);
  deck.position.y = -.028;
  deck.receiveShadow = true;
  const lamps = new THREE.InstancedMesh(new THREE.CylinderGeometry(.097,.11,.18,8),mats.nightWindowWarm,4);
  const casings = new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,8),mats.rivetedIron,12);
  const pose = new THREE.Object3D();
  for (let i=0; i<4; i++) {
    const a = (i+.5)*Math.PI/2;
    const x = Math.cos(a)*4.4, z = Math.sin(a)*4.4;
    lamps.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,.306,z));
    for (const [j,y,h,r] of [[0,.055,.092,.196],[1,.16,.136,.137],[2,.414,.046,.132]]) {
      pose.position.set(x,y,z);
      pose.scale.set(r,h,r);
      pose.updateMatrix();
      casings.setMatrixAt(3*i+j,pose.matrix);
    }
  }
  casings.castShadow = casings.receiveShadow = true;
  group.add(deck,lamps,casings);
  return group;
}
