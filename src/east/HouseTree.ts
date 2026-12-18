import * as THREE from 'three';
import { boughs } from '../visuals/Boughs';
import { getBrushField } from '../visuals/BrushField';
import { cloudUniforms } from '../visuals/CloudLight';
import { fieldHorizon } from '../visuals/WeatherGround';

const { sin, cos, PI } = Math;
const base = new THREE.Vector3(81,13.5,4.5);

/** The garden's old fig grew towards the western gap in the buildings.
 * Structural wood and aerial roots share one mesh. All the leaves, down
 * to the little hanging shoots, use the valley's wind and light atlas. */
export function growHouseTree(group:THREE.Group, scene:THREE.Scene) {
  const points:number[] = [], colors:number[] = [], indices:number[] = [];
  const roots:number[] = [], sprays:number[] = [];
  let seed = 82139;
  const rand = () => (seed = seed*16807 % 2147483647) / 2147483647;
  const radial = (p:THREE.Vector3, a:number, r:number, h:number) =>
    new THREE.Vector3(p.x+r*cos(a),p.y+h,p.z+r*sin(a));
  const dark = new THREE.Color(0x55463a), bark = new THREE.Color(0xa08b68);
  const moss = new THREE.Color(0x84a444), tone = new THREE.Color();
  const n = new THREE.Vector3();

  // Twist the flutes around each branch as it changes direction. Sharing
  // ring vertices maintains a continuous highlight along each ridge.
  function limb(path:THREE.Vector3[], start:number, tip:number, rings:number, sides:number) {
    const offset = points.length/3;
    const curve = new THREE.CatmullRomCurve3(path);
    curve.arcLengthDivisions = 3*rings;
    const {normals,binormals} = curve.computeFrenetFrames(rings,false);
    const phase = rand()*PI*2;
    for(let i=0;i<=rings;i++) {
      const t = i/rings, p = curve.getPointAt(t);
      const width = tip+(start-tip)*(1-t)**1.35;
      for(let j=0;j<sides;j++) {
        const a = 2*PI*j/sides+t*.76;
        n.copy(normals[i]).multiplyScalar(cos(a)).addScaledVector(binormals[i],sin(a));
        const rib = .5+.5*cos(7*a+phase+t*1.6);
        const r = width*(.86+.21*rib+.085*rand());
        points.push(p.x+r*n.x,p.y+r*n.y,p.z+r*n.z);
        const green = Math.max(0,n.y*.62-.22*n.x+.27*sin(a*3+phase+6*t));
        tone.copy(dark).lerp(bark,rib*.68).lerp(moss,green*.84)
          .multiplyScalar((.74+rand()*.37)*THREE.MathUtils.smoothstep(p.y-base.y,-.5,.52));
        colors.push(tone.r,tone.g,tone.b);
        if(!i) continue;
        const b = offset+i*sides, u = b+j, v = b+(j+1)%sides;
        indices.push(u-sides,v-sides,u, v-sides,v,u);
      }
    }
  }
  function tuft(p:THREE.Vector3,width:number,light:number,count:number) {
    const phase = rand()*6.28;
    // Scatter shorter, backlit tufts over the broad masses to break up
    // overlapping edges when the underside is seen from the terrace.
    if(width>1) for(let i=0;i<4;i++) {
      const a = 2.4*i+phase+.51;
      roots.push(p.x+.49*width*cos(a),p.y+width*(.075+.11*cos(5*a)),p.z+.41*width*sin(a));
      sprays.push(width*(.45+.11*cos(a)),a,light+.14,.2+i*.23);
    }
    for (let i=0;i<count;i++) {
      const a = phase+i*2.4, spread = i ? width*(.19+.29*rand()) : 0;
      roots.push(p.x+spread*cos(a),p.y+width*(rand()*.20-.12)-spread*.09,p.z+spread*sin(a));
      sprays.push(width*(.72+.52*rand()),a+rand()*.5,light-.5*spread/width,rand());
    }
  }

  // Buttresses peter out into the flower bed, leaving the path clear.
  for(let i=0;i<10;i++) {
    const a = 2.4*i, r = 1.75+1.21*rand();
    limb([radial(base,a,.38,1.49),radial(base,a+.24,.78,.48),
      radial(base,a,.59*r,.19),radial(base,a-.32,r,-.06)],.43,.024,8,7);
  }
  const trunk = [base.clone(),radial(base,2.7,.3,1.38),radial(base,.64,.43,3.5),
    radial(base,1.93,.97,5.14),radial(base,3.55,.88,6.44),radial(base,3.16,1.6,9.34)];
  limb(trunk,1.16,.21,29,23);

  // Three tiers of scaffold branches, with upturned forks catching
  // light above a few drooping runners on the lower silhouette.
  for(let i=0;i<16;i++) {
    const tier = i<7 ? 0 : i<13 ? 1 : 2;
    const start = trunk[tier+2], a = i*2.4+.26*rand();
    const reach = (9.22-2.45*tier+1.25*rand())*(1-.118*cos(a));
    const lift = 2.72+.41*tier+1.65*rand();
    const elbow = radial(start,a+.18,reach*.36,lift*.52);
    const joint = radial(start,a-.06,reach*.69,lift*.6);
    const tip = radial(start,a,reach,lift);
    limb([start,elbow,joint,radial(start,a+.05,.88*reach,.69*lift),tip],.48-.09*tier,.032,10,9);
    tuft(tip,2.60+.81*rand(),1.02+.16*tier,7);
    for(const sign of [-1,1]) {
      const fork = radial(joint,a+sign*(.75+.41*rand()),.41*reach,lift*(.26+.34*rand()));
      limb([joint,radial(joint,a+sign*1.13,.21*reach,.32),fork],.18,.024,5,6);
      tuft(fork,2.01+rand(),.82+.19*tier,6);
      const spur = radial(elbow,a+sign*.91,reach*.33,lift*.7);
      limb([elbow,radial(elbow,a+.47*sign,.15*reach,.54),spur],.19,.028,5,6);
      tuft(spur,1.94+.85*rand(),.89+.16*tier,6);
      if (!tier && rand()>.29) {
        for(let k=0;k<3;k++) {
          const end = radial(fork,a+sign,.21+.32*rand(),-1.2-1.43*rand());
          limb([fork,fork.clone().lerp(end,.62),end],.032,.006,4,4);
          for(let j=1;j<=4;j++) {
            const cp = fork.clone().lerp(end,(j-.4)/4);
            roots.push(cp.x,cp.y,cp.z);
            sprays.push(.36-.05*j+.09*cos(j),a+j*2.4,.38,j*.17);
          }
        }
      }
    }
  }
  const apex = radial(base,3.18,1.41,12.17);
  limb([trunk[5],radial(apex,.44,.42,-1.26),apex],.24,.029,6,7);
  tuft(apex,3.4,1.22,9);
  for(let i=0; i<5; i++) {
    const top = radial(apex,i*2.4,2.67,-.69+.41*rand());
    limb([trunk[5],radial(trunk[5],i*2.4,.99,1.16),top],.15,.018,5,5);
    tuft(top,2.55,1.2,5);
  }

  for(let i=0;i<7;i++) {
    const a = 2.4*i;
    const path = [radial(base,a,1.26,-.06),radial(trunk[1],a-.64,.84,.12),
      radial(trunk[1],a-1.18,.91,.89),radial(trunk[2],a-1.94,.62,-.23),
      radial(trunk[3],a-2.49,.39,.34)];
    limb(path,.17,.058,13,6);
    if (i%3===1) tuft(path[2],.62,.57,4);
  }

  // Dense, windblown sprays break up the parapet contour and the window planters.
  for(let i=0;i<91;i++){
    const x=62.8+i/90*26.4;
    for(const z of [13.8,-4.17]){
      const size=1.08+.57*rand()+.44*sin(1.6*x);
      for(let j=0;j<3;j++){
        roots.push(x+.61*(rand()-.5),13.96+.45*size*rand(),z+1.46*(rand()-.5));
        sprays.push(size,rand()*6.28,.85*rand()+.42,rand());
      }
    }
  }
  for(const edge of [64.43,88.54]){
    for(let i=0;i<71;i++){
      const size=1.2+.86*rand();
      roots.push(edge+3.7*(rand()-.5),.46+.54*rand()*size,16.06+1.9*(rand()-.5));
      sprays.push(size,rand()*6.28,.84*rand()+.23,rand());
    }
  }

  // Strands of fig roots find the east downpipe. Stagger their ends
  // instead of repeating the same rectangular fringe on each floor.
  for(let k=0;k<5;k++){
    const x=85.7+.29*k,z=15.79+.04*k;
    const end=4.45+1.78*(k%4);
    const nodes=[new THREE.Vector3(x,13.31,14.8),new THREE.Vector3(x,13.72,z-.39),
      new THREE.Vector3(x+.26,12.94,z+.08),new THREE.Vector3(x-.53,11.48,z+.13),
      new THREE.Vector3(x+.25,10.35,z+.05),new THREE.Vector3(x+.55,end,z+.36)];
    limb(nodes,.15-.019*k,.018,18,6);
    const curve=new THREE.CatmullRomCurve3(nodes);
    for(const t of [.21,.39,.72,.84]){
      const p=curve.getPoint(t);
      tuft(p,.44+.35*rand(),.58+.55*rand(),4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const wood = new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true}));
  wood.name = 'Roof fig · heartwood';
  wood.castShadow = wood.receiveShadow = true;

  const trees = scene.getObjectByName('Highland boughs') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial> | undefined;
  const sky = trees?.material.uniforms;
  const crown = boughs(roots,sprays,sky ?? {
    ...cloudUniforms, uSunDir:{value:new THREE.Vector3(-1,1,-1).normalize()},uSunColor:{value:new THREE.Color(0xfff0d4)},
    uNight:{value:0},uDusk:{value:0},uHorizon:fieldHorizon,uPigment:{value:getBrushField()},
  },sky?.uBrush.value ?? (typeof document==='undefined' ? new THREE.Texture() : undefined));
  crown.name = 'Roof fig · crown';
  crown.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(76,13,5),25);
  group.add(wood,crown);
}
