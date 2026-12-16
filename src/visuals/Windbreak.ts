import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { reflectInLake } from './LakeReflection';

// A crown is built from overlapping sprays. Paint a continuous core and
// a broken penumbra of leaves, so the shape holds up at the last mip levels.
function sprayMap(): THREE.CanvasTexture {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 256;
  const ctx = sheet.getContext('2d')!;
  let seed = 719;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const ellipse = (x: number, y: number, w: number, h: number, a: number, light: number) => {
    ctx.fillStyle = 'rgb(' + Math.round(light * 255) + ',0,0)';
    ctx.beginPath();
    ctx.ellipse(x,y,w,h,a,0,2*Math.PI);
    ctx.fill();
  };
  ellipse(128,132,67,51,0,.44);
  for (let i = 0; i < 58; i++) {
    const a = i * 2.4, r = Math.sqrt(rand()) * 93;
    const x = Math.cos(a) * r + 127, y = Math.sin(a) * r * .87 + 130;
    const l = .21 + rand() * .52;
    ellipse(x,y,18,13,a,l);
    for (let j = 0; j < 45; j++) {
      const t = rand() * Math.PI * 2, d = 29 * Math.sqrt(rand());
      ellipse(x+d*Math.cos(t),y+.88*d*Math.sin(t),3+rand()*5,1.8+rand()*2.1,
        t + .7*rand(),l*.79+rand()*.40);
    }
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
  const origin = new THREE.Vector3(0,1,0);
  const crowns: number[] = [], sizes: number[] = [];
  function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, end: number) {
    const line = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(end,r,line.length(),6,1,true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(origin,line.normalize()));
    branches.push(g.translate((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5));
  }
  function cluster(x: number, y: number, z: number, width: number, lift: number) {
    for (let i = 0; i < 5; i++) {
      const angle = i * 2.4;
      const side = i === 0 ? 0 : .34;
      crowns.push(x + side * width * Math.cos(angle), y + (i === 0 ? .09 : -.04*rand()) * width,
        z + side * width * Math.sin(angle));
      sizes.push(width*(.71+rand()*.35), angle + rand(), lift*(.82 + rand()*.3), rand());
    }
  }
  function tree(x: number, z: number, h: number, lean: number) {
    let trunk = new THREE.Vector3(x, 1, z);
    const at = (t: number) => new THREE.Vector3(x+h*.048*Math.sin(7*t), 2.6+h*t, z+h*lean*(t+.08*Math.sin(9*t)));
    for (let i = 1; i <= 6; i++) {
      const joint = at(i/6);
      limb(trunk,joint,h*(.065-.009*i),h*(.056-.009*i));
      trunk = joint;
      if (i < 3) continue;
      for (let j = 0; j < 3; j++) {
        const a = i*1.94+j*2.19;
        const spread = (.48 + rand()*.19 - i*.046)*h;
        const fork = joint.clone().add(new THREE.Vector3(.53*Math.cos(a)*spread,h*(.08+.1*rand()),.61*Math.sin(a)*spread));
        limb(joint,fork,h*.026,h*.012);
        for (const sign of [-1,1]) {
          const tip = fork.clone().add(new THREE.Vector3(.46*Math.cos(a+.54*sign)*spread,
            h*(.015+.12*rand()),.53*Math.sin(a+.54*sign)*spread));
          limb(fork,tip,h*.013,h*.003);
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
    for (let i = 0; i < 13; i++) {
      const offset = (rand()-.5)*15, size = 1.35+rand()*4.3;
      cluster(x+(Math.abs(x)>48 ? 0 : offset),2.61+size*.12,
        z+(Math.abs(z)>48 ? 0 : offset),size,.31+.29*rand());
    }
  }
  const wood = new THREE.Mesh(mergeGeometries(branches)!,new THREE.MeshLambertMaterial({color:0x463c35}));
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
    side: THREE.DoubleSide, uniforms: {...light, uBrush:{value:sprayMap()}},
    vertexShader: `
      attribute vec3 root;
      attribute vec4 spray;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vSeed;
      varying vec3 vAxis;
      void main() {
        float a = spray.y;
        vec3 face = normalize(vec3(cameraPosition.x-root.x,.001,cameraPosition.z-root.z));
        vec3 right = vec3(face.z,.14*sin(a),-face.x) + face * .44*cos(a);
        vec3 rise = vec3(0.,.51+.13*spray.w,0.) + face * .18*sin(a);
        float sway = .018*sin(dot(root.xz,vec2(.48,-.31)) - uTime*1.69) + .007*sin(a+uTime*4.4);
        vec3 p = root + .60*spray.x*(position.x*right+position.y*rise + sway*(1.+position.y)*vec3(.77,.1,-.65));
        vUv = position.xy*.5+.5;
        vSeed = vec3(spray.zw, distance(cameraPosition,root));
        vAxis = right;
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vSeed;
      varying vec3 vAxis;
      uniform sampler2D uBrush;
      uniform vec3 uHorizon,uSunDir,uSunColor;
      uniform float uNight,uDusk;
      void main() {
        vec4 stamp = texture2D(uBrush,vUv);
        if(stamp.a<.38) discard;
        float sun = vUv.y + dot(vAxis,uSunDir)*(vUv.x-.5)*.81;
        float band = smoothstep(1.02,1.27,sun*.65+stamp.r*.52+vSeed.x*.57+.24*vSeed.y);
        vec3 leaf = mix(vec3(.009,.044,.036),vec3(.31,.49,.058)*uSunColor,band);
        leaf *= (.32+.7*vSeed.x)*(.68+.58*stamp.r);
        leaf = mix(leaf,vec3(.008,.025,.052)+band*vec3(.008,.03,.038),uNight);
        vec3 air = uHorizon*vec3(.51,.68,.76);
        gl_FragColor = vec4(mix(leaf, air, smoothstep(27.,125.,vSeed.z)*.55),1.);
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
    uniforms: light, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      uniform float uTime;
      varying float lightness;
      void main(){
        float id = float(gl_InstanceID);
        float seed = fract(id * .618);
        float t = fract(.105*uTime + .061*id + .006*seed*uTime);
        float a = 3.7*uTime + 2.*id;
        float yaw = .83*uTime+seed*9.;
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
        vec3 leaf = mix(vec3(.033,.091,.012),vec3(.95,.91,.135),lightness);
        gl_FragColor = vec4(leaf*uSunColor*(1.-.9*uNight),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}
