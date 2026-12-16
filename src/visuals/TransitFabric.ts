import * as THREE from 'three';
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

  beam(a: Point, b: Point, w: number, h: number, color = iron) {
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
      this.face(l[i],l[j],r[j],r[i],color);
    }
    this.face(l[3],l[2],l[1],l[0],color);
    this.face(r[0],r[1],r[2],r[3],color);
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

  ivy(x: number, y: number, z: number, drop: number, side = 1) {
    this.tuft(x,y,z-side*.32,.86);
    const tip = z+.067*side;
    for (let k=-3;k<=3;k++) {
      const px = x+k*.21;
      const length = drop * (.6+.4*this.rand())*(1-.18*Math.abs(k));
      const steps = Math.ceil(length/.104);
      let prev: Point = [px,y+.015,z-side*.14];
      for (let i=0;i<=steps;i++) {
        const t = i / steps;
        const u = px+.124*Math.sin(4*t+k)+.18*t, v = y-length*t;
        const f = tip+side*(.09*this.rand()+.06*Math.sin(t*6+k));
        const width = (.07 + this.rand()*.16)*(1-.71*t);
        if (i%3===0) {
          this.beam(prev,[u,v,f],.023,.023,0x465337);
          prev = [u,v,f];
        }
        const dx = width*(i%2 ? 1 : -1);
        this.face([u,v,f],[u+dx*1.22,v+width*.11,f+.03],[u+dx*1.7,v-width*1.39,f+.054],
          [u+dx*.21,v-width,f+.065],moss[Math.floor(this.rand()*5)],green);
      }
    }
  }

  mesh(anchor: THREE.Vector3) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    geo.setAttribute('surfacePaint',new THREE.Float32BufferAttribute(this.surface,1));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    geo.translate(-anchor.x,-anchor.y,-anchor.z);
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    mat.shadowSide = THREE.BackSide;
    weatherSurface(mat,'mixed');
    const mesh = new THREE.Mesh(geo,mat);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
