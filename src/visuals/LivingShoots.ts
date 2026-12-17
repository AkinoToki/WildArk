import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { ImpactEvent } from '../core/ImpactEvent';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { VineSpray, vineMaterial, shadeFibres } from './VineSpray';

const V = THREE.Vector3, { cos, sin, PI } = Math;
const up = new V(0,1,0), axle = new THREE.Quaternion().setFromAxisAngle(new V(1,0,0),PI/2);
const ease = THREE.MathUtils.smoothstep;
const contacts = 4;
export const shootLifetime = 1.12;

/** Bend the last internode back on itself in a vertical plane. The stem
 * arrives pointing up, and the spiral starts with the same tangent. */
function curl(path: THREE.Vector3[], side: THREE.Vector3, radius: number) {
  const p = path[path.length-1];
  for (let j = 1; j <= 24; j++) {
    const t = j/24, angle = 6.75*t, r = radius*(1-.84*t*t);
    path.push(p.clone().addScaledVector(side,radius-r*cos(angle)).addScaledVector(up,r*sin(angle)));
  }
}

function fronds(spray: VineSpray, stem: THREE.Vector3[], size: number, seed: number,
                start: number, nodes: number[]) {
  for (let j=0; j<nodes.length; j++) {
    const k = nodes[j], p = stem[k], s = j%2 ? -1 : 1;
    const t = start + (1-start)*k/(stem.length-1);
    const angle = Math.atan2(p.z,p.x) + s*(.83+.22*sin(j+seed));
    const dir = new V(cos(angle),.32+.42*sin(k*2.4+seed),sin(angle));
    const scale = 1-.47*j/nodes.length+.12*cos(seed+j*2);
    spray.leaf(p,dir,size*scale,s*(.66+.51*sin(k+seed)),
      j < 2 ? 0x308c66 : j < 5 ? 0x70b34f : 0xb9d969,t,Math.min(1,t+.18));
  }
}

/** Local Y follows the surface normal for a cast, the feet-to-waist axis for
 * a bind, or the shaft for a seized wheel. */
function runner(spray: VineSpray, wrap: boolean, i: number) {
  const side = i === 1 ? -1 : 1, start = .07*i;
  const stem = Array.from({ length:41 }, (_,j) => {
    const t = j/40, bend = 1 - (1-t)**1.75;
    const a = wrap ? .33+i*2.07-side*(1-bend)*5.09
      : i*2.11 + side*(.38*sin(4.8*bend)-.15);
    const r = wrap ? .67 + .54*ease(bend,0,.23)-.125*bend+.08*sin(i+8*bend)
      : (.87-.081*i)*bend;
    const y = wrap ? -1.04 + (.98-.12*i)*t + .115*sin(9*bend+i)*bend
      : (.27+.1*i)*t*t + .078*sin(PI*bend)+.022*bend*sin(11*bend+i);
    return new V(r*cos(a),y,r*sin(a));
  });
  const a = Math.atan2(stem[40].z,stem[40].x);
  curl(stem,new V(-sin(a)*side,0,cos(a)*side),wrap ? .137 : .093);
  const radius = wrap ? .071 : .034;
  spray.stem(stem,radius,.005,0x154430,0x8fb74d,6,start,1);
  // A bright, thin secondary stem winds around the shaded wood.
  const last = stem.length-1;
  const thread = stem.map((p,j) => {
    const axis = new V().subVectors(stem[Math.min(j+1,last)],stem[Math.max(0,j-1)]).normalize();
    const offset = new V().crossVectors(axis,new V(cos(a),0,sin(a))).normalize();
    return p.clone().addScaledVector(offset.applyAxisAngle(axis,.48*j),radius*(1-.91*j/last));
  });
  spray.stem(thread,radius*.27,.002,0x29785d,0x8bcf96,4,start,1);
  fronds(spray,stem,wrap ? .44 : .276,i,start,[8,12,19,21,28,34,37]);
  if (!wrap || i===2) return;

  // Branch off the actual crossing stem. Both flanks reach just above
  // the waist, leaving the face and wind-up warning completely visible.
  const knot = stem[18], origin = Math.atan2(knot.z,knot.x);
  const flank = i ? PI-.21 : .17;
  const turn = Math.atan2(sin(flank-origin),cos(flank-origin));
  const spur = Array.from({ length:23 }, (_,j) => {
    const t = j/22, f = ease(t,0,1);
    const a = origin + f*turn + side*.21*sin(PI*f);
    const r = THREE.MathUtils.lerp(Math.hypot(knot.x,knot.z),1.28,f)+.11*sin(2*PI*f);
    return new V(r*cos(a),THREE.MathUtils.lerp(knot.y,.21-.07*i,t),r*sin(a));
  });
  curl(spur,new V(.92*side,0,.39),.192);
  const k = start+(1-start)*18/last;
  spray.stem(spur,.047,.005,0x1d644a,0xb6d95e,5,k,1);
  fronds(spray,spur,.33,i+3,k,[5,8,12,16,18,20]);
}

// Clip on the distance along each stem, not on height. A leaf opens after its
// petiole even where a curled tip has turned back down towards the ground.
function sapMaterial() {
  const mat = vineMaterial();
  mat.onBeforeCompile = shader => {
    shadeFibres(shader);
    shader.vertexShader = 'attribute float growth; attribute vec2 bud; varying vec2 vSap;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vSap = vec2(bud.x - growth, growth*25. - bud.y*6.);
        transformed.xz += growth*growth*.019*vec2(sin(vSap.y*.43),cos(vSap.y*.43));`);
    shader.fragmentShader = 'varying vec2 vSap;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        if (vSap.x < 0.) discard;
        float tip = 1. - smoothstep(.0,.08,vSap.x);
        float pulse = pow(.5 + .5*cos(vSap.y), 7.);
        totalEmissiveRadiance += tip*vec3(.51,1.65,.45)
          + diffuseColor.rgb*(.16 + .24*pulse + .43*smoothstep(.09,.22,diffuseColor.b));`);
  };
  return mat;
}

/** Each kind shares one indexed draw, including the folded leaves. Only
 * instance transforms and the growing tip change after construction. */
class ShootBatch {
  private readonly mesh: THREE.InstancedMesh;
  private readonly bud: THREE.InstancedBufferAttribute;
  private readonly reducedCount: number;

  constructor(scene: THREE.Scene, wrap: boolean) {
    const spray = new VineSpray();
    runner(spray,wrap,0);
    runner(spray,wrap,1);
    this.reducedCount = spray.indexCount;
    runner(spray,wrap,2);
    const capacity = wrap ? 24 : contacts;
    this.mesh = new THREE.InstancedMesh(spray.geometry(), sapMaterial(), capacity);
    this.bud = new THREE.InstancedBufferAttribute(new Float32Array(2*capacity),2);
    this.mesh.geometry.setAttribute('bud',this.bud.setUsage(THREE.DynamicDrawUsage));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = wrap ? 'Bio · Bindings' : 'Bio · Shoots';
    this.mesh.visible = this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  begin() { this.mesh.count = 0; }

  add(pose: THREE.Object3D, front: number, age: number) {
    if (front <= 0 || this.mesh.count >= this.bud.count) return;
    pose.updateMatrix();
    this.mesh.setMatrixAt(this.mesh.count,pose.matrix);
    this.bud.setXY(this.mesh.count++,1.1*front,age);
  }

  finish(high: boolean) {
    const mesh = this.mesh;
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    mesh.geometry.setDrawRange(0,high ? mesh.geometry.index!.count : this.reducedCount);
    this.bud.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
  }
}

export class LivingShoots {
  private readonly casts = Array.from({ length:contacts }, () => ({
    origin:new V(), frame:new THREE.Quaternion(), radius:0, age:shootLifetime, owner:undefined as SandboxBody | undefined,
  }));
  private readonly pose = new THREE.Object3D();
  private shoots?: ShootBatch;
  private bindings?: ShootBatch;
  private held = new WeakMap<SandboxBody,{age:number,scale:THREE.Vector3}>();
  private next = 0;

  constructor(private scene: THREE.Scene, private physics?: Pick<PhysicsWorld,'raycast'|'bodies'>) {}

  reset() {
    this.next = 0;
    for (const c of this.casts) { c.age = shootLifetime; c.owner = undefined; }
    this.held = new WeakMap();
    this.shoots?.begin();
    this.shoots?.finish(false);
    this.bindings?.begin();
    this.bindings?.finish(false);
  }

  emit(e: ImpactEvent) {
    if (e.kind !== 'cast' || e.phase !== 'bio') return;
    // The cast already hit. A short probe at the contact only orients the
    // shoot, and can never bind a body or create a new climbable surface.
    const dir = e.direction;
    const hit = dir && dir.lengthSq() > 0
      ? this.physics?.raycast(this.pose.position.copy(e.position).addScaledVector(dir,-.1),dir,.2) : null;
    const owner = hit?.body;
    if (owner?.state.traits.has('CombatUnit') || owner?.state.traits.has('Mechanical')) return;
    this.shoots ??= new ShootBatch(this.scene,false);
    const c = this.casts[this.next++ % contacts];
    c.origin.copy(e.position);
    c.frame.setFromUnitVectors(up,hit?.normal.lengthSq() ? hit.normal : up);
    c.frame.multiply(this.pose.quaternion.setFromAxisAngle(up,this.next*2.4));
    c.age = 0;
    c.radius = THREE.MathUtils.clamp(e.radius*.68,.38,2.08);
    c.owner = owner?.isDynamic ? owner : undefined;
    if (c.owner) {
      const inverse = this.pose.quaternion.copy(c.owner.mesh.quaternion).invert();
      c.origin.sub(c.owner.mesh.position).applyQuaternion(inverse);
      c.frame.premultiply(inverse);
      c.radius = Math.min(.67,c.radius);
    }
  }

  update(dt: number, high: boolean) {
    const pose = this.pose;
    if (this.shoots) {
      this.shoots.begin();
      for (const c of this.casts) {
        if (c.age >= shootLifetime) continue;
        c.age += dt;
        if (c.owner?.state.destroyed || c.age >= shootLifetime) {
          c.age = shootLifetime;
          c.owner = undefined;
          continue;
        }
        const t = c.age/shootLifetime;
        pose.position.copy(c.origin);
        pose.quaternion.copy(c.frame);
        if (c.owner) {
          pose.position.applyQuaternion(c.owner.mesh.quaternion).add(c.owner.mesh.position);
          pose.quaternion.premultiply(c.owner.mesh.quaternion);
        }
        pose.scale.setScalar(c.radius);
        this.shoots.add(pose,ease(t,0,.31)*(1-ease(t,.59,1)),c.age);
      }
      this.shoots.finish(high);
    }

    this.bindings?.begin();
    if (this.physics) for (const sb of this.physics.bodies) {
      const state = sb.state;
      if (state.destroyed || state.hp <= 0 || !(state.isBound || state.isJammed)) {
        if (this.bindings) this.held.delete(sb);
        continue;
      }
      this.bindings ??= new ShootBatch(this.scene,true);
      let bind = this.held.get(sb);
      if (!bind) {
        const shape = sb.collider.shape;
        const half = shape instanceof RAPIER.Cuboid ? shape.halfExtents
          : new V().setScalar(shape instanceof RAPIER.Ball ? shape.radius : .5);
        const width = Math.max(half.x,half.z);
        const scale = new V(width,half.y,width);
        if (state.isJammed) {
          const r = half.x*(sb.isWindmill ? .36 : .64);
          scale.set(r,half.z*.64,r);
        }
        bind = { age:0, scale };
        this.held.set(sb,bind);
      }
      bind.age += dt;
      pose.position.copy(sb.mesh.position);
      pose.quaternion.copy(sb.mesh.quaternion);
      pose.scale.copy(bind.scale);
      if (state.isJammed) {
        pose.quaternion.multiply(axle);
        pose.translateY(bind.scale.y*1.82);
      }
      const left = state.isBound ? state.boundTimer : state.jamTimer;
      this.bindings.add(pose,ease(bind.age,0,.24)*ease(left,0,.16),bind.age);
    }
    this.bindings?.finish(high);
  }
}
