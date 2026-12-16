import * as THREE from 'three';
import { FLOE_DEPTH, FLOE_HALF } from '../physics/IcePlacement';

// A single draw with chamfered corners, a blue lower lip, broad translucent-
// looking facets and tapering seams. The geometry and material are shared.
function makeIce() {
  const positions: number[] = [], colors: number[] = [];
  type Point = [number,number,number];
  function tri(a: Point,b: Point,c: Point, color: number) {
    positions.push(...a,...b,...c);
    const col = new THREE.Color(color);
    for (let i=0;i<3;i++) colors.push(col.r,col.g,col.b);
  }
  const h = FLOE_DEPTH/2, r = FLOE_HALF;
  const outline = [[-1,-.84],[-1,.73],[-.79,1],[.86,1],[1,.87],[1,-.81],[.84,-1],[-.88,-1]];
  const edge = (scale: number, y: number) => outline.map(([x,z]): Point => [x*r*scale,y,z*r*scale]);
  const bottom = edge(.95,-h), wall = edge(1,h-.056), top = edge(.968,h);
  const tones = [0x76caed,0x91e3ff,0x90d8f4,0xb8f2ff,0x79c7e4,0x8eddf3,0x9ee9ff,0xb8efff];
  for (let i=0;i<8;i++) {
    const j=(i+1)%8;
    tri([-.32,h,.26],top[i],top[j],tones[i]);
    tri([0,-h,0],bottom[j],bottom[i],0x368eb6);
    tri(bottom[i],bottom[j],wall[j],0x2b94c5);
    tri(bottom[i],wall[j],wall[i],0x53bbde);
    tri(wall[i],wall[j],top[j],0xc7f4ff);
    tri(wall[i],top[j],top[i],0xe8ffff);
    const p: Point = [top[j][0]*.9,h+.003,top[j][2]*.9];
    tri(top[i],p,top[j],0xd9f8ff);
  }
  for (const s of [-1,1]) {
    const point = (x:number,z:number):Point => [s*x,h+.006,s*z];
    const a = point(-1.38,.52), b = point(-.78,.38), c = point(-.64,.12);
    tri(a,b,point(-1.38,.605),0xf1ffff);
    tri(b,c,point(-.75,.39),0xf1ffff);
    tri(c,point(-.27,-.02),point(-.67,.12),0xf1ffff);
    tri(b,point(-.32,.52),point(-.81,.41),0xe8ffff);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .29, emissive: 0x215982, emissiveIntensity: .31,
    side: THREE.DoubleSide
  }));
  mesh.receiveShadow = true;
  return mesh;
}
let prototype: ReturnType<typeof makeIce> | undefined;
export function buildIceFloe() {
  return (prototype ??= makeIce()).clone();
}
