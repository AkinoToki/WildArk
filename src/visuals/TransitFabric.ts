import { LedgeIvy, swayIvy } from './LedgeIvy';
import * as THREE from 'three';
import { finishSurface } from './SurfaceFinish';
import { SurfacePaint, weatherSurface } from './Weathering';

type Point = [number, number, number];
const moss = [0x879252, 0x576c47, 0xafb956, 0x809849, 0x60754b];
const iron = 0x374952;
const cement = SurfacePaint.Concrete, green = SurfacePaint.Growth;

// A single station-local batch. Keep most of the sunlit planes quiet:
// the small strokes, torn foliage and exposed framing cluster at the cuts.
export class TransitFabric {
  private positions: number[] = [];
  private colors: number[] = [];
  private surface: number[] = [];
  private tint = new THREE.Color();
  private seed = 7231;
  private rand() { return (this.seed = this.seed * 16807 % 2147483647) / 2147483647; }

  private point(a: Point, paint: SurfacePaint) {
    this.positions.push(...a);
    this.colors.push(this.tint.r, this.tint.g, this.tint.b);
    this.surface.push(paint);
  }

  face(a: Point, b: Point, c: Point, d: Point, color: number, paint = cement, value = 1) {
    this.tint.setHex(color).multiplyScalar(value);
    for (const p of [a,b,c,a,c,d]) this.point(p,paint);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, paint = cement) {
    const l = x-w/2, r = x+w/2, b = y-h/2, t = y+h/2, f = z+d/2, k = z-d/2;
    this.face([l,b,f],[r,b,f],[r,t,f],[l,t,f],color,paint);
    this.face([r,b,k],[l,b,k],[l,t,k],[r,t,k],color,paint);
    this.face([l,b,k],[l,b,f],[l,t,f],[l,t,k],color,paint,.87);
    this.face([r,b,f],[r,b,k],[r,t,k],[r,t,f],color,paint,.87);
    this.face([l,t,f],[r,t,f],[r,t,k],[l,t,k],color,paint,1.04);
    this.face([l,b,k],[r,b,k],[r,b,f],[l,b,f],color,paint,.48);
  }

  beam(a: Point, b: Point, w: number, h: number, color = iron, paint = SurfacePaint.Steel) {
    const start = new THREE.Vector3(...a);
    const axis = new THREE.Vector3(...b).sub(start).normalize();
    const right = new THREE.Vector3(0,1,0);
    if (Math.abs(axis.y) > .98) right.set(1,0,0);
    right.cross(axis).normalize();
    const up = axis.clone().cross(right).multiplyScalar(h/2);
    right.multiplyScalar(w/2);
    const ring = (p: Point) => [[1,1],[-1,1],[-1,-1],[1,-1]].map(([i,j]) =>
      new THREE.Vector3(...p).addScaledVector(right,i).addScaledVector(up,j).toArray());
    const l = ring(a), r = ring(b);
    for (let i=0;i<4;i++) {
      const j = (i+1)%4;
      this.face(l[i],l[j],r[j],r[i],color,paint);
    }
    this.face(l[3],l[2],l[1],l[0],color,paint);
    this.face(r[0],r[1],r[2],r[3],color,paint);
  }

  cable(a: Point, b: Point, sag: number, size = .045, tint = iron) {
    let prev = a;
    for (let n=1;n<=10;n++) {
      const t = n/10;
      const p: Point = [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])-4*sag*t*(1-t),a[2]+t*(b[2]-a[2])];
      this.beam(prev,p,size,size,tint);
      prev = p;
    }
  }

  // Grouped silhouettes of reed grass, bent in the prevailing wind.
  tuft(x: number, y: number, z: number, size: number) {
    for (let i=0;i<48;i++) {
      const r = this.rand(), a = i * 2.4;
      const l = x+Math.cos(a)*size*r, k = z+Math.sin(a)*size*r*.46;
      const h = size*(.17+this.rand()*.54)*(1-.58*r), w = size*(.025+.021*this.rand());
      const dx = (.1+Math.cos(a)*.27)*h, dz = .28*Math.sin(a)*h;
      this.tint.setHex(moss[i%5]);
      this.point([l-w,y,k],green);
      this.point([l+w,y,k+.025],green);
      this.tint.multiplyScalar(1.67);
      this.point([l+dx,y+h,k+dz],green);
    }
  }

  private growth = new LedgeIvy();

  ivy(x: number, y: number, z: number, drop: number, side = 1, width = .95+drop*.45) {
    this.tuft(x,y,z-side*.32,.86);
    if (width>2) {
      this.tuft(x-.35*width,y,z-side*.18,.54);
      this.tuft(x+.28*width,y,z-side*.13,.72);
    }
    this.growth.ledge(x,y,z,width,drop,side);
  }

  // A return around a station corner, facing the arriving traveller.
  westIvy(x:number,y:number,z:number,width:number,drop:number) {
    this.growth.grow((u,t) => [x,y-t*drop,z+width*(u-.5)]);
  }

  mesh(anchor: THREE.Vector3) {
    const geo = new THREE.BufferGeometry();
    this.growth.append(geo,this.positions,this.colors,this.surface);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    geo.setAttribute('surfacePaint',new THREE.Float32BufferAttribute(this.surface,1));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    geo.translate(-anchor.x,-anchor.y,-anchor.z);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.74});
    mat.shadowSide = THREE.BackSide;
    weatherSurface(mat,'mixed');
    finishSurface(mat,'transit');
    const mesh = new THREE.Mesh(geo,mat);
    mesh.castShadow = mesh.receiveShadow = true;
    swayIvy(mesh);
    return mesh;
  }
}
