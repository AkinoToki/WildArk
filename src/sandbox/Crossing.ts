import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { TransitFabric } from '../visuals/TransitFabric';
import { SurfacePaint } from '../visuals/Weathering';
import { reflectInLake } from '../visuals/LakeReflection';
import { bearing, decks, masts, spans, teeth, transitXZ } from './TransitPlan';

const steel = SurfacePaint.Steel, coating = SurfacePaint.Enamel;
const enamel = 0xe7e3cf, carbon = 0x283746, rail = 0x4d6669, rust = 0x974f34, saffron = 0xffb623;

// Cut stencil painted on the face of a pier, no font or texture requests.
function number07(f: TransitFabric, x:number, y:number, z:number, k:number) {
  const line = (a:number,b:number,c:number,d:number) =>
    f.beam([x+k*a,y+k*b,z],[x+k*c,y+k*d,z],.022,.144*k,enamel,coating);
  line(-.57,.43,-.08,.43);
  line(-.57,-.43,-.08,-.43);
  line(-.51,-.37,-.51,.37);
  line(-.15,-.37,-.15,.37);
  line(.04,.43,.57,.43);
  line(.5,.38,.16,-.5);
}

function viaduct(f: TransitFabric, part:number) {
  const {low,high,pillar:p,top:y,sign:s} = decks[part];
  const end = s > 0 ? high : low, len = high-low, mid = (high+low)/2;
  for (const side of [-1,1]) {
    const z = side*2.9;
    // Dark articulated bearing with a pale cap. All load-bearing volume
    // is already in the plan, including the soffit and the broken ends.
    f.box(mid,y-.91,z,len,.92,.04,carbon,steel);
    f.box(mid,y-.53,z+side*.029,len,.14,.036,rail,steel);
    f.box(mid,y-1.32,z+side*.025,len,.19,.05,rail,steel);
    f.box(mid,y-.17,z+side*.027,len,.26,.039,enamel,coating);
    for (let x=low+.4;x<high;x+=2.67) {
      f.box(x,y-.9,z+side*.051,.13,.79,.055,rail,steel);
      f.box(x,y-.18,z+side*.048,.031,.32,.025,carbon,steel);
    }
    f.box(p,y-1.7,z,2.33,.52,.11,0x607678,steel);
    f.box(p,1.01,z,2.33,2.02,.063,0x536367);
    f.box(p,2.12,z,2.33,.21,.065,saffron,coating);
    f.box(p-.78,(y+.22)/2,z,.24,y-4.35,.058,rail,steel);
    f.box(p+.27,y-3.33,z,1.48,1.6,.068,carbon,coating);
    number07(f,p+.27,y-3.33,z+side*.042,1.04);
    // Long painted guide marks through the vegetation on top.
    f.box(mid,y+.008,side*2.5,len-.3,.011,.14,0xe7d595,coating);
    f.box(mid,y+.009,side*2.22,len-.3,.012,.047,0xe7d595,coating);
    const x = end-s*.6;
    // A few torn cantilevers and trailing service cables at the broken joint.
    f.beam([x,y-.65,z*.94],[end+s*1.15,y-1.06,z*.96],.18,.26,rust);
    f.beam([x,y-1.13,z*.85],[end+s*1.24,y-1.67,z*.87],.17,.14,carbon);
    f.cable([x,y-.88,z],[x-s*4.9,y-1.15,z+side*.17],1.54,.059);
    f.cable([x,y-1.12,z],[x-s*4.9,y-1.06,z+side*.17],1.25,.038,rust);
    for (let n=0;n<4;n++) {
      const q = x-s*(1.21+n*.18);
      f.beam([q,y-.6,z+side*.067],[q-s*.24,y-1.15,z+side*.067],.03,.106,saffron,coating);
    }
    f.ivy(end-s*3.21,y,z,3.24,side);
    f.ivy(p+s*1.84,y,z,2.46,side,1.65);
    f.ivy(p-s*3.62,y,z,3.8,side,3.52);
    if (part === 1) f.ivy(21.9,y,z,4.37,side);
  }
  for (let x=low+1;x<high-.8;x+=3.8) f.box(x,y+.011,.08,1.8,.012,.091,enamel,coating);
  for (const [v0,v1,reach] of teeth) {
    const u = end + s*reach;
    // A chalk lip and a larger cool fracture plane share the ragged
    // contour at each cut. End the strokes before the adjacent finger.
    const span = v1-v0;
    const a = s > 0 ? v0 : v1, b = s > 0 ? v1 : v0;
    const split = a+s*span*(.37+.13*reach);
    const cap = (v:number, inset:number): [number,number,number] => [u-s*inset,y+.004,v];
    const cut = (v:number, drop:number): [number,number,number] => [u+s*.004,y-drop,v];
    const ridge = .07+.085*reach;
    f.face(cap(a,0), cap(a,.045), cap(split,ridge), cap(split,0), 0xd5d2b7);
    f.face(cap(split,0), cap(split,ridge), cap(b,.018), cap(b,0), 0xc6c5af);
    f.face(cut(a,0), cut(split,0), cut(split,.07), cut(a,.18), 0xb3b5a1);
    f.face(cut(split,0), cut(b,0), cut(b,.28), cut(split,.07), 0xa2aaa0);
    f.face(cut(split,.07), cut(b,.28), cut(b-s*.09,.56), cut(split+s*.14,.36), 0x5e747b);
    f.box(u,y-1.13,(v0+v1)/2,.026,.61,span,0x465459);
    for (let i=0;i<4;i++) {
      const v = v0 + (v1-v0)*(.16+.19*i);
      const h = y-.29-.23*(i%3);
      f.beam([u,h,v],[u+s*(i%2?.43:.95),h-.07*i,v-.06],.045,.048,rust);
    }
    f.tuft(u-s*.81,y,v0+.57,.76);
  }
  for (let x=low+1;x<high-.51;x+=3.6) {
    f.box(x,y+.004,0,.034,.006,5.8,rail,steel);
    f.box(x,y-1.427,0,.33,.03,5.58,rail,steel);
    f.box(x,y+.043,-2.81,1.68,.083,.16,rail,steel);
    f.tuft(x,y,2.56,.57);
    f.tuft(x+.23,y,-2.68,.72);
  }
  if (part === 1) {
    for (const x of masts) {
      f.box(x,y+.32,-2.63,.34,.64,.38,rail,steel);
      f.box(x,y+.77,-2.63,.31,.14,.34,saffron,coating);
      f.beam([x,y+3.04,-2.52],[x,y+4.19,-1.14],.095,.12);
      f.box(x,y+4.07,.22,.24,.23,.25,rust,steel);
      f.box(x,y+4.3,.64,.26,.25,.19,saffron,coating);
    }
    const [a,b] = masts;
    f.cable([a,y+4.02,.22],[b,y+4.02,.22],.64,.043);
    f.cable([a,y+4.49,-2.6],[b,y+4.49,-2.6],1.24,.058,rust);
    f.cable([b,y+4.49,-2.6],[33.4,y+5.55,-2.62],1.63,.058);
    f.ivy(b,y+4.17,.26,1.08);
  }
  for (const side of [-1,1]) {
    const x = p+side*1.16;
    f.box(x,1,0,.036,2,5.8,rail,steel);
    f.box(x,2.12,0,.047,.21,5.8,saffron,coating);
    f.box(x,y-1.72,0,.055,.58,5.8,rail,steel);
    for (const v of [-1.97,1.97]) {
      f.box(x,(y-1.66)/2,v,.05,y-1.66,.34,0x5e7472,steel);
      f.box(x+side*.035,3.2,v,.034,1.68,.093,saffron,coating);
    }
  }
}

function station(f:TransitFabric) {
  // Fractured canopy, inset curtain wall and a single public wayfinding panel.
  for (const [x,y,z,w] of [[29.625,13.91,6.85,11.55],[28.475,4.72,5.5,9.85],
    [29.1,9.35,5.5,8.6],[29.15,9.35,-4.8,8.5]]) {
    f.box(x,y-.28,z,w,.44,.037,rail,steel);
    f.box(x,y-.12,z,w,.15,.061,enamel,coating);
    for (let u=x-w*.5+.58;u<x+w*.5;u+=2.31) f.box(u,y-.329,z,.081,.43,.068,carbon,steel);
    f.ivy(x-w*.32,y,z,y>12 ? 5.82 : 2.41,Math.sign(z),w*.31);
    f.ivy(x+w*.26,y,z,3.27,Math.sign(z),w*.2);
    f.tuft(x,y,z-.4,.99);
  }
  f.westIvy(23.85,13.91,5.4,2.46,3.88);
  f.westIvy(23.85,13.91,2.12,1.48,1.73);
  f.westIvy(23.55,4.72,4.27,1.82,2.26);
  // A sealed lift shaft on the east end, facing the arriving player.
  for (const dir of [-1,1]) {
    const x = dir<0 ? 33.4 : 35.4;
    f.box(x,8.75,-.75,.07,15.86,5.95,0x344651,steel);
    for (let n=0;n<5;n++) {
      const v = -3.5+n*1.26;
      f.box(x+dir*.04,8.75,v,.047,15.84,.115,0x999e94,steel);
      for (let k=0;k<4;k++) {
        const y=2.4+k*3.92;
        f.box(x+dir*.045,y,v+.561,.055,2.94,1.04,(k+n)%4 ? 0x4c646a : 0x729090,coating);
      }
    }
    for (const h of [4.44,9.17,13.45]) f.box(x+dir*.057,h,-.76,.086,.31,6.5,carbon,steel);
  }
  for (const x of [25.85,32.9]) {
    f.box(x,1.14,6.85,.96,2.28,.042,rail,steel);
    f.box(x,2.33,6.85,.96,.15,.063,saffron,coating);
    f.box(x+.28,7.76,6.85,.14,9.76,.073,0x556568,steel);
  }
  f.box(34.4,10.9,4.95,2.02,11.64,.072,carbon,coating);
  f.box(34.4,14.11,5.02,2.04,.25,.086,saffron,coating);
  number07(f,34.4,15.4,5.09,1.45);
  f.box(34.4,15.4,-4.6,2.02,2.8,.085,carbon,coating);
  number07(f,34.4,15.42,-4.66,1.45);
  f.ivy(33.77,16.8,4.95,.67,1,.57);
  f.ivy(34.01,18.97,-4.6,2.06,-1,1.09);
  f.tuft(32.48,3.48,13.81,1.02);
  f.tuft(29.73,1.98,14.27,.79);
  for (const x of [27.5,28.5,31.6,33.7]) f.tuft(x,13.91,2.1,1.09);
  for (const z of [-4.31,-3.86,-2.28,-1.83]) {
    f.beam([33.97,18.9,z],[34.13,20.22+Math.sin(z*6)*.54,z+.13],.063,.063,rust);
  }
  for (let i=0;i<5;i++) {
    const x=24.56+i*1.61;
    f.box(x,13.12,4.27,.14,.08,4.85,carbon,steel);
    f.box(x,4.093,4.14,.12,.05,2.52,carbon,steel);
  }
  f.cable([25.9,13.09,6.88],[32.88,12.89,6.89],1.12);
  f.cable([26.08,12.98,6.87],[32.88,12.89,6.89],1.38,.032,rust);
}

// Share the windows' day/night fade. Keep the strips unshadowed and batched
// so that the entire route costs one draw, without additional point lights.
export function buildLineLights(material: THREE.Material) {
  const lamps: [number,number,number,number,number,number][] = [];
  for (const {low,high,top} of decks) {
    for (let u=low+1.64;u<Math.min(24,high);u+=5.34) {
      for (const side of [-1,1]) lamps.push([u,top-.88,side*2.94,.81,.104,.065]);
    }
  }
  for (const u of [25.34,28.58,31.8]) {
    lamps.push([u,4.074,4.16,.175,.061,1.8],[u,13.125,4.16,.175,.061,1.8]);
  }
  for (const [h,v] of [[14.78,-2.939],[14.78,-1.679],[10.9,.841],[7,-1.679],[3.06,-2.939]]) {
    for (const side of [-1,1]) lamps.push([34.4+side*1.09,h,v,.045,.29,.96]);
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),material,lamps.length);
  mesh.name = '07 号站 · 引导灯';
  const m = new THREE.Matrix4();
  lamps.forEach(([u,y,v,w,h,d],i) => mesh.setMatrixAt(i,m.makeScale(w,h,d).setPosition(u,y,v)));
  mesh.rotation.y = -bearing;
  mesh.position.z = transitXZ(0,0)[1];
  return mesh;
}

const layers = ['旧线西桥 · 湖岸','旧线东桥 · 草坡','07 号站 · 候车厅'];
const templates: THREE.Mesh[] = [];

// Keep one static body per contiguous structure. Each visible step, wall and
// overhead surface is a separate cuboid on it, including the open roof slot.
export function buildCrossing(physics:PhysicsWorld) {
  const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-bearing);
  spans.forEach((pieces,i) => {
    const a = pieces[0];
    if (!templates[i]) {
      const f = new TransitFabric();
      for (const b of pieces) {
        // Only the catenary fittings rise above the deck on the east span.
        const mast = i === 1 && b.y > decks[1].top;
        f.box(b.u,b.y,b.v,b.w,b.h,b.d,b.tint,mast ? steel : SurfacePaint.Concrete);
      }
      if (i < 2) viaduct(f,i);
      else station(f);
      templates[i] = f.mesh(new THREE.Vector3(a.u,a.y,a.v));
    }
    const [x,z] = transitXZ(a.u,a.v);
    const mesh = templates[i].clone();
    mesh.customDepthMaterial = templates[i].customDepthMaterial;
    mesh.name = layers[i];
    if (!i) reflectInLake(mesh);
    const sb = physics.addStaticBox(new THREE.Vector3(x,a.y,z),
      new THREE.Vector3(a.w,a.h,a.d).multiplyScalar(.5),mesh,layers[i],['ClimbableWall'],rotation);
    for (const b of pieces.slice(1)) {
      const desc = RAPIER.ColliderDesc.cuboid(b.w/2,b.h/2,b.d/2)
        .setTranslation(b.u-a.u,b.y-a.y,b.v-a.v)
        .setFriction(sb.collider.friction()).setRestitution(sb.collider.restitution());
      const collider = physics.world.createCollider(desc,sb.body);
      physics.bodyByHandle.set(collider.handle,sb);
    }
  });
}
