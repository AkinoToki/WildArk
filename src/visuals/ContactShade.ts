import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';

const UP = new THREE.Vector3(0, 1, 0);

// One draw for foot and prop contact. Project along gravity onto the actual
// support plane, including moving platforms. Never project across open air.
export class ContactShade {
  private readonly discs: THREE.InstancedMesh;
  private readonly pose = new THREE.Object3D();
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly normal = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  constructor(private readonly physics: PhysicsWorld) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      vertexShader: `
        varying vec2 offset;
        varying float weight;
        void main() {
          offset = uv * 2. - 1.;
          weight = instanceColor.r;
          gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 offset;
        varying float weight;
        void main() {
          float fade = max(0., 1. - dot(offset, offset));
          // A compact occluded core and a soft shoulder. Keep the cast
          // shadow readable instead of covering its edge with a grey disk.
          float penumbra = fade * fade;
          gl_FragColor = vec4(.001, .003, .009, weight * penumbra * (.36 + .39 * penumbra));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.discs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, 48);
    this.discs.count = 0;
    this.discs.frustumCulled = false;
    this.discs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.discs.renderOrder = 2;
    physics.scene.add(this.discs);
  }

  private place(position: THREE.Vector3, radius: number, drop: number, owner?: SandboxBody): void {
    this.ray.origin.x = position.x;
    this.ray.origin.y = position.y;
    this.ray.origin.z = position.z;
    const hit = this.physics.world.castRayAndGetNormal(this.ray, drop + .72, false,
      undefined, undefined, owner?.collider);
    if (!hit || hit.normal.y < .76 || this.discs.count >= this.discs.instanceMatrix.count) return;
    const { normal, pose } = this;
    normal.copy(hit.normal).normalize();
    pose.position.copy(position);
    pose.position.y -= hit.timeOfImpact;
    if (pose.position.y <= this.physics.waterBounds.surfaceY && this.physics.isInWater(pose.position)) return;
    // The thin visual grating lies slightly above its smooth ramp collider.
    const raised = pose.position.y < -.12 && pose.position.x > 45 && pose.position.x < 61;
    pose.position.addScaledVector(normal, raised ? .063 : .026);
    pose.quaternion.setFromUnitVectors(UP, normal);
    pose.scale.setScalar(radius * 2);
    pose.updateMatrix();
    this.discs.setMatrixAt(this.discs.count, pose.matrix);
    this.tint.setScalar(1 - THREE.MathUtils.smoothstep(hit.timeOfImpact - drop, 0, .72));
    this.discs.setColorAt(this.discs.count++, this.tint);
  }

  // The vista rig poses only the visual group. Its stationary subjects need
  // contact too, but do not warrant physics queries on every preview frame.
  private readonly lastPreview = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastBodyCount = -1;
  updatePreview(feet?: THREE.Vector3): void {
    const count = this.physics.bodies.length;
    if (count === this.lastBodyCount &&
        (feet ? this.lastPreview.equals(feet) : this.lastPreview.y === Infinity)) return;
    this.update(feet);
    this.lastBodyCount = count;
    if (feet) this.lastPreview.copy(feet);
    else this.lastPreview.y = Infinity;
  }

  update(feet?: THREE.Vector3): void {
    this.lastBodyCount = -1;
    this.discs.count = 0;
    if (feet) this.place(this.pose.position.copy(feet).addScaledVector(UP, .22), .86, .22);
    for (const body of this.physics.bodies) {
      if (!body.isDynamic || body.state.destroyed) continue;
      this.place(body.mesh.position, 1.46, .95, body);
    }
    this.discs.instanceMatrix.needsUpdate = true;
    if (this.discs.instanceColor) this.discs.instanceColor.needsUpdate = true;
  }
}

// Contact patches for solid scenery use the sampled tangent plane. They
// never raycast each tree or place a second light in a settlement.
export function rootedShade(capacity:number) {
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      varying vec2 at;
      void main(){
        at=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 at;
      void main(){
        float p=max(0.,1.-dot(at,at));
        gl_FragColor=vec4(.01,.014,.021,.48*p*p);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),material,capacity);
  mesh.frustumCulled=false;
  mesh.count=0;
  const pose=new THREE.Object3D();
  return {
    mesh,
    add(x:number,y:number,z:number,width:number,depth:number,normal:THREE.Vector3) {
      if(mesh.count>=capacity)return;
      pose.position.set(x,y+.036,z);
      pose.scale.set(width,1,depth);
      pose.quaternion.setFromUnitVectors(UP,normal);
      pose.updateMatrix();
      mesh.setMatrixAt(mesh.count++,pose.matrix);
      mesh.instanceMatrix.needsUpdate=true;
    },
  };
}
