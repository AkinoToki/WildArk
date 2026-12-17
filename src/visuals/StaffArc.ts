import * as THREE from 'three';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import type { PhaseId } from '../arts/types';
import type { OperatorMotion } from './OperatorMotion';

const steps = 32;
const bands = [0, .47, .81, .91, 1, 1.13, 1.21];
const opacity = [0, .37, .84, 1, .43, .78, 0];
const crestWhite = new THREE.Color(3,2.97,2.82);

/** A single curved brush stroke with a fine detached edge. The leading
 * point follows the crystal in player space, including on sloping ground. */
export class StaffArc {
  private readonly vertices = new THREE.BufferAttribute(new Float32Array((steps+1)*bands.length*3),3);
  private readonly colours = new THREE.BufferAttribute(new Float32Array((steps+1)*bands.length*4),4);
  private readonly mesh: THREE.Mesh;
  private readonly tint = new THREE.Color();
  private readonly rim = new THREE.Color();
  private readonly crest = new THREE.Color();
  private readonly tip = new THREE.Vector3();

  constructor(parent: THREE.Group) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',this.vertices.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color',this.colours.setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let i=0;i<steps;i++) for (const band of [0,1,2,3,5]) {
      const a = i*bands.length+band, b = a+bands.length;
      indices.push(a,b,a+1,b,b+1,a+1);
    }
    geo.setIndex(indices);
    this.mesh = new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
      vertexColors:true, side:THREE.DoubleSide, transparent:true, depthWrite:false, forceSinglePass:true,
    }));
    this.mesh.name = 'Staff wake';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  update(m: Pick<OperatorMotion,'strike'|'sweep'|'spin'>, staff: THREE.Group, socket: THREE.Object3D, phase: PhaseId) {
    const { strike, sweep, spin } = m;
    this.mesh.visible = staff.visible && strike > .08 && sweep > .005;
    if (!this.mesh.visible) return;
    const tip = this.tip.copy(socket.position).multiply(staff.scale).applyQuaternion(staff.quaternion).add(staff.position);
    const angle = Math.atan2(-tip.x,-tip.z);
    const reach = Math.hypot(tip.x,tip.z);
    const span = spin ? Math.min(4.38,sweep*2*Math.PI) : 2.22*sweep;
    const breadth = .72*strike*THREE.MathUtils.smoothstep(span,0,.57);
    this.tint.set(PHASE_CONFIGS[phase].colorHex).multiplyScalar(1.35);
    this.rim.set(PHASE_CONFIGS[phase].accentHex).multiplyScalar(2.1);
    this.crest.copy(this.rim).lerp(crestWhite,.49);
    for (let i=0;i<=steps;i++) {
      const trail = i/steps, a = angle - trail*span;
      const weight = Math.sin(Math.PI*Math.pow(trail,.68));
      const width = breadth*weight;
      const y = tip.y + (spin ? .15*Math.sin(trail*span) : .49*sweep*trail);
      const dry = Math.sin(26*trail - 2*sweep);
      const fine = THREE.MathUtils.smoothstep(dry,-.83,.1);
      for (let j=0;j<bands.length;j++) {
        const n = i*bands.length+j;
        // A clean hot leading edge, a dry tail, and a second fine stroke
        // that breaks up as it peels away from the body of the cut.
        const drag = j < 2 ? .094*dry*trail : j > 4 ? .21*trail : 0;
        const radius = reach + (bands[j]+drag-(spin ? .51 : .22))*width;
        const col = j===3 ? this.crest : j===2 || j===5 ? this.rim : this.tint;
        this.vertices.setXYZ(n,-Math.sin(a)*radius,y+(bands[j]-.5)*width*.38,-Math.cos(a)*radius);
        this.colours.setXYZW(n,col.r,col.g,col.b,opacity[j]*(1-trail*trail)*strike*(j>4 ? fine : 1));
      }
    }
    this.vertices.needsUpdate = this.colours.needsUpdate = true;
  }
}
