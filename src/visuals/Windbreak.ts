import { cloudLight } from './CloudLight';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { reflectInLake } from './LakeReflection';
import { highlandWind } from './HighlandWind';
import { meadowWave } from './MeadowShade';
import { fieldWeather } from './WeatherGround';

// The red channel holds the ink wash and the green channel marks the dry,
// lit ridges. Broad strokes retain their shape when the canopy recedes.
function sprayMap(): THREE.CanvasTexture {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 256;
  const ctx = sheet.getContext('2d')!;
  let seed = 719;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function brush(x: number, y: number, width: number, height: number, angle: number,
    wash: number, catchlight = 0, raggedness = .21) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    ctx.fillStyle = `rgb(${Math.round(wash * 255)},${Math.round(catchlight * 255)},0)`;
    ctx.beginPath();
    for (let i = 0; i < 28; i++) {
      const a = i * Math.PI / 14;
      const r = 1 - rand() * raggedness;
      const u = width * Math.cos(a) * r;
      const v = height * Math.sin(a) * r * (.87 + .16 * Math.cos(a + .65));
      const px = x + u * cos - v * sin, py = y + u * sin + v * cos;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  brush(116, 139, 108, 68, -.18, .14);
  brush(143, 96, 104, 52, -.22, .37);
  brush(149, 159, 90, 55, -.26, .22);
  brush(91, 107, 75, 51, -.1, .28);
  brush(170, 119, 76, 42, -.29, .33);
  brush(101, 170, 81, 39, -.08, .11);

  // Break the outline with short transverse marks and carry a few of those
  // marks into the body. Keep the lowest washes quiet.
  for (let i = 0; i < 68; i++) {
    const a = i * 2.4;
    const r = .72 + .27 * rand();
    const x = 127 + 94 * Math.cos(a) * r;
    const y = 126 + 82 * Math.sin(a) * r - .21 * (x - 127);
    const wash = .16 + .21 * rand() + .22 * Math.max(0, -Math.sin(a));
    brush(x, y, 8 + 13 * rand(), 2.2 + 7.5 * rand(), -.38 + .42 * rand(), wash, 0, .38);
  }
  for (let i = 0; i < 17; i++) {
    const x = 41 + 172 * rand();
    const y = 74 + 36 * rand() - .24 * (x - 127);
    brush(x, y, 6 + 16 * rand(), 1.2 + 3.2 * rand(), -.47 + .47 * rand(),
      .52 + .19 * rand(), .37 + .49 * rand(), .43);
  }
  return new THREE.CanvasTexture(sheet);
}

/** Wind-pruned trees rooted on the far side of the retaining wall.
 * Only two draws. No solid trunks in the playable meadow. */
export function createWindbreak(light: Record<string, THREE.IUniform>): THREE.Group {
  const group = new THREE.Group();
  let seed = 317;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const branches: THREE.BufferGeometry[] = [];
  const crowns: number[] = [], sizes: number[] = [];
  function limb(points: THREE.Vector3[], radius: number, tip: number, segments: number) {
    const curve = new THREE.CatmullRomCurve3(points);
    const sides = 5;
    const geometry = new THREE.TubeGeometry(curve, segments, 1, sides, false);
    const position = geometry.attributes.position;
    const offset = new THREE.Vector3();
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
      }
    }
    branches.push(geometry);
  }
  function cluster(x: number, y: number, z: number, width: number, lift: number, sprays = 5) {
    for (let i = 0; i < sprays; i++) {
      const angle = i * 2.4;
      const side = i === 0 ? 0 : .32;
      crowns.push(x + side * width * Math.cos(angle), y + (i === 0 ? .09 : -.04*rand()) * width,
        z + side * width * Math.sin(angle));
      sizes.push(width*(.71+rand()*.35), angle + rand(), lift*(.82 + rand()*.3), rand());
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
          const twigEnd = fork.clone().lerp(tip,.84);
          limb([fork, fork.clone().lerp(tip,.48).add(new THREE.Vector3(0,-h*.022,0)), twigEnd], h*.013, h*.0025, 2);
          cluster(tip.x,tip.y,tip.z,h*(.21+.13*rand()),.31 + .09*i);
        }
      }
    }
  }
  tree(-55,-3,20.5,-.53);
  tree(-56,-17,10.8,-.29);
  tree(-54,19,13,.36);
  tree(-12,-55,9.5,.04);
  tree(32,-56,12.7,-.21);
  tree(55,18,13,.38);
  tree(16,54,10,.32);
  // Narrow groups of lower scrub obscure sections of the concrete parapet.
  for (const [x,z] of [[-48.8,-32],[-48.8,-17],[-48.8,7],[-48.8,34],
    [-39,-48.8],[-14,-48.8],[-2,-48.8],[15,-48.8],[37,-48.8],[48.8,28],[37,48.8]]) {
    for (let i = 0; i < 11; i++) {
      const offset = (rand()-.5)*15, size = 1.35+rand()*4.3;
      const height = 2.45 + size * (.10 + .18*rand());
      cluster(x+(Math.abs(x)>48 ? 0 : offset),height,
        z+(Math.abs(z)>48 ? 0 : offset),size,.31+.26*rand(),4);
    }
  }
  const wood = new THREE.Mesh(mergeGeometries(branches)!,new THREE.MeshLambertMaterial({color:0x343235}));
  for (const b of branches) b.dispose();
  wood.castShadow = wood.receiveShadow = true;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  geo.setIndex([0,1,2,2,1,3]);
  geo.setAttribute('root',new THREE.InstancedBufferAttribute(new Float32Array(crowns),3));
  geo.setAttribute('spray',new THREE.InstancedBufferAttribute(new Float32Array(sizes),4));
  geo.instanceCount = sizes.length/4;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(),91);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: {...light, uBrush:{value:sprayMap()}, uFieldWeather:fieldWeather},
    vertexShader: `
      ${cloudLight}
      uniform sampler2D uPigment;
      varying float vGap;
      attribute vec3 root;
      attribute vec4 spray;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vSeed;
      varying vec3 vAxis;
      ${highlandWind}
      ${meadowWave}
      void main() {
        float a = spray.y;
        vec3 face = normalize(vec3(cameraPosition.x-root.x,.001,cameraPosition.z-root.z));
        vec3 right = vec3(face.z,.10*sin(a)-.03,-face.x) + face * .44*cos(a);
        vec3 rise = vec3(0.,.43+.16*spray.w,0.) + face * .18*sin(a);
        float sway = .017*sin(dot(root.xz,vec2(.48,-.31)) - uTime*1.69) + .005*sin(a+uTime*4.4);
        vec2 front = windFront(root.xz);
        sway += uFieldWeather.x * (.065 + .098 * front.x + .045 * front.y);
        vec3 p = root + .60*spray.x*(position.x*right+position.y*rise + sway*(1.+position.y)*vec3(.77,.1,-.65));
        vUv = vec2(position.x * mix(-1.,1.,step(.38,spray.w)), position.y) * .5+.5;
        vSeed = vec3(spray.zw, distance(cameraPosition,root));
        vAxis = right;
        vGap = cloudVisibility(uPigment,root);
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vSeed;
      varying vec3 vAxis;
      uniform sampler2D uBrush;
      varying float vGap;
      uniform vec4 uFieldWeather;
      uniform vec3 uHorizon,uSunDir,uSunColor;
      uniform float uNight;
      void main() {
        vec4 stamp = texture2D(uBrush,vUv);
        if(stamp.a<.42) discard;
        float sun = vUv.y + dot(vAxis,uSunDir)*(vUv.x-.5)*.43;
        float wash = smoothstep(.12,.62,stamp.r*.78 + sun*.15 + vSeed.x*.15 + vSeed.y*.14);
        vec3 slate = vec3(.011,.041,.046);
        vec3 olive = vec3(.085,.133,.062)*mix(vec3(1.),uSunColor,.21);
        vec3 leaf = mix(slate,olive,wash);
        float catchlight = smoothstep(.06,.67,stamp.g) * smoothstep(.46,.98,sun*.51 + vSeed.x*.46 + vSeed.y*.44);
        leaf = mix(leaf,vec3(.49,.57,.196)*mix(vec3(1.),uSunColor,.42),catchlight*.81);
        // Transmitted light breaks across the tips of each painted spray.
        float edge = smoothstep(.7,.98,sun) * (1.-smoothstep(.52,.97,stamp.a));
        leaf += vec3(.40,.48,.096)*uSunColor * edge;
        leaf *= mix(vec3(.38,.49,.65),vec3(1.10,1.08,1.),vGap);
        leaf = mix(leaf,vec3(.009,.018,.029)+wash*vec3(.008,.013,.014)+catchlight*.025,uNight);
        leaf *= mix(vec3(1.),vec3(.75,.82,.92),uFieldWeather.y*(1.-catchlight));
        vec3 air = uHorizon*vec3(.42,.52,.59);
        gl_FragColor = vec4(mix(leaf, air, smoothstep(28.,125.,vSeed.z)*.33),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  group.add(wood,new THREE.Mesh(geo,mat));
  reflectInLake(group);
  group.add(windblownLeaves(light));
  return group;
}

// Wind carries small groups of folded leaves across the lake and the
// north abutment. Scale out at the ends of each gust, away from the camera.
function windblownLeaves(light: Record<string, THREE.IUniform>): THREE.Mesh {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -.113,0,0, -.023,.035,.041, .095,0,0, -.023,.032,-.041, -.02,-.011,0,
  ],3));
  geometry.setIndex([0,1,4,1,2,4,2,3,4,3,0,4]);
  geometry.instanceCount = 74;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-26,6,-8),40);
  return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: {...light, uFieldWeather:fieldWeather}, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      uniform vec4 uFieldWeather;
      varying float lightness;
      void main(){
        float id = float(gl_InstanceID);
        float seed = fract(id * .618);
        float driftTime = uFieldWeather.w;
        float t = fract(.105*driftTime + .061*id + .006*seed*driftTime);
        float a = 3.7*driftTime + 2.*id;
        float yaw = .83*driftTime+seed*9.;
        vec3 p = position;
        p.yz = mat2(cos(a),sin(a),-sin(a),cos(a))*p.yz;
        p.xz = mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*p.xz;
        vec3 root = vec3(-41.+17.*seed, .34, 13.-fract(.419*id)*29.);
        root += vec3(19.*t, (1.-t)*(3.+6.*seed), -12.*t);
        root += vec3(sin(a*.42),.49*sin(a*.59),1.7*cos(yaw));
        lightness = .5+.48*cos(a);
        float scale = smoothstep(0.,.13,t)*(1.-smoothstep(.76,1.,t));
        gl_Position = projectionMatrix*viewMatrix*vec4(root+scale*p,1.);
      }`,
    fragmentShader: `
      varying float lightness;
      uniform vec3 uSunColor;
      uniform float uNight;
      void main(){
        vec3 leaf = mix(vec3(.028,.051,.035),vec3(.49,.50,.24),lightness);
        gl_FragColor = vec4(leaf*uSunColor*(1.-.9*uNight),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}
