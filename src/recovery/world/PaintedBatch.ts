import * as THREE from 'three';

// Each template fits a unit box. The second component of the scale follows the
// length of a limb. Keep the same faceting and directional wash as the S3 yard.
const shapes = {
  box: new THREE.BoxGeometry(),
  rock: new THREE.IcosahedronGeometry(.5, 0),
  round: new THREE.CylinderGeometry(.5, .5, 1, 12),
  hex: new THREE.CylinderGeometry(.5, .5, 1, 6),
  trunk: new THREE.CylinderGeometry(.34, .5, 1, 7),
  canopy: new THREE.IcosahedronGeometry(.5, 1),
  bud: new THREE.OctahedronGeometry(.5),
  spire: new THREE.CylinderGeometry(.12, .5, 1, 8),
};

type Shape = keyof typeof shapes | THREE.BufferGeometry;
type Point = readonly [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

/** Bake painted solids into one indexed mesh per moving or differently lit part.
 * No per-piece meshes, materials or temporary geometry clones are needed. */
export class PaintedBatch {
  private readonly stamps: { shape: THREE.BufferGeometry; color: number; transform: THREE.Matrix4 }[] = [];
  private readonly rotation = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly offset = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  add(shape: Shape, color: number, x: number, y: number, z: number,
      width: number, height: number, depth: number, yaw = 0, pitch = 0, roll = 0): void {
    this.rotation.setFromEuler(this.euler.set(pitch, yaw, roll, 'YXZ'));
    this.stamp(shape, color, x, y, z, width, height, depth);
  }

  limb(from: Point, to: Point, diameter: number, color: number, shape: Shape = 'trunk'): void {
    this.offset.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const length = this.offset.length();
    if (!length) return;
    this.rotation.setFromUnitVectors(UP, this.offset.divideScalar(length));
    this.stamp(shape, color, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2,
      (from[2] + to[2]) / 2, diameter, length, diameter);
  }

  private stamp(key: Shape, color: number, x: number, y: number, z: number,
                width: number, height: number, depth: number): void {
    const transform = new THREE.Matrix4().compose(
      this.offset.set(x, y, z), this.rotation, this.scale.set(width, height, depth)
    );
    this.stamps.push({ shape: typeof key === 'string' ? shapes[key] : key, color, transform });
  }

  bake(): THREE.BufferGeometry {
    let vertices = 0, indices = 0;
    for (const { shape } of this.stamps) {
      vertices += shape.attributes.position.count;
      indices += shape.index?.count ?? shape.attributes.position.count;
    }
    const positions = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    const normals = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    const colors = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    const index = new THREE.BufferAttribute(
      vertices < 65536 ? new Uint16Array(indices) : new Uint32Array(indices), 1
    );
    const normalMatrix = new THREE.Matrix3();
    const v = new THREE.Vector3(), tint = new THREE.Color();
    let start = 0, next = 0;
    for (const { shape, color, transform } of this.stamps) {
      normalMatrix.getNormalMatrix(transform);
      tint.setHex(color);
      const { position, normal } = shape.attributes;
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(transform);
        positions.setXYZ(start + i, v.x, v.y, v.z);
        v.fromBufferAttribute(normal, i).applyNormalMatrix(normalMatrix);
        normals.setXYZ(start + i, v.x, v.y, v.z);
        const shade = .89 + .11 * v.y;
        colors.setXYZ(start + i, tint.r * shade, tint.g * shade, tint.b * shade);
      }
      const count = shape.index?.count ?? position.count;
      for (let i = 0; i < count; i++) index.setX(next++, start + (shape.index?.getX(i) ?? i));
      start += position.count;
    }
    this.stamps.length = 0;
    return new THREE.BufferGeometry()
      .setAttribute('position', positions)
      .setAttribute('normal', normals)
      .setAttribute('color', colors)
      .setIndex(index);
  }
}
