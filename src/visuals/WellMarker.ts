import * as THREE from 'three';

// Ring and inner diamond are horizontal, so both the landing site and the
// radius of a ground pulse can be read from the normal over-shoulder view.
const band = new THREE.RingGeometry(.937, 1, 80);
const diamond = new THREE.RingGeometry(.47, .53, 4);
const rim = new THREE.RingGeometry(.988, 1.012, 80);
const ice = new THREE.MeshBasicMaterial({ color: 0xa5f7ff, side: THREE.DoubleSide });
const floor = new THREE.MeshBasicMaterial({ color: 0x133abd, side: THREE.DoubleSide });

export class WellMarker {
  readonly root = new THREE.Group();
  private readonly star = new THREE.Group();
  constructor() {
    this.root.rotation.x = -Math.PI / 2;
    this.root.add(new THREE.Mesh(band, floor), new THREE.Mesh(rim, ice), this.star);
    for (let i = 0; i < 2; i++) {
      const point = new THREE.Mesh(diamond, ice);
      point.scale.set(1.66, .30, 1);
      point.rotation.z = i * Math.PI / 2;
      this.star.add(point);
    }
  }

  show(radius: number, spin?: number) {
    this.root.visible = radius > 0;
    this.root.scale.setScalar(radius);
    this.star.visible = spin !== undefined;
    this.star.rotation.z = spin ?? 0;
  }
}
