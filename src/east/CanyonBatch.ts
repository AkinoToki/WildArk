import * as THREE from 'three';
import { LedgeIvy, swayIvy } from '../visuals/LedgeIvy';
import { SurfacePaint as Paint, weatherSurface } from '../visuals/Weathering';

const cube = new THREE.BoxGeometry();
const gravel = new THREE.IcosahedronGeometry(.5);
const wheel = new THREE.CylinderGeometry(.5,.5,1,12).rotateX(Math.PI*.5);
const yAxis = new THREE.Vector3(0,1,0);
export type P = [number,number,number];
export const rot = (x=0,y=0,z=0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z,'YXZ'));

/** Bake world-space positions so the shared ruin brush can cross material seams. */
export class CanyonBatch {
  private points:number[]=[];
  private colors:number[]=[];
  private paint:number[]=[];
  private color = new THREE.Color();
  private v = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private at = new THREE.Vector3();
  private span = new THREE.Vector3();
  readonly ivy = new LedgeIvy(true);

  private stamp(geometry:THREE.BufferGeometry,p:P,size:P,tint:number,q:THREE.Quaternion,paint:Paint) {
    this.m.compose(this.at.fromArray(p),q,this.span.fromArray(size));
    this.color.setHex(tint);
    const a = geometry.attributes.position;
    const index = geometry.index;
    for(let i=0,n=index ? index.count : a.count;i<n;++i) {
      const v=this.v.fromBufferAttribute(a,index ? index.getX(i) : i).applyMatrix4(this.m);
      this.points.push(v.x,v.y,v.z);
      this.colors.push(this.color.r,this.color.g,this.color.b);
      this.paint.push(paint);
    }
  }

  box(p:P,size:P,tint:number,q=rot(),paint=Paint.Concrete) {
    this.stamp(cube,p,size,tint,q,paint);
  }
  stone(p:P,size:P,tint:number,q:THREE.Quaternion,paint=Paint.MossySlate) {
    this.stamp(gravel,p,size,tint,q,paint);
  }
  tire(p:P,size:P,tint:number,q:THREE.Quaternion) {
    this.stamp(wheel,p,size,tint,q,Paint.Steel);
  }
  rod(a:P,b:P,r:number,tint:number) {
    const delta = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a));
    const length=delta.length();
    const q=new THREE.Quaternion().setFromUnitVectors(yAxis,delta.normalize());
    this.box([(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],[r,length,r],tint,q,Paint.Steel);
  }
  flake(a:P,b:P,c:P,tint:number,paint=Paint.Growth) {
    this.color.setHex(tint);
    this.points.push(...a,...b,...c);
    for(let i=0;i<3;++i) this.colors.push(this.color.r,this.color.g,this.color.b);
    this.paint.push(paint,paint,paint);
  }
  // Reserve paint 6–8 for the housing shader. The existing colour stream
  // holds UVs and one stable room seed on those triangles.
  pane(corners:[P,P,P,P],seed:number,kind:0|1|2) {
    for(const k of [0,1,3,3,2,0]){
      this.points.push(...corners[k]);
      this.colors.push(k%2,k>>1,seed);
      this.paint.push(6+kind);
    }
  }
  bake() {
    const geo=new THREE.BufferGeometry();
    this.ivy.append(geo,this.points,this.colors,this.paint);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.points,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    geo.setAttribute('surfacePaint',new THREE.Uint8BufferAttribute(this.paint,1));
    geo.computeVertexNormals();
    return geo;
  }
  finish(parent:THREE.Group,name:string,cast:boolean) {
    const geo=this.bake();
    const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,shadowSide:THREE.BackSide});
    weatherSurface(mat,'mixed');
    const mesh=new THREE.Mesh(geo,mat);
    mesh.name=name;
    mesh.castShadow=cast;
    mesh.receiveShadow=true;
    swayIvy(mesh);
    parent.add(mesh);
    return mat;
  }
}
