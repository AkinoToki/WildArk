import * as THREE from 'three';

/** A single rotating mesh, in metres around the feet. The tips dip below
 * the orbit so its silhouette stays readable from a low camera. */
export function hoverSigil() {
  const xyz: number[] = [], rgba: number[] = [], faces: number[] = [];
  const ink = new THREE.Color(0x002fa7);
  const blue = new THREE.Color(0x388cff).multiplyScalar(1.35);
  const ice = new THREE.Color(0xd5fcff).multiplyScalar(2);
  function vertex(angle: number, radius: number, y: number, c: THREE.Color, opacity: number) {
    xyz.push(Math.cos(angle)*radius, y, Math.sin(angle)*radius);
    rgba.push(c.r, c.g, c.b, opacity);
    return xyz.length/3 - 1;
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI/2;
    for (let j = 0; j <= 18; j++) {
      const t = j/18, angle = a + .14 + t * 1.31;
      const width = .063 * Math.sin(t * Math.PI) ** .7;
      const y = -.07 + .068 * Math.sin(2*angle);
      const r = .63 + .07*t;
      const k = vertex(angle,r-width,y+.024,blue,0);
      vertex(angle,r-.17*width,y,ice,.94);
      vertex(angle,r+.34*width,y-.012,ink,.92);
      vertex(angle,r+width,y-.046,blue,0);
      if (j) for (let l=k; l<k+3; l++) faces.push(l-4,l-3,l,l-3,l+1,l);
    }
    // Four suspended cut crystals. Share the arc's palette across the facets.
    const p = vertex(a,.66,.08,ice,1);
    vertex(a,.66,-.24,ink,.96);
    vertex(a,.50,-.04,blue,.88);
    vertex(a-.103,.66,-.04,ice,1);
    vertex(a,.83,-.04,blue,.91);
    vertex(a+.103,.66,-.04,ink,1);
    for (let j = 0; j<4; j++) {
      const b = p+2+j, c = p+2+(j+1)%4;
      faces.push(p,b,c,p+1,c,b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
  geometry.setIndex(faces);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true, transparent: true, depthWrite: false, forceSinglePass: true,
  }));
  mesh.name = 'Astra · Suspension';
  mesh.visible = false;
  return mesh;
}
