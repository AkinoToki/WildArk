import * as THREE from 'three';
import { VineSpray, vineMaterial } from './VineSpray';

const V = THREE.Vector3, { sin, cos, PI } = Math;
const span = 6;

// Author the braid once, along local X. The growth coordinate is its
// attachment point. All vertices of a leaf ride the same ring of the braid.
function cordGeometry() {
  const spray = new VineSpray();
  const trunk = Array.from({length:65},(_,i) => {
    const u = i/64, a = u*23;
    return new V(span*u,.018*sin(a),.018*cos(a));
  });
  spray.stem(trunk,.073,.049,0x235b40,0x589957);
  const twine = trunk.map((p,i) => {
    const a = i*.57+.61*sin(i*.22);
    return new V(p.x,.077*sin(a),.077*cos(a));
  });
  spray.stem(twine,.041,.022,0x539c51,0xa3dc65,5);
  const filament = twine.map((p,i) => p.clone().multiplyScalar(1.29).setX(trunk[i].x));
  spray.stem(filament,.012,.008,0x37eaba,0xa9ffbf,3);
  for (let i=0; i<8; i++) {
    const j = 5+i*8, k = j/64, a = i*2.4;
    const b = twine[j];
    const shoot = b.clone().add(new V(.08,.14*cos(a),.14*sin(a)));
    spray.stem([b,shoot],.024,.014,0x33836a,0x7ed757,4,k,k);
    for (const s of [-1,1]) {
      const dir = new V(.52+.17*s,cos(a+s*.9),sin(a+s*.9));
      spray.leaf(shoot,dir,.32+.08*cos(a+s),s*.6,s>0 ? 0xaadb51 : 0x58ad62,k,k);
    }
  }
  const geo = spray.geometry();
  // Store offsets from each joint, not absolute positions. This lets the
  // vine stretch many metres without stretching its leaves or cross-section.
  const x = geo.getAttribute('position'), g = geo.getAttribute('growth');
  for (let i=0;i<x.count;i++) x.setX(i,x.getX(i)-span*g.getX(i));
  return geo;
}

/** Both physical endpoints stay exact. The slack arc, twining, moving
 * highlights and travelling growth front affect only the render buffers. */
export class VineCord extends THREE.Mesh<THREE.BufferGeometry,THREE.MeshLambertMaterial> {
  private readonly axis = new V();
  private readonly side = new V(0,0,1);
  private readonly lift = new V();
  private readonly from = new V();
  private readonly to = new V();
  private readonly joint = new V();
  private readonly original: Float32Array;
  private readonly colors: Float32Array;
  private sag = 0;
  private bend = 0;
  private curl = 0;
  private clock = 0;
  growth = 0;

  constructor() {
    super(cordGeometry(),vineMaterial());
    this.name = 'Bio · Spring vine';
    this.frustumCulled = this.visible = false;
    const {position,color} = this.geometry.attributes;
    this.original = new Float32Array(position.array);
    this.colors = new Float32Array(color.array);
    (position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    (this.geometry.attributes.normal as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    (color as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  }

  sample(u: number, out: THREE.Vector3) {
    const w = sin(u*PI);
    out.lerpVectors(this.from,this.to,u);
    out.y -= (this.sag + this.curl*sin(9*u+.52*sin(4*this.clock)))*w;
    return out.addScaledVector(this.side,this.bend*w*sin(7*u+.21*sin(3*this.clock)));
  }

  follow(a: THREE.Vector3, b: THREE.Vector3, slack: number, time: number, growth = 1) {
    const length = a.distanceTo(b);
    this.visible = length > .05;
    if (!this.visible) return;
    this.clock = time;
    this.growth = growth;
    this.from.copy(a);
    this.to.copy(b);
    const { axis,side,lift,original,colors,joint } = this;
    axis.subVectors(b,a).normalize();
    side.addScaledVector(axis,-axis.dot(side));
    if (side.lengthSq()<.0001) {
      if (Math.abs(axis.y) > .9) side.set(0,axis.z,-axis.y);
      else side.set(axis.z,0,-axis.x);
    }
    side.normalize();
    lift.crossVectors(side,axis);
    const tension = 1-THREE.MathUtils.smoothstep(slack,0,.65);
    this.sag = Math.max(0,Math.min(.11+.43*slack,.36*length,.74,(a.y+b.y)*.5-.18))*(1-axis.y**2);
    this.bend = Math.min(length*.15,.13+.21*(1-tension));
    this.curl = Math.min(length*.03,.12)*(1-axis.y**2);
    const {position,color,growth: attachment} = this.geometry.attributes;
    let previous = -1, scale = 0, pulse = 0;
    for (let i=0;i<position.count;i++) {
      const u = attachment.getX(i);
      if (u!==previous) {
        previous = u;
        this.sample(u,joint);
        scale = Math.min(1,length*.88)*THREE.MathUtils.smoothstep(1.09*growth-u,0,.085);
        pulse = (.5+.5*cos(17*u-9*time))**6 * (.15+.77*tension);
      }
      const j = i*3;
      const x = scale*original[j], y = scale*original[j+1], z = scale*original[j+2];
      position.setXYZ(i,joint.x+axis.x*x+lift.x*y+side.x*z,
        joint.y+axis.y*x+lift.y*y+side.y*z,joint.z+axis.z*x+lift.z*y+side.z*z);
      const brightness = 1+1.5*pulse;
      color.setXYZ(i,colors[j],colors[j+1]*brightness,colors[j+2]+pulse*.29);
    }
    this.geometry.computeVertexNormals();
    position.needsUpdate = color.needsUpdate = true;
  }

  dispose() {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
