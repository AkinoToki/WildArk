import { EAST_SHIFT } from '../east/Horizon';
import { boughs } from './Boughs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { reflectInLake } from './LakeReflection';
import { fieldWeather } from './WeatherGround';

/** Wind-pruned trees rooted on the far side of the retaining wall.
 * Wood, canopy and loose leaves each take one draw. No solid trunks in the playable meadow. */
export function createWindbreak(light: Record<string, THREE.IUniform>, atlas?: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Windbreak';
  let seed = 317;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const branches: THREE.BufferGeometry[] = [];
  const crowns: number[] = [], sizes: number[] = [];
  function limb(points: THREE.Vector3[], radius: number, tip: number, segments: number) {
    const curve = new THREE.CatmullRomCurve3(points);
    const sides = segments > 6 ? 9 : 5;
    const geometry = new THREE.TubeGeometry(curve, segments, 1, sides, false);
    const position = geometry.attributes.position;
    const offset = new THREE.Vector3();
    const grain = new THREE.BufferAttribute(new Float32Array(position.count*3),3);
    const bark = new THREE.Color(0x302b31), lichen = new THREE.Color(0x757246);
    const tone = new THREE.Color();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const center = curve.getPointAt(t);
      const taper = tip + (radius - tip) * (1 - t) ** 1.34;
      for (let j = 0; j <= sides; j++) {
        const index = i * (sides + 1) + j;
        offset.fromBufferAttribute(position, index).sub(center);
        const twist = .94 + .12 * Math.cos(4 * Math.PI * j / sides + 4 * t);
        offset.multiplyScalar(taper * twist).add(center);
        position.setXYZ(index, offset.x, offset.y, offset.z);
        const moss = Math.max(0, Math.cos(j/sides*2*Math.PI+t*3.2)*.54+offset.y*.013);
        tone.copy(bark).lerp(lichen, moss*moss).multiplyScalar(.91+.27*Math.sin(j*3.7+t*5));
        grain.setXYZ(index,tone.r,tone.g,tone.b);
      }
    }
    geometry.setAttribute('color',grain);
    geometry.computeVertexNormals();
    branches.push(geometry);
  }
  function cluster(x: number, y: number, z: number, width: number, lift: number, sprays = 5) {
    for (let i = 0; i < sprays; i++) {
      const angle = i * 2.4 + x * .96 - z*.34;
      const side = i === 0 ? 0 : .35;
      crowns.push(x + side * width * Math.cos(angle), y + (i === 0 ? .098 : -.11*rand()) * width,
        z + side * width * Math.sin(angle));
      sizes.push(width*(.71+rand()*.35), angle + rand()*3.1, lift*(.82 + rand()*.3), rand());
    }
  }
  function tree(x: number, z: number, h: number, lean: number) {
    const at = (t: number) => new THREE.Vector3(x+h*.062*Math.sin(7*t), 2.6+h*t, z+h*lean*(t+.13*Math.sin(7*t)));
    limb([new THREE.Vector3(x, 1, z), at(.13), at(.39), at(.63), at(.82), at(1.03)], h*.067, h*.003, 12);
    for (let i = 3; i <= 6; i++) {
      const joint = at(i/6);
      for (let j = 0; j < 3; j++) {
        const a = i*1.94+j*2.19;
        const spread = (.48 + rand()*.19 - i*.046)*h;
        const fork = joint.clone().add(new THREE.Vector3(.60*Math.cos(a)*spread,h*(.055+.11*rand()),(.61*Math.sin(a)+.2*lean)*spread));
        const elbow = joint.clone().lerp(fork, .52).add(new THREE.Vector3(0,-h*.042,h*.038*lean));
        limb([joint,elbow,fork], h*(.047-.0045*i), h*.012, 3);
        for (const sign of [-1,1]) {
          const tip = fork.clone().add(new THREE.Vector3(.46*Math.cos(a+.54*sign)*spread,
            h*(.015+.12*rand()),.53*Math.sin(a+.54*sign)*spread));
          const twigEnd = fork.clone().lerp(tip,.97);
          limb([fork, fork.clone().lerp(tip,.48).add(new THREE.Vector3(0,-h*.022,0)), twigEnd], h*.013, h*.0025, 2);
          const size = h*(.22+.13*rand());
          cluster(tip.x,tip.y,tip.z,size,.31 + .09*i);
          // A crooked runner under the main branch catches the light on
          // smaller, more widely spaced leaves near the open edge.
          if (sign < 0 && j !== 1) {
            const spur = twigEnd.clone().add(new THREE.Vector3(size*.63*Math.cos(a-1.2),
              -size*.27, size*.61*Math.sin(a-1.2)));
            limb([fork.clone().lerp(tip,.38),twigEnd.clone().lerp(spur,.45),spur],h*.007,h*.001,3);
            crowns.push(spur.x,spur.y,spur.z,spur.x,spur.y,spur.z);
            sizes.push(.54*size,a+.8,.47,.44,.41*size,a-.5,.53,.64);
          }
        }
      }
    }
  }
  tree(-55,-3,20.5,-.53);
  tree(-56,-17,10.8,-.29);
  tree(-54,19,13,.36);
  tree(-12,-55,9.5,.04);
  tree(32,-56,12.7,-.21);
  tree(55+EAST_SHIFT,18,13,.38);
  tree(16,54,10,.32);
  // Narrow groups of lower scrub obscure sections of the concrete parapet.
  for (const [x,z] of [[-48.8,-32],[-48.8,-17],[-48.8,7],[-48.8,34],
    [-39,-48.8],[-14,-48.8],[-2,-48.8],[15,-48.8],[37,-48.8],[48.8+EAST_SHIFT,28],[37,48.8],[76,48.8],[123,48.8],[138,48.8],[89,-48.8]]) {
    for (let i = 0; i < 11; i++) {
      const offset = (rand()-.5)*15, size = 1.35+rand()*4.3;
      const height = 2.45 + size * (.10 + .18*rand());
      const lateral = Math.abs(z) > 48;
      cluster(x+(lateral ? offset : 0),height,
        z+(lateral ? 0 : offset),size,.31+.26*rand(),4);
    }
  }
  // A younger tree has taken root just above the cut in the north wall.
  tree(-23.6,-50.4,3.95,.63);
  const wood = new THREE.Mesh(mergeGeometries(branches)!,new THREE.MeshLambertMaterial({vertexColors:true,emissive:0x090c14}));
  for (const b of branches) b.dispose();
  wood.castShadow = wood.receiveShadow = true;
  wood.name = 'Windbreak · timber';
  group.add(wood,boughs(crowns,sizes,light,atlas));
  reflectInLake(group);
  group.add(windblownLeaves(light));
  return group;
}

// Wind carries small groups of folded leaves across the lake and the
// north abutment. Scale out at the ends of each gust, away from the camera.
function windblownLeaves(light: Record<string, THREE.IUniform>): THREE.Mesh {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -.145,.02,0, -.094,.008,0, -.063,.016,.032, -.026,.023,.043, .045,.014,.021,
    .111,-.003,.002,  .048,.018,-.019, -.036,.032,-.039, -.067,.024,-.033,
    -.045,0,0, .035,.005,0, -.093,.012,-.005,
  ],3));
  geometry.setIndex([0,1,11,1,2,9,2,3,9,3,4,10,3,10,9,4,5,10,
    5,6,10,6,7,10,7,9,10,7,8,9,8,1,9]);
  geometry.instanceCount = 92;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-26,6,-16),44);
  return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    fog:true, uniforms: {...light, uFieldWeather:fieldWeather,...THREE.UniformsUtils.clone(THREE.UniformsLib.fog)}, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      #include <fog_pars_vertex>
      uniform vec4 uFieldWeather;
      varying vec2 vFold;
      void main(){
        float id = float(gl_InstanceID);
        float seed = fract(id * .618);
        float driftTime = uFieldWeather.w;
        float t = fract(.105*driftTime + .061*id + .006*seed*driftTime);
        float a = 3.7*driftTime + 2.*id;
        float yaw = .83*driftTime+seed*9.;
        vec3 p = position;
        p.y += .023*sin(4.*a)*smoothstep(.02,.12,p.x);
        p.yz = mat2(cos(a),sin(a),-sin(a),cos(a))*p.yz;
        p.xz = mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*p.xz;
        vec3 root = vec3(-41.+17.*seed, .34, 13.-fract(.419*id)*29.);
        root += vec3(19.*t, (1.-t)*(3.+6.*seed), -12.*t);
        root += vec3(sin(a*.42),.49*sin(a*.59),1.7*cos(yaw));
        // A few smaller leaves escape down the valley behind the traveller.
        if (id >= 74.) {
          root = vec3(-38.+12.*seed+15.*t, 1.+(1.-t)*(2.+4.*seed), -32.-12.*t-4.*seed);
          root += vec3(sin(a*.44),.54*cos(a*.42),1.3*cos(yaw));
        }
        float fold = .56+.23*cos(a)+.19*sign(position.z)*sin(a+.6);
        vFold = vec2(fold+.5*position.x,seed);
        float scale = smoothstep(0.,.13,t)*(1.-smoothstep(.76,1.,t));
        scale *= (.54+.59*seed)*(id<74.?1.:.62);
        vec4 mvPosition=viewMatrix*vec4(root+scale*p,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying vec2 vFold;
      #include <fog_pars_fragment>
      uniform vec3 uSunColor;
      uniform float uNight;
      void main(){
        vec3 light = mix(vec3(.35,.56,.17),vec3(.87,.61,.20),smoothstep(.69,.99,vFold.y));
        vec3 leaf = mix(vec3(.012,.053,.046),light,vFold.x*vFold.x);
        gl_FragColor = vec4(leaf*uSunColor*(1.-.9*uNight),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
}
