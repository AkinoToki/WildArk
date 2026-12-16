import * as THREE from 'three';
import type { PlayerController } from '../player/PlayerController';

// Two short ribbons in a single draw. Store where the wing tips actually were,
// so a turn bends the wake instead of rotating the whole stroke with the actor.
const count = 26;
const paper = new THREE.Color(.83, 1, 1.05);

export class FlightWake {
  private readonly samples = Array.from({ length: count }, () => ({
    tips: [new THREE.Vector3(), new THREE.Vector3()], color: new THREE.Color(),
    time: -1, strength: 0,
  }));
  private readonly positions = new THREE.BufferAttribute(new Float32Array(count*4*3), 3);
  private readonly colors = new THREE.BufferAttribute(new Float32Array(count*4*4), 4);
  private readonly mesh: THREE.Mesh;
  private readonly point = new THREE.Vector3();
  private readonly inverse = new THREE.Matrix4();
  private time = 0;
  private last = -1;
  private riding = false;
  private used = 0;

  constructor(group: THREE.Group) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.positions.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', this.colors.setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let i = 0; i < count-1; i++) for (let j = 0; j < 2; j++) {
      const v = 4*i + 2*j;
      indices.push(v,v+1,v+4, v+1,v+5,v+4);
    }
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    });
    mat.forceSinglePass = true;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'Flight wake';
    this.mesh.frustumCulled = this.mesh.visible = false;
    group.add(this.mesh);
  }

  update(dt: number, p: PlayerController, sails: THREE.Object3D[], deployed: number) {
    const ride = p.locomotion === 'riding';
    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    const active = ride || p.locomotion === 'gliding';
    const strength = THREE.MathUtils.smoothstep(speed, 2.5, ride ? 16 : 7)
                   * THREE.MathUtils.smoothstep(deployed, .65, .96);
    this.mesh.visible = false;
    if (!active || this.riding !== ride || dt > .1) this.used = 0;
    if (!active || (!strength && !this.used)) return;
    this.time += dt;
    this.riding = ride;
    p.group.updateWorldMatrix(true,false);
    this.inverse.copy(p.group.matrixWorld).invert();
    // Keep a live leading point even on displays faster than 60 Hz.
    if (!this.used || this.time-this.last >= 1/60-1e-6) {
      this.samples.unshift(this.samples.pop()!);
      this.used = Math.min(this.used + 1, count);
      this.last = this.time;
    }
    const head = this.samples[0];
    head.time = this.time;
    head.strength = strength;
    head.color.copy(paper);
    if (ride) head.color.lerp(p.staffCrystalMat.emissive,.68).multiplyScalar(1.8);
    for (let j=0; j<2; j++) {
      const side = j*2-1;
      const tip = head.tips[j];
      if (ride) p.staffGroup.localToWorld(tip.set(side*.31,1.17,0));
      else sails[j].localToWorld(tip.set(side*1.77,0,.2));
      // A teleport must never string a stroke across the arena.
      if (this.used > 1 && tip.distanceToSquared(this.samples[1].tips[j]) > 9) this.used = 1;
    }

    const life = ride ? .28 : .4;
    let visible = false;
    for (let i=0; i<this.used; i++) {
      const sample = this.samples[i], color = sample.color;
      const age = Math.min(1, (this.time - sample.time)/life);
      const weight = sample.strength * (1-age*age);
      const width = (ride ? .061 : .033) * weight * (.48 + .52*Math.sin(Math.PI*age));
      visible ||= weight > .01;
      for (let j=0; j<2; j++) {
        const index = i*4 + j*2;
        const pt = this.point.copy(sample.tips[j]).applyMatrix4(this.inverse);
        pt.y += .18*age*age;
        pt.x += (j*2-1)*age*age*(ride ? .39 : .21);
        this.positions.setXYZ(index,pt.x,pt.y+width,pt.z);
        this.positions.setXYZ(index+1,pt.x,pt.y-width,pt.z);
        this.colors.setXYZW(index,color.r,color.g,color.b,weight*(ride ? .93 : .67));
        this.colors.setXYZW(index+1,color.r,color.g,color.b,0);
      }
      if (age >= 1) { this.used = i+1; break; }
    }
    if (!visible) this.used = 0;
    if (this.used < 2) return;
    this.mesh.geometry.setDrawRange(0, (this.used-1)*12);
    this.positions.needsUpdate = this.colors.needsUpdate = true;
    this.mesh.visible = true;
  }
}
