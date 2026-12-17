import * as THREE from 'three';
import { VineSpray, vineMaterial } from './VineSpray';

const V = THREE.Vector3, { sin, cos, PI } = Math;

// A pair of climbing stems. Return the same joint for the rail, foothold
// and leaf shoot so each crosspiece grows out of a knot in the stem.
function rail(y: number, side: number) {
  return new V(side*(.44+.052*sin(y*3.4+side))+.054*sin(y*2.5),
    y,.164+.025*sin(4*y+side));
}

function shoot(spray: VineSpray, y: number, side: number, height: number, i: number) {
  const p = rail(y,side), angle = i*2.4;
  const spread = .34+.08*sin(angle), k = y/height;
  // A climbing shoot hooks over and curls back towards the wall.
  const branch = Array.from({length:19},(_,j) => {
    const u = j/18, a = u*u*6.5;
    const r = (1-u)*.29;
    return new V(p.x+side*(spread*(1-cos(u*PI))*.5+r*sin(a)),p.y+.31-r*cos(a),
      p.z+u*.13+.072*sin(angle+u*3));
  });
  spray.stem(branch,.028,.004,0x327052,0xb7e455,4,k,k+.07);
  for (let n=0;n<5;n++) {
    const s = n%2 ? -1 : 1;
    const d = new V(side*(.71+.3*cos(n+angle)),s*.65+.24*sin(angle),.45+.27*sin(n*2.4));
    const size = (.44-.04*n)*(1+.19*sin(angle+n));
    spray.leaf(branch[1+n*2],d,size,-side*s*.73+.63*cos(n*1.74+angle),n<2 ? 0x46965d : n<4 ? 0x83c443 : 0xceef70,
      k+.01*n,k+.01*n+.07);
  }
}

function ladderSurface(height: number) {
  const spray = new VineSpray();
  const steps = Math.ceil(height*11);
  for (const s of [-1,1]) {
    const stem = Array.from({length:steps+1},(_,i) => rail(height*i/steps,s));
    spray.stem(stem,.104,.039,0x495731,0x799c42,7);
    // Living runner winds around the older, dark stem.
    const braid = stem.map((p,i) => {
      const a = 5*p.y+s+.67*sin(p.y*2), r = .111-.064*i/steps;
      return p.clone().add(new V(r*cos(a),0,r*sin(a)));
    });
    spray.stem(braid,.042,.023,0x46855c,0xa6e474,5);
    const vein = stem.map((p,i) => {
      const a = -7.4*p.y+s+sin(p.y*1.37), r = .108-.065*i/steps;
      return p.clone().add(new V(r*cos(a),0,r*sin(a)));
    });
    spray.stem(vein,.016,.008,0x26b78c,0x8bffd1,4);
    for (let i=0; i<3; i++) {
      const end = rail(0,s);
      const root = new V(end.x+.21*(i-1),0,.046);
      spray.stem([root,root.clone().lerp(rail(.28,s),.3),rail(.46,s)],.018,.084,
        0x396634,0x23583e,5,0,.46/height);
    }
  }
  const rungs = Math.floor(height/.85);
  for (let i=0; i<rungs; i++) {
    const y = .45+i*.85, left = rail(y,-1), right = rail(y,1);
    const rung = Array.from({length:13},(_,j) => {
      const u = j/12, arch = sin(PI*u);
      const p = left.clone().lerp(right,u);
      p.y += (.068*sin(i*2.4)-.034)*arch;
      p.z += .057*arch;
      return p;
    });
    const k = y/height;
    spray.stem(rung,.063,.052,0x4a9954,0x7ec96b,6,k,k+.026);
    const thread = rung.map((p,j) => p.clone().add(new V(0,.055*sin(j*.87+i),.055*cos(j*.87+i))));
    spray.stem(thread,.018,.009,0x52fbb3,0xbeffd9,4,k,k+.026);
    const side = i%2 ? 1 : -1;
    shoot(spray,y,side,height,i);
    if (i%3===0) shoot(spray,y,-side,height,i+5);
  }
  const geo = spray.geometry();
  // Bucket triangles once. A single indexed draw can unfurl from the root
  // without squashing the leaves or moving the climbable contact surface.
  const idx = geo.index!.array, time = geo.getAttribute('growth');
  const slices = Array.from({length:64},() => [] as number[]);
  for (let i=0; i<idx.length;i+=3) {
    const t = Math.max(time.getX(idx[i]),time.getX(idx[i+1]),time.getX(idx[i+2]));
    slices[Math.min(63,Math.floor(t*64))].push(idx[i],idx[i+1],idx[i+2]);
  }
  let count = 0;
  const offsets = slices.map(slice => {
    idx.set(slice,count);
    return count += slice.length;
  });
  geo.deleteAttribute('growth');
  return {geo,offsets};
}

export class VineLadderView extends THREE.Group {
  private readonly offsets: number[];
  private readonly surface: THREE.Mesh<THREE.BufferGeometry,THREE.MeshLambertMaterial>;
  private age = 0;
  growth = 0;

  constructor(height: number) {
    super();
    const { geo, offsets } = ladderSurface(height);
    this.offsets = offsets;
    this.surface = new THREE.Mesh(geo,vineMaterial());
    this.surface.receiveShadow = true;
    this.name = 'Bio · Climbing vines';
    this.add(this.surface);
    this.advance(0);
  }

  advance(dt: number) {
    if (this.growth >= 1) return;
    this.age += dt;
    this.growth = 1 - (1-Math.min(1,this.age*2.3+.095))**2;
    this.surface.geometry.setDrawRange(0,this.offsets[Math.floor(63*this.growth)]);
  }

  dispose() {
    this.removeFromParent();
    this.surface.geometry.dispose();
    this.surface.material.dispose();
  }
}
