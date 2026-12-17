import * as THREE from 'three';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import type { PhaseId } from '../arts/types';

const forward = new THREE.Vector3(0, 0, 1);
const tau = 2 * Math.PI;
const capacity = 4;

/** A short afterimage of an already resolved cast. All strokes share one draw. */
export class CastFlash {
  private readonly strokes = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: .77, depthWrite: false }), capacity * 48);
  private readonly casts = Array.from({ length: capacity }, () => ({
    origin: new THREE.Vector3(), frame: new THREE.Quaternion(), length: 0, t: 1, age: 0,
    phase: 'thermal' as PhaseId, charged: false, colour: new THREE.Color(), edge: new THREE.Color(),
  }));
  private next = 0;
  private readonly pose = new THREE.Object3D();
  private readonly axis = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.strokes.name = 'Cast afterimages';
    this.strokes.frustumCulled = false;
    this.strokes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.reset();
    scene.add(this.strokes);
  }

  emit(origin: THREE.Vector3, hit: THREE.Vector3, phase: PhaseId, charged: boolean): void {
    const length = this.axis.subVectors(hit, origin).length();
    if (length < .001) return;
    const cast = this.casts[this.next++ % capacity];
    cast.length = length;
    cast.origin.copy(origin);
    cast.frame.setFromUnitVectors(forward, this.axis.normalize());
    cast.phase = phase;
    cast.charged = charged;
    cast.colour.set(PHASE_CONFIGS[phase].colorHex).multiplyScalar(1.35);
    cast.edge.set(PHASE_CONFIGS[phase].accentHex).multiplyScalar(2.55);
    cast.t = 0;
    cast.age = 0;
    this.update(0);
  }

  reset(): void {
    for (const cast of this.casts) cast.t = 1;
    this.strokes.visible = false;
    this.strokes.count = this.next = 0;
  }

  update(dt: number, realDt = dt): void {
    const mesh = this.strokes;
    mesh.count = 0;
    for (const cast of this.casts) {
      if (cast.t >= 1) continue;
      // A short real-time flare, then a slower echo. Cap the stretch in
      // tactical reflex mode so the next cast still reads independently.
      cast.age += realDt;
      cast.t += Math.max(dt,realDt*.68) / (cast.charged ? .255 : .165);
      if (cast.t >= 1) continue;
      const { t, length, phase, frame, origin, colour, edge, charged } = cast;
      const scale = (charged ? 1.45 : 1) * Math.min(1, length / 1.3);
      const fade = (1 - t) * scale;
      // Express each stroke as two polar offsets about the local cast axis.
      const stroke = (z: number, r: number, u: number, end: number, s: number, v: number,
        width: number, tint: THREE.Color) => {
        this.a.set(r * Math.cos(u), r * Math.sin(u), z).applyQuaternion(frame).add(origin);
        this.b.set(s * Math.cos(v), s * Math.sin(v), end).applyQuaternion(frame).add(origin);
        const size = this.axis.subVectors(this.b, this.a).length();
        if (size < .0001 || width <= 0) return;
        this.pose.position.lerpVectors(this.a, this.b, .5);
        this.pose.quaternion.setFromUnitVectors(forward, this.axis.normalize());
        this.pose.scale.set(width * fade, width * fade, size * .5);
        this.pose.updateMatrix();
        mesh.setMatrixAt(mesh.count, this.pose.matrix);
        mesh.setColorAt(mesh.count++, tint);
      };

      // Hit and trace coincide. A very thin hot filament flares briefly,
      // then the remaining coloured brushwork follows the point of impact.
      const flash = Math.max(0,1-cast.age/(charged ? .079 : .053));
      const withdraw = 1-(1-t)**2;
      stroke(withdraw*length, 0, 0, length, 0, 0, phase === 'bio' ? .036*flash : .044+.026*flash, colour);
      if (flash > 0) stroke(0,0,0,length,0,0,.032*flash,edge);
      const rays = charged ? 8 : 4;
      for (let i = 0; flash > 0 && i < rays; i++) {
        const angle = i * tau / rays + .6;
        stroke(0, (.035+.17*(1-flash))*scale, angle, .16*scale, (.47-.23*flash)*scale, angle, .031*flash, edge);
      }

      // Keep each motif proportionate on close hits. Pull the trailing end
      // of the brush towards contact faster than the forward end.
      const n = charged ? 12 : 8;
      const spread = scale * (.38+.62*THREE.MathUtils.smoothstep(t,0,.39));
      const delta = (1 - t) / n, step = delta * length;
      for (let i = 0; i < n; i++) {
        const u = t + delta * i, z = u * length;
        const radius = spread * Math.sin(Math.PI * u);
        if (phase === 'thermal') {
          // Roll a tapered ember plume around the filament. A few streaks
          // peel away tangentially, in the same sense as the main curl.
          const bend = (.8 - .17 * t) * tau, angle = u * bend + 2 * t;
          const next = u + delta;
          const r = .2 * radius, tip = .2 * spread * Math.sin(Math.PI * next);
          stroke(z, r, angle, z + step, tip, angle + bend * delta, .043 + .11 * r, colour);
          if (i % 3 === 1) stroke(z, r, angle, z + step * .8, r * 1.8, angle + .75, .035, edge);
        } else if (phase === 'cryo') {
          // Alternating broad and narrow facets read as a fracture.
          const r = radius * (i % 2 ? .21 : .11);
          const angle = .54 * i + t;
          stroke(z, r, angle, z + step * .71, r, angle + Math.PI, .041, edge);
          stroke(z, r, angle + 1.57, z + step * .71, r, angle - 1.57, .029, colour);
        } else if (phase === 'kinetic') {
          // Paired golden chevrons converge towards the hit.
          for (let side = 0; side < 2; side++) {
            const angle = 1.1 + t + side * Math.PI;
            stroke(z, .27 * radius, angle, z + step * .71, 0, 0, .053, i % 2 ? edge : colour);
          }
        } else {
          // Asymmetric shoots cross the ray, splitting towards the hit.
          // Fade the straight guide early to show the bends against the sky.
          for (let side = 0; side < 2; side++) {
            const bend = side ? 6.2 : -8.3, a = u*bend + t*2 + side*Math.PI;
            const width = side ? .22 : .36;
            const tip = spread * Math.sin(Math.PI*(u+delta))*width;
            stroke(z,radius*width,a,z+step,tip,a+delta*bend,.059-.04*u,side ? edge : colour);
            if (i%4 === side+1) {
              stroke(z,radius*width,a,z+.61*step,tip+.22*radius,a-.67,.04,edge);
            }
          }
        }
      }
    }
    mesh.visible = mesh.count > 0;
    if (mesh.visible) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }
}
