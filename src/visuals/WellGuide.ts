import * as THREE from 'three';
import { WellMarker } from './WellMarker';

const axis = new THREE.Vector3(0,0,1);

// Keep the pointer upright above tall grass and fuel. The footprint alone
// follows the ground normal. Both are depth-tested against actual terrain.
export class WellGuide {
  readonly root = new THREE.Group();
  private readonly footprint = new WellMarker();
  private readonly pointer:THREE.Mesh;

  constructor() {
    const vertices:number[] = [], colors:number[] = [];
    const facet = (hex:number,...coords:number[]) => {
      const c = new THREE.Color(hex);
      for (let i=0;i<coords.length;i+=2) {
        vertices.push(coords[i],coords[i+1],0);
        colors.push(c.r,c.g,c.b);
      }
    };
    for (const sign of [-1,1]) {
      const x = .28*sign;
      facet(0x002fa7,0,1.72,x,2.32,0,2.61);
      facet(0x94eaff,0,1.89,x*.76,2.3,0,2.1);
      facet(0xffffff,0,2.1,x*.76,2.3,0,2.53);
      facet(0x90e4ff,0,1.75,.017*sign,.91,0,0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    this.pointer = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors:true,side:THREE.DoubleSide,toneMapped:false,
    }));
    this.root.name = 'Astra · Well placement';
    this.footprint.show(1.4,Math.PI*.25);
    this.root.add(this.footprint.root,this.pointer);
  }

  show(scene:THREE.Scene, camera:THREE.Camera, floor:THREE.Vector3, normal:THREE.Vector3) {
    if (!this.root.parent) scene.add(this.root);
    this.root.position.copy(floor).addScaledVector(normal,.065);
    this.footprint.root.quaternion.setFromUnitVectors(axis,normal);
    this.pointer.rotation.y = Math.atan2(camera.position.x-floor.x,camera.position.z-floor.z);
  }
}

// Four inward-facing ice-blue pointers distinguish a friendly well from the
// boss's ground danger rings. One unlit draw, following the floating disk.
export function intakeRing() {
  const points: number[] = [];
  const at = (angle: number, radius: number) =>
    points.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    at(a, .79); at(a - .078, 1); at(a, .95);
    at(a, .79); at(a + .078, 1); at(a, .95);
    for (let j = 0; j < 20; j++) {
      const b = a + .124 + j * .066, c = b + .066;
      at(b, .987); at(c, .987); at(c, 1);
      at(b, .987); at(b, 1); at(c, 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0xa4f6ff, side: THREE.DoubleSide, depthWrite: false, transparent: true,
    toneMapped: false, forceSinglePass: true,
  }));
  mesh.renderOrder = 3;
  return mesh;
}

// One draw for thin gold and blue facets radiating from the core.
export function overloadRays() {
  const points:number[] = [], rgba:number[] = [];
  const gold = new THREE.Color(0xffcf71), blue = new THREE.Color(0x4288ff);
  const pearl = new THREE.Color(0xfff6df).multiplyScalar(2);
  for (let i = 0; i < 24; i++) {
    const a = i*Math.PI/12, x = Math.cos(a), z = Math.sin(a);
    const height = .26 + .59*Math.sin(7*a) + (i%3 ? 0 : .58);
    const length = .78 + .31*Math.cos(5*a);
    const accent = i%3 ? gold : blue;
    for (const side of [-1,1]) {
      const w = side * (i%3 ? .035 : .066);
      points.push(.16*x,.16*height,.16*z, .65*x-z*w,.65*height,.65*z+x*w, length*x,length*height,length*z);
      rgba.push(pearl.r,pearl.g,pearl.b,.05, pearl.r,pearl.g,pearl.b,1, accent.r,accent.g,accent.b,.14);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  shape.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
  const mesh = new THREE.Mesh(shape,new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
  }));
  mesh.renderOrder = 4;
  return mesh;
}
